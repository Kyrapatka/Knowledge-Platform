package postgres

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"errors"
	"net/netip"
	"slices"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	loginAccount    = 1
	loginNetwork    = 2
	loginShards     = 64
	loginLockFamily = 0x4b504c47
	loginWindowTime = 15 * time.Minute
	loginKeyTTL     = 24 * time.Hour
	loginLease      = 10 * time.Second
	loginThreshold  = 5
	loginMaxFailure = 11
)

type LoginAdmission struct {
	db  *gorm.DB
	key [32]byte
}

// OpenLoginAdmission supports an application rollback across the expand
// migration while rejecting a partially installed admission schema.
func OpenLoginAdmission(ctx context.Context, db *gorm.DB, secret []byte) (*LoginAdmission, error) {
	var installed struct{ Windows, Reservations bool }
	if err := db.WithContext(ctx).Raw(`SELECT to_regclass('auth_login_windows') IS NOT NULL AS windows,
		to_regclass('auth_login_reservations') IS NOT NULL AS reservations`).Scan(&installed).Error; err != nil {
		return nil, err
	}
	if installed.Windows != installed.Reservations {
		return nil, errors.New("incomplete login admission schema")
	}
	if !installed.Windows {
		return nil, nil
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte("knowledge-platform/auth/login-admission/v1"))
	return &LoginAdmission{db: db, key: [32]byte(mac.Sum(nil))}, nil
}

type loginKey struct {
	kind   int
	digest [32]byte
}

func (k loginKey) bucket() int { return int(k.digest[0]) % loginShards }

func (s *LoginAdmission) keyFor(kind int, value []byte) loginKey {
	mac := hmac.New(sha256.New, s.key[:])
	mac.Write([]byte{byte(kind)})
	mac.Write(value)
	return loginKey{kind: kind, digest: [32]byte(mac.Sum(nil))}
}

func loginPrefix(ip *netip.Addr) []byte {
	if ip == nil || !ip.IsValid() {
		return nil
	}
	addr := ip.Unmap().WithZone("")
	if addr.Is6() {
		addr = netip.PrefixFrom(addr, 64).Masked().Addr()
	}
	return addr.AsSlice()
}

type loginWindow struct {
	WindowEnds   time.Time
	ExpiresAt    time.Time
	BlockedUntil *time.Time
	Failures     int
	Generation   int64
	LastFailed   int64
}

type loginReservation struct {
	Generation int64
	ExpiresAt  time.Time
}

func (w *loginWindow) failed(at time.Time, generation int64) {
	w.Failures = min(w.Failures+1, loginMaxFailure)
	w.LastFailed = max(w.LastFailed, generation)
	if w.Failures < loginThreshold {
		return
	}
	delay := min(time.Second<<uint(w.Failures-loginThreshold), time.Minute)
	until := at.Add(delay)
	if w.BlockedUntil == nil || until.After(*w.BlockedUntil) {
		w.BlockedUntil = &until
	}
}

func (s *LoginAdmission) transact(ctx context.Context, buckets []int, work func(*gorm.DB, time.Time) error) error {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SET LOCAL lock_timeout='300ms'; SET LOCAL statement_timeout='800ms'").Error; err != nil {
			return err
		}
		for _, bucket := range buckets {
			if err := tx.Exec("SELECT pg_advisory_xact_lock(?,?)", loginLockFamily, bucket).Error; err != nil {
				return err
			}
		}
		var now time.Time
		if err := tx.Raw("SELECT clock_timestamp()").Scan(&now).Error; err != nil {
			return err
		}
		return work(tx, now)
	})
	if err != nil {
		return errors.Join(auth.ErrIdentityUnavailable, err)
	}
	return nil
}

func loginRow(tx *gorm.DB, table string, key loginKey) *gorm.DB {
	return tx.Table(table).Where("kind=? AND digest=?", key.kind, key.digest[:])
}

