package passkey

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/url"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/strictjson"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/protocol/webauthncose"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
)

const (
	ChallengeTTL     = 5 * time.Minute
	MaxResponseBytes = 64 << 10
	maxProofDepth    = 8
)

var ErrInvalidProof = errors.New("invalid WebAuthn proof")

type Purpose string

const (
	Enroll  Purpose = "enroll"
	Elevate Purpose = "elevate"
)

type User struct {
	ID          uuid.UUID
	Name        string
	Credentials []webauthn.Credential
}

func (u User) WebAuthnID() []byte                         { return u.ID[:] }
func (u User) WebAuthnName() string                       { return u.Name }
func (u User) WebAuthnDisplayName() string                { return u.Name }
func (u User) WebAuthnCredentials() []webauthn.Credential { return u.Credentials }

type Pending struct {
	Purpose Purpose
	Digest  [32]byte
	State   json.RawMessage
}

type Response struct {
	digest    [32]byte
	enroll    *protocol.ParsedCredentialCreationData
	assertion *protocol.ParsedCredentialAssertionData
}

func (r Response) Digest() [32]byte { return r.digest }

type Verifier struct {
	rp     *webauthn.WebAuthn
	origin string
}

func NewVerifier(origin string) (*Verifier, error) {
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || origin != "https://"+u.Host {
		return nil, errors.New("WebAuthn requires the canonical HTTPS origin")
	}
	timeout := webauthn.TimeoutConfig{Timeout: ChallengeTTL, TimeoutUVD: ChallengeTTL}
	rp, err := webauthn.New(&webauthn.Config{
		RPID: u.Hostname(), RPOrigins: []string{origin}, RPDisplayName: "Knowledge Platform",
		AttestationPreference:  protocol.PreferNoAttestation,
		AuthenticatorSelection: protocol.AuthenticatorSelection{UserVerification: protocol.VerificationRequired},
		Timeouts:               webauthn.TimeoutsConfig{Login: timeout, Registration: timeout},
	})
	if err != nil {
		return nil, err
	}
	return &Verifier{rp: rp, origin: origin}, nil
}

func (v *Verifier) Begin(user User, purpose Purpose) (json.RawMessage, Pending, error) {
	var options any
	var session *webauthn.SessionData
	var err error
	switch purpose {
	case Enroll:
		options, session, err = v.rp.BeginRegistration(user,
			webauthn.WithCredentialParameters([]protocol.CredentialParameter{
				{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgES256},
				{Type: protocol.PublicKeyCredentialType, Algorithm: webauthncose.AlgEdDSA},
			}),
			webauthn.WithExclusions(webauthn.Credentials(user.Credentials).CredentialDescriptors()),
			webauthn.WithRegistrationOrigin(v.origin))
	case Elevate:
		options, session, err = v.rp.BeginLogin(user,
			webauthn.WithUserVerification(protocol.VerificationRequired), webauthn.WithLoginOrigin(v.origin))
	default:
		return nil, Pending{}, ErrInvalidProof
	}
	if err != nil {
		return nil, Pending{}, err
	}
	digest, err := challengeDigest(session.Challenge)
	if err != nil {
		return nil, Pending{}, err
	}
	// PostgreSQL supplies the deadline. Store the digest and the remaining
	// library state, then restore the challenge only from the matched proof.
	session.Challenge = ""
	state, err := json.Marshal(session)
	if err != nil {
		return nil, Pending{}, err
	}
	encoded, err := json.Marshal(options)
	return encoded, Pending{Purpose: purpose, Digest: digest, State: state}, err
}

func ParseResponse(raw []byte, purpose Purpose) (Response, error) {
	if len(raw) == 0 || len(raw) > MaxResponseBytes || !strictjson.ValidateExtensibleObject(raw, nil, maxProofDepth) || !validResponseFields(raw, purpose) {
		return Response{}, ErrInvalidProof
	}
	var r Response
	var challenge, id string
	var rawID, clientData []byte
	var err error
	switch purpose {
	case Enroll:
		r.enroll, err = protocol.ParseCredentialCreationResponseBytes(raw)
		if err == nil {
			challenge, id, rawID = r.enroll.Response.CollectedClientData.Challenge, r.enroll.ID, r.enroll.RawID
			clientData = r.enroll.Raw.AttestationResponse.ClientDataJSON
		}
	case Elevate:
		r.assertion, err = protocol.ParseCredentialRequestResponseBytes(raw)
		if err == nil {
			challenge, id, rawID = r.assertion.Response.CollectedClientData.Challenge, r.assertion.ID, r.assertion.RawID
			clientData = r.assertion.Raw.AssertionResponse.ClientDataJSON
		}
	default:
		return Response{}, ErrInvalidProof
	}
	if err != nil || len(rawID) == 0 || len(rawID) > 1023 || id != base64.RawURLEncoding.EncodeToString(rawID) ||
		!strictjson.ValidateExtensibleObject(clientData, protocol.CollectedClientData{}, maxProofDepth) {
		return Response{}, ErrInvalidProof
	}
	r.digest, err = challengeDigest(challenge)
	if err != nil {
		return Response{}, ErrInvalidProof
	}
	return r, nil
}

