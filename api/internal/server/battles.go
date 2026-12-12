package server

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// maxComment matches the battles.comment check in the database.
const maxComment = 2000

// Matchmaking rules (see spec: listening arena):
//   - both outputs answer the same brief and come from different systems;
//   - system pairs with fewer votes are favoured, so comparisons stay connected;
//   - a listener never gets the same pair of outputs twice;
//   - an unanswered battle is returned again on reload. The listener can put it
//     back ("New battle", changed preferences: the pair may come again later)
//     or skip it (Skip: that pair is never dealt to them again). Both are
//     recorded in the admin log and neither counts. A battle left unanswered
//     past pendingBattleTTL is abandoned and, like a put-back, may come again;
//   - without a chosen experiment, the task is random: a random active
//     experiment that still has pairs this listener has not heard.
// The heavier statistics (uncertainty-driven pairing) will come from the workers.

const pendingBattleTTL = time.Hour

type protocolConfig struct {
	Kind     string   `json:"kind"`
	Question string   `json:"question"`
	Choices  []string `json:"choices"`
	Reasons  []string `json:"reasons"`
	// How to judge, for listeners who aren't musicians: summary, good, reasons, tip.
	Guide json.RawMessage `json:"guide,omitempty"`
	// A second, required question rated as its own dimension (adherence).
	Secondary *struct {
		ID       string   `json:"id"`
		Question string   `json:"question"`
		Choices  []string `json:"choices"`
	} `json:"secondary,omitempty"`
	Rules struct {
		RequireListenSeconds float64 `json:"require_listen_seconds"`
		// Set: a side may be marked unlistenable after this many seconds of it.
		UnlistenableListenSeconds *float64 `json:"unlistenable_listen_seconds,omitempty"`
	} `json:"rules"`
}

type battleSide struct {
	URL       string  `json:"url"`
	DurationS float64 `json:"durationS"`
	// Waveform: loudness per slice of the track, 0–100, computed at import.
	Peaks []int `json:"peaks,omitempty"`
}

type battleResp struct {
	ID         string         `json:"id"`
	Experiment string         `json:"experiment"`
	Task       string         `json:"task"`       // task title, e.g. Lyrics-to-song
	FamilySlug string         `json:"familySlug"` // for the leaderboard link
	Brief      map[string]any `json:"brief"`
	A          battleSide     `json:"a"`
	B          battleSide     `json:"b"`
	Protocol   protocolConfig `json:"protocol"`
}

func (s *Server) loadProtocol(r *http.Request, experiment string) (protocolConfig, string, error) {
	var raw []byte
	var status string
	err := s.db.QueryRow(r.Context(), `SELECT p.config, e.status FROM experiments e JOIN tasks t ON t.id = e.task_id
		JOIN protocols p ON p.id = t.protocol WHERE e.id = $1`, experiment).Scan(&raw, &status)
	var pc protocolConfig
	if err == nil {
		err = json.Unmarshal(raw, &pc)
	}
	return pc, status, err
}

func (s *Server) battleByID(r *http.Request, id string, pc protocolConfig) (*battleResp, error) {
	b := &battleResp{ID: id, Protocol: pc}
	var title, prompt string
	var meta, peaksA, peaksB, supplied []byte
	err := s.db.QueryRow(r.Context(), `SELECT b.experiment_id, t.title, f.slug, br.title, br.prompt, br.meta,
		coalesce(t.config->'inputs'->'supplied', '["prompt"]'),
		oa.audio_key, oa.duration_s, coalesce(oa.meta->'peaks', 'null'),
		ob.audio_key, ob.duration_s, coalesce(ob.meta->'peaks', 'null')
		FROM battles b JOIN briefs br ON br.id = b.brief_id
		JOIN experiments e ON e.id = b.experiment_id JOIN tasks t ON t.id = e.task_id
		JOIN families f ON f.code = t.family_code
		JOIN outputs oa ON oa.id = b.output_a JOIN outputs ob ON ob.id = b.output_b
		WHERE b.id = $1`, id).Scan(&b.Experiment, &b.Task, &b.FamilySlug, &title, &prompt, &meta, &supplied,
		&b.A.URL, &b.A.DurationS, &peaksA, &b.B.URL, &b.B.DurationS, &peaksB)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(peaksA, &b.A.Peaks)
	_ = json.Unmarshal(peaksB, &b.B.Peaks)
	b.A.URL, b.B.URL = mediaURL(b.A.URL), mediaURL(b.B.URL)
	// Voters see the request exactly as the systems got it: the fields the task
	// supplies (task.inputs.supplied), nothing more.
	var fields []string
	_ = json.Unmarshal(supplied, &fields)
	var m map[string]any
	_ = json.Unmarshal(meta, &m)
	b.Brief = map[string]any{}
	for _, k := range fields {
		switch k {
		case "prompt":
			b.Brief["prompt"] = prompt
		case "title":
			b.Brief["title"] = title
		case "mix":
			// The song the two sides were separated from, as MIB imported it: played
			// as the reference beside them.
			if mix, err := s.briefMix(r, m); err == nil && mix != nil {
				b.Brief["mix"] = mix
			}
		case "score":
			// The score both sides render: its ABC (shown as notation) and the
			// experiment's reference rendering of it (MIB playing it plainly).
			if sc, ok := m["score"].(map[string]any); ok {
				out := map[string]any{"abc": sc["abc"]}
				if ref, err := s.referenceTake(r, b.Experiment, id); err == nil && ref != nil {
					out["reference"] = ref
				}
				b.Brief["score"] = out
			}
		default:
			if v, ok := m[k]; ok {
				b.Brief[k] = v
			}
		}
	}
	return b, nil
}