func updateLoginWindow(tx *gorm.DB, key loginKey, w loginWindow) error {
	return loginRow(tx, "auth_login_windows", key).Updates(map[string]any{
		"window_ends": w.WindowEnds, "expires_at": w.ExpiresAt, "blocked_until": w.BlockedUntil,
		"failures": w.Failures, "generation": w.Generation, "last_failed": w.LastFailed,
	}).Error
}

func openLoginWindow(tx *gorm.DB, key loginKey, now time.Time) (loginWindow, bool, error) {
	var w loginWindow
	row := loginRow(tx, "auth_login_windows", key).Scan(&w)
	if row.Error != nil || row.RowsAffected == 0 {
		return w, false, row.Error
	}
	if !w.ExpiresAt.After(now) {
		return loginWindow{}, false, tx.Exec("DELETE FROM auth_login_windows WHERE kind=? AND digest=?", key.kind, key.digest[:]).Error
	}
	if !w.WindowEnds.After(now) {
		w.WindowEnds, w.BlockedUntil, w.Failures, w.LastFailed = now.Add(loginWindowTime), nil, 0, 0
		if err := tx.Exec("DELETE FROM auth_login_reservations WHERE kind=? AND digest=?", key.kind, key.digest[:]).Error; err != nil {
			return w, true, err
		}
		return w, true, updateLoginWindow(tx, key, w)
	}
	var expired []loginReservation
	if err := tx.Raw(`DELETE FROM auth_login_reservations WHERE kind=? AND digest=? AND expires_at<=?
		RETURNING generation,expires_at`, key.kind, key.digest[:], now).Scan(&expired).Error; err != nil {
		return w, true, err
	}
	if len(expired) != 0 {
		slices.SortFunc(expired, func(a, b loginReservation) int { return a.ExpiresAt.Compare(b.ExpiresAt) })
		for _, entry := range expired {
			w.failed(entry.ExpiresAt, entry.Generation)
		}
		return w, true, updateLoginWindow(tx, key, w)
	}
	return w, true, nil
}

func expireLoginKeys(tx *gorm.DB, bucket int, now time.Time) *gorm.DB {
	return tx.Exec(`DELETE FROM auth_login_windows WHERE bucket=? AND slot IN
		(SELECT slot FROM auth_login_windows WHERE bucket=? AND expires_at<=? ORDER BY expires_at,slot LIMIT 200)`,
		bucket, bucket, now)
}

func (s *LoginAdmission) SweepExpired(ctx context.Context) (int64, error) {
	ctx, cancel := context.WithTimeout(database.BackgroundContext(ctx), time.Second)
	defer cancel()
	var due struct{ Bucket int }
	var found bool
	err := database.ReadOnConnection(ctx, s.db, func(db *gorm.DB) error {
		result := db.Raw(`SELECT bucket FROM auth_login_windows WHERE expires_at<=statement_timestamp()
			ORDER BY expires_at,bucket,slot LIMIT 1`).Scan(&due)
		found = result.RowsAffected != 0
		return result.Error
	})
	if err != nil || !found {
		return 0, err
	}
	var removed int64
	err = s.transact(ctx, []int{due.Bucket}, func(tx *gorm.DB, now time.Time) error {
		result := expireLoginKeys(tx, due.Bucket, now)
		removed = result.RowsAffected
		return result.Error
	})
	if err != nil {
		return 0, err
	}
	return removed, nil
}

func insertLoginWindow(tx *gorm.DB, key loginKey, w loginWindow, now time.Time) error {
	bucket := key.bucket()
	if err := expireLoginKeys(tx, bucket, now).Error; err != nil {
		return err
	}
	maxSlots := 1562
	if bucket < 32 {
		maxSlots++
	}
	result := tx.Exec(`INSERT INTO auth_login_windows(kind,digest,bucket,slot,window_ends,expires_at,failures,generation,last_failed)
		SELECT ?::smallint, ?::bytea, ?::smallint, free.slot, ?::timestamptz, ?::timestamptz, 0, 1, 0
		FROM generate_series(1,CAST(? AS integer)) AS free(slot) WHERE NOT EXISTS
		(SELECT FROM auth_login_windows w WHERE w.bucket=? AND w.slot=free.slot) ORDER BY free.slot LIMIT 1`,
		key.kind, key.digest[:], bucket, w.WindowEnds, w.ExpiresAt, maxSlots, bucket)
	if result.Error == nil && result.RowsAffected == 0 {
		return auth.ErrIdentityUnavailable
	}
	return result.Error
}

