package server

import (
	"encoding/json"
	"net/http"
	"time"
)

type family struct {
	Code    string   `json:"code"`
	Slug    string   `json:"slug"`
	Title   string   `json:"title"`
	Area    string   `json:"area"`
	Status  string   `json:"status"`
	Phase   string   `json:"phase"`
	Summary string   `json:"summary"`
	Spec    string   `json:"spec"`
	Tracks  []string `json:"tracks"`
}

const familyCols = `code, slug, title, area, status, phase, summary, spec, tracks`

func scanFamily(row interface{ Scan(...any) error }) (family, error) {
	var f family
	err := row.Scan(&f.Code, &f.Slug, &f.Title, &f.Area, &f.Status, &f.Phase, &f.Summary, &f.Spec, &f.Tracks)
	return f, err
}

func (s *Server) listFamilies(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `SELECT `+familyCols+` FROM families ORDER BY sort`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []family{}
	for rows.Next() {
		f, err := scanFamily(rows)
		if err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, f)
	}
	writeJSON(w, http.StatusOK, out)
}

type experimentSummary struct {
	ID         string   `json:"id"`
	TaskID     string   `json:"taskId"`
	Task       string   `json:"task"`
	Status     string   `json:"status"`
	Systems    []string `json:"systems"`
	Outputs    int      `json:"outputs"`
	Votes      int      `json:"votes"`
	Question   string   `json:"question"`
	Family     string   `json:"family"`
	FamilySlug string   `json:"familySlug"`
	// The protocol's kind: pairwise (rated from votes) or reference (scored against an answer key).
	Kind string `json:"kind"`
}

const experimentSelect = `SELECT e.id, e.task_id, t.title, e.status, e.systems,
	(SELECT count(*) FROM outputs o WHERE o.experiment_id = e.id AND o.system_id = ANY(e.systems)),
	(SELECT count(*) FROM battles b JOIN outputs oa ON oa.id = b.output_a JOIN outputs ob ON ob.id = b.output_b
		JOIN users vu ON vu.id = b.user_id
		WHERE b.experiment_id = e.id AND b.voted_at IS NOT NULL AND vu.kind <> 'guest'
		AND oa.system_id = ANY(e.systems) AND ob.system_id = ANY(e.systems)),
	coalesce(p.config->>'question', ''), f.code, f.slug, coalesce(p.config->>'kind', 'pairwise')
	FROM experiments e JOIN tasks t ON t.id = e.task_id JOIN families f ON f.code = t.family_code
	LEFT JOIN protocols p ON p.id = t.protocol`

func scanExperiment(row interface{ Scan(...any) error }) (experimentSummary, error) {
	var e experimentSummary
	err := row.Scan(&e.ID, &e.TaskID, &e.Task, &e.Status, &e.Systems, &e.Outputs, &e.Votes, &e.Question, &e.Family, &e.FamilySlug, &e.Kind)
	return e, err
}

func (s *Server) getFamily(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	f, err := scanFamily(s.db.QueryRow(ctx, `SELECT `+familyCols+` FROM families WHERE slug = $1 OR lower(code) = lower($1)`, r.PathValue("slug")))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such benchmark family.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	rows, err := s.db.Query(ctx, experimentSelect+` WHERE t.family_code = $1 AND e.status <> 'draft'
		ORDER BY e.status, e.id DESC`, f.Code)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	exps := []experimentSummary{}
	for rows.Next() {
		e, err := scanExperiment(rows)
		if err != nil {
			s.internal(w, err)
			return
		}
		exps = append(exps, e)
	}
	writeJSON(w, http.StatusOK, map[string]any{"family": f, "experiments": exps})
}

func (s *Server) listExperiments(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), experimentSelect+` WHERE e.status <> 'draft' ORDER BY e.status, e.id DESC`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		e, err := scanExperiment(rows)
		if err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, map[string]any{"experiment": e})
	}
	// Attach family codes.
	for _, item := range out {
		e := item["experiment"].(experimentSummary)
		var code, slug, title string
		if err := s.db.QueryRow(r.Context(), `SELECT f.code, f.slug, f.title FROM tasks t JOIN families f ON f.code = t.family_code WHERE t.id = $1`, e.TaskID).Scan(&code, &slug, &title); err == nil {
			item["family"] = map[string]string{"code": code, "slug": slug, "title": title}
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) getExperiment(w http.ResponseWriter, r *http.Request) {
	e, err := scanExperiment(s.db.QueryRow(r.Context(), experimentSelect+` WHERE e.id = $1`, r.PathValue("id")))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such experiment.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, e)
}

type system struct {
	ID       string          `json:"id"`
	Name     string          `json:"name"`
	Provider string          `json:"provider"`
	Weights  string          `json:"weights"`
	Meta     json.RawMessage `json:"meta"`
	// The model this system is a variant of, and the label that tells it apart.
	Model     *string `json:"model"`
	ModelName *string `json:"modelName"`
	Variant   *string `json:"variant"`
	// The model's release date (YYYY-MM-DD) from its YAML, when known.
	Released *string `json:"released"`
	// Its logo file in /logos: its own, else its model's, else its vendor's.
	Logo *string `json:"logo"`
	// Its brand colour (#rrggbb): its model's own, else its vendor's; for charts.
	Color *string `json:"color"`
	// Its model's family (series), e.g. "Suno v6", when it has one.
	Series *string `json:"series"`
	// The weights of every model in that family, each once (open, closed,
	// announced), so a family can be labelled as a whole. Nil without a family.
	SeriesWeights []string `json:"seriesWeights,omitempty"`
}

