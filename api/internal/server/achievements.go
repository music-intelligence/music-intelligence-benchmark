package server

// Achievements (migration 0016): earned once, some with XP. Two kinds so far:
// battle milestones, and the steps of the judge profile (progressive
// profiling). Nothing about who a judge is ever earns XP beyond these five
// structured questions, and no answer earns more than another.

import (
	"context"
	"time"
)

type achievementDef struct {
	Code        string `json:"code"`
	Title       string `json:"title"`
	Description string `json:"description"`
	XP          int    `json:"xp"`
	Group       string `json:"group"` // profile or battles
}

// The order shown on profiles. Changing XP here does not change XP already
// earned; the migration's backfill uses the same values.
var achievementDefs = []achievementDef{
	{"profile.music", "Your ears", "Said how you relate to music.", 25, "profile"},
	{"profile.creating", "Maker or listener", "Said how much music you make.", 25, "profile"},
	{"profile.genres", "Home genres", "Picked the genres you enjoy.", 25, "profile"},
	{"profile.ai", "AI music background", "Said how familiar AI music is to you.", 25, "profile"},
	{"profile.languages", "Your languages", "Said which languages you understand.", 25, "profile"},
	{"votes.1", "First battle", "Judged a first battle.", 25, "battles"},
	{"votes.10", "Ten battles", "Judged 10 battles.", 25, "battles"},
	{"votes.100", "A hundred battles", "Judged 100 battles.", 100, "battles"},
	{"votes.1000", "A thousand battles", "Judged 1,000 battles.", 250, "battles"},
}

var voteMilestones = []struct {
	n    int
	code string
}{{1, "votes.1"}, {10, "votes.10"}, {100, "votes.100"}, {1000, "votes.1000"}}

func achievementByCode(code string) (achievementDef, bool) {
	for _, a := range achievementDefs {
		if a.Code == code {
			return a, true
		}
	}
	return achievementDef{}, false
}

type earnedAchievement struct {
	achievementDef
	EarnedAt time.Time `json:"earnedAt"`
}

// award earns an achievement once; it returns the definition only when it is new.
func (s *Server) award(ctx context.Context, userID, code string) (*achievementDef, error) {
	a, ok := achievementByCode(code)
	if !ok {
		return nil, nil
	}
	var isNew bool
	if err := s.db.QueryRow(ctx, `SELECT award_achievement($1, $2, $3, now())`, userID, a.Code, a.XP).Scan(&isNew); err != nil || !isNew {
		return nil, err
	}
	return &a, nil
}

// awardVoteMilestones earns the battle milestones a judge has reached.
func (s *Server) awardVoteMilestones(ctx context.Context, userID string) ([]achievementDef, error) {
	var votes int
	if err := s.db.QueryRow(ctx, `SELECT count(*) FROM battles WHERE user_id = $1 AND voted_at IS NOT NULL`, userID).Scan(&votes); err != nil {
		return nil, err
	}
	out := []achievementDef{}
	for _, m := range voteMilestones {
		if votes < m.n {
			break
		}
		a, err := s.award(ctx, userID, m.code)
		if err != nil {
			return out, err
		}
		if a != nil {
			out = append(out, *a)
		}
	}
	return out, nil
}

// achievementsOf lists what a judge has earned, in the order of achievementDefs.
func (s *Server) achievementsOf(ctx context.Context, userID string) ([]earnedAchievement, error) {
	rows, err := s.db.Query(ctx, `SELECT code, earned_at FROM achievements WHERE user_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	when := map[string]time.Time{}
	for rows.Next() {
		var code string
		var at time.Time
		if err := rows.Scan(&code, &at); err != nil {
			return nil, err
		}
		when[code] = at
	}
	out := []earnedAchievement{}
	for _, a := range achievementDefs {
		if at, ok := when[a.Code]; ok {
			out = append(out, earnedAchievement{a, at})
		}
	}
	return out, rows.Err()
}