// referenceTake is the experiment's reference rendering (experiments.config.reference,
// never battled) of the battle's brief: its first take, as the web plays it.
func (s *Server) referenceTake(r *http.Request, experiment, battleID string) (map[string]any, error) {
	var key string
	var dur float64
	var peaks []byte
	err := s.db.QueryRow(r.Context(), `SELECT o.audio_key, o.duration_s, coalesce(o.meta->'peaks', 'null')
		FROM battles b JOIN experiments e ON e.id = b.experiment_id
		JOIN outputs o ON o.experiment_id = e.id AND o.brief_id = b.brief_id AND o.system_id = e.config->>'reference'
		WHERE b.id = $1 AND e.id = $2 ORDER BY o.take LIMIT 1`, battleID, experiment).Scan(&key, &dur, &peaks)
	if err != nil {
		return nil, err
	}
	var p any
	_ = json.Unmarshal(peaks, &p)
	return map[string]any{"url": mediaURL(key), "durationS": dur, "peaks": p}, nil
}

// briefMix finds the imported output a brief's mix names (meta.mix.output) and
// returns it as the web plays it: its URL, length and waveform.
func (s *Server) briefMix(r *http.Request, meta map[string]any) (map[string]any, error) {
	mix, _ := meta["mix"].(map[string]any)
	o, _ := mix["output"].(map[string]any)
	if o == nil {
		return nil, nil
	}
	take, _ := o["take"].(float64)
	var key string
	var dur float64
	var peaks []byte
	err := s.db.QueryRow(r.Context(), `SELECT audio_key, duration_s, coalesce(meta->'peaks', 'null') FROM outputs
		WHERE experiment_id = $1 AND system_id = $2 AND brief_id = $3 AND take = $4`,
		o["experiment"], o["system"], o["brief"], int(take)).Scan(&key, &dur, &peaks)
	if err != nil {
		return nil, err
	}
	var p any
	_ = json.Unmarshal(peaks, &p)
	return map[string]any{"url": mediaURL(key), "durationS": dur, "peaks": p}, nil
}

type candidate struct {
	id, system, brief string
}

