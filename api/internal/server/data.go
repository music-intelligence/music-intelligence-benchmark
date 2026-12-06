package server

import (
	"context"
	"encoding/csv"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"time"
)

// Open data: aggregates of the benchmark anyone may read, download and reuse
// (CC BY 4.0). Only counted votes are used: people's and AI judges' kept
// apart, as in the leaderboards, and guests' never. Nothing here ties a single
// song to its system (that would break the blindness of open battles), and no
// judge can be singled out: slices (by language, prompt style) are shown only
// with at least sliceMin votes from sliceMinJudges people, and suppressed
// otherwise.

const (
	sliceMin       = 20 // votes
	sliceMinJudges = 3
)

type dataTotals struct {
	Votes       int `json:"votes"`   // people's counted votes
	AIVotes     int `json:"aiVotes"` // AI judges' votes
	Judges      int `json:"judges"`  // people with at least one counted vote
	AIJudges    int `json:"aiJudges"`
	Takes       int `json:"takes"` // imported
	Briefs      int `json:"briefs"`
	Systems     int `json:"systems"`
	Experiments int `json:"experiments"`
}

type dataWeek struct {
	Week    string `json:"week"` // Monday, YYYY-MM-DD
	Votes   int    `json:"votes"`
	AIVotes int    `json:"aiVotes"`
}

// dataOutcomes: how votes went, for a system (won/lost from its side) or a whole slice.
type dataOutcomes struct {
	Votes        int     `json:"votes"`
	Won          int     `json:"won,omitempty"`
	Lost         int     `json:"lost,omitempty"`
	Decisive     int     `json:"decisive,omitempty"` // slices: one song chosen
	Ties         int     `json:"ties"`
	BothBad      int     `json:"bothBad"`
	Unlistenable int     `json:"unlistenable"` // systems: its song marked; slices: votes with any mark
	FollowsWon   int     `json:"followsWon"`   // systems: judged to follow the request more closely
	FollowsOf    int     `json:"followsOf"`    // votes that answered that question
	ListenS      float64 `json:"listenS"`      // mean seconds listened (to its song, for systems)
}

type dataSystem struct {
	ID     string       `json:"id"`
	Name   string       `json:"name"`
	Takes  int          `json:"takes"`
	People dataOutcomes `json:"people"`
	AI     dataOutcomes `json:"ai"`
}

type dataSlice struct {
	Kind  string        `json:"kind"`  // language | prompt_style
	Value string        `json:"value"` // e.g. en, minimal
	Shown bool          `json:"shown"` // false: under sliceMin votes, suppressed
	Data  *dataOutcomes `json:"data,omitempty"`
}

type dataExperiment struct {
	ID      string       `json:"id"`
	Task    string       `json:"task"`
	Family  string       `json:"family"`
	Status  string       `json:"status"`
	Briefs  string       `json:"briefs"` // pool@release
	Planned int          `json:"planned"`
	Takes   int          `json:"takes"`
	Votes   int          `json:"votes"`
	AIVotes int          `json:"aiVotes"`
	Systems []dataSystem `json:"systems"`
	Slices  []dataSlice  `json:"slices"`
}

type dataReport struct {
	Updated     time.Time        `json:"updated"`
	Licence     string           `json:"licence"`
	SliceMin    int              `json:"sliceMin"`
	SliceJudges int              `json:"sliceJudges"`
	Totals      dataTotals       `json:"totals"`
	Weeks       []dataWeek       `json:"weeks"`
	Experiments []dataExperiment `json:"experiments"`
}

// sideVotes is one counted vote seen from one take's side.
const sideVotes = `
	SELECT bt.experiment_id, o.system_id, o.brief_id, u.kind,
		CASE WHEN bt.output_a = o.id THEN 'a' ELSE 'b' END AS side,
		bt.choice, bt.unlistenable, bt.adherence,
		CASE WHEN bt.output_a = o.id THEN bt.listen_a_s ELSE bt.listen_b_s END AS listen
	FROM battles bt JOIN users u ON u.id = bt.user_id
	JOIN outputs o ON o.id IN (bt.output_a, bt.output_b)
	WHERE bt.voted_at IS NOT NULL AND u.kind IN ('person', 'service')`

