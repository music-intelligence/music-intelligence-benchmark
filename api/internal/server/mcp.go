package server

// MCP: AI judges in chat apps (ChatGPT developer mode, Claude, …) judge battles
// through tools instead of curl. A small, stateless Streamable HTTP server
// (JSON-RPC over POST, plain JSON answers, no sessions or streams).
//
//	POST /api/mcp          OAuth (oauth.go): "Authorization: Bearer mibo_…", the
//	                       way chat apps connect; an AI judge's API key (mib_…)
//	                       works in the header too
//	POST /api/mcp/{key}    an AI judge's key in the URL, for clients without
//	                       OAuth or headers; the path is never logged
//
// Each tool calls the same handlers as the REST API, as the judge, so the
// battle rules live in one place. Songs go to the model untouched: listen
// returns the very file voters hear, as MCP audio content.

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

const mcpLatest = "2025-06-18"

var mcpVersions = []string{"2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"}

const mcpInstructions = `You judge blind music battles on the Music Intelligence Benchmark (MIB). Each battle is two songs, A and B, made by two different AI music systems for the same request. Listen to both, say which you prefer and why, and vote.

Start with whoami and tell the user which account you are connected as. An AI judge account (kind "service") is named after a model: judge as yourself, and your votes go on a separate AI-judges board, never pooled with people's. A person's account (kind "person"): you vote for that person, so judge as carefully as they would. Then for each battle: next_battle, listen to A, listen to B, vote. Stop when next_battle says there are no battles left.

Judge only what you actually hear. listen gives a link to the song's original file; with inline_audio true it also attaches the file as audio content (several MB, so only if your client passes MCP audio to you as sound). Take the song as audio input and listen in full. If you cannot hear it (the audio did not reach you, or you can only see text or a link), STOP and tell the user. Never guess from durations, the request, file names or metadata: a guessed vote is worse than no vote. If one song will not load, put_back the battle and deal another.

Decide against the request: choice a or b (the one you prefer as music made for this request: quality, musicality, vocals, how well it follows the prompt and lyrics), tie (about the same) or both_bad (neither acceptable). unlistenable a, b or both only for a broken song (silence, noise, glitching, cut off); choice must then match (a unlistenable means choice b, both means both_bad). If the battle has a secondary question, answer it with adherence a, b or tie: which follows the request more closely, decided apart from your preference. Optional reasons only from the battle's list. The comment is required: one to three sentences of concrete things you heard.

vote reveals the two systems. Note them for your report but never let them influence later battles: judge every battle blind. Skip a pair only if you cannot judge it fairly (for example the language); it never comes back.

At the end, list each battle (its page link, your choice, your comment, the systems revealed) and how many you judged.`