func (s *Server) nextBattle(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(r)
	var body struct {
		Experiment string   `json:"experiment"` // optional: empty picks a random active experiment
		Weights    string   `json:"weights"`    // optional: "open" deals only pairs of open-weight systems
		Tasks      []string `json:"tasks"`      // optional: only active experiments of these tasks (categories); empty is every one
		Systems    []string `json:"systems"`    // optional: only battles with one of these systems on a side, against anyone
		Versus     []string `json:"versus"`     // optional, with systems: the other side is one of these
	}
	_ = readJSON(r, &body)
	if need, err := s.needsRules(r, u); err != nil {
		s.internal(w, err)
		return
	} else if need {
		writeErr(w, http.StatusForbidden, "rules", "Agree to the community rules before your first battle.")
		return
	}
	if body.Weights != "" && body.Weights != "open" {
		writeErr(w, http.StatusBadRequest, "bad_weights", `weights is "open" or empty.`)
		return
	}
	openOnly := body.Weights == "open"
	match := pairFilter(body.Systems, body.Versus)
	if len(body.Systems) == 0 {
		body.Versus = nil // versus means against the systems under test
	}

	// Which experiments may deal: the chosen one, or every active one.
	var exps []string
	if body.Experiment != "" {
		pc, status, err := s.loadProtocol(r, body.Experiment)
		if isNotFound(err) {
			writeErr(w, http.StatusNotFound, "not_found", "No such experiment.")
			return
		} else if err != nil {
			s.internal(w, err)
			return
		}
		if status != "active" || pc.Kind == "reference" {
			writeErr(w, http.StatusConflict, "not_active", "This experiment is not collecting votes.")
			return
		}
		exps = []string{body.Experiment}
	} else {
		rows, err := s.db.Query(ctx, `SELECT id FROM experiments WHERE status = 'active' AND `+votable("experiments")+`
			AND (coalesce(cardinality($1::text[]), 0) = 0 OR task_id = ANY($1))`, body.Tasks)
		if err != nil {
			s.internal(w, err)
			return
		}
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				s.internal(w, err)
				return
			}
			exps = append(exps, id)
		}
		rows.Close()
		if len(exps) == 0 && len(body.Tasks) > 0 {
			writeErr(w, http.StatusNotFound, "none_active", "None of the categories you chose is collecting votes right now. Change your battle preferences for more.")
			return
		} else if len(exps) == 0 {
			writeErr(w, http.StatusNotFound, "none_active", "No experiment is collecting votes right now.")
			return
		}
	}

	// 1. Return an unanswered, unskipped battle, if any (with only open-weight
	// systems in it when the listener asked for those).
	var pending string
	err := s.db.QueryRow(ctx, `SELECT b.id::text FROM battles b
		JOIN outputs oa ON oa.id = b.output_a JOIN systems sa ON sa.id = oa.system_id
		JOIN outputs ob ON ob.id = b.output_b JOIN systems sb ON sb.id = ob.system_id
		WHERE b.user_id = $1 AND b.experiment_id = ANY($2)
		AND b.voted_at IS NULL AND b.skipped_at IS NULL AND b.put_back_at IS NULL AND b.created_at > $3
		AND (NOT $4 OR (sa.weights = 'open' AND sb.weights = 'open'))
		AND (coalesce(cardinality($5::text[]), 0) = 0 OR (coalesce(cardinality($6::text[]), 0) = 0 AND (sa.id = ANY($5) OR sb.id = ANY($5)))
			OR (sa.id = ANY($5) AND sb.id = ANY($6)) OR (sb.id = ANY($5) AND sa.id = ANY($6)))
		ORDER BY b.created_at DESC LIMIT 1`,
		u.ID, exps, time.Now().Add(-pendingBattleTTL), openOnly, body.Systems, body.Versus).Scan(&pending)
	if err == nil {
		s.sendBattle(w, r, pending, http.StatusOK)
		return
	} else if !isNotFound(err) {
		s.internal(w, err)
		return
	}

	// 2. A new battle from every category allowed, mixed. A category's chance
	// follows how many of its songs this listener has not heard yet, so a big
	// category, or one with new songs, comes up as often as its size calls for.
	// First only briefs they have not had lately; failing that, a recent one,
	// the latest least likely.
	recent, err := s.recentBriefs(ctx, u.ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	for _, fresh := range []bool{true, false} {
		var pools []dealPool
		var total float64
		for _, exp := range exps {
			p, err := s.dealOptions(ctx, u.ID, exp, openOnly, match, recent, fresh)
			if err != nil {
				s.internal(w, err)
				return
			}
			if len(p.opts) > 0 {
				pools = append(pools, p)
				total += p.weight
			}
		}
		if len(pools) == 0 {
			continue
		}
		pick := rand.Float64() * total
		chosen := pools[len(pools)-1]
		for _, p := range pools {
			if pick -= p.weight; pick <= 0 {
				chosen = p
				break
			}
		}
		id, err := s.insertBattle(ctx, u.ID, chosen.experiment, pickOption(chosen.opts))
		if err != nil {
			s.internal(w, err)
			return
		}
		s.sendBattle(w, r, id, http.StatusCreated)
		return
	}
	if openOnly || len(body.Tasks) > 0 || match != nil {
		writeErr(w, http.StatusNotFound, "exhausted", "You have heard every pair your battle preferences allow for now. Thank you! Change them for more.")
		return
	}
	writeErr(w, http.StatusNotFound, "exhausted", "You have heard every pair there is for now. Thank you!")
}

func (s *Server) sendBattle(w http.ResponseWriter, r *http.Request, id string, status int) {
	var exp string
	if err := s.db.QueryRow(r.Context(), `SELECT experiment_id FROM battles WHERE id = $1`, id).Scan(&exp); err != nil {
		s.internal(w, err)
		return
	}
	pc, _, err := s.loadProtocol(r, exp)
	if err != nil {
		s.internal(w, err)
		return
	}
	resp, err := s.battleByID(r, id, pc)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, status, resp)
}

