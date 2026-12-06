package server

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxBio    = 500
	maxAvatar = 1 << 20 // 1 MB; the web app resizes images before upload
)

type publicUser struct {
	Username  string    `json:"username"`
	Bio       string    `json:"bio"`
	AvatarURL *string   `json:"avatarUrl"`
	CreatedAt time.Time `json:"createdAt"`
	Votes     int       `json:"votes"`
	// Seconds spent listening in battles they voted on (both songs, as the player measured).
	ListenedS float64 `json:"listenedS"`
	Kind      string  `json:"kind"` // person, service (an AI judge) or guest (votes never rated)
	Note      string  `json:"note,omitempty"`
	XP        xpInfo  `json:"xp"`
	// Web and social links, shown on the profile.
	Links []string `json:"links"`
	// Favourite models on the profile: full, aggregate (totals by kind of weights) or hidden.
	TasteVisibility string              `json:"tasteVisibility"`
	Achievements    []earnedAchievement `json:"achievements"`
	// The judge-profile answers, in words, only when the judge chose to show them.
	About []aboutAnswer `json:"about,omitempty"`
	// Only on /me: whether the signed-in user may open the admin pages.
	Admin bool `json:"admin,omitempty"`
	// Only on /me: a registered judge who has not yet answered or dismissed the judge questionnaire.
	Onboarding bool `json:"onboarding,omitempty"`
	// Only on /me: whether this judge has agreed to the current community rules.
	RulesAccepted bool `json:"rulesAccepted"`
	// Only on /me: the newest rules version agreed to (0 for none), so a changed version can say what is new.
	RulesAgreed int `json:"rulesAgreed"`
}

