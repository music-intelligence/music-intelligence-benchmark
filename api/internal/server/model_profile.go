package server

import (
	"context"
	"encoding/json"
	"net/http"
)

// Model profiles: what MIB knows about a catalog entry beyond its declaration.
// Everything here is computed from MIB's own records, so it is evidence of a
// different kind from what the maker declares:
//
//   - verified: features its variants actually used to make outputs in MIB's
//     experiments (each task declares the features it exercises);
//   - observed: the audio MIB received from each variant, as measured on import;
//   - headToHead: its counted battles against every other model;
//   - relations: links declared on either side (a successor names its
//     predecessor, and the predecessor's page shows it too);
//   - community: how many judges use it, tried it or want to, and asked MIB to
//     benchmark it. Counts only, never names, and never part of a result.

type capabilityGroup struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type capability struct {
	ID         string   `json:"id"`
	Kind       string   `json:"kind"`
	Group      string   `json:"group"`
	Label      string   `json:"label"`
	Definition string   `json:"definition"`
	Families   []string `json:"families"`
	Type       *string  `json:"type,omitempty"`
	Unit       *string  `json:"unit,omitempty"`
}

// capabilities: GET /api/capabilities, the registry in order.
func (s *Server) capabilities(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	groups := []capabilityGroup{}
	rows, err := s.db.Query(ctx, `SELECT id, label FROM capability_groups ORDER BY sort`)
	if err != nil {
		s.internal(w, err)
		return
	}
	for rows.Next() {
		var g capabilityGroup
		if err := rows.Scan(&g.ID, &g.Label); err != nil {
			rows.Close()
			s.internal(w, err)
			return
		}
		groups = append(groups, g)
	}
	rows.Close()
	features, specs := []capability{}, []capability{}
	rows, err = s.db.Query(ctx, `SELECT id, kind, grp, label, definition, families, type, unit FROM capabilities ORDER BY sort`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var c capability
		if err := rows.Scan(&c.ID, &c.Kind, &c.Group, &c.Label, &c.Definition, &c.Families, &c.Type, &c.Unit); err != nil {
			s.internal(w, err)
			return
		}
		if c.Kind == "feature" {
			features = append(features, c)
		} else {
			specs = append(specs, c)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"groups": groups, "features": features, "specs": specs})
}

type verification struct {
	Feature    string `json:"feature"`
	System     string `json:"system"`
	Experiment string `json:"experiment"`
	Task       string `json:"task"`
	FamilySlug string `json:"familySlug"`
	Outputs    int    `json:"outputs"`
}

type observedOutput struct {
	System    string   `json:"system"`
	Outputs   int      `json:"outputs"`
	MinS      float64  `json:"minS"`
	MedianS   float64  `json:"medianS"`
	MaxS      float64  `json:"maxS"`
	Lossless  int      `json:"lossless"`
	Lossy     []string `json:"lossy"` // "mp3 320 kbps", one per codec and bit rate
	Rates     []int    `json:"sampleRates"`
	Channels  []int    `json:"channels"`
	LUFS      *float64 `json:"lufs"` // median loudness as delivered, before MIB matched it
	Requested bool     `json:"requested"`
	// Technical checks (spec: music generation): how many of its takes were checked,
	// with which version of the thresholds, and how many each check flagged.
	Checked       int            `json:"checked"`
	ChecksVersion int            `json:"checksVersion,omitempty"`
	Flags         map[string]int `json:"flags"`
}

type opponent struct {
	ID     string  `json:"id"` // the opponent's model (or system, when it has no model)
	Name   string  `json:"name"`
	Model  bool    `json:"model"`
	Logo   *string `json:"logo"`
	Wins   int     `json:"wins"`
	Losses int     `json:"losses"`
	Ties   int     `json:"ties"`
}

type relation struct {
	Type       string  `json:"type"` // as seen from this model: succeeds, succeeded-by, based-on, basis-for, uses, used-by, alternative-to
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	VendorName string  `json:"vendorName"`
	Logo       *string `json:"logo"`
	Note       *string `json:"note"`
}

