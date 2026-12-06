package server

// Sign-in with GitHub, Google and Spotify, next to passkeys (migration 0020).
//
//   GET  /api/auth/providers               the providers this server has keys for
//   GET  /api/auth/social/{provider}/start         ?next=/path[&link=1]: off to the provider
//   GET  /api/auth/social/{provider}/callback      back from it: sign in, or link, or ask for a username
//   GET  /api/auth/pending                  a new judge's provider account, waiting for a username
//   POST /api/auth/pending {username}       create the account (a guest keeps its votes)
//   GET  /api/me/identities                 linked accounts, for Settings
//   DELETE /api/me/identities/{provider}    unlink (never the last way to sign in)
//
// Authorization code flow with PKCE and a state bound to this browser by a
// cookie. Only the provider's stable account id signs in; its account name is
// kept to show the judge which account is linked. No email is asked for:
// GitHub and Spotify get no scope at all, Google only "openid profile".

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// ProviderKeys: one OAuth app registered at a provider.
type ProviderKeys struct {
	ClientID     string
	ClientSecret string
}

type provider struct {
	ID, Name           string
	AuthURL, TokenURL  string
	Scope              string
	BasicAuth          bool // client credentials in an Authorization header (Spotify), else in the form
	Profile            func(ctx context.Context, c *http.Client, token string) (subject, label string, err error)
	ExtraAuthorizeArgs map[string]string
}

var providers = map[string]provider{
	"github": {
		ID: "github", Name: "GitHub",
		AuthURL: "https://github.com/login/oauth/authorize", TokenURL: "https://github.com/login/oauth/access_token",
		ExtraAuthorizeArgs: map[string]string{"allow_signup": "true"},
		Profile: func(ctx context.Context, c *http.Client, token string) (string, string, error) {
			var p struct {
				ID    int64  `json:"id"`
				Login string `json:"login"`
			}
			if err := getJSON(ctx, c, "https://api.github.com/user", token, &p); err != nil || p.ID == 0 {
				return "", "", errors.Join(err, errors.New("github: no account id"))
			}
			return fmt.Sprint(p.ID), p.Login, nil
		},
	},
	"google": {
		ID: "google", Name: "Google",
		AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token",
		Scope:              "openid profile",
		ExtraAuthorizeArgs: map[string]string{"prompt": "select_account"},
		Profile: func(ctx context.Context, c *http.Client, token string) (string, string, error) {
			var p struct {
				Sub  string `json:"sub"`
				Name string `json:"name"`
			}
			if err := getJSON(ctx, c, "https://openidconnect.googleapis.com/v1/userinfo", token, &p); err != nil || p.Sub == "" {
				return "", "", errors.Join(err, errors.New("google: no account id"))
			}
			return p.Sub, p.Name, nil
		},
	},
	"spotify": {
		ID: "spotify", Name: "Spotify",
		AuthURL: "https://accounts.spotify.com/authorize", TokenURL: "https://accounts.spotify.com/api/token",
		BasicAuth: true,
		Profile: func(ctx context.Context, c *http.Client, token string) (string, string, error) {
			var p struct {
				ID          string `json:"id"`
				DisplayName string `json:"display_name"`
			}
			if err := getJSON(ctx, c, "https://api.spotify.com/v1/me", token, &p); err != nil || p.ID == "" {
				return "", "", errors.Join(err, errors.New("spotify: no account id"))
			}
			label := p.DisplayName
			if label == "" {
				label = p.ID
			}
			return p.ID, label, nil
		},
	},
}

// providerOrder: how the buttons are listed.
var providerOrder = []string{"google", "github", "spotify"}

const (
	socialCookie  = "mib_social" // binds a provider round trip to this browser
	signupCookie  = "mib_signup" // a new judge's provider account, waiting for a username
	socialTTL     = 10 * time.Minute
	signupTTL     = 15 * time.Minute
	limitSocial   = 60 // provider round trips per hour per address
	maxProfileLen = 1 << 20
)

var socialClient = &http.Client{Timeout: 15 * time.Second}

