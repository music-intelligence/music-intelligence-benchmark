package server

// OAuth 2.1 for MCP clients, as the MCP authorization spec asks:
//
//   - discovery: protected-resource metadata (RFC 9728) and authorization-server
//     metadata (RFC 8414), served by the web app at /.well-known/… from here;
//   - dynamic client registration (RFC 7591): POST /api/oauth/register;
//   - authorization code with PKCE (S256 only): the consent page /oauth/authorize
//     on the web app reads GET /api/oauth/authorize and posts the decision;
//   - tokens: POST /api/oauth/token, refresh tokens rotated on every use.
//
// The person approving picks the account the app acts as: themselves, or (for
// editors) an AI judge. Tokens only open the MCP endpoint, never the REST API.

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const (
	oauthAccessPrefix  = "mibo_"
	oauthRefreshPrefix = "mibr_"
	oauthScope         = "battles"
	oauthAccessTTL     = 30 * 24 * time.Hour
	oauthRefreshTTL    = 365 * 24 * time.Hour
	oauthCodeTTL       = 5 * time.Minute
)

type mcpCtxKey struct{}

// isMCPCall: the request is one an MCP tool makes (mcpCall), not a browser's.
func isMCPCall(ctx context.Context) bool { v, _ := ctx.Value(mcpCtxKey{}).(bool); return v }

func (s *Server) mcpResource() string { return s.publicURL() + "/api/mcp" }

func (s *Server) resourceMetadataURL() string {
	return s.publicURL() + "/.well-known/oauth-protected-resource/api/mcp"
}

// ── discovery ─────────────────────────────────────────────────

func (s *Server) protectedResource(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"resource":                 s.mcpResource(),
		"authorization_servers":    []string{s.publicURL()},
		"scopes_supported":         []string{oauthScope},
		"bearer_methods_supported": []string{"header"},
		"resource_name":            "Music Intelligence Benchmark: battles",
	})
}

func (s *Server) authorizationServer(w http.ResponseWriter, r *http.Request) {
	base := s.publicURL()
	writeJSON(w, http.StatusOK, map[string]any{
		"issuer":                                base,
		"authorization_endpoint":                base + "/oauth/authorize",
		"token_endpoint":                        base + "/api/oauth/token",
		"registration_endpoint":                 base + "/api/oauth/register",
		"scopes_supported":                      []string{oauthScope},
		"response_types_supported":              []string{"code"},
		"grant_types_supported":                 []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":      []string{"S256"},
		"token_endpoint_auth_methods_supported": []string{"none"},
	})
}

// ── registration ──────────────────────────────────────────────

func oauthErr(w http.ResponseWriter, status int, code, desc string) {
	writeJSON(w, status, map[string]string{"error": code, "error_description": desc})
}

// okRedirect: https anywhere, http only back to this machine (local clients).
func okRedirect(u string) bool {
	p, err := url.Parse(u)
	if err != nil || p.Fragment != "" || p.Host == "" {
		return false
	}
	if p.Scheme == "https" {
		return true
	}
	h := p.Hostname()
	return p.Scheme == "http" && (h == "localhost" || h == "127.0.0.1" || h == "::1")
}