// recentBattles is how many of a listener's latest battles count as recent:
// their briefs are not dealt again while another brief is available.
const recentBattles = 6

// recentBriefs maps the briefs of the listener's latest battles (any experiment,
// answered or not) to how recent they are: 1 is the latest.
func (s *Server) recentBriefs(ctx context.Context, userID string) (map[string]int, error) {
	rows, err := s.db.Query(ctx, `SELECT brief_id FROM battles WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`, userID, recentBattles)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int{}
	for n := 1; rows.Next(); n++ {
		var b string
		if err := rows.Scan(&b); err != nil {
			return nil, err
		}
		if _, ok := out[b]; !ok {
			out[b] = n
		}
	}
	return out, rows.Err()
}

// dealOption is a pair of songs (outputs of one brief) that could be dealt, and its weight.
type dealOption struct {
	a, b   candidate
	weight float64
}

// dealPool is one experiment's options for the listener. weight is the
// experiment's chance against the others: 1 + the songs in it the listener has
// not heard yet.
type dealPool struct {
	experiment string
	opts       []dealOption
	weight     float64
}

// dealOptions lists every pair of songs one experiment could deal the listener
// now. With fresh, briefs in recent are left out; without it they are allowed,
// the more recent the less likely. A pair's weight favours system pairs with
// fewer votes, so comparisons stay connected, and songs with fewer votes, so new
// songs are heard soon after they arrive.
func (s *Server) dealOptions(ctx context.Context, userID, experiment string, openOnly bool, match func(a, b string) bool, recent map[string]int, fresh bool) (dealPool, error) {
	pool := dealPool{experiment: experiment}
	// Candidate outputs, grouped by brief. Only systems the experiment lists:
	// outputs of a system that was taken out (kept for the record) are never offered.
	rows, err := s.db.Query(ctx, `SELECT o.id::text, o.system_id, o.brief_id FROM outputs o
		JOIN experiments e ON e.id = o.experiment_id
		JOIN systems s ON s.id = o.system_id
		WHERE o.experiment_id = $1 AND o.system_id = ANY(e.systems) AND (NOT $2 OR s.weights = 'open')`, experiment, openOnly)
	if err != nil {
		return pool, err
	}
	byBrief := map[string][]candidate{}
	for rows.Next() {
		var c candidate
		if err := rows.Scan(&c.id, &c.system, &c.brief); err != nil {
			rows.Close()
			return pool, err
		}
		byBrief[c.brief] = append(byBrief[c.brief], c)
	}
	rows.Close()

	// Votes per system pair and per song, from everyone.
	pairVotes := map[[2]string]int{}
	songVotes := map[string]int{}
	rows, err = s.db.Query(ctx, `SELECT b.output_a::text, b.output_b::text, oa.system_id, ob.system_id FROM battles b
		JOIN outputs oa ON oa.id = b.output_a JOIN outputs ob ON ob.id = b.output_b
		WHERE b.experiment_id = $1 AND b.voted_at IS NOT NULL`, experiment)
	if err != nil {
		return pool, err
	}
	for rows.Next() {
		var oa, ob, a, b string
		if err := rows.Scan(&oa, &ob, &a, &b); err != nil {
			rows.Close()
			return pool, err
		}
		pairVotes[sysPair(a, b)]++
		songVotes[oa]++
		songVotes[ob]++
	}
	rows.Close()

	// Output pairs this listener was already dealt (voted, skipped, or open right
	// now: none is dealt to them again; put-back and abandoned ones may be), and
	// the songs they have heard (in a battle they voted on).
	seen := map[[2]string]bool{}
	heard := map[string]bool{}
	rows, err = s.db.Query(ctx, `SELECT output_a::text, output_b::text, voted_at IS NOT NULL FROM battles WHERE user_id = $1 AND experiment_id = $2
		AND (voted_at IS NOT NULL OR skipped_at IS NOT NULL OR (put_back_at IS NULL AND created_at > $3))`,
		userID, experiment, time.Now().Add(-pendingBattleTTL))
	if err != nil {
		return pool, err
	}
	for rows.Next() {
		var a, b string
		var voted bool
		if err := rows.Scan(&a, &b, &voted); err != nil {
			rows.Close()
			return pool, err
		}
		seen[sysPair(a, b)] = true
		if voted {
			heard[a], heard[b] = true, true
		}
	}
	rows.Close()

	// A song with no votes yet counts fully; one with many hardly adds to its pair.
	novelty := func(id string) float64 { return 1 / float64(1+songVotes[id]) }
	unheard := map[string]bool{}
	for _, cs := range byBrief {
		for i := range cs {
			for j := i + 1; j < len(cs); j++ {
				if cs[i].system == cs[j].system || seen[sysPair(cs[i].id, cs[j].id)] {
					continue
				}
				// The listener's focus: a system under test on a side (against a versus system, if chosen).
				if match != nil && !match(cs[i].system, cs[j].system) {
					continue
				}
				wgt := 1 / float64(1+pairVotes[sysPair(cs[i].system, cs[j].system)])
				wgt *= 0.2 + (novelty(cs[i].id)+novelty(cs[j].id))/2
				if n, ok := recent[cs[i].brief]; ok {
					if fresh {
						continue
					}
					wgt *= float64(n) / float64(recentBattles+1) // the latest brief least likely
				}
				pool.opts = append(pool.opts, dealOption{cs[i], cs[j], wgt})
				for _, c := range []candidate{cs[i], cs[j]} {
					if !heard[c.id] {
						unheard[c.id] = true
					}
				}
			}
		}
	}
	pool.weight = 1 + float64(len(unheard))
	return pool, nil
}