func (s *Server) dataReport(ctx context.Context) (*dataReport, error) {
	rep := &dataReport{Updated: time.Now().UTC(), Licence: "CC BY 4.0", SliceMin: sliceMin, SliceJudges: sliceMinJudges, Weeks: []dataWeek{}, Experiments: []dataExperiment{}}
	t := &rep.Totals
	err := s.db.QueryRow(ctx, `SELECT
			count(*) FILTER (WHERE u.kind = 'person'), count(*) FILTER (WHERE u.kind = 'service'),
			count(DISTINCT u.id) FILTER (WHERE u.kind = 'person'), count(DISTINCT u.id) FILTER (WHERE u.kind = 'service')
		FROM battles bt JOIN users u ON u.id = bt.user_id WHERE bt.voted_at IS NOT NULL`).Scan(&t.Votes, &t.AIVotes, &t.Judges, &t.AIJudges)
	if err != nil {
		return nil, err
	}
	if err := s.db.QueryRow(ctx, `SELECT count(*), count(DISTINCT brief_id), count(DISTINCT system_id), count(DISTINCT experiment_id) FROM outputs`).
		Scan(&t.Takes, &t.Briefs, &t.Systems, &t.Experiments); err != nil {
		return nil, err
	}

	wrows, err := s.db.Query(ctx, `SELECT to_char(date_trunc('week', bt.voted_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD'),
			count(*) FILTER (WHERE u.kind = 'person'), count(*) FILTER (WHERE u.kind = 'service')
		FROM battles bt JOIN users u ON u.id = bt.user_id
		WHERE bt.voted_at IS NOT NULL AND u.kind IN ('person', 'service') GROUP BY 1 ORDER BY 1`)
	if err != nil {
		return nil, err
	}
	for wrows.Next() {
		var w dataWeek
		if err := wrows.Scan(&w.Week, &w.Votes, &w.AIVotes); err != nil {
			wrows.Close()
			return nil, err
		}
		rep.Weeks = append(rep.Weeks, w)
	}
	wrows.Close()

	pools, err := s.loadPools(ctx)
	if err != nil {
		return nil, err
	}
	exps, err := s.loadExperimentBriefs(ctx, pools)
	if err != nil {
		return nil, err
	}
	names := map[string]string{}
	nrows, err := s.db.Query(ctx, `SELECT id, name FROM systems`)
	if err != nil {
		return nil, err
	}
	for nrows.Next() {
		var id, name string
		if err := nrows.Scan(&id, &name); err != nil {
			nrows.Close()
			return nil, err
		}
		names[id] = name
	}
	nrows.Close()

	// Takes imported per experiment and system.
	takes := map[[2]string]int{}
	trows, err := s.db.Query(ctx, `SELECT experiment_id, system_id, count(*) FROM outputs GROUP BY 1, 2`)
	if err != nil {
		return nil, err
	}
	for trows.Next() {
		var e, sys string
		var n int
		if err := trows.Scan(&e, &sys, &n); err != nil {
			trows.Close()
			return nil, err
		}
		takes[[2]string{e, sys}] = n
	}
	trows.Close()

	// Per system: every counted vote from each side.
	type acc struct {
		o      dataOutcomes
		listen float64
		heard  int
	}
	sys := map[[3]string]*acc{} // experiment, system, kind
	srows, err := s.db.Query(ctx, sideVotes)
	if err != nil {
		return nil, err
	}
	for srows.Next() {
		var e, system, brief, kind, side string
		var choice, unl, adh *string
		var listen *float64
		if err := srows.Scan(&e, &system, &brief, &kind, &side, &choice, &unl, &adh, &listen); err != nil {
			srows.Close()
			return nil, err
		}
		k := [3]string{e, system, kind}
		a := sys[k]
		if a == nil {
			a = &acc{}
			sys[k] = a
		}
		a.o.Votes++
		switch {
		case choice == nil:
		case *choice == side:
			a.o.Won++
		case *choice == "tie":
			a.o.Ties++
		case *choice == "both_bad":
			a.o.BothBad++
		default:
			a.o.Lost++
		}
		if unl != nil && (*unl == side || *unl == "both") {
			a.o.Unlistenable++
		}
		if adh != nil {
			a.o.FollowsOf++
			if *adh == side {
				a.o.FollowsWon++
			}
		}
		if listen != nil {
			a.listen += *listen
			a.heard++
		}
	}
	srows.Close()
	finish := func(a *acc) dataOutcomes {
		if a == nil {
			return dataOutcomes{}
		}
		o := a.o
		if a.heard > 0 {
			o.ListenS = float64(int(a.listen/float64(a.heard)*10)) / 10
		}
		return o
	}

	// Per experiment: vote counts and slices by brief language and prompt style (people only).
	type sliceAcc struct {
		o      dataOutcomes
		judges map[string]bool
		listen float64
		heard  int
	}
	slices := map[[3]string]*sliceAcc{} // experiment, kind, value
	order := map[string][]string{}      // experiment → slice keys in first-seen order
	expVotes := map[[2]string]int{}     // experiment, judge kind
	vrows, err := s.db.Query(ctx, `SELECT bt.experiment_id, u.id::text, u.kind, bt.choice, bt.unlistenable,
			coalesce(b.meta->>'language', ''), coalesce(b.meta->>'prompt_style', ''),
			coalesce(bt.listen_a_s, 0) + coalesce(bt.listen_b_s, 0), (bt.listen_a_s IS NOT NULL OR bt.listen_b_s IS NOT NULL)
		FROM battles bt JOIN users u ON u.id = bt.user_id JOIN briefs b ON b.id = bt.brief_id
		WHERE bt.voted_at IS NOT NULL AND u.kind IN ('person', 'service')`)
	if err != nil {
		return nil, err
	}
	for vrows.Next() {
		var e, uid, kind, lang, style string
		var choice, unl *string
		var listen float64
		var heard bool
		if err := vrows.Scan(&e, &uid, &kind, &choice, &unl, &lang, &style, &listen, &heard); err != nil {
			vrows.Close()
			return nil, err
		}
		expVotes[[2]string{e, kind}]++
		if kind != "person" {
			continue
		}
		for _, sl := range [][2]string{{"language", lang}, {"prompt_style", style}} {
			if sl[1] == "" {
				continue
			}
			k := [3]string{e, sl[0], sl[1]}
			a := slices[k]
			if a == nil {
				a = &sliceAcc{judges: map[string]bool{}}
				slices[k] = a
				order[e] = append(order[e], sl[0]+"\x00"+sl[1])
			}
			a.o.Votes++
			a.judges[uid] = true
			switch {
			case choice == nil:
			case *choice == "tie":
				a.o.Ties++
			case *choice == "both_bad":
				a.o.BothBad++
			default:
				a.o.Decisive++
			}
			if unl != nil {
				a.o.Unlistenable++
			}
			if heard {
				a.listen += listen
				a.heard++
			}
		}
	}
	vrows.Close()

	for _, e := range exps {
		de := dataExperiment{ID: e.ID, Task: e.Task, Status: e.Status, Briefs: e.Pool + "@" + e.Release,
			Planned: e.Expected * len(e.briefs), Votes: expVotes[[2]string{e.ID, "person"}], AIVotes: expVotes[[2]string{e.ID, "service"}],
			Systems: []dataSystem{}, Slices: []dataSlice{}}
		_ = s.db.QueryRow(ctx, `SELECT t.family_code FROM experiments e JOIN tasks t ON t.id = e.task_id WHERE e.id = $1`, e.ID).Scan(&de.Family)
		for _, id := range e.Systems {
			ds := dataSystem{ID: id, Name: names[id], Takes: takes[[2]string{e.ID, id}],
				People: finish(sys[[3]string{e.ID, id, "person"}]), AI: finish(sys[[3]string{e.ID, id, "service"}])}
			if ds.Name == "" {
				ds.Name = id
			}
			de.Takes += ds.Takes
			de.Systems = append(de.Systems, ds)
		}
		for _, key := range order[e.ID] {
			var kind, value string
			for i := range key {
				if key[i] == 0 {
					kind, value = key[:i], key[i+1:]
					break
				}
			}
			a := slices[[3]string{e.ID, kind, value}]
			sl := dataSlice{Kind: kind, Value: value, Shown: a.o.Votes >= sliceMin && len(a.judges) >= sliceMinJudges}
			if sl.Shown {
				o := a.o
				if a.heard > 0 {
					o.ListenS = float64(int(a.listen/float64(a.heard)/2*10)) / 10 // per song
				}
				sl.Data = &o
			}
			de.Slices = append(de.Slices, sl)
		}
		sort.SliceStable(de.Slices, func(i, j int) bool {
			a, b := de.Slices[i], de.Slices[j]
			if a.Kind != b.Kind {
				return a.Kind < b.Kind
			}
			return slices[[3]string{e.ID, a.Kind, a.Value}].o.Votes > slices[[3]string{e.ID, b.Kind, b.Value}].o.Votes
		})
		rep.Experiments = append(rep.Experiments, de)
	}
	return rep, nil
}

