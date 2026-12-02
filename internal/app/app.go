package app

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/core/dashboard"
	interview "github.com/Kyrapatka/knowledge-platform/internal/core/interview"
	traininghandler "github.com/Kyrapatka/knowledge-platform/internal/core/training/handler"
	trainingpostgres "github.com/Kyrapatka/knowledge-platform/internal/core/training/repository/postgres"
	trainingservice "github.com/Kyrapatka/knowledge-platform/internal/core/training/service"
	"github.com/Kyrapatka/knowledge-platform/internal/webui"

	"github.com/Kyrapatka/knowledge-platform/config"

	authhandler "github.com/Kyrapatka/knowledge-platform/internal/auth/handler"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	authpostgres "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	authservice "github.com/Kyrapatka/knowledge-platform/internal/auth/service"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"

	folderhandler "github.com/Kyrapatka/knowledge-platform/internal/core/folder/handler"
	folderimporter "github.com/Kyrapatka/knowledge-platform/internal/core/folder/importer"
	folderpostgres "github.com/Kyrapatka/knowledge-platform/internal/core/folder/repository/postgres"
	folderservice "github.com/Kyrapatka/knowledge-platform/internal/core/folder/service"
	foldertemplate "github.com/Kyrapatka/knowledge-platform/internal/core/folder/template"

	workshophandler "github.com/Kyrapatka/knowledge-platform/internal/core/folder/workshop/handler"
	workshopservice "github.com/Kyrapatka/knowledge-platform/internal/core/folder/workshop/service"

	materialimport "github.com/Kyrapatka/knowledge-platform/internal/core/importing/material"
	materialbulk "github.com/Kyrapatka/knowledge-platform/internal/core/material/bulk"
	materialhandler "github.com/Kyrapatka/knowledge-platform/internal/core/material/handler"
	materialpostgres "github.com/Kyrapatka/knowledge-platform/internal/core/material/repository/postgres"
	materialservice "github.com/Kyrapatka/knowledge-platform/internal/core/material/service"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/capacity"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/metrics"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"

	"github.com/gin-gonic/gin"
)

type App struct {
	logger    *slog.Logger
	server    *http.Server
	readiness Readiness

	closeDatabase   func() error
	closeAnalytics  func() error
	stopCapacity    func()
	stopLoginExpiry func()
}

func New(
	cfg config.Config,
	logger *slog.Logger,
) (*App, error) {
	return newWithDatabase(cfg, logger, database.OpenAPIPostgres)
}

