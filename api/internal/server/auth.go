package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	sessionCookie  = "mib_session"
	ceremonyCookie = "mib_ceremony"
	ceremonyTTL    = 5 * time.Minute
)

// ── users ─────────────────────────────────────────────────────

type user struct {
	ID        string
	Username  string
	WAID      []byte
	Bio       string
	AvatarKey *string
	CreatedAt time.Time
	Admin     bool
	Kind      string // person, or service (an AI judge signed in with an API key)
	Note      string
	creds     []webauthn.Credential
	// oauth: signed in by a chat app's OAuth token (only ever through MCP).
	oauth bool
}

func (u *user) WebAuthnID() []byte                         { return u.WAID }
func (u *user) WebAuthnName() string                       { return u.Username }
func (u *user) WebAuthnDisplayName() string                { return u.Username }
func (u *user) WebAuthnCredentials() []webauthn.Credential { return u.creds }

func (s *Server) loadCredentials(ctx context.Context, u *user) error {
	rows, err := s.db.Query(ctx, `SELECT data FROM credentials WHERE user_id = $1`, u.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	u.creds = nil
	for rows.Next() {
		var c webauthn.Credential
		if err := rows.Scan(&c); err != nil {
			return err
		}
		u.creds = append(u.creds, c)
	}
	return rows.Err()
}

const userCols = `id::text, username, webauthn_id, bio, avatar_key, created_at, is_admin, kind, note`

func scanUser(row interface{ Scan(...any) error }) (*user, error) {
	u := &user{}
	err := row.Scan(&u.ID, &u.Username, &u.WAID, &u.Bio, &u.AvatarKey, &u.CreatedAt, &u.Admin, &u.Kind, &u.Note)
	return u, err
}

// ── usernames ─────────────────────────────────────────────────

var usernameRe = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9_-]{1,22})[a-z0-9]$`)

var reserved = map[string]bool{
	"admin": true, "administrator": true, "root": true, "system": true, "mib": true, "api": true,
	"support": true, "help": true, "settings": true, "signin": true, "signup": true, "login": true,
	"logout": true, "me": true, "null": true, "undefined": true, "anonymous": true, "moderator": true,
	"staff": true, "team": true, "official": true, "demo": true,
}

// validateUsername returns a user-facing problem, or "" when the name is acceptable.
func validateUsername(name string) string {
	switch {
	case len(name) < 3 || len(name) > 24:
		return "Use 3 to 24 characters."
	case !usernameRe.MatchString(name):
		return "Use lowercase letters, digits, - and _, starting and ending with a letter or digit."
	case strings.Contains(name, "--") || strings.Contains(name, "__"):
		return "Avoid repeated - or _."
	case reserved[name] || strings.HasPrefix(name, guestPrefix):
		return "This username is reserved."
	}
	return ""
}

func (s *Server) usernameTaken(ctx context.Context, name string) (bool, error) {
	var exists bool
	err := s.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE lower(username) = lower($1))`, name).Scan(&exists)
	return exists, err
}

func (s *Server) usernameAvailable(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "usernames", limitUsernames, time.Hour) {
		return
	}
	name := strings.ToLower(strings.TrimSpace(r.PathValue("name")))
	if msg := validateUsername(name); msg != "" {
		writeJSON(w, http.StatusOK, map[string]any{"username": name, "available": false, "reason": msg})
		return
	}
	taken, err := s.usernameTaken(r.Context(), name)
	if err != nil {
		s.internal(w, err)
		return
	}
	resp := map[string]any{"username": name, "available": !taken}
	if taken {
		resp["reason"] = "This username is already taken."
	}
	writeJSON(w, http.StatusOK, resp)
}

// ── ceremonies (short-lived WebAuthn state) ───────────────────

type ceremony struct {
	Kind       string               `json:"kind"`
	Username   string               `json:"username,omitempty"`
	UserID     string               `json:"userId,omitempty"`
	WebAuthnID []byte               `json:"webauthnId,omitempty"`
	Session    webauthn.SessionData `json:"session"`
}

func randomToken(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func (s *Server) saveCeremony(ctx context.Context, w http.ResponseWriter, c ceremony) error {
	id := randomToken(24)
	data, err := json.Marshal(c)
	if err != nil {
		return err
	}
	_, _ = s.db.Exec(ctx, `DELETE FROM ceremonies WHERE expires_at < now()`)
	if _, err := s.db.Exec(ctx, `INSERT INTO ceremonies (id, kind, data, expires_at) VALUES ($1, $2, $3, $4)`,
		id, c.Kind, data, time.Now().Add(ceremonyTTL)); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{Name: ceremonyCookie, Value: id, Path: "/api/", HttpOnly: true,
		Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode, MaxAge: int(ceremonyTTL.Seconds())})
	return nil
}

