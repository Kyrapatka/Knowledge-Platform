package repository

import (
	"context"

	materialmodel "github.com/Kyrapatka/knowledge-platform/internal/core/material/model"
	"github.com/google/uuid"
)

type Repository interface {
	Create(
		ctx context.Context,
		material materialmodel.Material,
	) error

	GetByIDInFolder(
		ctx context.Context,
		id uuid.UUID,
		folderID uuid.UUID,
		owner uuid.UUID,
	) (materialmodel.Material, error)

	ListByFolderForOwner(
		ctx context.Context,
		folderID uuid.UUID,
		owner uuid.UUID,
	) ([]materialmodel.Material, error)

	Update(
		ctx context.Context,
		material materialmodel.Material,
	) error

	Delete(
		ctx context.Context,
		id uuid.UUID,
	) error
}