// systemSelect is followed by a WHERE on s.* (or nothing).
const systemSelect = `SELECT s.id, s.name, s.provider, s.weights, s.meta, s.model_id, m.name, s.variant,
	m.meta->>'released', coalesce(s.meta->>'logo', m.meta->>'logo', v.meta->>'logo'), coalesce(m.meta->>'color', v.meta->>'color'), m.meta->>'series',
	(SELECT array_agg(DISTINCT f.weights ORDER BY f.weights) FROM models f WHERE f.meta->>'series' = m.meta->>'series')
	FROM systems s LEFT JOIN models m ON m.id = s.model_id LEFT JOIN vendors v ON v.id = m.vendor_id`

func scanSystem(row interface{ Scan(...any) error }) (system, error) {
	var x system
	err := row.Scan(&x.ID, &x.Name, &x.Provider, &x.Weights, &x.Meta, &x.Model, &x.ModelName, &x.Variant, &x.Released, &x.Logo, &x.Color, &x.Series, &x.SeriesWeights)
	return x, err
}

func (s *Server) listSystems(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), systemSelect+` ORDER BY s.provider, s.name`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	out := []system{}
	for rows.Next() {
		x, err := scanSystem(rows)
		if err != nil {
			s.internal(w, err)
			return
		}
		out = append(out, x)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) getSystem(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("provider") + "/" + r.PathValue("name")
	x, err := scanSystem(s.db.QueryRow(ctx, systemSelect+` WHERE s.id = $1`, id))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such system.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	// Placements on the latest leaderboard of every experiment the system is in.
	rows, err := s.db.Query(ctx, `SELECT DISTINCT ON (l.experiment_id) l.experiment_id, t.title, f.slug, elem
		FROM leaderboards l JOIN experiments e ON e.id = l.experiment_id JOIN tasks t ON t.id = e.task_id
		JOIN families f ON f.code = t.family_code,
		jsonb_array_elements(l.rows) elem
		WHERE elem->>'system' = $1 AND l.judges = 'human' ORDER BY l.experiment_id, l.computed_at DESC`, id)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	type placement struct {
		Experiment string          `json:"experiment"`
		Task       string          `json:"task"`
		FamilySlug string          `json:"familySlug"`
		Row        json.RawMessage `json:"row"`
	}
	ps := []placement{}
	for rows.Next() {
		var p placement
		if err := rows.Scan(&p.Experiment, &p.Task, &p.FamilySlug, &p.Row); err != nil {
			s.internal(w, err)
			return
		}
		ps = append(ps, p)
	}
	rows.Close()
	// Placements on the latest family boards.
	frows, err := s.db.Query(ctx, `SELECT f.code, f.slug, f.title, elem FROM (
			SELECT DISTINCT ON (family_code) * FROM leaderboards
			WHERE family_code IS NOT NULL AND judges = 'human' ORDER BY family_code, computed_at DESC) l
		JOIN families f ON f.code = l.family_code, jsonb_array_elements(l.rows) elem
		WHERE elem->>'system' = $1 ORDER BY f.sort`, id)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer frows.Close()
	type famPlacement struct {
		Code  string          `json:"code"`
		Slug  string          `json:"slug"`
		Title string          `json:"title"`
		Row   json.RawMessage `json:"row"`
	}
	fps := []famPlacement{}
	for frows.Next() {
		var p famPlacement
		if err := frows.Scan(&p.Code, &p.Slug, &p.Title, &p.Row); err != nil {
			s.internal(w, err)
			return
		}
		fps = append(fps, p)
	}
	writeJSON(w, http.StatusOK, map[string]any{"system": x, "placements": ps, "families": fps})
}

func (s *Server) getLeaderboard(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := r.PathValue("id")
	e, err := scanExperiment(s.db.QueryRow(ctx, experimentSelect+` WHERE e.id = $1`, id))
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such experiment.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	var (
		computedAt *time.Time
		method     string
		votes      int
		rowsJSON   json.RawMessage = json.RawMessage("[]")
	)
	err = s.db.QueryRow(ctx, `SELECT computed_at, method, votes, rows FROM leaderboards
		WHERE experiment_id = $1 AND judges = 'human' ORDER BY computed_at DESC LIMIT 1`, id).Scan(&computedAt, &method, &votes, &rowsJSON)
	if err != nil && !isNotFound(err) {
		s.internal(w, err)
		return
	}
	// System details for every system in the experiment.
	srows, err := s.db.Query(ctx, systemSelect+` WHERE s.id = ANY($1)`, e.Systems)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer srows.Close()
	systems := map[string]system{}
	for srows.Next() {
		x, err := scanSystem(srows)
		if err != nil {
			s.internal(w, err)
			return
		}
		systems[x.ID] = x
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"experiment": e, "computedAt": computedAt, "method": method,
		"votesRated": votes, "rows": rowsJSON, "systems": systems,
	})
}
