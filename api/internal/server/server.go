// Package server implements the MIB HTTP API: catalogue, listening battles,
// passkey accounts and media. Ratings are computed off the request path by the
// job loop in package ratings, started from New when Config.Jobs is set.
package server

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/music-intelligence/music-intelligence-benchmark/api/internal/ratings"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Config struct {
	Listen        string
	DatabaseURL   string
	MediaDir      string
	GenerationDir string   // generation/<experiment>/manifest.yaml from mib; may be absent
	RPID          string   // WebAuthn relying party ID, e.g. "localhost" or "mib.example.org"
	RPName        string   // shown by the authenticator
	Origins       []string // allowed browser origins, e.g. "http://localhost:5173"
	CookieSecure  bool
	// OAuth apps for signing in with GitHub, Google and Spotify, by provider id;
	// a provider without keys shows no button.
	Social map[string]ProviderKeys
	SessionTTL    time.Duration
	// Jobs runs the background job queue (rating votes) in this process.
	Jobs bool
}

type Server struct {
	cfg Config
	db  *pgxpool.Pool
	wa  *webauthn.WebAuthn
	log *slog.Logger
	bg  sync.WaitGroup // background jobs, waited for on Close
	// routes: the API's handlers without middleware, for MCP tools to call as the judge.
	routes http.Handler
}

func New(ctx context.Context, cfg Config, log *slog.Logger) (*Server, error) {
	db, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	if err := db.Ping(ctx); err != nil {
		return nil, err
	}
	wa, err := webauthn.New(&webauthn.Config{RPID: cfg.RPID, RPDisplayName: cfg.RPName, RPOrigins: cfg.Origins})
	if err != nil {
		return nil, err
	}
	s := &Server{cfg: cfg, db: db, wa: wa, log: log}
	if cfg.Jobs {
		// Votes queue a ratings job; leaderboards are recomputed here, off the request path.
		s.bg.Add(1)
		go func() {
			defer s.bg.Done()
			ratings.Work(ctx, db, log.With("part", "jobs"), 5*time.Second)
		}()
	}
	return s, nil
}