func (s *Server) socialProvider(id string) (provider, ProviderKeys, bool) {
	p, ok := providers[id]
	k := s.cfg.Social[id]
	return p, k, ok && k.ClientID != "" && k.ClientSecret != ""
}

func (s *Server) callbackURL(id string) string {
	return s.publicURL() + "/api/auth/social/" + id + "/callback"
}

// localPath: a path on this site to go back to, never another site
// ("//host" and "/\host" are other sites to a browser).
func localPath(next string) string {
	if next == "" || next[0] != '/' || strings.HasPrefix(next, "//") || strings.HasPrefix(next, "/\\") || strings.ContainsAny(next, "\r\n") {
		return "/"
	}
	// Never back to the sign-in or join page once signed in.
	path := strings.TrimSuffix(strings.SplitN(strings.SplitN(next, "?", 2)[0], "#", 2)[0], "/")
	if path == "/signin" || path == "/signup" {
		return "/"
	}
	return next
}

// GET /api/auth/providers
func (s *Server) socialProviders(w http.ResponseWriter, r *http.Request) {
	type item struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	out := []item{}
	for _, id := range providerOrder {
		if p, _, ok := s.socialProvider(id); ok {
			out = append(out, item{p.ID, p.Name})
		}
	}
	writeJSON(w, http.StatusOK, out)
}

type socialState struct {
	Provider string `json:"provider"`
	State    string `json:"state"`
	Verifier string `json:"verifier"`
	Next     string `json:"next"`
	LinkUser string `json:"linkUser,omitempty"` // linking to this signed-in judge, not signing in
}

func (s *Server) setCookie(w http.ResponseWriter, name, value string, ttl time.Duration) {
	// Lax, not Strict: the provider sends the browser back here with a top-level
	// navigation from its own site, and the cookie must come along.
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: "/api/auth/", HttpOnly: true,
		Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: int(ttl.Seconds())})
}

func clearCookie(w http.ResponseWriter, name string) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: "/api/auth/", MaxAge: -1})
}

// saveState keeps data under a random id (in ceremonies) and returns the id.
func (s *Server) saveState(ctx context.Context, kind string, data any, ttl time.Duration) (string, error) {
	id := randomToken(24)
	raw, err := json.Marshal(data)
	if err != nil {
		return "", err
	}
	_, _ = s.db.Exec(ctx, `DELETE FROM ceremonies WHERE expires_at < now()`)
	_, err = s.db.Exec(ctx, `INSERT INTO ceremonies (id, kind, data, expires_at) VALUES ($1, $2, $3, $4)`, id, kind, raw, time.Now().Add(ttl))
	return id, err
}

// loadState reads it back; take also deletes it, so it works once.
func (s *Server) loadState(ctx context.Context, id, kind string, take bool, into any) error {
	q := `SELECT data FROM ceremonies WHERE id = $1 AND kind = $2 AND expires_at > now()`
	if take {
		q = `DELETE FROM ceremonies WHERE id = $1 AND kind = $2 AND expires_at > now() RETURNING data`
	}
	var raw []byte
	if err := s.db.QueryRow(ctx, q, id, kind).Scan(&raw); err != nil {
		return err
	}
	return json.Unmarshal(raw, into)
}

// GET /api/auth/social/{provider}/start?next=…[&link=1]
func (s *Server) socialStart(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, "social", limitSocial, time.Hour) {
		return
	}
	p, keys, ok := s.socialProvider(r.PathValue("provider"))
	if !ok {
		http.Redirect(w, r, "/signin?error=provider", http.StatusSeeOther)
		return
	}
	st := socialState{Provider: p.ID, State: randomToken(24), Verifier: randomToken(48), Next: localPath(r.URL.Query().Get("next"))}
	if r.URL.Query().Get("link") == "1" {
		u, err := s.currentUser(r)
		if err != nil || u == nil || u.Kind != "person" {
			http.Redirect(w, r, "/signin?next=/settings", http.StatusSeeOther)
			return
		}
		st.LinkUser = u.ID
		st.Next = "/settings"
	}
	id, err := s.saveState(r.Context(), "social", st, socialTTL)
	if err != nil {
		s.internal(w, err)
		return
	}
	s.setCookie(w, socialCookie, id, socialTTL)
	sum := sha256.Sum256([]byte(st.Verifier))
	q := url.Values{
		"client_id": {keys.ClientID}, "redirect_uri": {s.callbackURL(p.ID)}, "response_type": {"code"},
		"state": {st.State}, "code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"},
	}
	if p.Scope != "" {
		q.Set("scope", p.Scope)
	}
	for k, v := range p.ExtraAuthorizeArgs {
		q.Set(k, v)
	}
	http.Redirect(w, r, p.AuthURL+"?"+q.Encode(), http.StatusSeeOther)
}

