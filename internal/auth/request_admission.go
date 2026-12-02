package auth

import (
	"context"

	"github.com/google/uuid"
)

type actorAdmissionKey struct{}
type refreshAdmissionKey struct{}

func WithActorAdmission(ctx context.Context, admit func(uuid.UUID) error) context.Context {
	return context.WithValue(ctx, actorAdmissionKey{}, admit)
}

// CheckActorAdmission runs before current session lookup. A zero actor means
// there was no verified signature and uses the anonymous budget.
func CheckActorAdmission(ctx context.Context, actor uuid.UUID) error {
	if admit, ok := ctx.Value(actorAdmissionKey{}).(func(uuid.UUID) error); ok {
		return admit(actor)
	}
	return nil
}

func WithRefreshAdmission(ctx context.Context, admit func(actor, session uuid.UUID) error) context.Context {
	return context.WithValue(ctx, refreshAdmissionKey{}, admit)
}

func CheckRefreshAdmission(ctx context.Context, actor, session uuid.UUID) error {
	if admit, ok := ctx.Value(refreshAdmissionKey{}).(func(uuid.UUID, uuid.UUID) error); ok {
		return admit(actor, session)
	}
	return nil
}