func (s *Server) publicUser(r *http.Request, u *user) (publicUser, error) {
	p := publicUser{Username: u.Username, Bio: u.Bio, CreatedAt: u.CreatedAt, Kind: u.Kind}
	if u.Kind == "service" {
		p.Note = u.Note
	}
	if u.AvatarKey != nil {
		url := mediaURL(*u.AvatarKey)
		p.AvatarURL = &url
	}
	var xp int
	err := s.db.QueryRow(r.Context(), `SELECT (SELECT count(*) FROM battles WHERE user_id = $1 AND voted_at IS NOT NULL),
		(SELECT coalesce(sum(coalesce(listen_a_s, 0) + coalesce(listen_b_s, 0)), 0) FROM battles WHERE user_id = $1 AND voted_at IS NOT NULL),
		xp, links, taste_visibility FROM users WHERE id = $1`, u.ID).Scan(&p.Votes, &p.ListenedS, &xp, &p.Links, &p.TasteVisibility)
	if err != nil {
		return p, err
	}
	p.XP = xpFor(xp)
	if p.Achievements, err = s.achievementsOf(r.Context(), u.ID); err != nil {
		return p, err
	}
	p.About, err = s.publicAnswers(r, u.ID)
	return p, err
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	p, err := s.publicUser(r, u)
	if err != nil {
		s.internal(w, err)
		return
	}
	p.Admin = u.Admin
	var err2 error
	if p.RulesAgreed, err2 = s.agreedRulesVersion(r.Context(), u.ID); err2 != nil {
		s.internal(w, err2)
		return
	}
	p.RulesAccepted = p.RulesAgreed >= rulesVersion
	if u.Kind == "person" {
		if err := s.db.QueryRow(r.Context(), `SELECT onboarded_at IS NULL FROM users WHERE id = $1`, u.ID).Scan(&p.Onboarding); err != nil {
			s.internal(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) getUser(w http.ResponseWriter, r *http.Request) {
	u, err := scanUser(s.db.QueryRow(r.Context(), `SELECT `+userCols+` FROM users WHERE lower(username) = lower($1)`, r.PathValue("username")))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such judge.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	p, err := s.publicUser(r, u)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) updateMe(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Bio             *string   `json:"bio"`
		Links           *[]string `json:"links"`
		TasteVisibility *string   `json:"tasteVisibility"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid request.")
		return
	}
	u := userFrom(r)
	if forbidGuest(w, u) {
		return
	}
	if body.Bio != nil {
		bio := strings.TrimSpace(strings.ReplaceAll(*body.Bio, "\r\n", "\n"))
		if utf8.RuneCountInString(bio) > maxBio {
			writeErr(w, http.StatusBadRequest, "bio_too_long", "Keep the description under 500 characters.")
			return
		}
		if _, err := s.db.Exec(r.Context(), `UPDATE users SET bio = $1 WHERE id = $2`, bio, u.ID); err != nil {
			s.internal(w, err)
			return
		}
		u.Bio = bio
	}
	if body.Links != nil {
		links, msg := cleanLinks(*body.Links)
		if msg != "" {
			writeErr(w, http.StatusBadRequest, "bad_link", msg)
			return
		}
		if _, err := s.db.Exec(r.Context(), `UPDATE users SET links = $1 WHERE id = $2`, links, u.ID); err != nil {
			s.internal(w, err)
			return
		}
	}
	if v := body.TasteVisibility; v != nil {
		if !slices.Contains(tasteVisibilities, *v) {
			writeErr(w, http.StatusBadRequest, "bad_visibility", "Choose full, aggregate or hidden.")
			return
		}
		if _, err := s.db.Exec(r.Context(), `UPDATE users SET taste_visibility = $1 WHERE id = $2`, *v, u.ID); err != nil {
			s.internal(w, err)
			return
		}
	}
	s.me(w, r)
}

var avatarTypes = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}

func (s *Server) putAvatar(w http.ResponseWriter, r *http.Request) {
	if forbidGuest(w, userFrom(r)) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAvatar+4096)
	if err := r.ParseMultipartForm(maxAvatar + 4096); err != nil {
		writeErr(w, http.StatusBadRequest, "too_large", "The image must be smaller than 1 MB.")
		return
	}
	f, _, err := r.FormFile("avatar")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "missing", "Choose an image to upload.")
		return
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxAvatar+1))
	if err != nil || len(data) > maxAvatar {
		writeErr(w, http.StatusBadRequest, "too_large", "The image must be smaller than 1 MB.")
		return
	}
	ext, ok := avatarTypes[http.DetectContentType(data)]
	if !ok {
		writeErr(w, http.StatusBadRequest, "bad_type", "Use a PNG, JPEG, WebP or GIF image.")
		return
	}
	sum := sha256.Sum256(data)
	key := "avatars/" + hex.EncodeToString(sum[:]) + ext
	if err := s.writeMedia(key, data); err != nil {
		s.internal(w, err)
		return
	}
	u := userFrom(r)
	if _, err := s.db.Exec(r.Context(), `UPDATE users SET avatar_key = $1 WHERE id = $2`, key, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	u.AvatarKey = &key
	s.me(w, r)
}

func (s *Server) deleteAvatar(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	if _, err := s.db.Exec(r.Context(), `UPDATE users SET avatar_key = NULL WHERE id = $1`, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	u.AvatarKey = nil
	s.me(w, r)
}

func (s *Server) listPasskeys(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `SELECT id, name, created_at, last_used_at FROM credentials WHERE user_id = $1 ORDER BY created_at`, userFrom(r).ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	type pk struct {
		ID         string     `json:"id"`
		Name       string     `json:"name"`
		CreatedAt  time.Time  `json:"createdAt"`
		LastUsedAt *time.Time `json:"lastUsedAt"`
	}
	out := []pk{}
	for rows.Next() {
		var id []byte
		var p pk
		if err := rows.Scan(&id, &p.Name, &p.CreatedAt, &p.LastUsedAt); err != nil {
			s.internal(w, err)
			return
		}
		p.ID = base64.RawURLEncoding.EncodeToString(id)
		out = append(out, p)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) deletePasskey(w http.ResponseWriter, r *http.Request) {
	id, err := base64.RawURLEncoding.DecodeString(r.PathValue("id"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid passkey.")
		return
	}
	u := userFrom(r)
	// Never remove the last way to sign in: a passkey, or a linked GitHub, Google or Spotify account.
	tag, err := s.db.Exec(r.Context(), `DELETE FROM credentials WHERE id = $1 AND user_id = $2
		AND (SELECT count(*) FROM credentials WHERE user_id = $2) + (SELECT count(*) FROM identities WHERE user_id = $2) > 1`, id, u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, http.StatusConflict, "last_passkey", "You can't remove your only way to sign in. Add another passkey or link an account first.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ── media (local filesystem storage; object storage later) ────

func (s *Server) mediaPath(key string) (string, bool) {
	clean := filepath.Clean("/" + key)[1:]
	if clean == "" || strings.HasPrefix(clean, "..") {
		return "", false
	}
	return filepath.Join(s.cfg.MediaDir, clean), true
}

func (s *Server) writeMedia(key string, data []byte) error {
	p, ok := s.mediaPath(key)
	if !ok {
		return os.ErrInvalid
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}

var mediaTypes = map[string]string{
	".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
	".m4a": "audio/mp4", ".flac": "audio/flac", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
}

func (s *Server) media(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	p, ok := s.mediaPath(key)
	ct, known := mediaTypes[strings.ToLower(filepath.Ext(key))]
	if !ok || !known {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	// Keys are content hashes, so files never change.
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	http.ServeContent(w, r, "", st.ModTime(), f) // supports Range requests for audio seeking
}