func admissionDelay(tx *gorm.DB, key loginKey, w loginWindow, now time.Time) (time.Duration, error) {
	if w.BlockedUntil != nil && now.Before(*w.BlockedUntil) {
		return w.BlockedUntil.Sub(now), nil
	}
	var inFlight struct {
		Count    int
		FirstEnd *time.Time
	}
	err := loginRow(tx, "auth_login_reservations", key).Select("count(*) AS count,min(expires_at) AS first_end").Scan(&inFlight).Error
	if err != nil || inFlight.FirstEnd == nil {
		return 0, err
	}
	if inFlight.Count >= max(1, loginThreshold-w.Failures) {
		return inFlight.FirstEnd.Sub(now), nil
	}
	return 0, nil
}

func (s *LoginAdmission) ReserveLogin(ctx context.Context, nickname string, ip *netip.Addr) (func(context.Context, bool) error, error) {
	keys := []loginKey{s.keyFor(loginAccount, []byte(nickname)), s.keyFor(loginNetwork, loginPrefix(ip))}
	buckets := []int{keys[0].bucket(), keys[1].bucket()}
	slices.Sort(buckets)
	buckets = slices.Compact(buckets)
	id := uuid.New()
	var denied time.Duration
	err := s.transact(ctx, buckets, func(tx *gorm.DB, now time.Time) error {
		var windows [2]loginWindow
		var existing [2]bool
		for i, key := range keys {
			w, exists, err := openLoginWindow(tx, key, now)
			if err != nil {
				return err
			}
			if exists {
				delay, err := admissionDelay(tx, key, w, now)
				if err != nil {
					return err
				}
				denied = max(denied, delay)
			} else {
				w.WindowEnds = now.Add(loginWindowTime)
			}
			windows[i], existing[i] = w, exists
		}
		if denied != 0 {
			return nil
		}
		for i, key := range keys {
			w := windows[i]
			w.Generation++
			w.ExpiresAt = now.Add(loginKeyTTL)
			var err error
			if existing[i] {
				err = updateLoginWindow(tx, key, w)
			} else {
				err = insertLoginWindow(tx, key, w, now)
			}
			if err != nil {
				return err
			}
			if err := tx.Exec(`INSERT INTO auth_login_reservations(kind,digest,attempt_id,generation,expires_at)
				VALUES (?,?,?,?,?)`, key.kind, key.digest[:], id, w.Generation, now.Add(loginLease)).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if denied != 0 {
		return nil, auth.LoginRateLimit{RetryAfter: denied}
	}
	return func(ctx context.Context, verified bool) error {
		return s.finish(ctx, buckets, keys, id, verified)
	}, nil
}

func (s *LoginAdmission) finish(ctx context.Context, buckets []int, keys []loginKey, id uuid.UUID, verified bool) error {
	return s.transact(ctx, buckets, func(tx *gorm.DB, now time.Time) error {
		for _, key := range keys {
			w, exists, err := openLoginWindow(tx, key, now)
			if err != nil {
				return err
			}
			if !exists {
				continue
			}
			var entry loginReservation
			result := tx.Raw(`DELETE FROM auth_login_reservations WHERE kind=? AND digest=? AND attempt_id=?
				RETURNING generation,expires_at`, key.kind, key.digest[:], id).Scan(&entry)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 0 {
				continue
			}
			if verified {
				if key.kind != loginAccount || w.LastFailed > entry.Generation {
					continue
				}
				w.BlockedUntil, w.Failures = nil, 0
			} else {
				w.failed(now, entry.Generation)
			}
			if err := updateLoginWindow(tx, key, w); err != nil {
				return err
			}
		}
		return nil
	})
}