func (s *Server) oauthRegister(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "oauth-clients", limitOAuthClients, time.Hour) {
		return
	}
	var body struct {
		RedirectURIs []string `json:"redirect_uris"`
		ClientName   string   `json:"client_name"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&body); err != nil {
		oauthErr(w, http.StatusBadRequest, "invalid_client_metadata", "Send JSON client metadata.")
		return
	}
	if len(body.RedirectURIs) == 0 || len(body.RedirectURIs) > 10 {
		oauthErr(w, http.StatusBadRequest, "invalid_redirect_uri", "Give one to ten redirect_uris.")
		return
	}
	for _, u := range body.RedirectURIs {
		if len(u) > 2000 || !okRedirect(u) {
			oauthErr(w, http.StatusBadRequest, "invalid_redirect_uri", "Redirect URIs must be https (or http to localhost).")
			return
		}
	}
	name := strings.TrimSpace(body.ClientName)
	if len([]rune(name)) > 100 {
		name = string([]rune(name)[:100])
	}
	id := "mcp_" + randomToken(16)
	if _, err := s.db.Exec(r.Context(), `INSERT INTO oauth_clients (id, name, redirect_uris) VALUES ($1, $2, $3)`, id, name, body.RedirectURIs); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"client_id": id, "client_id_issued_at": time.Now().Unix(), "client_name": name,
		"redirect_uris": body.RedirectURIs, "token_endpoint_auth_method": "none",
		"grant_types": []string{"authorization_code", "refresh_token"}, "response_types": []string{"code"},
	})
}

// ── consent ───────────────────────────────────────────────────

type authorizeReq struct {
	ClientID            string `json:"client_id"`
	RedirectURI         string `json:"redirect_uri"`
	ResponseType        string `json:"response_type"`
	State               string `json:"state"`
	Scope               string `json:"scope"`
	CodeChallenge       string `json:"code_challenge"`
	CodeChallengeMethod string `json:"code_challenge_method"`
	Resource            string `json:"resource"`
}

type oauthAccount struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Kind     string `json:"kind"`
	Note     string `json:"note,omitempty"`
}

// checkAuthorize validates a request against its registered client; the error
// text is shown on the consent page, never sent to an unverified redirect.
func (s *Server) checkAuthorize(ctx context.Context, q authorizeReq) (name string, problem string) {
	var uris []string
	err := s.db.QueryRow(ctx, `SELECT name, redirect_uris FROM oauth_clients WHERE id = $1`, q.ClientID).Scan(&name, &uris)
	switch {
	case isNotFound(err):
		return "", "This app is not registered here. Remove it in the app and add the server again."
	case err != nil:
		return "", "Something went wrong."
	case !slices.Contains(uris, q.RedirectURI):
		return "", "The app's redirect address does not match its registration."
	case q.ResponseType != "code":
		return "", "Only response_type=code is supported."
	case q.CodeChallengeMethod != "S256" || len(q.CodeChallenge) < 43:
		return "", "The app must use PKCE (S256)."
	case q.Resource != "" && strings.TrimRight(q.Resource, "/") != s.mcpResource():
		return "", "The app asked for a different server (resource)."
	}
	return name, ""
}

// accountsFor: who may approve picks among these. Everyone: themselves; editors also any AI judge.
func (s *Server) accountsFor(ctx context.Context, u *user) ([]oauthAccount, error) {
	out := []oauthAccount{{ID: u.ID, Username: u.Username, Kind: u.Kind}}
	if !u.Admin {
		return out, nil
	}
	rows, err := s.db.Query(ctx, `SELECT id::text, username, kind, coalesce(note, '') FROM users WHERE kind = 'service' ORDER BY username`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var a oauthAccount
		if err := rows.Scan(&a.ID, &a.Username, &a.Kind, &a.Note); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// approver: a person signed in with a passkey session (never a key, token or guest).
func approver(w http.ResponseWriter, r *http.Request) (*user, bool) {
	u := userFrom(r)
	if r.Header.Get("Authorization") != "" || u.Kind != "person" {
		writeErr(w, http.StatusForbidden, "person_only", "Sign in with your own account to connect an app.")
		return nil, false
	}
	return u, true
}

func (s *Server) oauthAuthorizeInfo(w http.ResponseWriter, r *http.Request) {
	u, ok := approver(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	req := authorizeReq{ClientID: q.Get("client_id"), RedirectURI: q.Get("redirect_uri"), ResponseType: q.Get("response_type"),
		State: q.Get("state"), Scope: q.Get("scope"), CodeChallenge: q.Get("code_challenge"),
		CodeChallengeMethod: q.Get("code_challenge_method"), Resource: q.Get("resource")}
	name, problem := s.checkAuthorize(r.Context(), req)
	if problem != "" {
		writeErr(w, http.StatusBadRequest, "invalid_request", problem)
		return
	}
	accounts, err := s.accountsFor(r.Context(), u)
	if err != nil {
		s.internal(w, err)
		return
	}
	host := ""
	if p, err := url.Parse(req.RedirectURI); err == nil {
		host = p.Host
	}
	writeJSON(w, http.StatusOK, map[string]any{"client": map[string]string{"name": name, "redirectHost": host}, "accounts": accounts})
}

func (s *Server) oauthAuthorizeDecide(w http.ResponseWriter, r *http.Request) {
	u, ok := approver(w, r)
	if !ok {
		return
	}
	var body struct {
		authorizeReq
		Account string `json:"account"`
		Deny    bool   `json:"deny"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid request.")
		return
	}
	if _, problem := s.checkAuthorize(r.Context(), body.authorizeReq); problem != "" {
		writeErr(w, http.StatusBadRequest, "invalid_request", problem)
		return
	}
	back, _ := url.Parse(body.RedirectURI)
	q := back.Query()
	if body.State != "" {
		q.Set("state", body.State)
	}
	q.Set("iss", s.publicURL())
	if body.Deny {
		q.Set("error", "access_denied")
		back.RawQuery = q.Encode()
		writeJSON(w, http.StatusOK, map[string]string{"redirect": back.String()})
		return
	}
	accounts, err := s.accountsFor(r.Context(), u)
	if err != nil {
		s.internal(w, err)
		return
	}
	if !slices.ContainsFunc(accounts, func(a oauthAccount) bool { return a.ID == body.Account }) {
		writeErr(w, http.StatusForbidden, "account", "You cannot connect an app as that account.")
		return
	}
	code := randomToken(32)
	if _, err := s.db.Exec(r.Context(), `INSERT INTO oauth_codes (code_hash, client_id, user_id, granted_by, redirect_uri, code_challenge, scope, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, hashToken(code), body.ClientID, body.Account, u.ID, body.RedirectURI,
		body.CodeChallenge, oauthScope, time.Now().Add(oauthCodeTTL)); err != nil {
		s.internal(w, err)
		return
	}
	q.Set("code", code)
	back.RawQuery = q.Encode()
	writeJSON(w, http.StatusOK, map[string]string{"redirect": back.String()})
}

// ── tokens ────────────────────────────────────────────────────

func (s *Server) oauthToken(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "oauth-tokens", limitOAuthTokens, time.Hour) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := r.ParseForm(); err != nil {
		oauthErr(w, http.StatusBadRequest, "invalid_request", "Send a form-encoded body.")
		return
	}
	f := r.PostForm
	ctx := r.Context()
	var clientID, userID, grantedBy string
	switch f.Get("grant_type") {
	case "authorization_code":
		var redirect, challenge string
		// A code works once: marking it used is the lookup.
		err := s.db.QueryRow(ctx, `UPDATE oauth_codes SET used_at = now() WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now()
			RETURNING client_id, user_id::text, granted_by::text, redirect_uri, code_challenge`, hashToken(f.Get("code"))).
			Scan(&clientID, &userID, &grantedBy, &redirect, &challenge)
		if isNotFound(err) {
			oauthErr(w, http.StatusBadRequest, "invalid_grant", "The code is unknown, used or expired.")
			return
		} else if err != nil {
			s.internal(w, err)
			return
		}
		sum := sha256.Sum256([]byte(f.Get("code_verifier")))
		if clientID != f.Get("client_id") || redirect != f.Get("redirect_uri") ||
			base64.RawURLEncoding.EncodeToString(sum[:]) != challenge {
			oauthErr(w, http.StatusBadRequest, "invalid_grant", "The code does not match this client, redirect or verifier.")
			return
		}
	case "refresh_token":
		var id string
		err := s.db.QueryRow(ctx, `UPDATE oauth_tokens SET revoked_at = now()
			WHERE refresh_hash = $1 AND revoked_at IS NULL AND refresh_expires_at > now()
			RETURNING id::text, client_id, user_id::text, granted_by::text`, hashToken(f.Get("refresh_token"))).Scan(&id, &clientID, &userID, &grantedBy)
		if isNotFound(err) || (err == nil && clientID != f.Get("client_id")) {
			oauthErr(w, http.StatusBadRequest, "invalid_grant", "The refresh token is unknown, revoked or expired.")
			return
		} else if err != nil {
			s.internal(w, err)
			return
		}
	default:
		oauthErr(w, http.StatusBadRequest, "unsupported_grant_type", "Use authorization_code or refresh_token.")
		return
	}
	access, refresh := oauthAccessPrefix+randomToken(32), oauthRefreshPrefix+randomToken(32)
	if _, err := s.db.Exec(ctx, `INSERT INTO oauth_tokens (client_id, user_id, granted_by, access_hash, refresh_hash, scope, access_expires_at, refresh_expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, clientID, userID, grantedBy, hashToken(access), hashToken(refresh), oauthScope,
		time.Now().Add(oauthAccessTTL), time.Now().Add(oauthRefreshTTL)); err != nil {
		s.internal(w, err)
		return
	}
	w.Header().Set("Pragma", "no-cache")
	writeJSON(w, http.StatusOK, map[string]any{
		"access_token": access, "token_type": "Bearer", "expires_in": int(oauthAccessTTL.Seconds()),
		"refresh_token": refresh, "scope": oauthScope,
	})
}