// pickOption draws one option, in proportion to its weight.
func pickOption(opts []dealOption) dealOption {
	var total float64
	for _, o := range opts {
		total += o.weight
	}
	pick := rand.Float64() * total
	for _, o := range opts {
		if pick -= o.weight; pick <= 0 {
			return o
		}
	}
	return opts[len(opts)-1]
}

// insertBattle deals the chosen pair to the listener, A and B in random order.
func (s *Server) insertBattle(ctx context.Context, userID, experiment string, o dealOption) (string, error) {
	a, b := o.a, o.b
	if rand.IntN(2) == 0 {
		a, b = b, a
	}
	var id string
	err := s.db.QueryRow(ctx, `INSERT INTO battles (experiment_id, user_id, brief_id, output_a, output_b)
		VALUES ($1, $2, $3, $4, $5) RETURNING id::text`, experiment, userID, a.brief, a.id, b.id).Scan(&id)
	return id, err
}

// skipBattle records that the listener skipped this battle on purpose (Skip):
// it never counts, and its pair of outputs is never dealt to them again.
func (s *Server) skipBattle(w http.ResponseWriter, r *http.Request) {
	s.leaveBattle(w, r, "skipped_at")
}

// putBackBattle sets an unanswered battle aside ("New battle", changed
// preferences). It never counts, and its pair may be dealt to the listener again.
func (s *Server) putBackBattle(w http.ResponseWriter, r *http.Request) {
	s.leaveBattle(w, r, "put_back_at")
}

