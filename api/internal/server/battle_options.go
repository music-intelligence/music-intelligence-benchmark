package server

import (
	"net/http"
	"sort"
)

// focusSet is the systems a listener chose to test, as a set (nil: no focus).
func focusSet(ids []string) map[string]bool {
	if len(ids) == 0 {
		return nil
	}
	m := make(map[string]bool, len(ids))
	for _, id := range ids {
		m[id] = true
	}
	return m
}

type optionCategory struct {
	ID          string `json:"id"`     // the task
	Title       string `json:"title"`  // "Text to song"
	Family      string `json:"family"` // "F1"
	FamilyTitle string `json:"familyTitle"`
	// Open: collecting votes. A category being prepared is listed, never dealt.
	Open  bool `json:"open"`
	Pairs int  `json:"pairs"` // pairs this listener could still be dealt, with the weights filter
}

type optionSystem struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Variant *string `json:"variant"`
	Weights string  `json:"weights"`
	Logo    *string `json:"logo"`
	Model   *string `json:"model"` // its catalog model (vendor/name), so a link can name the model
	Pairs   int     `json:"pairs"` // pairs with this system on one side
}

// battleOptions tells the battle preferences what there is to choose from and how
// many battles each choice still holds for this listener: every category (task),
// those being prepared included, and the systems of the chosen category. The
// counts are pairs not yet dealt to them (voted, skipped or open now), with the
// same filters POST /api/battles applies.
func (s *Server) battleOptions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(r)
	var body struct {
		Weights string   `json:"weights"`
		Tasks   []string `json:"tasks"`
		Systems []string `json:"systems"`
	}
	_ = readJSON(r, &body)
	openOnly := body.Weights == "open"
	focus := focusSet(body.Systems)
	chosen := map[string]bool{}
	for _, t := range body.Tasks {
		chosen[t] = true
	}

	rows, err := s.db.Query(ctx, `SELECT e.id, e.task_id, t.title, f.code, f.title, e.status = 'active' FROM experiments e
		JOIN tasks t ON t.id = e.task_id JOIN families f ON f.code = t.family_code
		WHERE e.status IN ('active', 'draft') AND `+votable("e")+` ORDER BY f.code, t.title, e.id`)
	if err != nil {
		s.internal(w, err)
		return
	}
	type exp struct {
		id, task string
		active   bool
	}
	var exps []exp
	cats := []*optionCategory{}
	byTask := map[string]*optionCategory{}
	for rows.Next() {
		var e exp
		var c optionCategory
		if err := rows.Scan(&e.id, &e.task, &c.Title, &c.Family, &c.FamilyTitle, &e.active); err != nil {
			rows.Close()
			s.internal(w, err)
			return
		}
		exps = append(exps, e)
		if have, ok := byTask[e.task]; ok {
			have.Open = have.Open || e.active
			continue
		}
		c.ID, c.Open = e.task, e.active
		byTask[e.task] = &c
		cats = append(cats, &c)
	}
	rows.Close()

	recent, err := s.recentBriefs(ctx, u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	sysPairs := map[string]int{}
	total := 0
	for _, e := range exps {
		if !e.active {
			continue
		}
		p, err := s.dealOptions(ctx, u.ID, e.id, openOnly, nil, recent, false)
		if err != nil {
			s.internal(w, err)
			return
		}
		byTask[e.task].Pairs += len(p.opts)
		inScope := len(chosen) == 0 || chosen[e.task]
		for _, o := range p.opts {
			if chosen[e.task] {
				sysPairs[o.a.system]++
				sysPairs[o.b.system]++
			}
			if inScope && (focus == nil || focus[o.a.system] || focus[o.b.system]) {
				total++
			}
		}
	}

	// The systems of the chosen category (one category only: a system is tested
	// against the others of its own kind).
	systems := []optionSystem{}
	if len(body.Tasks) == 1 {
		rows, err := s.db.Query(ctx, `SELECT DISTINCT ON (sys.id) sys.id, `+systemName("sys", "m")+`, sys.variant, sys.weights, `+systemLogo("sys", "m")+`, sys.model_id
			FROM experiments e JOIN systems sys ON sys.id = ANY(e.systems) LEFT JOIN models m ON m.id = sys.model_id
			WHERE e.status = 'active' AND `+votable("e")+` AND e.task_id = $1 AND (NOT $2 OR sys.weights = 'open')`, body.Tasks[0], openOnly)
		if err != nil {
			s.internal(w, err)
			return
		}
		for rows.Next() {
			var o optionSystem
			if err := rows.Scan(&o.ID, &o.Name, &o.Variant, &o.Weights, &o.Logo, &o.Model); err != nil {
				rows.Close()
				s.internal(w, err)
				return
			}
			o.Pairs = sysPairs[o.ID]
			systems = append(systems, o)
		}
		rows.Close()
		sort.Slice(systems, func(i, j int) bool {
			if systems[i].Name != systems[j].Name {
				return systems[i].Name < systems[j].Name
			}
			return deref(systems[i].Variant) < deref(systems[j].Variant)
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"categories": cats, "systems": systems, "pairs": total})
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}