func newWithDatabase(cfg config.Config, logger *slog.Logger, open func(string) (*database.Postgres, error)) (*App, error) {
	if logger == nil {
		return nil, errors.New("application logger is required")
	}
	if cfg.CapacitySnapshotPath != "" && !filepath.IsAbs(cfg.CapacitySnapshotPath) {
		return nil, errors.New("ATLAS_CAPACITY_SNAPSHOT_FILE must be an absolute path")
	}
	cookieOrigin, err := cfg.CookieOrigin()
	if err != nil {
		return nil, err
	}
	var verifier *passkey.Verifier
	if cfg.BrowserAuth.PasskeysEnabled {
		verifier, err = passkey.NewVerifier(cookieOrigin)
		if err != nil {
			return nil, err
		}
	}
	proxyPolicy, err := httpmiddleware.ProxyPolicy(cfg.HTTPTrustedProxies, cfg.HTTPPublicOrigin)
	if err != nil {
		return nil, err
	}
	postgresDB, err := open(cfg.DatabaseURL)
	if err != nil {
		return nil, fmt.Errorf(
			"open PostgreSQL: %w",
			err,
		)
	}
	logger.Info("database connected")
	schemaCtx, cancelSchema := context.WithTimeout(context.Background(), 5*time.Second)
	err = resourceregistry.BindSchema(schemaCtx, postgresDB.GORM)
	if err == nil {
		err = authpostgres.BindSessionSchema(schemaCtx, postgresDB.GORM)
	}
	if err == nil {
		err = authpostgres.BindRoleSchema(schemaCtx, postgresDB.GORM)
	}
	if err == nil {
		err = authpostgres.BindPasswordInputSchema(schemaCtx, postgresDB.GORM)
	}
	var loginAdmission *authpostgres.LoginAdmission
	if err == nil {
		loginAdmission, err = authpostgres.OpenLoginAdmission(schemaCtx, postgresDB.GORM, []byte(cfg.JWTSecret))
	}
	if err == nil && verifier != nil {
		err = authpostgres.VerifyPasskeyLifecycleSchema(schemaCtx, postgresDB.GORM)
	}
	if err == nil && cfg.BrowserAuth.PasswordChangeEnabled {
		err = authpostgres.VerifyPasswordChangeSchema(schemaCtx, postgresDB.GORM)
	} else if err == nil && cfg.BrowserAuth.RecoveryEnabled {
		err = authpostgres.VerifyPasswordRecoverySchema(schemaCtx, postgresDB.GORM)
	}
	cancelSchema()
	if err != nil {
		return nil, errors.Join(err, postgresDB.Close())
	}
	if cookieOrigin != "" && !authpostgres.ManagedSessionSchemaEnabled(postgresDB.GORM) {
		return nil, errors.Join(errors.New("cookie authentication requires the expanded session schema"), postgresDB.Close())
	}

	userRepository := authpostgres.NewUserRepository(
		postgresDB.GORM,
	)

	sessionRepository := authpostgres.NewSessionRepository(
		postgresDB.GORM,
	)

	passwordHasher := password.NewArgon2id()

	tokenManager, err := token.NewJWTManager(
		cfg.JWTSecret,
		cfg.JWTIssuer,
		cfg.AccessTokenTTL,
	)
	if err != nil {
		startupErr := fmt.Errorf("create token manager: %w", err)
		if closeErr := postgresDB.Close(); closeErr != nil {
			return nil, errors.Join(startupErr, fmt.Errorf("close database after startup failure: %w", closeErr))
		}
		logger.Info("database closed")
		return nil, startupErr
	}

	observability := metrics.New()
	publisher, closeAnalytics, err := startAnalytics(cfg.Analytics, observability, logger)
	if err != nil {
		return nil, errors.Join(err, postgresDB.Close())
	}

	authService := authservice.New(
		userRepository,
		sessionRepository,
		passwordHasher,
		tokenManager,
		cfg.RefreshTokenTTL,
	)
	authService.SetPublisher(publisher)
	if loginAdmission != nil {
		authService.UseLoginAdmission(loginAdmission)
	}
	identity := authservice.NewAccessIdentity(tokenManager, sessionRepository)

	authHandler := authhandler.New(
		authService,
	)
	identify := authhandler.AuthMiddleware(identity)
	if cookieOrigin != "" {
		codec, err := token.NewRefreshCodec(cfg.BrowserAuth.RefreshKey)
		if err == nil {
			err = authService.ConfigureManagedSessions(codec)
		}
		if err != nil {
			return nil, errors.Join(err, closeAnalytics(), postgresDB.Close())
		}
		browser := authhandler.NewBrowserSecurity(cookieOrigin, cfg.BrowserAuth.CSRFKey,
			authservice.NewManagedAccessIdentity(tokenManager, sessionRepository), authService)
		authHandler.UseBrowserSecurity(browser)
		passwordStore := authpostgres.NewPasswordRecoveryRepository(sessionRepository)
		if cfg.BrowserAuth.PasswordChangeEnabled {
			if err := authService.ConfigurePasswordChange(passwordStore); err != nil {
				return nil, errors.Join(err, closeAnalytics(), postgresDB.Close())
			}
			authHandler.UsePasswordChange(authService, httpmiddleware.PasskeyRateLimit(cfg.AuthLimits))
		}
		if cfg.BrowserAuth.RecoveryEnabled {
			recoveryCodec, err := token.NewRecoveryCodec(cfg.BrowserAuth.RecoveryKey)
			if err == nil {
				err = authService.ConfigurePasswordRecovery(passwordStore, recoveryCodec)
			}
			if err != nil {
				return nil, errors.Join(err, closeAnalytics(), postgresDB.Close())
			}
			authHandler.UsePasswordRecovery(authService, httpmiddleware.PasskeyRateLimit(cfg.AuthLimits))
		}
		if verifier != nil {
			authHandler.UsePasskeys(authpostgres.NewPasskeyStore(postgresDB.GORM, verifier, passwordHasher),
				httpmiddleware.PasskeyRateLimit(cfg.AuthLimits))
		}
		identify = browser.Authenticate
	}

	folderRepository := folderpostgres.NewRepository(
		postgresDB.GORM,
	)

	templateRegistry := foldertemplate.NewRegistry(
		foldertemplate.DefaultTemplates(),
	)

	folderService := folderservice.NewService(
		folderRepository,
		templateRegistry,
	)
	folderService.SetPublisher(publisher)

	folderHandler := folderhandler.NewHandler(
		folderService,
	)

	importService := folderimporter.NewService(postgresDB.GORM, templateRegistry)
	importService.SetPublisher(publisher)
	folderImportHandler := folderimporter.NewHandler(importService)

	workshopService := workshopservice.NewService(
		folderRepository,
	)

	workshopHandler := workshophandler.NewHandler(
		workshopService,
	)

	materialRepository := materialpostgres.NewRepository(
		postgresDB.GORM,
	)

	materialService := materialservice.NewService(
		materialRepository,
		folderRepository,
	)
	materialService.SetPublisher(publisher)

	materialHandler := materialhandler.NewHandler(
		materialService,
	)

	router := gin.New()
	router.RedirectTrailingSlash = false
	router.RemoteIPHeaders = []string{"X-Forwarded-For"}
	if err := router.SetTrustedProxies(cfg.HTTPTrustedProxies); err != nil {
		return nil, errors.Join(err, closeAnalytics(), postgresDB.Close())
	}
	var capacityGate *capacity.Gate
	if cfg.CapacitySnapshotPath != "" {
		capacityGate = capacity.New(time.Now, logger)
		postgresDB.BindCapacity(capacityGate)
	}

	router.Use(
		httpmiddleware.RequestID(logger),
		httpmiddleware.AccessLog(logger, cfg.HTTPSlowRequestThreshold),
		observability.Middleware(),
		httpmiddleware.Recovery(),
		httpmiddleware.RequestDeadlines,
		proxyPolicy,
		httpmiddleware.TransportBoundary(),
		httpmiddleware.Admission(),
		httpmiddleware.PhysicalCapacity(capacityGate),
		httpmiddleware.AuthRateLimit(cfg.AuthLimits),
		httpmiddleware.OrdinaryBodyLimit(),
	)
	router.GET("/metrics", gin.WrapH(observability.Handler()))

	application := &App{
		logger:         logger,
		server:         newHTTPServer(cfg.HTTPAddress, router),
		closeDatabase:  postgresDB.Close,
		closeAnalytics: closeAnalytics,
	}

	application.registerRoutes(
		router,
		authHandler,
		folderHandler,
		folderImportHandler,
		workshopHandler,
		materialHandler,
		identify,
	)
	trainingAPI := router.Group("/api/v1")
	trainingAPI.Use(identify)
	trainingService := trainingservice.NewService(trainingpostgres.NewRuntimeStore(postgresDB.GORM))
	trainingService.SetPublisher(publisher)
	traininghandler.NewHandler(trainingService).RegisterRoutes(trainingAPI)
	dashboard.NewHandler(postgresDB.GORM).RegisterRoutes(trainingAPI)
	interviewHandler := interview.NewHandler(interview.NewService(interview.NewStore(postgresDB.GORM)))
	interviewHandler.SetPublisher(publisher)
	interviewHandler.RegisterRoutes(trainingAPI)
	bulkService := materialbulk.NewService(postgresDB.GORM)
	bulkService.SetPublisher(publisher)
	materialbulk.NewHandler(bulkService).RegisterRoutes(trainingAPI)
	materialImportService := materialimport.NewService(postgresDB.GORM)
	materialImportService.SetPublisher(publisher)
	materialimport.NewHandler(materialImportService).RegisterRoutes(trainingAPI)
	webui.Register(router, "web/dist")
	if capacityGate != nil {
		application.stopCapacity = capacityGate.WatchFile(cfg.CapacitySnapshotPath)
	}
	if loginAdmission != nil {
		application.stopLoginExpiry = watchLoginExpiry(logger, loginAdmission.SweepExpired)
	}

	// Publish readiness only after DB validation and all route/dependency wiring.
	// New has not exposed the App yet; no shutdown can race this sole enable point.
	application.readiness.SetReady(true)
	return application, nil
}