func (s *Server) leaveBattle(w http.ResponseWriter, r *http.Request, column string) {
	tag, err := s.db.Exec(r.Context(), `UPDATE battles SET `+column+` = now()
		WHERE id = $1 AND user_id = $2 AND voted_at IS NULL AND skipped_at IS NULL AND put_back_at IS NULL`, r.PathValue("id"), userFrom(r).ID)
	if err != nil {
		s.internal(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, http.StatusConflict, "not_open", "This battle is already voted on, skipped or put back.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func sysPair(a, b string) [2]string {
	if a > b {
		a, b = b, a
	}
	return [2]string{a, b}
}

func (s *Server) vote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(r)
	var body struct {
		Choice string `json:"choice"`
		// Answer to the protocol's secondary question (which follows the request more closely).
		Adherence string   `json:"adherence"`
		Reasons   []string `json:"reasons"`
		ListenA   float64  `json:"listenA"`
		ListenB   float64  `json:"listenB"`
		// "a", "b" or "both": the side(s) the listener marked unlistenable.
		Unlistenable string `json:"unlistenable"`
		// Why, in the listener's own words. Optional for people, required for AI judges.
		Comment string `json:"comment"`
		// What the web player played of each track (see cleanListening).
		Listening json.RawMessage `json:"listening"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid vote.")
		return
	}
	var experiment string
	var votedAt *time.Time
	err := s.db.QueryRow(ctx, `SELECT experiment_id, voted_at FROM battles WHERE id = $1 AND user_id = $2`,
		r.PathValue("id"), u.ID).Scan(&experiment, &votedAt)
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such battle.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	if votedAt != nil {
		writeErr(w, http.StatusConflict, "already_voted", "You already voted in this battle.")
		return
	}
	pc, status, err := s.loadProtocol(r, experiment)
	if err != nil {
		s.internal(w, err)
		return
	}
	if status != "active" {
		writeErr(w, http.StatusConflict, "not_active", "This experiment is no longer collecting votes.")
		return
	}
	if !slices.Contains(pc.Choices, body.Choice) {
		writeErr(w, http.StatusBadRequest, "bad_choice", "Invalid choice.")
		return
	}
	var adherence *string
	if pc.Secondary != nil {
		if !slices.Contains(pc.Secondary.Choices, body.Adherence) {
			writeErr(w, http.StatusBadRequest, "bad_adherence", "Say which song follows the request more closely.")
			return
		}
		adherence = &body.Adherence
	}
	// "What made the difference": tags from the protocol's list, matched
	// without regard to case or spaces. An unknown tag is an error naming the
	// allowed ones, so an AI judge learns the list instead of losing the tag.
	reasons := []string{}
	for _, x := range body.Reasons {
		i := slices.IndexFunc(pc.Reasons, func(r string) bool { return strings.EqualFold(r, strings.TrimSpace(x)) })
		if i < 0 {
			writeErr(w, http.StatusBadRequest, "bad_reason", fmt.Sprintf("Unknown reason %q. Use only these: %s.", x, strings.Join(pc.Reasons, ", ")))
			return
		}
		if !slices.Contains(reasons, pc.Reasons[i]) {
			reasons = append(reasons, pc.Reasons[i])
		}
	}
	var comment *string
	if c := strings.TrimSpace(body.Comment); c != "" {
		if utf8.RuneCountInString(c) > maxComment {
			writeErr(w, http.StatusBadRequest, "comment_long", fmt.Sprintf("Keep the comment under %d characters.", maxComment))
			return
		}
		comment = &c
	}
	// AI judges, and anyone voting through a chat app (MCP), listen through a
	// model, outside any player, so the listen-time rules (measured by the web
	// player) do not apply to them; a written reason is required instead.
	viaMCP := isMCPCall(ctx)
	service := u.Kind == "service" || viaMCP
	if service && (comment == nil || utf8.RuneCountInString(*comment) < 10) {
		writeErr(w, http.StatusBadRequest, "comment_required", "Votes by a model must say briefly why it chose as it did.")
		return
	}
	var unlistenable *string
	if body.Unlistenable == "" {
		if min := pc.Rules.RequireListenSeconds; !service && (body.ListenA < min || body.ListenB < min) {
			writeErr(w, http.StatusBadRequest, "listen_more", "Please listen to both tracks before voting.")
			return
		}
	} else {
		// Marking a side unlistenable decides the vote: the other side wins, or both are bad.
		implied := map[string]string{"a": "b", "b": "a", "both": "both_bad"}[body.Unlistenable]
		if pc.Rules.UnlistenableListenSeconds == nil || implied == "" {
			writeErr(w, http.StatusBadRequest, "bad_unlistenable", "Invalid unlistenable mark.")
			return
		}
		if body.Choice != implied {
			writeErr(w, http.StatusBadRequest, "bad_choice", "An unlistenable side cannot win.")
			return
		}
		min := *pc.Rules.UnlistenableListenSeconds
		if !service && ((body.Unlistenable != "b" && body.ListenA < min) || (body.Unlistenable != "a" && body.ListenB < min)) {
			writeErr(w, http.StatusBadRequest, "listen_more", "Play a track before marking it unlistenable.")
			return
		}
		unlistenable = &body.Unlistenable
	}
	var listening []byte
	if !service {
		listening = cleanListening(body.Listening)
	}
	tag, err := s.db.Exec(ctx, `UPDATE battles SET choice = $1, reasons = $2, listen_a_s = $3, listen_b_s = $4, adherence = $7, unlistenable = $8, comment = $9, voted_at = now(),
		via = CASE WHEN $10 THEN 'mcp' END, listening = $11
		WHERE id = $5 AND user_id = $6 AND voted_at IS NULL AND skipped_at IS NULL AND put_back_at IS NULL`, body.Choice, reasons, body.ListenA, body.ListenB, r.PathValue("id"), u.ID, adherence, unlistenable, comment, viaMCP, listening)
	if err != nil {
		s.internal(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, http.StatusConflict, "already_voted", "You already voted in this battle.")
		return
	}
	// XP for judging (xp.go); a failure here never loses the vote, and the
	// award is idempotent, so it can be granted again later.
	if _, err := s.awardBattleXP(ctx, r.PathValue("id")); err != nil {
		s.log.Error("award xp", "battle", r.PathValue("id"), "err", err)
	}
	earned, err := s.awardVoteMilestones(ctx, u.ID)
	if err != nil {
		s.log.Error("award milestones", "user", u.ID, "err", err)
	}
	// Queue a ratings refresh (one queued job per experiment is enough). Guests'
	// votes are never rated, so theirs change nothing.
	if u.Kind != "guest" {
		_, _ = s.db.Exec(ctx, `INSERT INTO jobs (kind, payload, run_after)
			SELECT 'ratings', jsonb_build_object('experiment', $1::text), now() + interval '30 seconds'
			WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE kind = 'ratings' AND status = 'queued' AND payload->>'experiment' = $1::text)`, experiment)
	}

	rev, err := s.reveal(r, r.PathValue("id"))
	if err != nil {
		s.internal(w, err)
		return
	}
	// The two systems, the reason tags saved, and any achievement this vote earned.
	writeJSON(w, http.StatusOK, map[string]any{"a": rev["a"], "b": rev["b"], "reasons": reasons, "achievements": earned})
}

type revealSide struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Weights string  `json:"weights"`
	Logo    *string `json:"logo"`
	Variant *string `json:"variant,omitempty"`
}

// reveal names the systems behind a battle's two sides.
func (s *Server) reveal(r *http.Request, id string) (map[string]revealSide, error) {
	var a, b revealSide
	// Named as on leaderboards: the model ("YuE2-3B"), and the variant label ("Q8_0") apart.
	err := s.db.QueryRow(r.Context(), `SELECT sa.id, `+systemName("sa", "ma")+`, sa.weights, `+systemLogo("sa", "ma")+`, sa.variant,
			sb.id, `+systemName("sb", "mb")+`, sb.weights, `+systemLogo("sb", "mb")+`, sb.variant FROM battles b
		JOIN outputs oa ON oa.id = b.output_a JOIN systems sa ON sa.id = oa.system_id LEFT JOIN models ma ON ma.id = sa.model_id
		JOIN outputs ob ON ob.id = b.output_b JOIN systems sb ON sb.id = ob.system_id LEFT JOIN models mb ON mb.id = sb.model_id
		WHERE b.id = $1`, id).Scan(&a.ID, &a.Name, &a.Weights, &a.Logo, &a.Variant, &b.ID, &b.Name, &b.Weights, &b.Logo, &b.Variant)
	return map[string]revealSide{"a": a, "b": b}, err
}

var battleIDRe = regexp.MustCompile(`^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$`)

// battleID accepts a battle id with or without dashes (URLs use the 32 hex
// digits) and returns it in the form Postgres stores.
func battleID(v string) (string, bool) {
	v = strings.ToLower(v)
	if !battleIDRe.MatchString(v) {
		return "", false
	}
	v = strings.ReplaceAll(v, "-", "")
	return v[:8] + "-" + v[8:12] + "-" + v[12:16] + "-" + v[16:20] + "-" + v[20:], true
}

// publicBattle is one battle as anyone may see it at /battle/<id>. Its own
// listener gets it in full (and can vote while it is open). Others see a voted
// battle's request, both songs, the verdict and which systems made them, as the
// listener saw after voting. An open battle shows nothing of either. Comments
// are for editors only and never appear here.
type publicBattle struct {
	ID               string     `json:"id"`
	Experiment       string     `json:"experiment"`
	ExperimentStatus string     `json:"experimentStatus"`
	Task             string     `json:"task"`
	FamilySlug       string     `json:"familySlug"`
	User             string     `json:"user"`
	UserKind         string     `json:"userKind"`
	Mine             bool       `json:"mine"`
	Status           string     `json:"status"` // voted, open, skipped, put_back, abandoned
	CreatedAt        time.Time  `json:"createdAt"`
	VotedAt          *time.Time `json:"votedAt"`
	Choice           *string    `json:"choice"`
	Adherence        *string    `json:"adherence"`
	Reasons          []string   `json:"reasons"`
	Unlistenable     *string    `json:"unlistenable"`
	// An AI judge's written reasoning, public once it voted. People's comments stay with editors.
	Comment *string               `json:"comment,omitempty"`
	Battle  *battleResp           `json:"battle"` // the request and the songs, when visible
	Reveal  map[string]revealSide `json:"reveal"`
}

func (s *Server) getBattle(w http.ResponseWriter, r *http.Request) {
	id, ok := battleID(r.PathValue("id"))
	if !ok {
		writeErr(w, http.StatusNotFound, "not_found", "No such battle.")
		return
	}
	viewer, _ := s.currentUser(r) // signed out, or a bad key: a member of the public
	var b publicBattle
	var userID string
	var skipped, putBack *time.Time
	err := s.db.QueryRow(r.Context(), `SELECT bt.experiment_id, e.status, u.id::text, u.username, u.kind, bt.created_at, bt.voted_at,
			bt.skipped_at, bt.put_back_at, bt.choice, bt.adherence, coalesce(bt.reasons, '{}'), bt.unlistenable,
			CASE WHEN u.kind = 'service' AND bt.voted_at IS NOT NULL THEN bt.comment END
		FROM battles bt JOIN users u ON u.id = bt.user_id JOIN experiments e ON e.id = bt.experiment_id WHERE bt.id = $1`, id).
		Scan(&b.Experiment, &b.ExperimentStatus, &userID, &b.User, &b.UserKind, &b.CreatedAt, &b.VotedAt,
			&skipped, &putBack, &b.Choice, &b.Adherence, &b.Reasons, &b.Unlistenable, &b.Comment)
	if isNotFound(err) {
		writeErr(w, http.StatusNotFound, "not_found", "No such battle.")
		return
	} else if err != nil {
		s.internal(w, err)
		return
	}
	b.ID = strings.ReplaceAll(id, "-", "")
	b.Mine = viewer != nil && viewer.ID == userID
	switch {
	case b.VotedAt != nil:
		b.Status = "voted"
	case skipped != nil:
		b.Status = "skipped"
	case putBack != nil:
		b.Status = "put_back"
	case b.CreatedAt.After(time.Now().Add(-pendingBattleTTL)):
		b.Status = "open"
	default:
		b.Status = "abandoned"
	}
	pc, _, err := s.loadProtocol(r, b.Experiment)
	if err != nil {
		s.internal(w, err)
		return
	}
	full, err := s.battleByID(r, id, pc)
	if err != nil {
		s.internal(w, err)
		return
	}
	b.Task, b.FamilySlug = full.Task, full.FamilySlug
	if b.Mine || b.Status == "voted" {
		if !(b.Mine && b.Status == "open") {
			full.Protocol = protocolConfig{} // nothing to vote on
		}
		b.Battle = full
	}
	if b.Status == "voted" {
		if b.Reveal, err = s.reveal(r, id); err != nil {
			s.internal(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, b)
}

// votable is a SQL condition that keeps an experiment (table alias e) only when its
// protocol is decided by votes. Reference-scored experiments (F8: answers checked
// against a key) are never dealt as battles.
func votable(e string) string {
	return `(SELECT p.config->>'kind' FROM tasks vt JOIN protocols p ON p.id = vt.protocol WHERE vt.id = ` + e + `.task_id) IS DISTINCT FROM 'reference'`
}

// cleanListening checks what the web player says it played and returns it as
// stored (battles.listening), or nil if there is nothing usable. Only the known
// tracks are kept, each list is capped, and every stretch must be a real span of
// seconds, so a bad payload never costs the vote: it is just not kept.
func cleanListening(raw json.RawMessage) []byte {
	if len(raw) == 0 {
		return nil
	}
	type track struct {
		Heard [][]float64 `json:"heard,omitempty"`
		Trail [][]float64 `json:"trail,omitempty"`
	}
	var in map[string]track
	if json.Unmarshal(raw, &in) != nil {
		return nil
	}
	const maxSpans, maxS = 2000, 36000.0
	span := func(v []float64, n int) bool {
		if len(v) != n {
			return false
		}
		for _, x := range v {
			if math.IsNaN(x) || math.IsInf(x, 0) {
				return false
			}
		}
		return v[0] >= 0 && v[1] >= v[0] && v[1] <= maxS && (n < 3 || v[2] > 0)
	}
	out := map[string]track{}
	for _, k := range []string{"a", "b", "mix"} {
		t, ok := in[k]
		if !ok {
			continue
		}
		var c track
		for _, v := range t.Heard {
			if len(c.Heard) < maxSpans && span(v, 2) {
				c.Heard = append(c.Heard, []float64{round1(v[0]), round1(v[1])})
			}
		}
		for _, v := range t.Trail {
			if len(c.Trail) < maxSpans && span(v, 3) {
				c.Trail = append(c.Trail, []float64{round1(v[0]), round1(v[1]), math.Round(v[2])})
			}
		}
		if len(c.Heard) > 0 || len(c.Trail) > 0 {
			out[k] = c
		}
	}
	if len(out) == 0 {
		return nil
	}
	b, _ := json.Marshal(out)
	return b
}

func round1(x float64) float64 { return math.Round(x*10) / 10 }