type community struct {
	Using    int            `json:"using"`
	Tried    int            `json:"tried"`
	Want     int            `json:"want"`
	Requests int            `json:"requests"`
	Mine     *interestState `json:"mine"`
}

type interestState struct {
	Status  *string `json:"status"`
	Request bool    `json:"request"`
}

// inverse names a relation from the other model's side.
var inverse = map[string]string{"succeeds": "succeeded-by", "based-on": "basis-for", "uses": "used-by", "alternative-to": "alternative-to"}

// profile gathers the computed parts of one model's page.
func (s *Server) profile(ctx context.Context, r *http.Request, m model) (map[string]any, error) {
	ids := make([]string, len(m.Variants))
	for i, x := range m.Variants {
		ids[i] = x.ID
	}
	out := map[string]any{}

	verified := []verification{}
	rows, err := s.db.Query(ctx, `SELECT f, o.system_id, e.id, t.title, fa.slug, count(*)
		FROM outputs o JOIN experiments e ON e.id = o.experiment_id JOIN tasks t ON t.id = e.task_id
		JOIN families fa ON fa.code = t.family_code,
		jsonb_array_elements_text(coalesce(t.config->'exercises', '[]')) f
		WHERE o.system_id = ANY($1) GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 3, 2`, ids)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var v verification
		if err := rows.Scan(&v.Feature, &v.System, &v.Experiment, &v.Task, &v.FamilySlug, &v.Outputs); err != nil {
			rows.Close()
			return nil, err
		}
		verified = append(verified, v)
	}
	rows.Close()
	out["verified"] = verified

	observed := []observedOutput{}
	rows, err = s.db.Query(ctx, `WITH o AS (
			SELECT system_id, duration_s, meta, (meta->>'source_codec') codec,
				coalesce(meta->>'source_codec', '') ~ '^(flac|alac|wavpack|pcm_)' lossless
			FROM outputs WHERE system_id = ANY($1))
		SELECT system_id, count(*), min(duration_s),
			percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_s), max(duration_s),
			count(*) FILTER (WHERE lossless),
			coalesce(array_agg(DISTINCT codec || CASE WHEN meta->>'source_bit_rate' IS NOT NULL
				THEN ' ' || round((meta->>'source_bit_rate')::numeric / 1000) || ' kbps' ELSE '' END)
				FILTER (WHERE codec IS NOT NULL AND NOT lossless), '{}'),
			coalesce(array_agg(DISTINCT (meta->>'sample_rate')::int) FILTER (WHERE meta ? 'sample_rate'), '{}'),
			coalesce(array_agg(DISTINCT (meta->>'channels')::int) FILTER (WHERE meta ? 'channels'), '{}'),
			percentile_cont(0.5) WITHIN GROUP (ORDER BY (meta->>'source_lufs')::float8) FILTER (WHERE meta ? 'source_lufs')
		FROM o GROUP BY system_id ORDER BY system_id`, ids)
	if err != nil {
		return nil, err
	}
	requested := map[string]bool{}
	for _, x := range m.Variants {
		var meta struct {
			Duration string `json:"duration"`
		}
		_ = json.Unmarshal(x.Meta, &meta)
		requested[x.ID] = meta.Duration == "requested"
	}
	for rows.Next() {
		var o observedOutput
		if err := rows.Scan(&o.System, &o.Outputs, &o.MinS, &o.MedianS, &o.MaxS, &o.Lossless, &o.Lossy, &o.Rates, &o.Channels, &o.LUFS); err != nil {
			rows.Close()
			return nil, err
		}
		o.Requested = requested[o.System]
		observed = append(observed, o)
	}
	rows.Close()
	if len(observed) > 0 {
		at := map[string]int{}
		for i := range observed {
			observed[i].Flags = map[string]int{}
			at[observed[i].System] = i
		}
		rows, err = s.db.Query(ctx, `SELECT system_id, count(*), max((meta->'checks'->>'v')::int)
			FROM outputs WHERE system_id = ANY($1) AND meta ? 'checks' GROUP BY system_id`, ids)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var sys string
			var n, v int
			if err := rows.Scan(&sys, &n, &v); err != nil {
				rows.Close()
				return nil, err
			}
			if i, ok := at[sys]; ok {
				observed[i].Checked, observed[i].ChecksVersion = n, v
			}
		}
		rows.Close()
		rows, err = s.db.Query(ctx, `SELECT o.system_id, f, count(*) FROM outputs o,
				jsonb_array_elements_text(o.meta->'checks'->'flags') f
			WHERE o.system_id = ANY($1) GROUP BY 1, 2`, ids)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var sys, f string
			var n int
			if err := rows.Scan(&sys, &f, &n); err != nil {
				rows.Close()
				return nil, err
			}
			if i, ok := at[sys]; ok {
				observed[i].Flags[f] = n
			}
		}
		rows.Close()
	}
	out["observed"] = observed

	// Counted battles only, the same ones the leaderboards rate: people's votes,
	// between systems still in the experiment. Battles between two variants of
	// this model are left out: they compare the model with itself.
	h2h := []opponent{}
	rows, err = s.db.Query(ctx, `WITH counted AS (
			SELECT oa.system_id a, ob.system_id b, bt.choice FROM battles bt
			JOIN outputs oa ON oa.id = bt.output_a JOIN outputs ob ON ob.id = bt.output_b
			JOIN experiments e ON e.id = bt.experiment_id JOIN users u ON u.id = bt.user_id
			WHERE bt.voted_at IS NOT NULL AND bt.choice IS NOT NULL AND u.kind = 'person'
				AND oa.system_id = ANY(e.systems) AND ob.system_id = ANY(e.systems)
				AND (oa.system_id = ANY($1) OR ob.system_id = ANY($1))
				AND NOT (oa.system_id = ANY($1) AND ob.system_id = ANY($1))),
		sided AS (
			SELECT CASE WHEN a = ANY($1) THEN b ELSE a END opp,
				CASE WHEN choice IN ('tie', 'both_bad') THEN 'tie'
					WHEN (choice = 'a') = (a = ANY($1)) THEN 'win' ELSE 'loss' END res
			FROM counted)
		SELECT coalesce(sy.model_id, sy.id), coalesce(m.name, sy.name), sy.model_id IS NOT NULL,
			coalesce(sy.meta->>'logo', m.meta->>'logo', v.meta->>'logo'),
			count(*) FILTER (WHERE res = 'win'), count(*) FILTER (WHERE res = 'loss'), count(*) FILTER (WHERE res = 'tie')
		FROM sided JOIN systems sy ON sy.id = sided.opp
		LEFT JOIN models m ON m.id = sy.model_id LEFT JOIN vendors v ON v.id = m.vendor_id
		GROUP BY 1, 2, 3, 4 ORDER BY count(*) DESC, 2`, ids)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var o opponent
		if err := rows.Scan(&o.ID, &o.Name, &o.Model, &o.Logo, &o.Wins, &o.Losses, &o.Ties); err != nil {
			rows.Close()
			return nil, err
		}
		h2h = append(h2h, o)
	}
	rows.Close()
	out["headToHead"] = h2h

	relations := []relation{}
	rows, err = s.db.Query(ctx, `SELECT r->>'type', 'out', o.id, o.name, v.name, coalesce(o.meta->>'logo', v.meta->>'logo'), r->>'note'
			FROM models me, jsonb_array_elements(coalesce(me.meta->'relations', '[]')) r
			JOIN models o ON o.id = r->>'model' JOIN vendors v ON v.id = o.vendor_id WHERE me.id = $1
		UNION ALL
		SELECT r->>'type', 'in', o.id, o.name, v.name, coalesce(o.meta->>'logo', v.meta->>'logo'), r->>'note'
			FROM models o JOIN vendors v ON v.id = o.vendor_id, jsonb_array_elements(coalesce(o.meta->'relations', '[]')) r
			WHERE r->>'model' = $1`, m.ID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var x relation
		var dir string
		if err := rows.Scan(&x.Type, &dir, &x.ID, &x.Name, &x.VendorName, &x.Logo, &x.Note); err != nil {
			rows.Close()
			return nil, err
		}
		if dir == "in" {
			x.Type = inverse[x.Type]
		}
		relations = append(relations, x)
	}
	rows.Close()
	out["relations"] = relations

	var c community
	if err := s.db.QueryRow(ctx, `SELECT count(*) FILTER (WHERE status = 'using'), count(*) FILTER (WHERE status = 'tried'),
			count(*) FILTER (WHERE status = 'want'), count(*) FILTER (WHERE request)
		FROM model_interest mi JOIN users u ON u.id = mi.user_id WHERE mi.model_id = $1 AND u.kind = 'person'`, m.ID).
		Scan(&c.Using, &c.Tried, &c.Want, &c.Requests); err != nil {
		return nil, err
	}
	if u, err := s.currentUser(r); err == nil && u != nil && u.Kind == "person" {
		st := interestState{}
		err := s.db.QueryRow(ctx, `SELECT status, request FROM model_interest WHERE user_id = $1 AND model_id = $2`, u.ID, m.ID).Scan(&st.Status, &st.Request)
		if err != nil && !isNotFound(err) {
			return nil, err
		}
		c.Mine = &st
	}
	out["community"] = c
	return out, nil
}

