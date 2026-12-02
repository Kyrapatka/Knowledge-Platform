package importer

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type fakeImportService struct {
	importResult Result
	importErr    error
	importCalled bool
}

func (s *fakeImportService) Validate(data []byte) Preview {
	_, preview := Parse(data)
	return preview
}

func (s *fakeImportService) Import(_ context.Context, _ uuid.UUID, data []byte) (Result, error) {
	s.importCalled = true
	if s.importErr != nil {
		return Result{}, s.importErr
	}
	if _, preview := Parse(data); !preview.Valid {
		return Result{}, &InvalidImportError{Preview: preview}
	}
	return s.importResult, nil
}

func TestValidateHandlerReturnsPreviewAndClearItemErrors(t *testing.T) {
	service := &fakeImportService{}
	router := importRouter(service)

	valid := envelopeJSON(TemplateEnglishWords, "English", `{"word":"maintain","translation":"поддерживать"}`)
	response := performUpload(t, router, "/folders/import/validate", "english.json", valid)
	if response.Code != http.StatusOK {
		t.Fatalf("valid status = %d, body = %s", response.Code, response.Body.String())
	}
	var preview Preview
	if err := json.Unmarshal(response.Body.Bytes(), &preview); err != nil {
		t.Fatal(err)
	}
	if !preview.Valid || preview.ItemsCount != 1 {
		t.Fatalf("unexpected preview: %+v", preview)
	}

	invalid := envelopeJSON(TemplateInterviewQuestions, "Interview", `{"question":"Question?"}`)
	response = performUpload(t, router, "/folders/import/validate", "interview.json", invalid)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("invalid status = %d, body = %s", response.Code, response.Body.String())
	}
	var body struct {
		Errors []FieldError `json:"errors"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Errors) != 1 || body.Errors[0].Item != 1 || body.Errors[0].Field != "short_answer" {
		t.Fatalf("unclear validation response: %+v", body.Errors)
	}
}

func TestImportHandlerUsesAuthenticatedOwner(t *testing.T) {
	folderID := uuid.New()
	service := &fakeImportService{importResult: Result{FolderID: folderID, FolderName: "English", Template: TemplateEnglishWords, ItemsCreated: 1, Warnings: []string{}}}
	router := importRouter(service)
	response := performUpload(t, router, "/folders/import", "english.json", envelopeJSON(TemplateEnglishWords, "English", `{"word":"word","translation":"слово"}`))
	if response.Code != http.StatusCreated || !service.importCalled {
		t.Fatalf("status=%d called=%v body=%s", response.Code, service.importCalled, response.Body.String())
	}
}

func TestUploadLimitsAndExtension(t *testing.T) {
	service := &fakeImportService{}
	router := importRouter(service)
	response := performUpload(t, router, "/folders/import/validate", "folder.txt", []byte(`{}`))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("extension status = %d", response.Code)
	}

	response = performUpload(t, router, "/folders/import/validate", "folder.json", make([]byte, MaxFileSize+1))
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("large status = %d, body=%s", response.Code, response.Body.String())
	}
}

func TestUploadAcceptsOnlyOneUnencodedJSONFile(t *testing.T) {
	valid := envelopeJSON(TemplateEnglishWords, "English", `{"word":"word","translation":"слово"}`)
	for _, test := range []struct {
		name, requestHeader, requestValue, partHeader, partValue, extraPart string
		want                                                                int
	}{
		{name: "browser JSON file", partHeader: "Content-Type", partValue: "application/json", want: http.StatusCreated},
		{name: "duplicate file", extraPart: `form-data; name="file"; filename="second.json"`, want: http.StatusBadRequest},
		{name: "unexpected field", extraPart: `form-data; name="extra"`, want: http.StatusBadRequest},
		{name: "encoded request", requestHeader: "Content-Encoding", requestValue: "gzip", want: http.StatusUnsupportedMediaType},
		{name: "ambiguous media type", requestHeader: "Content-Type", requestValue: "application/json", want: http.StatusUnsupportedMediaType},
		{name: "encoded part", partHeader: "Content-Transfer-Encoding", partValue: "quoted-printable", want: http.StatusUnsupportedMediaType},
		{name: "unsupported part media type", partHeader: "Content-Type", partValue: "text/html", want: http.StatusUnsupportedMediaType},
	} {
		t.Run(test.name, func(t *testing.T) {
			var body bytes.Buffer
			writer := multipart.NewWriter(&body)
			header := textproto.MIMEHeader{"Content-Disposition": {`form-data; name="file"; filename="folder.JSON"`}}
			request := httptest.NewRequest(http.MethodPost, "/folders/import", io.NopCloser(&body))
			request.Header.Set("Content-Type", writer.FormDataContentType())
			if test.requestHeader != "" {
				request.Header.Add(test.requestHeader, test.requestValue)
			}
			if test.partHeader != "" {
				header.Set(test.partHeader, test.partValue)
			}
			part, err := writer.CreatePart(header)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := part.Write(valid); err != nil {
				t.Fatal(err)
			}
			if test.extraPart != "" {
				if _, err := writer.CreatePart(textproto.MIMEHeader{"Content-Disposition": {test.extraPart}}); err != nil {
					t.Fatal(err)
				}
			}
			if err := writer.Close(); err != nil {
				t.Fatal(err)
			}
			service := &fakeImportService{}
			response := httptest.NewRecorder()
			importRouter(service).ServeHTTP(response, request)
			if response.Code != test.want || service.importCalled != (test.want == http.StatusCreated) {
				t.Fatalf("status=%d want=%d service called=%v body=%s", response.Code, test.want, service.importCalled, response.Body)
			}
		})
	}
}

func TestUploadEnforcesActualBodyLimitWithoutContentLength(t *testing.T) {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", "folder.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(envelopeJSON(TemplateEnglishWords, "English", `{"word":"word","translation":"слово"}`)); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	// An epilogue is outside the file, but must count toward the request cap.
	stream := io.MultiReader(&body, strings.NewReader(strings.Repeat(" ", MaxFileSize+128*1024)))
	request := httptest.NewRequest(http.MethodPost, "/folders/import", stream)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	service := &fakeImportService{}
	response := httptest.NewRecorder()
	importRouter(service).ServeHTTP(response, request)
	if response.Code != http.StatusRequestEntityTooLarge || service.importCalled {
		t.Fatalf("status=%d service called=%v body=%s", response.Code, service.importCalled, response.Body)
	}
}

func importRouter(service ImportService) *gin.Engine {
	gin.SetMode(gin.TestMode)
	handler := NewHandler(service)
	router := gin.New()
	user := uuid.New()
	router.POST("/folders/import/validate", func(c *gin.Context) {
		c.Set("user_id", user)
		handler.Validate(c)
	})
	router.POST("/folders/import", func(c *gin.Context) {
		c.Set("user_id", user)
		handler.Import(c)
	})
	return router
}

func performUpload(t *testing.T, router http.Handler, path, filename string, data []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, path, &body)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	return response
}