// takeCeremony loads and deletes the ceremony bound to this browser.
func (s *Server) takeCeremony(ctx context.Context, w http.ResponseWriter, r *http.Request, kind string) (*ceremony, error) {
	ck, err := r.Cookie(ceremonyCookie)
	if err != nil {
		return nil, errors.New("no ceremony")
	}
	http.SetCookie(w, &http.Cookie{Name: ceremonyCookie, Value: "", Path: "/api/", MaxAge: -1})
	var data []byte
	err = s.db.QueryRow(ctx, `DELETE FROM ceremonies WHERE id = $1 AND kind = $2 AND expires_at > now() RETURNING data`,
		ck.Value, kind).Scan(&data)
	if err != nil {
		return nil, errors.New("ceremony expired")
	}
	var c ceremony
	if err := json.Unmarshal(data, &c); err != nil {
		return nil, err
	}
	return &c, nil
}

// ── sessions ──────────────────────────────────────────────────

func hashToken(t string) []byte { h := sha256.Sum256([]byte(t)); return h[:] }

func (s *Server) startSession(ctx context.Context, w http.ResponseWriter, userID string) error {
	return s.startSessionFor(ctx, w, userID, s.cfg.SessionTTL)
}

func (s *Server) startSessionFor(ctx context.Context, w http.ResponseWriter, userID string, ttl time.Duration) error {
	tok := randomToken(32)
	exp := time.Now().Add(ttl)
	if _, err := s.db.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		hashToken(tok), userID, exp); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: tok, Path: "/", HttpOnly: true,
		Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, Expires: exp})
	return nil
}

func (s *Server) currentUser(r *http.Request) (*user, error) {
	// Service accounts (AI judges) send "Authorization: Bearer mib_…" instead of
	// a session cookie. A key that is unknown or revoked is an error, not a
	// silent fall back to the cookie, so a broken setup shows at once.
	if h := r.Header.Get("Authorization"); h != "" {
		key, ok := strings.CutPrefix(h, "Bearer ")
		if ok && strings.HasPrefix(key, oauthAccessPrefix) {
			return s.oauthUser(r, key)
		}
		if !ok || !strings.HasPrefix(key, apiKeyPrefix) {
			return nil, errBadKey
		}
		var keyID string
		row := s.db.QueryRow(r.Context(), `SELECT k.id::text, u.id::text, u.username, u.webauthn_id, u.bio, u.avatar_key, u.created_at, u.is_admin, u.kind, u.note
			FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND u.kind = 'service'`, hashToken(key))
		u := &user{}
		err := row.Scan(&keyID, &u.ID, &u.Username, &u.WAID, &u.Bio, &u.AvatarKey, &u.CreatedAt, &u.Admin, &u.Kind, &u.Note)
		if isNotFound(err) {
			return nil, errBadKey
		} else if err != nil {
			return nil, err
		}
		u.Admin = false // a key never opens editor pages
		_, _ = s.db.Exec(r.Context(), `UPDATE api_keys SET last_used_at = now() WHERE id = $1`, keyID)
		return u, nil
	}
	ck, err := r.Cookie(sessionCookie)
	if err != nil || ck.Value == "" {
		return nil, nil
	}
	row := s.db.QueryRow(r.Context(), `SELECT u.id::text, u.username, u.webauthn_id, u.bio, u.avatar_key, u.created_at, u.is_admin, u.kind, u.note
		FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`, hashToken(ck.Value))
	u, err := scanUser(row)
	if isNotFound(err) {
		return nil, nil
	}
	return u, err
}

// API keys: "mib_" and 32 random bytes; only their sha256 is stored.
const apiKeyPrefix = "mib_"

var errBadKey = errors.New("unknown or revoked API key")

func newAPIKey() string { return apiKeyPrefix + randomToken(32) }

type ctxKey struct{}

func userFrom(r *http.Request) *user { return r.Context().Value(ctxKey{}).(*user) }

func (s *Server) requireUser(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u, err := s.currentUser(r)
		if errors.Is(err, errBadKey) {
			writeErr(w, http.StatusUnauthorized, "bad_key", "This API key is unknown or revoked.")
			return
		} else if err != nil {
			s.internal(w, err)
			return
		}
		if u == nil {
			writeErr(w, http.StatusUnauthorized, "unauthenticated", "Sign in with your passkey to continue.")
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, u)))
	}
}

// requireAdmin lets only editors marked is_admin through (granted with `mib admin`).
func (s *Server) requireAdmin(h http.HandlerFunc) http.HandlerFunc {
	return s.requireUser(func(w http.ResponseWriter, r *http.Request) {
		if !userFrom(r).Admin {
			writeErr(w, http.StatusForbidden, "forbidden", "Only editors can open this page.")
			return
		}
		h(w, r)
	})
}

