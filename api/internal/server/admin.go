package server

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

// The admin battle log: every battle ever dealt, open or voted, newest first,
// with who voted, what they chose, and which outputs (system, take) were played.
// Editors only (requireAdmin). Unlike the blind battle view, it names the
// systems and shows what each service reports it actually used (its rewritten
// style, its own lyrics), next to the brief's own prompt that voters saw.

type adminSide struct {
	Output    string          `json:"output"`
	System    string          `json:"system"`
	Name      string          `json:"name"`
	Take      int             `json:"take"`
	DurationS float64         `json:"durationS"`
	AudioURL  string          `json:"audioUrl"`
	Model     string          `json:"model"`
	Used      json.RawMessage `json:"used"`
}

type adminBattle struct {
	ID         string     `json:"id"`
	Experiment string     `json:"experiment"`
	Brief      string     `json:"brief"`
	BriefTitle string     `json:"briefTitle"`
	Prompt     string     `json:"prompt"`
	Lyrics     *string    `json:"lyrics"`
	User       string     `json:"user"`
	UserKind   string     `json:"userKind"` // person, or service (an AI judge)
	CreatedAt  time.Time  `json:"createdAt"`
	VotedAt    *time.Time `json:"votedAt"`
	// voted; skipped (the listener pressed Skip: that pair never comes back);
	// put_back (New battle or changed preferences: the pair may come back);
	// open (dealt, unanswered, still returned to its listener); abandoned
	// (unanswered past pendingBattleTTL). Only voted battles count.
	Status    string   `json:"status"`
	Choice    *string  `json:"choice"`
	Adherence *string  `json:"adherence"` // which follows the request more closely: a, b or tie
	Reasons   []string `json:"reasons"`
	ListenA   *float64 `json:"listenA"`
	ListenB   *float64 `json:"listenB"`
	// The side(s) marked unlistenable, and why the listener chose as they did.
	Unlistenable *string `json:"unlistenable"`
	Comment      *string `json:"comment"`
	// What the web player played of each track, in order (battles.listening), or null.
	Listening json.RawMessage `json:"listening"`
	A         adminSide       `json:"a"`
	B         adminSide       `json:"b"`
}

type adminCount struct {
	Experiment string `json:"experiment"`
	Total      int    `json:"total"`
	Voted      int    `json:"voted"`
	Open       int    `json:"open"`
	Skipped    int    `json:"skipped"`
	PutBack    int    `json:"putBack"`
	Abandoned  int    `json:"abandoned"`
	Voters     int    `json:"voters"`
}

func (s *Server) adminBattles(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	q := r.URL.Query()
	experiment, state := q.Get("experiment"), q.Get("state")
	if state != "voted" && state != "open" && state != "abandoned" && state != "skipped" && state != "put_back" {
		state = "all"
	}
	cutoff := time.Now().Add(-pendingBattleTTL)
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	var before *time.Time
	if v := q.Get("before"); v != "" {
		t, err := time.Parse(time.RFC3339Nano, v)
		if err != nil {
			writeErr(w, http.StatusBadRequest, "bad_before", "before must be an RFC 3339 time.")
			return
		}
		before = &t
	}

	counts := []adminCount{}
	crows, err := s.db.Query(ctx, `SELECT experiment_id, count(*), count(voted_at),
			count(*) FILTER (WHERE voted_at IS NULL AND skipped_at IS NULL AND put_back_at IS NULL AND created_at > $1),
			count(*) FILTER (WHERE skipped_at IS NOT NULL),
			count(*) FILTER (WHERE put_back_at IS NOT NULL),
			count(*) FILTER (WHERE voted_at IS NULL AND skipped_at IS NULL AND put_back_at IS NULL AND created_at <= $1),
			count(DISTINCT user_id) FILTER (WHERE voted_at IS NOT NULL)
		FROM battles GROUP BY experiment_id ORDER BY experiment_id`, cutoff)
	if err != nil {
		s.internal(w, err)
		return
	}
	for crows.Next() {
		var c adminCount
		if err := crows.Scan(&c.Experiment, &c.Total, &c.Voted, &c.Open, &c.Skipped, &c.PutBack, &c.Abandoned, &c.Voters); err != nil {
			crows.Close()
			s.internal(w, err)
			return
		}
		counts = append(counts, c)
	}
	crows.Close()

	rows, err := s.db.Query(ctx, adminBattleSelect+`
		WHERE ($1 = '' OR b.experiment_id = $1)
		  AND ($2 = 'all'
		    OR ($2 = 'voted' AND b.voted_at IS NOT NULL)
		    OR ($2 = 'skipped' AND b.skipped_at IS NOT NULL)
		    OR ($2 = 'put_back' AND b.put_back_at IS NOT NULL)
		    OR ($2 = 'open' AND b.voted_at IS NULL AND b.skipped_at IS NULL AND b.put_back_at IS NULL AND b.created_at > $5)
		    OR ($2 = 'abandoned' AND b.voted_at IS NULL AND b.skipped_at IS NULL AND b.put_back_at IS NULL AND b.created_at <= $5))
		  AND ($3::timestamptz IS NULL OR b.created_at < $3)
		ORDER BY b.created_at DESC
		LIMIT $4`, experiment, state, before, limit+1, cutoff)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []adminBattle{}
	for rows.Next() {
		b, err := scanAdminBattle(rows, cutoff)
		if err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, b)
	}
	if err := rows.Err(); err != nil {
		s.internal(w, err)
		return
	}
	var next *time.Time
	if len(out) > limit {
		out = out[:limit]
		next = &out[limit-1].CreatedAt
	}
	writeJSON(w, http.StatusOK, map[string]any{"counts": counts, "battles": out, "next": next})
}