func (a *App) registerRoutes(
	router *gin.Engine,
	authHandler *authhandler.Handler,
	folderHandler *folderhandler.Handler,
	folderImportHandler *folderimporter.Handler,
	workshopHandler *workshophandler.Handler,
	materialHandler *materialhandler.Handler,
	identify gin.HandlerFunc,
) {
	a.registerProbes(router)

	api := router.Group(
		"/api/v1",
	)

	authGroup := api.Group(
		"/auth",
	)

	authHandler.RegisterPublicRoutes(
		authGroup,
	)

	protectedAuthGroup := api.Group(
		"/auth",
	)

	protectedAuthGroup.Use(identify)

	authHandler.RegisterProtectedRoutes(
		protectedAuthGroup,
	)

	foldersGroup := api.Group(
		"/folders",
	)

	foldersGroup.Use(identify)

	foldersGroup.POST(
		"",
		folderHandler.Create,
	)

	foldersGroup.POST(
		"/import/validate",
		folderImportHandler.Validate,
	)

	foldersGroup.POST(
		"/import",
		folderImportHandler.Import,
	)

	foldersGroup.GET(
		"",
		folderHandler.List,
	)

	foldersGroup.GET(
		"/:folderID",
		folderHandler.GetByID,
	)

	foldersGroup.PATCH(
		"/:folderID",
		folderHandler.Update,
	)

	foldersGroup.DELETE(
		"/:folderID",
		folderHandler.Delete,
	)

	foldersGroup.PATCH(
		"/:folderID/workshop",
		workshopHandler.UpdateConfig,
	)

	foldersGroup.POST(
		"/:folderID/materials",
		materialHandler.Create,
	)

	foldersGroup.GET(
		"/:folderID/materials",
		materialHandler.List,
	)

	foldersGroup.GET(
		"/:folderID/materials/:materialID",
		materialHandler.GetByID,
	)

	foldersGroup.PATCH(
		"/:folderID/materials/:materialID",
		materialHandler.Update,
	)

	foldersGroup.DELETE(
		"/:folderID/materials/:materialID",
		materialHandler.Delete,
	)
}
