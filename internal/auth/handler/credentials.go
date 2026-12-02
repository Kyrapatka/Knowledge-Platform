package handler

import (
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/gin-gonic/gin"
)

func bindCredentials(c *gin.Context, target any) bool {
	return httpmiddleware.BindJSON(c, target, 8<<10)
}