// exchange trades the code for an access token at the provider.
func exchange(ctx context.Context, p provider, keys ProviderKeys, code, verifier, redirect string) (string, error) {
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {redirect}, "code_verifier": {verifier}}
	if !p.BasicAuth {
		form.Set("client_id", keys.ClientID)
		form.Set("client_secret", keys.ClientSecret)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.TokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	if p.BasicAuth {
		req.SetBasicAuth(keys.ClientID, keys.ClientSecret) // as Spotify documents it: base64(id:secret)
	}
	res, err := socialClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var t struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxProfileLen)).Decode(&t); err != nil {
		return "", fmt.Errorf("%s token: status %d: %w", p.ID, res.StatusCode, err)
	}
	if t.AccessToken == "" {
		return "", fmt.Errorf("%s token: status %d: %s", p.ID, res.StatusCode, t.Error)
	}
	return t.AccessToken, nil
}

func getJSON(ctx context.Context, c *http.Client, u, token string, into any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	res, err := c.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: status %d", u, res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, maxProfileLen)).Decode(into)
}

type pendingSignup struct {
	Provider string `json:"provider"`
	Subject  string `json:"subject"`
	Label    string `json:"label"`
	Guest    string `json:"guest,omitempty"` // the guest who began, who keeps its votes
	Next     string `json:"next"`
}

// GET /api/auth/social/{provider}/callback?code&state
func (s *Server) socialCallback(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	fail := func(reason string) { http.Redirect(w, r, "/signin?error="+reason, http.StatusSeeOther) }
	if !s.allow(w, r, "social", limitSocial, time.Hour) {
		return
	}
	p, keys, ok := s.socialProvider(r.PathValue("provider"))
	if !ok {
		fail("provider")
		return
	}
	ck, err := r.Cookie(socialCookie)
	clearCookie(w, socialCookie)
	var st socialState
	if err != nil || s.loadState(ctx, ck.Value, "social", true, &st) != nil || st.Provider != p.ID || r.URL.Query().Get("state") != st.State {
		fail("expired")
		return
	}
	if e := r.URL.Query().Get("error"); e != "" {
		if st.LinkUser != "" {
			http.Redirect(w, r, "/settings?social=cancelled", http.StatusSeeOther)
		} else {
			fail("cancelled")
		}
		return
	}
	token, err := exchange(ctx, p, keys, r.URL.Query().Get("code"), st.Verifier, s.callbackURL(p.ID))
	if err != nil {
		s.log.Warn("social sign-in: token", "provider", p.ID, "err", err)
		fail("provider")
		return
	}
	subject, label, err := p.Profile(ctx, socialClient, token)
	if err != nil {
		s.log.Warn("social sign-in: profile", "provider", p.ID, "err", err)
		fail("provider")
		return
	}
	label = truncate(label, 100)

	var owner, ownerKind string
	err = s.db.QueryRow(ctx, `SELECT i.user_id::text, u.kind FROM identities i JOIN users u ON u.id = i.user_id
		WHERE i.provider = $1 AND i.subject = $2`, p.ID, subject).Scan(&owner, &ownerKind)
	if err != nil && !isNotFound(err) {
		s.internal(w, err)
		return
	}

	// Linking to the signed-in judge (from Settings).
	if st.LinkUser != "" {
		cur, _ := s.currentUser(r)
		switch {
		case cur == nil || cur.ID != st.LinkUser:
			http.Redirect(w, r, "/signin?next=/settings", http.StatusSeeOther)
		case owner == cur.ID:
			http.Redirect(w, r, "/settings?social=linked", http.StatusSeeOther)
		case owner != "":
			http.Redirect(w, r, "/settings?social=taken", http.StatusSeeOther)
		default:
			_, err := s.db.Exec(ctx, `INSERT INTO identities (provider, subject, user_id, label) VALUES ($1, $2, $3, $4)`, p.ID, subject, cur.ID, label)
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				http.Redirect(w, r, "/settings?social=one", http.StatusSeeOther)
				return
			} else if err != nil {
				s.internal(w, err)
				return
			}
			http.Redirect(w, r, "/settings?social=linked", http.StatusSeeOther)
		}
		return
	}

	// A known account: sign in.
	if owner != "" {
		if ownerKind != "person" {
			fail("provider")
			return
		}
		_, _ = s.db.Exec(ctx, `UPDATE identities SET last_used_at = now(), label = $3 WHERE provider = $1 AND subject = $2`, p.ID, subject, label)
		if err := s.startSession(ctx, w, owner); err != nil {
			s.internal(w, err)
			return
		}
		http.Redirect(w, r, st.Next, http.StatusSeeOther)
		return
	}

	// A new judge: choose a username first (a guest keeps its account and votes).
	pend := pendingSignup{Provider: p.ID, Subject: subject, Label: label, Next: st.Next}
	if cur, _ := s.currentUser(r); cur != nil && cur.Kind == "guest" {
		pend.Guest = cur.ID
	}
	id, err := s.saveState(ctx, "social-signup", pend, signupTTL)
	if err != nil {
		s.internal(w, err)
		return
	}
	s.setCookie(w, signupCookie, id, signupTTL)
	http.Redirect(w, r, "/signup?with="+p.ID+"&next="+url.QueryEscape(st.Next), http.StatusSeeOther)
}

