package server

import (
	"cmp"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Guests try battles without an account. A guest is an ordinary user of kind
// "guest", named guest-<hex>, kept by a session cookie that lasts a year in
// that browser. Guests vote under the same rules as everyone else, and see
// their history and the systems they prefer, but their votes never enter a
// leaderboard (ratings count people and AI judges only). Registering turns the
// same account into a person (see registerFinish), so nothing has to be moved.

const (
	guestPrefix     = "guest-"
	guestSessionTTL = 365 * 24 * time.Hour
	// Guests who never voted are removed after this long (with their open battles).
	guestIdleTTL = 7 * 24 * time.Hour
)

// startGuest makes a guest account for a browser without one; a browser that
// is already signed in (as anyone) gets its own account back.
func (s *Server) startGuest(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u, err := s.currentUser(r)
	if err != nil && !errors.Is(err, errBadKey) {
		s.internal(w, err)
		return
	}
	if u == nil {
		if !s.allow(w, r, "guests", limitGuests, time.Hour) {
			return
		}
		s.dropIdleGuests(ctx)
		waID := make([]byte, 32)
		_, _ = rand.Read(waID)
		suffix := make([]byte, 5)
		_, _ = rand.Read(suffix)
		u, err = scanUser(s.db.QueryRow(ctx, `INSERT INTO users (username, webauthn_id, kind) VALUES ($1, $2, 'guest') RETURNING `+userCols,
			guestPrefix+hex.EncodeToString(suffix), waID))
		if err != nil {
			s.internal(w, err)
			return
		}
		if err := s.startSessionFor(ctx, w, u.ID, guestSessionTTL); err != nil {
			s.internal(w, err)
			return
		}
		s.log.Info("guest started", "username", u.Username)
	}
	p, err := s.publicUser(r, u)
	if err != nil {
		s.internal(w, err)
		return
	}
	p.Admin = u.Admin
	writeJSON(w, http.StatusOK, p)
}

// dropIdleGuests removes guests who never voted, so visits that only looked
// around leave nothing behind. Cheap: runs when a guest is made.
func (s *Server) dropIdleGuests(ctx context.Context) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return
	}
	defer tx.Rollback(ctx)
	idle := `SELECT u.id FROM users u WHERE u.kind = 'guest' AND u.created_at < $1
		AND NOT EXISTS (SELECT 1 FROM battles b WHERE b.user_id = u.id AND b.voted_at IS NOT NULL)`
	cutoff := time.Now().Add(-guestIdleTTL)
	if _, err := tx.Exec(ctx, `DELETE FROM battles WHERE user_id IN (`+idle+`)`, cutoff); err != nil {
		return
	}
	if _, err := tx.Exec(ctx, `DELETE FROM users WHERE id IN (`+idle+`)`, cutoff); err != nil {
		return
	}
	_ = tx.Commit(ctx)
}

// removeMe deletes a guest account with its battles and signs the browser out.
// Registered accounts are not removed from here.
func (s *Server) removeMe(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(r)
	if u.Kind != "guest" {
		writeErr(w, http.StatusForbidden, "not_guest", "Only guest accounts can be removed here.")
		return
	}
	tx, err := s.db.Begin(ctx)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `DELETE FROM battles WHERE user_id = $1`, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	if _, err := tx.Exec(ctx, `DELETE FROM users WHERE id = $1 AND kind = 'guest'`, u.ID); err != nil {
		s.internal(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.internal(w, err)
		return
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1})
	w.WriteHeader(http.StatusNoContent)
}

// forbidGuest answers 403 for what only registered accounts may do (a public
// profile, passkeys); true when it did.
func forbidGuest(w http.ResponseWriter, u *user) bool {
	if u.Kind != "guest" {
		return false
	}
	writeErr(w, http.StatusForbidden, "guest", "Register to do this: guest accounts can only vote.")
	return true
}

// ── your battles and the systems you prefer ───────────────────

