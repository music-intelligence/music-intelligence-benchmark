package server

import (
	"net/http"
	"slices"
)

// The Planner: for every experiment, the grid of brief × system × take it
// needs, each take's state, and what is left to generate. A take is imported
// (in the database, dealt in battles), generated (made, per mib's manifest, but
// not imported yet), failed (recorded as failed on import or in the manifest)
// or todo. Systems outside the experiment are listed as candidates, with
// whether their generator has a route for the experiment's task.

type planTake struct {
	Take   int    `json:"take"`
	Status string `json:"status"` // imported | generated | failed | todo
	Note   string `json:"note,omitempty"`
}

type planSystem struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Takes    int    `json:"takes"` // per brief
	Verified bool   `json:"verified"`
	// Totals over the experiment's briefs.
	Imported  int `json:"imported"`
	Generated int `json:"generated"`
	Failed    int `json:"failed"`
	Todo      int `json:"todo"`
}

type planCandidate struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Route    string `json:"route"` // task: a generator set up for this task; default: a generator, not set up for it; none
	Verified bool   `json:"verified"`
}

type planBrief struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

type planExperiment struct {
	ID              string                           `json:"id"`
	Task            string                           `json:"task"`
	TaskID          string                           `json:"taskId"`
	Status          string                           `json:"status"`
	Pool            string                           `json:"pool"`
	Release         string                           `json:"release"`
	Released        bool                             `json:"released"`
	OutputsPerBrief int                              `json:"outputsPerBrief"`
	Systems         []planSystem                     `json:"systems"`
	Briefs          []planBrief                      `json:"briefs"`
	Grid            map[string]map[string][]planTake `json:"grid"` // brief → system → takes
	Candidates      []planCandidate                  `json:"candidates"`
}

type sysInfo struct {
	name     string
	verified bool
	generate bool
	tasks    []string
}

func (s *Server) adminPlanner(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	pools, err := s.loadPools(ctx)
	if err != nil {
		s.internal(w, err)
		return
	}
	exps, err := s.loadExperimentBriefs(ctx, pools)
	if err != nil {
		s.internal(w, err)
		return
	}

	systems := map[string]sysInfo{}
	sysOrder := []string{}
	srows, err := s.db.Query(ctx, `SELECT id, name, coalesce((meta->>'verified')::boolean, false), meta ? 'generate',
		coalesce(ARRAY(SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(meta->'generate'->'by_task') = 'object' THEN meta->'generate'->'by_task' ELSE '{}' END)), '{}')
		FROM systems ORDER BY name`)
	if err != nil {
		s.internal(w, err)
		return
	}
	for srows.Next() {
		var id string
		var si sysInfo
		if err := srows.Scan(&id, &si.name, &si.verified, &si.generate, &si.tasks); err != nil {
			srows.Close()
			s.internal(w, err)
			return
		}
		systems[id] = si
		sysOrder = append(sysOrder, id)
	}
	srows.Close()

	titles := map[string]string{}
	brows, err := s.db.Query(ctx, `SELECT id, title FROM briefs`)
	if err != nil {
		s.internal(w, err)
		return
	}
	for brows.Next() {
		var id, title string
		if err := brows.Scan(&id, &title); err != nil {
			brows.Close()
			s.internal(w, err)
			return
		}
		titles[id] = title
	}
	brows.Close()

	type key struct {
		exp, brief, sys string
		take            int
	}
	state := map[key]planTake{}
	// Imported first: it wins over anything the manifest or a failure says.
	orows, err := s.db.Query(ctx, `SELECT experiment_id, brief_id, system_id, take, 'imported', '' FROM outputs
		UNION ALL SELECT experiment_id, brief_id, system_id, take, 'failed', note FROM output_failures`)
	if err != nil {
		s.internal(w, err)
		return
	}
	for orows.Next() {
		var k key
		var t planTake
		if err := orows.Scan(&k.exp, &k.brief, &k.sys, &k.take, &t.Status, &t.Note); err != nil {
			orows.Close()
			s.internal(w, err)
			return
		}
		t.Take = k.take
		if prev, ok := state[k]; ok && prev.Status == "imported" {
			continue
		}
		state[k] = t
	}
	orows.Close()

	out := []planExperiment{}
	for _, e := range exps {
		pe := planExperiment{
			ID: e.ID, Task: e.Task, TaskID: e.TaskID, Status: e.Status, Pool: e.Pool, Release: e.Release, Released: e.Released,
			OutputsPerBrief: e.OutputsPerBrief, Systems: []planSystem{}, Briefs: []planBrief{},
			Grid: map[string]map[string][]planTake{}, Candidates: []planCandidate{},
		}
		for _, o := range s.readManifest(e.ID) {
			k := key{e.ID, o.Brief, o.System, o.Take}
			if _, ok := state[k]; ok {
				continue
			}
			switch o.Status {
			case "done", "generated":
				state[k] = planTake{Take: o.Take, Status: "generated", Note: o.Notes}
			case "failed":
				state[k] = planTake{Take: o.Take, Status: "failed", Note: o.Notes}
			}
		}
		ids := make([]string, 0, len(e.briefs))
		for id := range e.briefs {
			ids = append(ids, id)
		}
		slices.Sort(ids)
		for _, id := range ids {
			pe.Briefs = append(pe.Briefs, planBrief{ID: id, Title: titles[id]})
			pe.Grid[id] = map[string][]planTake{}
		}
		for _, sys := range e.Systems {
			ps := planSystem{ID: sys, Name: systems[sys].name, Takes: e.takes(sys), Verified: systems[sys].verified}
			if ps.Name == "" {
				ps.Name = sys
			}
			for _, b := range ids {
				takes := []planTake{}
				for n := 1; n <= ps.Takes; n++ {
					t, ok := state[key{e.ID, b, sys, n}]
					if !ok {
						t = planTake{Take: n, Status: "todo"}
					}
					takes = append(takes, t)
					switch t.Status {
					case "imported":
						ps.Imported++
					case "generated":
						ps.Generated++
					case "failed":
						ps.Failed++
					default:
						ps.Todo++
					}
				}
				pe.Grid[b][sys] = takes
			}
			pe.Systems = append(pe.Systems, ps)
		}
		for _, id := range sysOrder {
			if slices.Contains(e.Systems, id) {
				continue
			}
			si := systems[id]
			c := planCandidate{ID: id, Name: si.name, Route: "none", Verified: si.verified}
			if slices.Contains(si.tasks, e.TaskID) {
				c.Route = "task"
			} else if si.generate {
				c.Route = "default"
			}
			pe.Candidates = append(pe.Candidates, c)
		}
		out = append(out, pe)
	}
	writeJSON(w, http.StatusOK, out)
}