// setInterest: PUT /api/models/{vendor}/{name}/interest, a judge's own relation
// to a model ({"status": "using" | "tried" | "want" | null, "request": bool}).
func (s *Server) setInterest(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	if u.Kind != "person" {
		writeErr(w, http.StatusForbidden, "people_only", "Only registered judges can mark models they use.")
		return
	}
	var body interestState
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Send a status and whether you request a benchmark.")
		return
	}
	if body.Status != nil && *body.Status != "using" && *body.Status != "tried" && *body.Status != "want" {
		writeErr(w, http.StatusBadRequest, "bad_status", "Status is using, tried, want or null.")
		return
	}
	ctx := r.Context()
	id := r.PathValue("vendor") + "/" + r.PathValue("name")
	var exists bool
	if err := s.db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM models WHERE id = $1)`, id).Scan(&exists); err != nil {
		s.internal(w, err)
		return
	} else if !exists {
		writeErr(w, http.StatusNotFound, "not_found", "No such model.")
		return
	}
	var err error
	if body.Status == nil && !body.Request {
		_, err = s.db.Exec(ctx, `DELETE FROM model_interest WHERE user_id = $1 AND model_id = $2`, u.ID, id)
	} else {
		_, err = s.db.Exec(ctx, `INSERT INTO model_interest (user_id, model_id, status, request) VALUES ($1, $2, $3, $4)
			ON CONFLICT (user_id, model_id) DO UPDATE SET status = EXCLUDED.status, request = EXCLUDED.request, updated_at = now()`,
			u.ID, id, body.Status, body.Request)
	}
	if err != nil {
		s.internal(w, err)
		return
	}
	var c community
	if err := s.db.QueryRow(ctx, `SELECT count(*) FILTER (WHERE status = 'using'), count(*) FILTER (WHERE status = 'tried'),
			count(*) FILTER (WHERE status = 'want'), count(*) FILTER (WHERE request)
		FROM model_interest mi JOIN users u ON u.id = mi.user_id WHERE mi.model_id = $1 AND u.kind = 'person'`, id).
		Scan(&c.Using, &c.Tried, &c.Want, &c.Requests); err != nil {
		s.internal(w, err)
		return
	}
	c.Mine = &body
	writeJSON(w, http.StatusOK, c)
}