// loginLink signs in with a one-time link from `mib login-link` and opens
// Settings, where the listener adds a passkey for this domain.
func (s *Server) loginLink(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "link", limitLinks, time.Hour) {
		return
	}
	var userID string
	err := s.db.QueryRow(r.Context(), `UPDATE login_links l SET used_at = now() FROM users u
		WHERE l.token_hash = $1 AND l.used_at IS NULL AND l.expires_at > now() AND u.id = l.user_id AND u.kind = 'person'
		RETURNING l.user_id::text`, hashToken(r.PathValue("token"))).Scan(&userID)
	if isNotFound(err) {
		http.Redirect(w, r, "/signin?link=expired", http.StatusSeeOther)
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.startSession(r.Context(), w, userID); err != nil {
		s.internal(w, err)
		return
	}
	http.Redirect(w, r, "/settings?link=1", http.StatusSeeOther)
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if ck, err := r.Cookie(sessionCookie); err == nil {
		_, _ = s.db.Exec(r.Context(), `DELETE FROM sessions WHERE token_hash = $1`, hashToken(ck.Value))
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1})
	w.WriteHeader(http.StatusNoContent)
}

// ── registration ──────────────────────────────────────────────

func registrationOptions(exclude []webauthn.Credential) []webauthn.RegistrationOption {
	opts := []webauthn.RegistrationOption{
		webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{
			ResidentKey:      protocol.ResidentKeyRequirementRequired,
			UserVerification: protocol.VerificationPreferred,
		}),
		webauthn.WithConveyancePreference(protocol.PreferNoAttestation),
	}
	if len(exclude) > 0 {
		list := make([]protocol.CredentialDescriptor, 0, len(exclude))
		for _, c := range exclude {
			list = append(list, c.Descriptor())
		}
		opts = append(opts, webauthn.WithExclusions(list))
	}
	return opts
}

func (s *Server) registerBegin(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "register", limitRegister, time.Hour) {
		return
	}
	var body struct {
		Username string `json:"username"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid request.")
		return
	}
	name := strings.ToLower(strings.TrimSpace(body.Username))
	if msg := validateUsername(name); msg != "" {
		writeErr(w, http.StatusBadRequest, "invalid_username", msg)
		return
	}
	taken, err := s.usernameTaken(r.Context(), name)
	if err != nil {
		s.internal(w, err)
		return
	}
	if taken {
		writeErr(w, http.StatusConflict, "username_taken", "This username is already taken.")
		return
	}
	waID := make([]byte, 32)
	_, _ = rand.Read(waID)
	// A guest who registers keeps its account: history and votes stay, and the
	// votes start counting (registerFinish).
	var guestID string
	if cur, _ := s.currentUser(r); cur != nil && cur.Kind == "guest" {
		guestID, waID = cur.ID, cur.WAID
	}
	u := &user{Username: name, WAID: waID}
	creation, session, err := s.wa.BeginRegistration(u, registrationOptions(nil)...)
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.saveCeremony(r.Context(), w, ceremony{Kind: "register", Username: name, UserID: guestID, WebAuthnID: waID, Session: *session}); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, creation.Response)
}

func (s *Server) registerFinish(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "finish", limitFinish, time.Hour) {
		return
	}
	ctx := r.Context()
	c, err := s.takeCeremony(ctx, w, r, "register")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "ceremony", "Registration expired. Please try again.")
		return
	}
	u := &user{Username: c.Username, WAID: c.WebAuthnID}
	cred, err := s.wa.FinishRegistration(u, c.Session, r)
	if err != nil {
		s.log.Warn("registration failed", "err", err)
		writeErr(w, http.StatusBadRequest, "passkey", "The passkey could not be verified.")
		return
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer tx.Rollback(ctx)
	if c.UserID != "" {
		// The guest who began this must still be the one signed in here.
		if cur, _ := s.currentUser(r); cur == nil || cur.ID != c.UserID {
			writeErr(w, http.StatusBadRequest, "ceremony", "Registration expired. Please try again.")
			return
		}
		err = tx.QueryRow(ctx, `UPDATE users SET username = $1, kind = 'person', created_at = now() WHERE id = $2 AND kind = 'guest' RETURNING id::text`,
			c.Username, c.UserID).Scan(&u.ID)
		if isNotFound(err) {
			writeErr(w, http.StatusConflict, "registered", "This guest account is already registered.")
			return
		}
	} else {
		err = tx.QueryRow(ctx, `INSERT INTO users (username, webauthn_id) VALUES ($1, $2) RETURNING id::text`, c.Username, c.WebAuthnID).Scan(&u.ID)
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		writeErr(w, http.StatusConflict, "username_taken", "This username was just taken. Please choose another.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	if err := insertCredential(ctx, tx, u.ID, cred); err != nil {
		s.internal(w, err)
		return
	}
	if c.UserID != "" {
		// The guest's year-long session ends; a normal one starts below.
		if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1`, u.ID); err != nil {
			s.internal(w, err)
			return
		}
		// Its votes count from now on: rate every experiment it voted in.
		if _, err := tx.Exec(ctx, `INSERT INTO jobs (kind, payload)
			SELECT 'ratings', jsonb_build_object('experiment', x.experiment_id) FROM (SELECT DISTINCT experiment_id FROM battles
				WHERE user_id = $1 AND voted_at IS NOT NULL) x
			WHERE NOT EXISTS (SELECT 1 FROM jobs j WHERE j.kind = 'ratings' AND j.status = 'queued' AND j.payload->>'experiment' = x.experiment_id)`, u.ID); err != nil {
			s.internal(w, err)
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		s.internal(w, err)
		return
	}
	if err := s.startSession(ctx, w, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"username": u.Username})
}

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func insertCredential(ctx context.Context, db execer, userID string, cred *webauthn.Credential) error {
	data, err := json.Marshal(cred)
	if err != nil {
		return err
	}
	name := "Passkey"
	if cred.Flags.BackupEligible {
		name = "Synced passkey"
	} else {
		name = "Device-bound passkey"
	}
	_, err = db.Exec(ctx, `INSERT INTO credentials (id, user_id, data, name) VALUES ($1, $2, $3, $4)`, cred.ID, userID, data, name)
	return err
}