// Close waits for a running job to finish (ctx must be cancelled first), then closes the database.
func (s *Server) Close() {
	s.bg.Wait()
	s.db.Close()
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", s.health)

	// Catalogue (declarations synced from benchmark/*.yaml).
	mux.HandleFunc("GET /api/families", s.listFamilies)
	mux.HandleFunc("GET /api/families/{slug}", s.getFamily)
	mux.HandleFunc("GET /api/families/{slug}/leaderboard", s.getFamilyLeaderboard)
	mux.HandleFunc("GET /api/leaderboards", s.listLeaderboards)
	mux.HandleFunc("GET /api/data", s.openData)
	mux.HandleFunc("GET /api/data/systems.csv", s.openDataSystemsCSV)
	mux.HandleFunc("GET /api/data/weeks.csv", s.openDataWeeksCSV)
	mux.HandleFunc("GET /api/briefs", s.listBriefs)
	mux.HandleFunc("GET /api/briefs/{id}", s.getBrief)
	mux.HandleFunc("GET /api/systems", s.listSystems)
	mux.HandleFunc("GET /api/systems/{provider}/{name}", s.getSystem)
	mux.HandleFunc("GET /api/vendors", s.listVendors)
	mux.HandleFunc("GET /api/vendors/{id}", s.getVendor)
	mux.HandleFunc("GET /api/models/{vendor}/{name}", s.getModel)
	mux.HandleFunc("GET /api/catalog", s.catalog)
	mux.HandleFunc("GET /api/capabilities", s.capabilities)
	mux.HandleFunc("GET /api/speed", s.speed)
	mux.HandleFunc("PUT /api/models/{vendor}/{name}/interest", s.requireUser(s.setInterest))
	mux.HandleFunc("GET /api/experiments", s.listExperiments)
	mux.HandleFunc("GET /api/experiments/{id}", s.getExperiment)
	mux.HandleFunc("GET /api/experiments/{id}/leaderboard", s.getLeaderboard)

	// Listening battles.
	mux.HandleFunc("POST /api/battles", s.requireUser(s.nextBattle))
	mux.HandleFunc("POST /api/battles/options", s.requireUser(s.battleOptions))
	mux.HandleFunc("GET /api/battles/{id}", s.getBattle)
	mux.HandleFunc("POST /api/battles/{id}/vote", s.requireUser(s.vote))
	mux.HandleFunc("POST /api/battles/{id}/skip", s.requireUser(s.skipBattle))
	mux.HandleFunc("POST /api/battles/{id}/put-back", s.requireUser(s.putBackBattle))

	// Passkey accounts.
	mux.HandleFunc("GET /api/usernames/{name}", s.usernameAvailable)
	mux.HandleFunc("POST /api/auth/register/begin", s.registerBegin)
	mux.HandleFunc("POST /api/auth/register/finish", s.registerFinish)
	mux.HandleFunc("POST /api/auth/login/begin", s.loginBegin)
	mux.HandleFunc("POST /api/auth/login/finish", s.loginFinish)
	mux.HandleFunc("POST /api/auth/logout", s.logout)
	mux.HandleFunc("GET /api/auth/link/{token}", s.loginLink)
	mux.HandleFunc("GET /api/auth/providers", s.socialProviders)
	mux.HandleFunc("GET /api/auth/pending", s.socialPending)
	mux.HandleFunc("POST /api/auth/pending", s.socialFinish)
	mux.HandleFunc("GET /api/auth/social/{provider}/start", s.socialStart)
	mux.HandleFunc("GET /api/auth/social/{provider}/callback", s.socialCallback)
	mux.HandleFunc("GET /api/me/identities", s.requireUser(s.myIdentities))
	mux.HandleFunc("DELETE /api/me/identities/{provider}", s.requireUser(s.unlinkIdentity))

	mux.HandleFunc("GET /api/me", s.requireUser(s.me))
	mux.HandleFunc("PATCH /api/me", s.requireUser(s.updateMe))
	mux.HandleFunc("PUT /api/me/avatar", s.requireUser(s.putAvatar))
	mux.HandleFunc("DELETE /api/me/avatar", s.requireUser(s.deleteAvatar))
	mux.HandleFunc("GET /api/me/passkeys", s.requireUser(s.listPasskeys))
	mux.HandleFunc("POST /api/me/passkeys/begin", s.requireUser(s.addPasskeyBegin))
	mux.HandleFunc("POST /api/me/passkeys/finish", s.requireUser(s.addPasskeyFinish))
	mux.HandleFunc("DELETE /api/me/passkeys/{id}", s.requireUser(s.deletePasskey))
	mux.HandleFunc("GET /api/users/{username}", s.getUser)
	mux.HandleFunc("GET /api/users/{username}/taste", s.userTaste)
	mux.HandleFunc("GET /api/users/{username}/battles", s.userBattles)
	mux.HandleFunc("GET /api/judges", s.judges)

	// Guests: battles without an account (votes kept, never rated).
	mux.HandleFunc("POST /api/guest", s.startGuest)
	mux.HandleFunc("GET /api/rules", s.rules)
	mux.HandleFunc("GET /api/github", s.github)
	mux.HandleFunc("POST /api/me/rules", s.requireUser(s.acceptRules))
	mux.HandleFunc("DELETE /api/me", s.requireUser(s.removeMe))
	mux.HandleFunc("GET /api/me/battles", s.requireUser(s.myBattles))
	mux.HandleFunc("GET /api/me/taste", s.requireUser(s.myTaste))
	mux.HandleFunc("GET /api/me/profile", s.requireUser(s.myProfile))
	mux.HandleFunc("GET /api/me/xp", s.requireUser(s.myXP))
	mux.HandleFunc("PUT /api/me/profile", s.requireUser(s.saveProfile))

	mux.HandleFunc("GET /api/media/{key...}", s.media)

	mux.HandleFunc("GET /api/admin/battles", s.requireAdmin(s.adminBattles))
	mux.HandleFunc("GET /api/admin/take", s.requireAdmin(s.adminTake))
	mux.HandleFunc("GET /api/admin/takes", s.requireAdmin(s.adminTakes))
	mux.HandleFunc("GET /api/admin/planner", s.requireAdmin(s.adminPlanner))
	mux.HandleFunc("GET /api/admin/battles/{id}", s.requireAdmin(s.adminBattle))
	mux.HandleFunc("GET /api/admin/users", s.requireAdmin(s.adminUsers))
	mux.HandleFunc("POST /api/admin/users", s.requireAdmin(s.adminCreateService))
	mux.HandleFunc("POST /api/admin/users/{id}/keys", s.requireAdmin(s.adminCreateKey))
	mux.HandleFunc("DELETE /api/admin/keys/{id}", s.requireAdmin(s.adminRevokeKey))

	// AI judges through MCP (mcp.go); the key comes in the header or the path.
	mux.HandleFunc("/api/mcp", s.mcp)
	mux.HandleFunc("/api/mcp/{key}", s.mcp)
	// OAuth for MCP clients (oauth.go); /.well-known/… is served by the web app from here.
	mux.HandleFunc("GET /api/well-known/oauth-protected-resource", s.protectedResource)
	mux.HandleFunc("GET /api/well-known/oauth-protected-resource/api/mcp", s.protectedResource)
	mux.HandleFunc("GET /api/well-known/oauth-authorization-server", s.authorizationServer)
	mux.HandleFunc("POST /api/oauth/register", s.oauthRegister)
	mux.HandleFunc("POST /api/oauth/token", s.oauthToken)
	mux.HandleFunc("GET /api/oauth/authorize", s.requireUser(s.oauthAuthorizeInfo))
	mux.HandleFunc("POST /api/oauth/authorize", s.requireUser(s.oauthAuthorizeDecide))
	mux.HandleFunc("GET /api/me/connections", s.requireUser(s.myConnections))
	mux.HandleFunc("DELETE /api/me/connections/{id}", s.requireUser(s.revokeConnection))

	s.routes = mux

	return s.logRequests(s.securityHeaders(s.checkOrigin(mux)))
}