func truncate(s string, n int) string {
	if r := []rune(strings.TrimSpace(s)); len(r) > n {
		return string(r[:n])
	}
	return strings.TrimSpace(s)
}

var notUsername = regexp.MustCompile(`[^a-z0-9_-]+`)

// suggestUsername: the provider account's name as a valid, free username, if there is one.
func (s *Server) suggestUsername(ctx context.Context, label string) string {
	base := strings.Trim(notUsername.ReplaceAllString(strings.ToLower(strings.ReplaceAll(label, " ", "-")), ""), "-_")
	if len(base) > 20 {
		base = base[:20]
	}
	for i := range 5 {
		name := base
		if i > 0 {
			name = fmt.Sprintf("%s%d", base, i+1)
		}
		if validateUsername(name) != "" {
			return ""
		}
		if taken, err := s.usernameTaken(ctx, name); err == nil && !taken {
			return name
		}
	}
	return ""
}

func (s *Server) pending(r *http.Request) (*pendingSignup, string) {
	ck, err := r.Cookie(signupCookie)
	if err != nil {
		return nil, ""
	}
	var p pendingSignup
	if s.loadState(r.Context(), ck.Value, "social-signup", false, &p) != nil {
		return nil, ""
	}
	return &p, ck.Value
}

// GET /api/auth/pending
func (s *Server) socialPending(w http.ResponseWriter, r *http.Request) {
	p, _ := s.pending(r)
	if p == nil {
		writeErr(w, http.StatusNotFound, "no_pending", "That sign-in has expired. Please start again.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"provider": p.Provider, "providerName": providers[p.Provider].Name, "account": p.Label,
		"suggested": s.suggestUsername(r.Context(), p.Label), "next": p.Next,
	})
}