// systemName names a system as leaderboards do: the model, then the variant in
// brackets ("YuE2-3B (Q8_0)"). Needs systems s and models m (left joined).
// systemLogo is the SQL for a system's logo file: its own, its model's, else its vendor's.
func systemLogo(sys, model string) string {
	return `coalesce(` + sys + `.meta->>'logo', ` + model + `.meta->>'logo', (SELECT meta->>'logo' FROM vendors WHERE id = ` + model + `.vendor_id))`
}

// systemName is the model's name, the variant label apart (sent as its own field,
// shown as a tag beside the name).
func systemName(sys, model string) string {
	return `coalesce(` + model + `.name, ` + sys + `.name)`
}

type historyItem struct {
	ID           string    `json:"id"` // 32 hex digits, as in /battle/<id>
	VotedAt      time.Time `json:"votedAt"`
	Experiment   string    `json:"experiment"`
	Task         string    `json:"task"`
	Brief        string    `json:"brief"`
	BriefTitle   string    `json:"briefTitle"`
	Choice       string    `json:"choice"`
	Adherence    *string   `json:"adherence"`
	Unlistenable *string   `json:"unlistenable"`
	Reasons      []string  `json:"reasons"`
	// An AI judge's written reasoning, only in its public list (userBattles).
	Comment *string    `json:"comment,omitempty"`
	A       revealSide `json:"a"`
	B       revealSide `json:"b"`
}

// myBattles lists the signed-in listener's votes, newest first, with the
// systems named (a listener always sees what they voted on).
func (s *Server) myBattles(w http.ResponseWriter, r *http.Request) {
	s.battleHistory(w, r, userFrom(r).ID, false)
}

// userBattles lists an AI judge's latest votes for anyone, with the systems
// named and its written reasoning. People's battles stay private to them.
func (s *Server) userBattles(w http.ResponseWriter, r *http.Request) {
	var id, kind string
	err := s.db.QueryRow(r.Context(), `SELECT id::text, kind FROM users WHERE lower(username) = lower($1)`, r.PathValue("username")).Scan(&id, &kind)
	if isNotFound(err) || (err == nil && kind != "service") {
		writeErr(w, http.StatusNotFound, "not_found", "Only AI judges' battles are public.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	s.battleHistory(w, r, id, true)
}

// battleHistory writes one judge's votes, newest first, a page at a time
// (?limit, ?before), with the comments when withComments.
func (s *Server) battleHistory(w http.ResponseWriter, r *http.Request, userID string, withComments bool) {
	ctx := r.Context()
	limit := 50
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n <= 200 {
		limit = n
	}
	var before *time.Time
	if v := r.URL.Query().Get("before"); v != "" {
		t, err := time.Parse(time.RFC3339Nano, v)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "bad_before", "before is a time (RFC 3339).")
			return
		}
		before = &t
	}
	rows, err := s.db.Query(ctx, `SELECT bt.id::text, bt.voted_at, bt.experiment_id, t.title, br.id, br.title,
			bt.choice, bt.adherence, bt.unlistenable, coalesce(bt.reasons, '{}'), CASE WHEN $4 THEN bt.comment END,
			sa.id, `+systemName("sa", "ma")+`, sa.weights, `+systemLogo("sa", "ma")+`, sa.variant,
			sb.id, `+systemName("sb", "mb")+`, sb.weights, `+systemLogo("sb", "mb")+`, sb.variant
		FROM battles bt JOIN experiments e ON e.id = bt.experiment_id JOIN tasks t ON t.id = e.task_id
		JOIN briefs br ON br.id = bt.brief_id
		JOIN outputs oa ON oa.id = bt.output_a JOIN systems sa ON sa.id = oa.system_id LEFT JOIN models ma ON ma.id = sa.model_id
		JOIN outputs ob ON ob.id = bt.output_b JOIN systems sb ON sb.id = ob.system_id LEFT JOIN models mb ON mb.id = sb.model_id
		WHERE bt.user_id = $1 AND bt.voted_at IS NOT NULL AND ($2::timestamptz IS NULL OR bt.voted_at < $2)
		ORDER BY bt.voted_at DESC LIMIT $3`, userID, before, limit+1, withComments)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	items := []historyItem{}
	for rows.Next() {
		var it historyItem
		if err := rows.Scan(&it.ID, &it.VotedAt, &it.Experiment, &it.Task, &it.Brief, &it.BriefTitle,
			&it.Choice, &it.Adherence, &it.Unlistenable, &it.Reasons, &it.Comment,
			&it.A.ID, &it.A.Name, &it.A.Weights, &it.A.Logo, &it.A.Variant, &it.B.ID, &it.B.Name, &it.B.Weights, &it.B.Logo, &it.B.Variant); err != nil {
			s.internal(w, err)
			return
		}
		it.ID = strings.ReplaceAll(it.ID, "-", "")
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		s.internal(w, err)
		return
	}
	var next *string
	if len(items) > limit {
		items = items[:limit]
		v := items[limit-1].VotedAt.Format(time.RFC3339Nano)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"battles": items, "next": next})
}

