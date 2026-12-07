package server

import (
	"net/http"
	"time"
)

// The Takes page: every imported take of every brief, across experiments, with
// how it fared in voted battles. A take wins a battle when the judge chose it,
// loses when they chose the other (marking a take unlistenable makes the other
// win, so it also counts as a loss), and otherwise ties or is "both bad".
// Adherence is the second question, which follows the request more closely.
// Listening time is what judges played of this take before voting.
// Every judge's votes count here, guests' included, unlike in leaderboards.

type adminTakeRow struct {
	Experiment   string    `json:"experiment"`
	Task         string    `json:"task"`
	Brief        string    `json:"brief"`
	BriefTitle   string    `json:"briefTitle"`
	System       string    `json:"system"`
	SystemName   string    `json:"systemName"`
	Take         int       `json:"take"`
	DurationS    float64   `json:"durationS"`
	ImportedAt   time.Time `json:"importedAt"`
	Votes        int       `json:"votes"`
	GuestVotes   int       `json:"guestVotes"`
	Wins         int       `json:"wins"`
	Losses       int       `json:"losses"`
	Ties         int       `json:"ties"`
	BothBad      int       `json:"bothBad"`
	Unlistenable int       `json:"unlistenable"`
	AdherenceWin int       `json:"adherenceWins"`
	AdherenceOf  int       `json:"adherenceVotes"`
	// Seconds judges spent listening to this take, over its voted battles.
	ListenedS float64 `json:"listenedS"`
	// Battles that recorded a listening time, for the average.
	Listens int `json:"listens"`
	// Technical check flags (clipping, gaps…), when the take was checked; nil if not.
	Flags []string `json:"flags"`
}

func (s *Server) adminTakes(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `
		SELECT o.experiment_id, t.title, o.brief_id, b.title, o.system_id, coalesce(sy.name, o.system_id), o.take, o.duration_s, o.created_at,
			count(v.side),
			count(*) FILTER (WHERE v.kind = 'guest'),
			count(*) FILTER (WHERE v.choice = v.side),
			count(*) FILTER (WHERE v.choice IN ('a', 'b') AND v.choice <> v.side),
			count(*) FILTER (WHERE v.choice = 'tie'),
			count(*) FILTER (WHERE v.choice = 'both_bad'),
			count(*) FILTER (WHERE v.unlistenable IN (v.side, 'both')),
			count(*) FILTER (WHERE v.adherence = v.side),
			count(v.adherence),
			coalesce(sum(v.listen), 0)::float8,
			count(v.listen),
			CASE WHEN o.meta ? 'checks' THEN coalesce((SELECT array_agg(f) FROM jsonb_array_elements_text(o.meta->'checks'->'flags') f), '{}') END
		FROM outputs o
		JOIN experiments e ON e.id = o.experiment_id
		JOIN tasks t ON t.id = e.task_id
		JOIN briefs b ON b.id = o.brief_id
		LEFT JOIN systems sy ON sy.id = o.system_id
		LEFT JOIN LATERAL (
			SELECT CASE WHEN bt.output_a = o.id THEN 'a' ELSE 'b' END AS side, bt.choice, bt.unlistenable, bt.adherence, u.kind,
				CASE WHEN bt.output_a = o.id THEN bt.listen_a_s ELSE bt.listen_b_s END AS listen
			FROM battles bt JOIN users u ON u.id = bt.user_id
			WHERE bt.voted_at IS NOT NULL AND (bt.output_a = o.id OR bt.output_b = o.id)
		) v ON true
		GROUP BY o.id, t.title, b.title, sy.name
		ORDER BY o.experiment_id, o.brief_id, o.system_id, o.take`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []adminTakeRow{}
	for rows.Next() {
		var t adminTakeRow
		if err := rows.Scan(&t.Experiment, &t.Task, &t.Brief, &t.BriefTitle, &t.System, &t.SystemName, &t.Take, &t.DurationS, &t.ImportedAt,
			&t.Votes, &t.GuestVotes, &t.Wins, &t.Losses, &t.Ties, &t.BothBad, &t.Unlistenable, &t.AdherenceWin, &t.AdherenceOf, &t.ListenedS, &t.Listens, &t.Flags); err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