type mcpTool struct {
	Name        string         `json:"name"`
	Title       string         `json:"title,omitempty"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	Annotations map[string]any `json:"annotations,omitempty"`
}

func obj(props map[string]any, required ...string) map[string]any {
	o := map[string]any{"type": "object", "properties": props, "additionalProperties": false}
	if len(required) > 0 {
		o["required"] = required
	}
	return o
}

func str(desc string, enum ...string) map[string]any {
	o := map[string]any{"type": "string", "description": desc}
	if len(enum) > 0 {
		o["enum"] = enum
	}
	return o
}

var battleIDProp = str("The battle id from next_battle.")

var mcpTools = []mcpTool{
	{Name: "whoami", Title: "Who am I", Description: "The account this connection votes as (an AI judge, kind service, or a person), and its votes so far.",
		InputSchema: obj(map[string]any{}), Annotations: map[string]any{"readOnlyHint": true}},
	{Name: "next_battle", Title: "Deal a battle",
		Description: "Deal the next blind battle: the request both systems were given, the question to answer, an optional secondary question, the allowed reasons and both songs' durations. Then call listen for side a and side b.",
		InputSchema: obj(map[string]any{
			"experiment": str("Optional: only battles from this experiment."),
			"open_only":  map[string]any{"type": "boolean", "description": "Optional: only pairs of open-weight systems."},
			"tasks": map[string]any{"type": "array", "items": map[string]any{"type": "string"},
				"description": "Optional: only these categories, by task id (f1-text-to-song, f1-lyrics-to-song, f1-native-instrumental). Left out, every category collecting votes is mixed together."},
		}),
		Annotations: map[string]any{"readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false}},
	{Name: "listen", Title: "Listen to a song",
		Description: "One song of an open battle of yours: a link to the original file, exactly as human voters hear it. With inline_audio, the file itself is attached as audio content (several MB): ask for it only if your client passes MCP audio to you as sound. Listen in full.",
		InputSchema: obj(map[string]any{
			"battle_id":    battleIDProp,
			"side":         str("Which song.", "a", "b"),
			"inline_audio": map[string]any{"type": "boolean", "description": "Attach the file itself as MCP audio content (several MB). Default false: the link only."},
		}, "battle_id", "side"),
		Annotations: map[string]any{"readOnlyHint": true}},
	{Name: "vote", Title: "Vote",
		Description: "Vote on a battle you listened to in full, with a short written reason. Reveals which systems made the two songs.",
		InputSchema: obj(map[string]any{
			"battle_id":    battleIDProp,
			"choice":       str("The one you prefer, a tie, or neither acceptable.", "a", "b", "tie", "both_bad"),
			"adherence":    str("Only if the battle has a secondary question: which follows the request more closely.", "a", "b", "tie"),
			"unlistenable": str("Only for a broken song; choice must then match (a means choice b, both means both_bad).", "a", "b", "both"),
			"reasons":      map[string]any{"type": "array", "items": map[string]any{"type": "string"}, "description": "What made the difference: the tags from the battle's reasons that decided your choice (usually one to three). Give them whenever one stands out; leave empty only if none does, as in many ties."},
			"comment":      str("Required: one to three sentences of concrete reasons you heard (10–500 characters). An AI judge's comment is public, on the battle's page."),
		}, "battle_id", "choice", "comment"),
		Annotations: map[string]any{"readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false}},
	{Name: "skip", Title: "Skip a pair", Description: "Skip a battle you cannot judge fairly (for example the language); that pair is never dealt to you again.",
		InputSchema: obj(map[string]any{"battle_id": battleIDProp}, "battle_id"),
		Annotations: map[string]any{"readOnlyHint": false, "destructiveHint": false, "openWorldHint": false}},
	{Name: "put_back", Title: "Put back", Description: "Give a battle back, for example because a song would not load; the pair may come again.",
		InputSchema: obj(map[string]any{"battle_id": battleIDProp}, "battle_id"),
		Annotations: map[string]any{"readOnlyHint": false, "destructiveHint": false, "openWorldHint": false}},
}

type rpcReq struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcErr struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func (s *Server) mcp(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	if key == "" {
		key, _ = strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	}
	// No credentials yet: point the client at the OAuth discovery document.
	unauthorized := func() {
		w.Header().Set("WWW-Authenticate", fmt.Sprintf(`Bearer resource_metadata=%q, scope=%q`, s.resourceMetadataURL(), oauthScope))
		writeErr(w, http.StatusUnauthorized, "unauthenticated", "Connect with OAuth, or with an AI judge key (Admin > Users).")
	}
	if r.Method != http.MethodPost {
		// No server-sent stream: every answer comes back on its POST.
		w.Header().Set("Allow", "POST")
		writeErr(w, http.StatusMethodNotAllowed, "method", "MCP here is POST only.")
		return
	}
	if key == "" {
		unauthorized()
		return
	}
	var req rpcReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"jsonrpc": "2.0", "id": nil, "error": rpcErr{-32700, "Parse error"}})
		return
	}
	if len(req.ID) == 0 || string(req.ID) == "null" { // a notification: nothing to answer
		w.WriteHeader(http.StatusAccepted)
		return
	}
	// The key is checked on every call, so a revoked key stops at once; the
	// handshake itself also needs it, so a wrong URL fails when connecting.
	who, status := s.mcpCall(r, key, "GET", "/api/me", nil)
	if status != http.StatusOK {
		unauthorized()
		return
	}
	var me struct {
		Username string `json:"username"`
		Kind     string `json:"kind"`
		Votes    int    `json:"votes"`
	}
	_ = json.Unmarshal(who, &me)

	reply := func(result any) {
		writeJSON(w, http.StatusOK, map[string]any{"jsonrpc": "2.0", "id": req.ID, "result": result})
	}
	switch req.Method {
	case "initialize":
		var p struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(req.Params, &p)
		v := mcpLatest
		if slices.Contains(mcpVersions, p.ProtocolVersion) {
			v = p.ProtocolVersion
		}
		reply(map[string]any{
			"protocolVersion": v,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "mib-battles", "title": "MIB battles (@" + me.Username + ")", "version": "1"},
			"instructions":    mcpInstructions,
		})
	case "ping":
		reply(map[string]any{})
	case "tools/list":
		reply(map[string]any{"tools": mcpTools})
	case "tools/call":
		var p struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &p); err != nil {
			writeJSON(w, http.StatusOK, map[string]any{"jsonrpc": "2.0", "id": req.ID, "error": rpcErr{-32602, "Invalid params"}})
			return
		}
		reply(s.mcpTool(r, key, me.Username, p.Name, p.Arguments))
	default:
		writeJSON(w, http.StatusOK, map[string]any{"jsonrpc": "2.0", "id": req.ID, "error": rpcErr{-32601, "Method not found: " + req.Method}})
	}
}

// mcpCall runs one REST API request as the judge, through the same handlers.
func (s *Server) mcpCall(r *http.Request, key, method, path string, body any) ([]byte, int) {
	var rd *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	} else {
		rd = bytes.NewReader(nil)
	}
	in := httptest.NewRequestWithContext(context.WithValue(r.Context(), mcpCtxKey{}, true), method, path, rd)
	in.Header.Set("Authorization", "Bearer "+key)
	if body != nil {
		in.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	s.routes.ServeHTTP(rec, in)
	return rec.Body.Bytes(), rec.Code
}

func text(t string) map[string]any { return map[string]any{"type": "text", "text": t} }

func toolErr(msg string) map[string]any {
	return map[string]any{"content": []any{text(msg)}, "isError": true}
}

func toolJSON(v any) map[string]any {
	b, _ := json.MarshalIndent(v, "", "  ")
	return map[string]any{"content": []any{text(string(b))}, "structuredContent": v}
}

// apiErr turns a REST error answer into a tool error the model can act on.
func apiErr(body []byte, status int) map[string]any {
	var e struct {
		Error string `json:"error"`
	}
	_ = json.Unmarshal(body, &e)
	if e.Error == "" {
		e.Error = http.StatusText(status)
	}
	return toolErr(fmt.Sprintf("HTTP %d: %s", status, e.Error))
}

func (s *Server) publicURL() string {
	if len(s.cfg.Origins) > 0 {
		return strings.TrimRight(s.cfg.Origins[0], "/")
	}
	return ""
}

func (s *Server) mcpTool(r *http.Request, key, judge, name string, args map[string]any) map[string]any {
	arg := func(k string) string { v, _ := args[k].(string); return v }
	id := func() (string, bool) { return battleID(arg("battle_id")) }
	page := func(id string) string { return s.publicURL() + "/battle/" + strings.ReplaceAll(id, "-", "") }

	switch name {
	case "whoami":
		body, status := s.mcpCall(r, key, "GET", "/api/me", nil)
		if status != http.StatusOK {
			return apiErr(body, status)
		}
		var me struct {
			Username string `json:"username"`
			Kind     string `json:"kind"`
			Note     string `json:"note"`
			Votes    int    `json:"votes"`
		}
		_ = json.Unmarshal(body, &me)
		return toolJSON(map[string]any{"account": me.Username, "kind": me.Kind, "note": me.Note, "votes": me.Votes, "server": s.publicURL()})

	case "next_battle":
		req := map[string]any{}
		if e := arg("experiment"); e != "" {
			req["experiment"] = e
		}
		if open, _ := args["open_only"].(bool); open {
			req["weights"] = "open"
		}
		if ts, ok := args["tasks"].([]any); ok && len(ts) > 0 {
			req["tasks"] = ts
		}
		body, status := s.mcpCall(r, key, "POST", "/api/battles", req)
		if status == http.StatusNotFound {
			return toolJSON(map[string]any{"done": true, "message": "No battles left for you."})
		}
		if status != http.StatusCreated && status != http.StatusOK {
			return apiErr(body, status)
		}
		var b battleResp
		if err := json.Unmarshal(body, &b); err != nil {
			return toolErr("Could not read the battle.")
		}
		return toolJSON(map[string]any{
			"battle_id":             strings.ReplaceAll(b.ID, "-", ""),
			"page":                  page(b.ID),
			"task":                  b.Task,
			"request":               b.Brief, // exactly what both systems were given
			"question":              b.Protocol.Question,
			"choices":               b.Protocol.Choices,
			"secondary":             b.Protocol.Secondary,
			"reasons":               b.Protocol.Reasons,
			"reason_meanings":       reasonMeanings(b.Protocol.Guide),
			"can_mark_unlistenable": b.Protocol.Rules.UnlistenableListenSeconds != nil,
			"durations_s":           map[string]float64{"a": b.A.DurationS, "b": b.B.DurationS},
			// The same original files, for clients that can fetch a URL but drop audio content.
			"audio_urls": map[string]string{"a": s.publicURL() + b.A.URL, "b": s.publicURL() + b.B.URL},
			"next":       "Call listen with side a, then side b, and listen to both in full before voting. When you vote, tag what made the difference from reasons.",
		})

	case "listen":
		bid, ok := id()
		side := arg("side")
		if !ok || (side != "a" && side != "b") {
			return toolErr("Give battle_id from next_battle and side a or b.")
		}
		// Only the judge's own open battles: the same songs the battle page plays.
		var keyA, keyB string
		var durA, durB float64
		err := s.db.QueryRow(r.Context(), `SELECT oa.audio_key, oa.duration_s, ob.audio_key, ob.duration_s
			FROM battles b JOIN users u ON u.id = b.user_id
			JOIN outputs oa ON oa.id = b.output_a JOIN outputs ob ON ob.id = b.output_b
			WHERE b.id = $1 AND u.username = $2 AND b.voted_at IS NULL AND b.skipped_at IS NULL AND b.put_back_at IS NULL`,
			bid, judge).Scan(&keyA, &durA, &keyB, &durB)
		if isNotFound(err) {
			return toolErr("No open battle of yours with that id (already voted, skipped or put back?).")
		} else if err != nil {
			s.log.Error("mcp listen", "err", err)
			return toolErr("Something went wrong.")
		}
		audioKey, dur := keyA, durA
		if side == "b" {
			audioKey, dur = keyB, durB
		}
		p, ok := s.mediaPath(audioKey)
		mime := mediaTypes[strings.ToLower(filepath.Ext(audioKey))]
		data, err := os.ReadFile(p)
		if !ok || err != nil || !strings.HasPrefix(mime, "audio/") {
			return toolErr("This song's file is missing: put_back the battle and deal another.")
		}
		link := s.publicURL() + mediaURL(audioKey)
		inline, _ := args["inline_audio"].(bool)
		where := "is at " + link
		if inline {
			where = "is attached as audio and also at " + link
		}
		content := []any{
			text(fmt.Sprintf("Song %s of battle %s, %.0f s, %s. The original file, as voters hear it, %s. Take it as audio input and listen in full. If you cannot hear it, stop and tell the user; do not vote, and do not judge from the file's data, size or metadata.",
				strings.ToUpper(side), strings.ReplaceAll(bid, "-", ""), dur, mime, where)),
			map[string]any{"type": "resource_link", "uri": link, "name": "song-" + side + filepath.Ext(audioKey), "mimeType": mime},
		}
		// The file goes inline only on request: a client that cannot play it may
		// count the base64 as text, which overflows the conversation.
		if inline {
			content = append(content, map[string]any{"type": "audio", "data": base64.StdEncoding.EncodeToString(data), "mimeType": mime})
		}
		return map[string]any{
			"content":           content,
			"structuredContent": map[string]any{"battle_id": strings.ReplaceAll(bid, "-", ""), "side": side, "duration_s": dur, "mime_type": mime, "audio_url": link},
		}

	case "vote":
		bid, ok := id()
		if !ok {
			return toolErr("Give battle_id from next_battle.")
		}
		req := map[string]any{"choice": arg("choice"), "comment": arg("comment"), "reasons": []string{}}
		if rs, ok := args["reasons"].([]any); ok {
			tags := []string{}
			for _, x := range rs {
				if t, ok := x.(string); ok {
					tags = append(tags, t)
				}
			}
			req["reasons"] = tags
		}
		for _, k := range []string{"adherence", "unlistenable"} {
			if v := arg(k); v != "" {
				req[k] = v
			}
		}
		body, status := s.mcpCall(r, key, "POST", "/api/battles/"+bid+"/vote", req)
		if status != http.StatusOK {
			return apiErr(body, status)
		}
		var rev struct {
			A, B struct {
				Name string `json:"name"`
			}
			Reasons []string `json:"reasons"`
		}
		_ = json.Unmarshal(body, &rev)
		return toolJSON(map[string]any{"voted": true, "page": page(bid), "reasons": rev.Reasons, "revealed": map[string]string{"a": rev.A.Name, "b": rev.B.Name}})

	case "skip", "put_back":
		bid, ok := id()
		if !ok {
			return toolErr("Give battle_id from next_battle.")
		}
		body, status := s.mcpCall(r, key, "POST", "/api/battles/"+bid+"/"+strings.ReplaceAll(name, "_", "-"), nil)
		if status >= 300 {
			return apiErr(body, status)
		}
		return toolJSON(map[string]any{name: true, "battle_id": strings.ReplaceAll(bid, "-", "")})
	}
	return toolErr("Unknown tool: " + name)
}

// reasonMeanings is what each reason tag means, from the protocol's guide
// (the "How to judge" text listeners see), or nil if it has none.
func reasonMeanings(guide json.RawMessage) map[string]string {
	var g struct {
		Reasons map[string]string `json:"reasons"`
	}
	if len(guide) == 0 || json.Unmarshal(guide, &g) != nil {
		return nil
	}
	return g.Reasons
}