// preference is how one system fared in one listener's own votes.
type preference struct {
	System  string  `json:"system"`
	Name    string  `json:"name"`
	Weights string  `json:"weights"`
	Logo    *string `json:"logo,omitempty"`
	Variant *string `json:"variant,omitempty"`
	Battles int     `json:"battles"`
	Wins    int     `json:"wins"`
	Ties    int     `json:"ties"`
	Losses  int     `json:"losses"`
	BothBad int     `json:"bothBad"`
	Score   float64 `json:"score"` // (wins + ties/2) / battles: the share of its battles it won
}

// tasteBoard is one listener's own ranking in one benchmark family: only their
// taste, no model and no uncertainty, every vote counted once.
type tasteBoard struct {
	Family  string       `json:"family"` // code, e.g. F1
	Slug    string       `json:"slug"`
	Title   string       `json:"title"`
	Votes   int          `json:"votes"`
	Systems []preference `json:"systems"`
}

// taste sums up a listener's votes per benchmark family (optionally one family,
// by slug or code), families in their usual order.
func (s *Server) taste(ctx context.Context, userID, family string) ([]tasteBoard, error) {
	rows, err := s.db.Query(ctx, `WITH v AS (
			SELECT t.family_code AS fam, bt.choice, oa.system_id AS a, ob.system_id AS b FROM battles bt
			JOIN experiments e ON e.id = bt.experiment_id JOIN tasks t ON t.id = e.task_id
			JOIN outputs oa ON oa.id = bt.output_a JOIN outputs ob ON ob.id = bt.output_b
			WHERE bt.user_id = $1 AND bt.voted_at IS NOT NULL),
		sides AS (
			SELECT fam, a AS sys, CASE choice WHEN 'a' THEN 'win' WHEN 'b' THEN 'loss' WHEN 'tie' THEN 'tie' ELSE 'bad' END AS r FROM v
			UNION ALL
			SELECT fam, b, CASE choice WHEN 'b' THEN 'win' WHEN 'a' THEN 'loss' WHEN 'tie' THEN 'tie' ELSE 'bad' END FROM v)
		SELECT f.code, f.slug, f.title, s.id, `+systemName("s", "m")+`, s.weights, `+systemLogo("s", "m")+`, count(*),
			count(*) FILTER (WHERE r = 'win'), count(*) FILTER (WHERE r = 'tie'),
			count(*) FILTER (WHERE r = 'loss'), count(*) FILTER (WHERE r = 'bad'), s.variant
		FROM sides JOIN families f ON f.code = sides.fam
		JOIN systems s ON s.id = sides.sys LEFT JOIN models m ON m.id = s.model_id
		WHERE $2 = '' OR f.slug = $2 OR lower(f.code) = lower($2)
		GROUP BY f.code, f.slug, f.title, f.sort, s.id, 5, s.weights, 7, s.variant
		ORDER BY f.sort`, userID, family)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []tasteBoard{}
	for rows.Next() {
		var code, slug, title string
		var p preference
		if err := rows.Scan(&code, &slug, &title, &p.System, &p.Name, &p.Weights, &p.Logo, &p.Battles, &p.Wins, &p.Ties, &p.Losses, &p.BothBad, &p.Variant); err != nil {
			return nil, err
		}
		p.Score = (float64(p.Wins) + float64(p.Ties)/2) / float64(p.Battles)
		if len(out) == 0 || out[len(out)-1].Family != code {
			out = append(out, tasteBoard{Family: code, Slug: slug, Title: title})
		}
		b := &out[len(out)-1]
		b.Votes += p.Battles // each vote has two sides: halved below
		b.Systems = append(b.Systems, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Votes /= 2
		slices.SortStableFunc(out[i].Systems, func(a, b preference) int {
			return cmp.Or(cmp.Compare(b.Score, a.Score), cmp.Compare(b.Wins, a.Wins), cmp.Compare(b.Battles, a.Battles), strings.Compare(a.Name, b.Name))
		})
	}
	return out, nil
}

// myTaste: GET /api/me/taste[?family=slug], the signed-in listener's own boards.
func (s *Server) myTaste(w http.ResponseWriter, r *http.Request) {
	boards, err := s.taste(r.Context(), userFrom(r).ID, r.URL.Query().Get("family"))
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, boards)
}