// oauthUser: the account behind an access token. Tokens open only the MCP endpoint.
func (s *Server) oauthUser(r *http.Request, token string) (*user, error) {
	if !isMCPCall(r.Context()) {
		return nil, errBadKey
	}
	var tokenID string
	row := s.db.QueryRow(r.Context(), `SELECT t.id::text, u.id::text, u.username, u.webauthn_id, u.bio, u.avatar_key, u.created_at, u.is_admin, u.kind, u.note
		FROM oauth_tokens t JOIN users u ON u.id = t.user_id
		WHERE t.access_hash = $1 AND t.revoked_at IS NULL AND t.access_expires_at > now() AND u.kind IN ('person', 'service')`, hashToken(token))
	u := &user{}
	err := row.Scan(&tokenID, &u.ID, &u.Username, &u.WAID, &u.Bio, &u.AvatarKey, &u.CreatedAt, &u.Admin, &u.Kind, &u.Note)
	if isNotFound(err) {
		return nil, errBadKey
	} else if err != nil {
		return nil, err
	}
	u.Admin = false // an app never opens editor pages
	u.oauth = true
	_, _ = s.db.Exec(r.Context(), `UPDATE oauth_tokens SET last_used_at = now() WHERE id = $1`, tokenID)
	return u, nil
}