// ── login (discoverable: no username needed) ──────────────────

func (s *Server) loginBegin(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "login", limitLogin, time.Hour) {
		return
	}
	assertion, session, err := s.wa.BeginDiscoverableLogin(webauthn.WithUserVerification(protocol.VerificationPreferred))
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.saveCeremony(r.Context(), w, ceremony{Kind: "login", Session: *session}); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, assertion.Response)
}

func (s *Server) loginFinish(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "finish", limitFinish, time.Hour) {
		return
	}
	ctx := r.Context()
	c, err := s.takeCeremony(ctx, w, r, "login")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "ceremony", "Sign-in expired. Please try again.")
		return
	}
	handler := func(rawID, userHandle []byte) (webauthn.User, error) {
		u, err := scanUser(s.db.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE webauthn_id = $1`, userHandle))
		if err != nil {
			return nil, err
		}
		return u, s.loadCredentials(ctx, u)
	}
	wu, cred, err := s.wa.FinishPasskeyLogin(handler, c.Session, r)
	if err != nil {
		s.log.Warn("login failed", "err", err)
		writeErr(w, http.StatusUnauthorized, "passkey", "This passkey is not registered here, or it could not be verified.")
		return
	}
	// A signature counter that did not increase suggests a cloned authenticator.
	// Synced passkeys always report 0, so this only affects counting devices.
	if cred.Authenticator.CloneWarning {
		s.log.Warn("passkey counter regression", "credential", base64.RawURLEncoding.EncodeToString(cred.ID))
		writeErr(w, http.StatusUnauthorized, "passkey", "This passkey could not be verified.")
		return
	}
	u := wu.(*user)
	data, _ := json.Marshal(cred)
	if _, err := s.db.Exec(ctx, `UPDATE credentials SET data = $1, last_used_at = now() WHERE id = $2`, data, cred.ID); err != nil {
		s.internal(w, err)
		return
	}
	if err := s.startSession(ctx, w, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"username": u.Username})
}

// ── extra passkeys for a signed-in user ───────────────────────

func (s *Server) addPasskeyBegin(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	if forbidGuest(w, u) {
		return
	}
	if err := s.loadCredentials(r.Context(), u); err != nil {
		s.internal(w, err)
		return
	}
	creation, session, err := s.wa.BeginRegistration(u, registrationOptions(u.creds)...)
	if err != nil {
		s.internal(w, err)
		return
	}
	if err := s.saveCeremony(r.Context(), w, ceremony{Kind: "add-passkey", UserID: u.ID, Session: *session}); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, creation.Response)
}

func (s *Server) addPasskeyFinish(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(r)
	c, err := s.takeCeremony(ctx, w, r, "add-passkey")
	if err != nil || c.UserID != u.ID {
		writeErr(w, http.StatusBadRequest, "ceremony", "Request expired. Please try again.")
		return
	}
	cred, err := s.wa.FinishRegistration(u, c.Session, r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "passkey", "The passkey could not be verified.")
		return
	}
	if err := insertCredential(ctx, s.db, u.ID, cred); err != nil {
		s.internal(w, err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}