// userTaste: GET /api/users/{username}/taste, shown on public profiles. It is
// an aggregate of finished votes; it never says which battle had which system.
func (s *Server) userTaste(w http.ResponseWriter, r *http.Request) {
	var id, visibility string
	err := s.db.QueryRow(r.Context(), `SELECT id::text, taste_visibility FROM users WHERE lower(username) = lower($1)`, r.PathValue("username")).Scan(&id, &visibility)
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such judge.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	// The judge always sees their own; others see what the judge chose to show.
	if viewer, err := s.currentUser(r); err == nil && viewer != nil && viewer.ID == id {
		visibility = "full"
	}
	if visibility == "hidden" {
		writeJSON(w, http.StatusOK, []tasteBoard{})
		return
	}
	boards, err := s.taste(r.Context(), id, "")
	if err != nil {
		s.internal(w, err)
		return
	}
	if visibility == "aggregate" {
		boards = aggregateTaste(boards)
	}
	writeJSON(w, http.StatusOK, boards)
}

// aggregateTaste folds systems by their kind of weights (open, closed…), so a
// profile can show a judge's leaning without naming a model.
func aggregateTaste(boards []tasteBoard) []tasteBoard {
	names := map[string]string{"open": "Open-weights systems", "closed": "Closed systems", "announced": "Weights announced", "pending": "Weights not yet known"}
	for i, b := range boards {
		byKind := map[string]*preference{}
		order := []string{}
		for _, p := range b.Systems {
			g, ok := byKind[p.Weights]
			if !ok {
				name := names[p.Weights]
				if name == "" {
					name = p.Weights
				}
				g = &preference{System: p.Weights, Name: name, Weights: p.Weights}
				byKind[p.Weights] = g
				order = append(order, p.Weights)
			}
			g.Battles += p.Battles
			g.Wins += p.Wins
			g.Ties += p.Ties
			g.Losses += p.Losses
			g.BothBad += p.BothBad
		}
		systems := []preference{}
		for _, k := range order {
			g := byKind[k]
			g.Score = (float64(g.Wins) + float64(g.Ties)/2) / float64(g.Battles)
			systems = append(systems, *g)
		}
		slices.SortStableFunc(systems, func(a, b preference) int { return cmp.Compare(b.Score, a.Score) })
		boards[i].Systems = systems
	}
	return boards
}