// POST /api/auth/pending {username}: the new judge's account, signed in.
func (s *Server) socialFinish(w http.ResponseWriter, r *http.Request) {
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
	ctx := r.Context()
	p, stateID := s.pending(r)
	if p == nil {
		writeErr(w, http.StatusBadRequest, "no_pending", "That sign-in has expired. Please start again.")
		return
	}
	name := strings.ToLower(strings.TrimSpace(body.Username))
	if msg := validateUsername(name); msg != "" {
		writeErr(w, http.StatusBadRequest, "invalid_username", msg)
		return
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer tx.Rollback(ctx)
	var userID string
	if p.Guest != "" {
		// The guest who began this must still be the one here.
		if cur, _ := s.currentUser(r); cur == nil || cur.ID != p.Guest {
			writeErr(w, http.StatusBadRequest, "no_pending", "That sign-in has expired. Please start again.")
			return
		}
		err = tx.QueryRow(ctx, `UPDATE users SET username = $1, kind = 'person', created_at = now() WHERE id = $2 AND kind = 'guest' RETURNING id::text`,
			name, p.Guest).Scan(&userID)
	} else {
		waID := make([]byte, 32)
		_, _ = rand.Read(waID)
		err = tx.QueryRow(ctx, `INSERT INTO users (username, webauthn_id) VALUES ($1, $2) RETURNING id::text`, name, waID).Scan(&userID)
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		writeErr(w, http.StatusConflict, "username_taken", "This username is already taken. Please choose another.")
		return
	} else if isNotFound(err) {
		writeErr(w, http.StatusConflict, "registered", "This guest account is already registered.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	if _, err := tx.Exec(ctx, `INSERT INTO identities (provider, subject, user_id, label, last_used_at) VALUES ($1, $2, $3, $4, now())`,
		p.Provider, p.Subject, userID, p.Label); errors.As(err, &pgErr) && pgErr.Code == "23505" {
		writeErr(w, http.StatusConflict, "identity_taken", "This account is already linked to another judge. Sign in instead.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	if p.Guest != "" {
		// As in registerFinish: the guest session ends, its votes start counting.
		if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1`, userID); err != nil {
			s.internal(w, err)
			return
		}
		if _, err := tx.Exec(ctx, `INSERT INTO jobs (kind, payload)
			SELECT 'ratings', jsonb_build_object('experiment', x.experiment_id) FROM (SELECT DISTINCT experiment_id FROM battles
				WHERE user_id = $1 AND voted_at IS NOT NULL) x
			WHERE NOT EXISTS (SELECT 1 FROM jobs j WHERE j.kind = 'ratings' AND j.status = 'queued' AND j.payload->>'experiment' = x.experiment_id)`, userID); err != nil {
			s.internal(w, err)
			return
		}
	}
	if _, err := tx.Exec(ctx, `DELETE FROM ceremonies WHERE id = $1`, stateID); err != nil {
		s.internal(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.internal(w, err)
		return
	}
	clearCookie(w, signupCookie)
	if err := s.startSession(ctx, w, userID); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"username": name, "next": localPath(p.Next)})
}

type identity struct {
	Provider   string     `json:"provider"`
	Name       string     `json:"name"`
	Account    string     `json:"account"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
}

// GET /api/me/identities
func (s *Server) myIdentities(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `SELECT provider, label, created_at, last_used_at FROM identities WHERE user_id = $1 ORDER BY created_at`, userFrom(r).ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []identity{}
	for rows.Next() {
		var i identity
		if err := rows.Scan(&i.Provider, &i.Account, &i.CreatedAt, &i.LastUsedAt); err != nil {
			s.internal(w, err)
			return
		}
		i.Name = providers[i.Provider].Name
		out = append(out, i)
	}
	writeJSON(w, http.StatusOK, out)
}

// DELETE /api/me/identities/{provider}: never the last way to sign in.
func (s *Server) unlinkIdentity(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	tag, err := s.db.Exec(r.Context(), `DELETE FROM identities WHERE user_id = $1 AND provider = $2
		AND (SELECT count(*) FROM credentials WHERE user_id = $1) + (SELECT count(*) FROM identities WHERE user_id = $1) > 1`,
		u.ID, r.PathValue("provider"))
	if err != nil {
		s.internal(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, http.StatusConflict, "last_sign_in", "Add a passkey or link another account first: this is your only way to sign in.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