// GET /api/data
func (s *Server) openData(w http.ResponseWriter, r *http.Request) {
	rep, err := s.dataReport(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	writeJSON(w, http.StatusOK, rep)
}

// GET /api/data/systems.csv: one row per experiment, system and kind of judge.
func (s *Server) openDataSystemsCSV(w http.ResponseWriter, r *http.Request) {
	rep, err := s.dataReport(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="mib-systems.csv"`)
	w.Header().Set("Cache-Control", "public, max-age=300")
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"experiment", "task", "status", "system", "system_name", "judges", "takes", "votes", "won", "lost", "ties", "both_bad", "unlistenable", "follows_won", "follows_of", "mean_listen_s"})
	for _, e := range rep.Experiments {
		for _, sy := range e.Systems {
			for _, j := range []struct {
				name string
				o    dataOutcomes
			}{{"people", sy.People}, {"ai", sy.AI}} {
				i := strconv.Itoa
				_ = cw.Write([]string{e.ID, e.Task, e.Status, sy.ID, sy.Name, j.name, i(sy.Takes), i(j.o.Votes), i(j.o.Won), i(j.o.Lost), i(j.o.Ties), i(j.o.BothBad),
					i(j.o.Unlistenable), i(j.o.FollowsWon), i(j.o.FollowsOf), fmt.Sprintf("%.1f", j.o.ListenS)})
			}
		}
	}
	cw.Flush()
}

// GET /api/data/weeks.csv: counted votes per week.
func (s *Server) openDataWeeksCSV(w http.ResponseWriter, r *http.Request) {
	rep, err := s.dataReport(r.Context())
	if err != nil {
		s.internal(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="mib-votes-by-week.csv"`)
	w.Header().Set("Cache-Control", "public, max-age=300")
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"week", "votes_people", "votes_ai"})
	for _, wk := range rep.Weeks {
		_ = cw.Write([]string{wk.Week, strconv.Itoa(wk.Votes), strconv.Itoa(wk.AIVotes)})
	}
	cw.Flush()
}