// ── connected apps (Settings) ─────────────────────────────────

type connection struct {
	ID         string     `json:"id"`
	App        string     `json:"app"`
	Account    string     `json:"account"`
	Kind       string     `json:"kind"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
}

// myConnections: apps connected as me, or that I connected (as an AI judge).
func (s *Server) myConnections(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	rows, err := s.db.Query(r.Context(), `SELECT t.id::text, coalesce(nullif(c.name, ''), 'An app'), a.username, a.kind, t.created_at, t.last_used_at
		FROM oauth_tokens t JOIN oauth_clients c ON c.id = t.client_id JOIN users a ON a.id = t.user_id
		WHERE (t.user_id = $1 OR t.granted_by = $1) AND t.revoked_at IS NULL AND t.refresh_expires_at > now()
		ORDER BY t.created_at DESC`, u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []connection{}
	for rows.Next() {
		var c connection
		if err := rows.Scan(&c.ID, &c.App, &c.Account, &c.Kind, &c.CreatedAt, &c.LastUsedAt); err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, c)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) revokeConnection(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	tag, err := s.db.Exec(r.Context(), `UPDATE oauth_tokens SET revoked_at = now()
		WHERE id::text = $1 AND (user_id = $2 OR granted_by = $2) AND revoked_at IS NULL`, r.PathValue("id"), u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, http.StatusNotFound, "not_found", "No such connection.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