// securityHeaders: the API only ever answers with JSON or media, never a page,
// so nothing from it may run scripts, be framed or be sniffed into another type.
// HSTS only when cookies are Secure, that is behind HTTPS.
func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		// Audio and pictures are open data: other sites may embed them.
		if !strings.HasPrefix(r.URL.Path, "/api/media/") {
			h.Set("Cross-Origin-Resource-Policy", "same-site")
		}
		if s.cfg.CookieSecure {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

// ── middleware ────────────────────────────────────────────────

// checkOrigin rejects state-changing requests from foreign origins (CSRF guard,
// on top of SameSite=Lax session cookies).
func (s *Server) checkOrigin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			// MCP never uses the session cookie (only a key), so there is nothing to forge.
			if o := r.Header.Get("Origin"); o != "" && !slices.Contains(s.cfg.Origins, o) && !cookieless(r.URL.Path) {
				writeErr(w, http.StatusForbidden, "bad_origin", "Request origin is not allowed.")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) { w.status = code; w.ResponseWriter.WriteHeader(code) }

func (s *Server) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(sw, r)
		if !strings.HasPrefix(r.URL.Path, "/api/media/") || sw.status >= 400 {
			path := r.URL.Path
			if isMCP(path) {
				path = "/api/mcp" // the path may hold a judge's key
			}
			s.log.Info("http", "method", r.Method, "path", path, "status", sw.status, "ms", time.Since(start).Milliseconds())
		}
	})
}

// ── helpers ───────────────────────────────────────────────────

func isMCP(path string) bool { return path == "/api/mcp" || strings.HasPrefix(path, "/api/mcp/") }

// cookieless: endpoints that never read the session cookie, so a foreign origin cannot forge anything.
func cookieless(path string) bool {
	return isMCP(path) || path == "/api/oauth/token" || path == "/api/oauth/register"
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]string{"error": msg, "code": code})
}

func (s *Server) internal(w http.ResponseWriter, err error) {
	s.log.Error("internal error", "err", err)
	writeErr(w, http.StatusInternalServerError, "internal", "Something went wrong.")
}

func readJSON(r *http.Request, v any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 64<<10))
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

func isNotFound(err error) bool { return errors.Is(err, pgx.ErrNoRows) }

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.db.Ping(r.Context()); err != nil {
		writeErr(w, http.StatusServiceUnavailable, "db", "Database unavailable.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func mediaURL(key string) string { return "/api/media/" + key }