// adminBattleSelect and scanAdminBattle are shared by the log and the battle page.
const adminBattleSelect = `SELECT b.id::text, b.experiment_id, b.brief_id, br.title, br.prompt, br.meta->>'lyrics',
			u.username, u.kind, b.unlistenable, b.comment, b.created_at, b.voted_at, b.skipped_at, b.put_back_at, b.choice, b.adherence, coalesce(b.reasons, '{}'), b.listen_a_s, b.listen_b_s, coalesce(b.listening, 'null'),
			oa.id::text, oa.system_id, coalesce(sa.name, oa.system_id), oa.take, oa.duration_s, oa.audio_key,
			coalesce(oa.meta->>'model_version', ''), coalesce(oa.meta->'used', 'null'),
			ob.id::text, ob.system_id, coalesce(sb.name, ob.system_id), ob.take, ob.duration_s, ob.audio_key,
			coalesce(ob.meta->>'model_version', ''), coalesce(ob.meta->'used', 'null')
		FROM battles b
		JOIN briefs br ON br.id = b.brief_id
		JOIN users u ON u.id = b.user_id
		JOIN outputs oa ON oa.id = b.output_a
		JOIN outputs ob ON ob.id = b.output_b
		LEFT JOIN systems sa ON sa.id = oa.system_id
		LEFT JOIN systems sb ON sb.id = ob.system_id`

func scanAdminBattle(row interface{ Scan(...any) error }, cutoff time.Time) (adminBattle, error) {
	var b adminBattle
	var keyA, keyB string
	var skipped, putBack *time.Time
	if err := row.Scan(&b.ID, &b.Experiment, &b.Brief, &b.BriefTitle, &b.Prompt, &b.Lyrics,
		&b.User, &b.UserKind, &b.Unlistenable, &b.Comment, &b.CreatedAt, &b.VotedAt, &skipped, &putBack, &b.Choice, &b.Adherence, &b.Reasons, &b.ListenA, &b.ListenB, &b.Listening,
		&b.A.Output, &b.A.System, &b.A.Name, &b.A.Take, &b.A.DurationS, &keyA, &b.A.Model, &b.A.Used,
		&b.B.Output, &b.B.System, &b.B.Name, &b.B.Take, &b.B.DurationS, &keyB, &b.B.Model, &b.B.Used); err != nil {
		return b, err
	}
	b.A.AudioURL, b.B.AudioURL = mediaURL(keyA), mediaURL(keyB)
	switch {
	case b.VotedAt != nil:
		b.Status = "voted"
	case skipped != nil:
		b.Status = "skipped"
	case putBack != nil:
		b.Status = "put_back"
	case b.CreatedAt.After(cutoff):
		b.Status = "open"
	default:
		b.Status = "abandoned"
	}
	return b, nil
}

// adminBattle (GET /api/admin/battles/{id}): one battle with everything editors see.
func (s *Server) adminBattle(w http.ResponseWriter, r *http.Request) {
	id, ok := battleID(r.PathValue("id"))
	if !ok {
		writeErr(w, http.StatusNotFound, "not_found", "No such battle.")
		return
	}
	b, err := scanAdminBattle(s.db.QueryRow(r.Context(), adminBattleSelect+` WHERE b.id = $1`, id), time.Now().Add(-pendingBattleTTL))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such battle.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}