func validResponseFields(raw []byte, purpose Purpose) bool {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return false
	}
	for name := range fields {
		switch name {
		case "id", "rawId", "type", "response", "authenticatorAttachment", "clientExtensionResults":
		default:
			return false
		}
	}
	var response map[string]json.RawMessage
	if err := json.Unmarshal(fields["response"], &response); err != nil || response == nil {
		return false
	}
	for name := range response {
		switch name {
		case "clientDataJSON", "authenticatorData":
		case "attestationObject", "transports", "publicKey", "publicKeyAlgorithm":
			if purpose != Enroll {
				return false
			}
		case "signature", "userHandle":
			if purpose != Elevate {
				return false
			}
		default:
			return false
		}
	}
	return true
}

func (v *Verifier) Verify(user User, pending Pending, response Response) (*webauthn.Credential, error) {
	if pending.Digest != response.digest {
		return nil, ErrInvalidProof
	}
	var session webauthn.SessionData
	if err := json.Unmarshal(pending.State, &session); err != nil || session.Challenge != "" ||
		!bytes.Equal(session.UserID, user.WebAuthnID()) || session.UserVerification != protocol.VerificationRequired ||
		session.RelyingPartyID != v.rp.Config.RPID || session.Origin != v.origin {
		return nil, ErrInvalidProof
	}
	switch pending.Purpose {
	case Enroll:
		if response.enroll != nil && response.enroll.Response.AttestationObject.Format == string(protocol.AttestationFormatNone) {
			session.Challenge = response.enroll.Response.CollectedClientData.Challenge
			credential, err := v.rp.CreateCredential(user, session, response.enroll)
			if err == nil && bytes.Equal(credential.ID, response.enroll.RawID) && allowedKey(credential.PublicKey) {
				credential.Attestation = webauthn.CredentialAttestation{}
				return credential, nil
			}
		}
	case Elevate:
		if response.assertion != nil {
			session.Challenge = response.assertion.Response.CollectedClientData.Challenge
			credential, err := v.rp.ValidateLogin(user, session, response.assertion)
			if err == nil && allowedKey(credential.PublicKey) {
				return credential, nil
			}
		}
	}
	return nil, ErrInvalidProof
}

func challengeDigest(encoded string) ([32]byte, error) {
	value, err := base64.RawURLEncoding.Strict().DecodeString(encoded)
	if err != nil || len(value) != 32 || base64.RawURLEncoding.EncodeToString(value) != encoded {
		return [32]byte{}, ErrInvalidProof
	}
	return sha256.Sum256(value), nil
}

func allowedKey(raw []byte) bool {
	_, err := PublicKeyFingerprint(raw)
	return err == nil
}

// PublicKeyFingerprint identifies the key material through its normalized
// curve coordinates, independently of the authenticator's credential ID and
// CBOR encoding.
func PublicKeyFingerprint(raw []byte) ([32]byte, error) {
	key, err := webauthncose.ParsePublicKey(raw)
	if err != nil {
		return [32]byte{}, ErrInvalidProof
	}
	switch parsed := key.(type) {
	case webauthncose.EC2PublicKeyData:
		if webauthncose.COSEAlgorithmIdentifier(parsed.Algorithm) == webauthncose.AlgES256 {
			material := append([]byte{1}, parsed.XCoord...)
			return sha256.Sum256(append(material, parsed.YCoord...)), nil
		}
	case webauthncose.OKPPublicKeyData:
		if webauthncose.COSEAlgorithmIdentifier(parsed.Algorithm) == webauthncose.AlgEdDSA {
			return sha256.Sum256(append([]byte{2}, parsed.XCoord...)), nil
		}
	}
	return [32]byte{}, ErrInvalidProof
}
