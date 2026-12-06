package server

// The judge profile: five optional questions asked after signing up and
// editable in Settings. Answers are stable ids from a versioned questionnaire,
// never free text, so votes can later be compared by who cast them. Every
// save is kept (judge_profiles); answers are private unless the judge chooses
// to show them on their profile; the first answer to each question earns its
// achievement.

import (
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
)

// judge-v2 adds the languages a judge understands; every judge-v1 id is unchanged.
const questionnaire = "judge-v2"

type option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	// The name in the language itself, for languages (searchable, shown beside the label).
	Native string `json:"native,omitempty"`
}

type question struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Multi       bool     `json:"multi"`
	Options     []option `json:"options"`
	Achievement string   `json:"achievement"`
	// Too many options for a row of chips: picked by searching, with suggestions.
	Search bool `json:"search,omitempty"`
}

var judgeQuestions = []question{
	{ID: "music", Title: "How would you describe yourself?", Multi: true, Achievement: "profile.music", Options: []option{
		opt("enthusiast", "Music enthusiast"), opt("casual", "Casual listener"), opt("musician", "Musician or singer"),
		opt("producer", "Music producer"), opt("dj", "DJ"), opt("engineer", "Audio engineer"),
		opt("industry", "Music industry professional"), opt("researcher", "Music researcher"),
	}},
	{ID: "creating", Title: "Do you make music?", Achievement: "profile.creating", Options: []option{
		opt("none", "No"), opt("beginner", "As a beginner"), opt("hobbyist", "As a hobby"), opt("professional", "Professionally"),
	}},
	{ID: "genres", Title: "Which genres do you enjoy?", Multi: true, Achievement: "profile.genres", Options: []option{
		opt("pop", "Pop"), opt("rock", "Rock"), opt("hiphop", "Hip-hop"), opt("electronic", "Electronic"), opt("jazz", "Jazz"),
		opt("classical", "Classical"), opt("metal", "Metal"), opt("rnb", "R&B and soul"), opt("folk", "Folk"), opt("country", "Country"),
		opt("latin", "Latin"), opt("soundtrack", "Film and game music"), opt("experimental", "Experimental"), opt("other", "Other"),
	}},
	{ID: "ai", Title: "How familiar is AI-generated music to you?", Achievement: "profile.ai", Options: []option{
		opt("new", "New to it"), opt("listened", "I've listened to some"), opt("generated", "I've generated some myself"),
		opt("regular", "I use AI music tools regularly"), opt("professional", "I work with AI music"),
	}},
	// Whether a judge can follow a song's lyrics: later, lyrics can be judged by
	// listeners who understand them. Ids are ISO 639 codes (yue: Cantonese).
	{ID: "languages", Title: "Which languages do you understand?", Multi: true, Search: true, Achievement: "profile.languages", Options: languages},
}

func opt(id, label string) option { return option{ID: id, Label: label} }

func lang(id, label, native string) option { return option{ID: id, Label: label, Native: native} }

// languages: the most spoken languages and those of Europe, by English name; "other" last.
var languages = []option{
	lang("af", "Afrikaans", "Afrikaans"), lang("sq", "Albanian", "Shqip"), lang("am", "Amharic", "አማርኛ"), lang("ar", "Arabic", "العربية"),
	lang("hy", "Armenian", "Հայերեն"), lang("az", "Azerbaijani", "Azərbaycanca"), lang("eu", "Basque", "Euskara"), lang("be", "Belarusian", "Беларуская"),
	lang("bn", "Bengali", "বাংলা"), lang("bs", "Bosnian", "Bosanski"), lang("bg", "Bulgarian", "Български"), lang("my", "Burmese", "မြန်မာ"),
	lang("yue", "Cantonese", "粵語"), lang("ca", "Catalan", "Català"), lang("zh", "Chinese (Mandarin)", "中文"), lang("hr", "Croatian", "Hrvatski"),
	lang("cs", "Czech", "Čeština"), lang("da", "Danish", "Dansk"), lang("nl", "Dutch", "Nederlands"), lang("en", "English", "English"),
	lang("et", "Estonian", "Eesti"), lang("tl", "Filipino", "Filipino"), lang("fi", "Finnish", "Suomi"), lang("fr", "French", "Français"),
	lang("gl", "Galician", "Galego"), lang("ka", "Georgian", "ქართული"), lang("de", "German", "Deutsch"), lang("el", "Greek", "Ελληνικά"),
	lang("gu", "Gujarati", "ગુજરાતી"), lang("ht", "Haitian Creole", "Kreyòl ayisyen"), lang("ha", "Hausa", "Hausa"), lang("he", "Hebrew", "עברית"),
	lang("hi", "Hindi", "हिन्दी"), lang("hu", "Hungarian", "Magyar"), lang("is", "Icelandic", "Íslenska"), lang("ig", "Igbo", "Igbo"),
	lang("id", "Indonesian", "Bahasa Indonesia"), lang("ga", "Irish", "Gaeilge"), lang("it", "Italian", "Italiano"), lang("ja", "Japanese", "日本語"),
	lang("jv", "Javanese", "Basa Jawa"), lang("kn", "Kannada", "ಕನ್ನಡ"), lang("kk", "Kazakh", "Қазақша"), lang("km", "Khmer", "ខ្មែរ"),
	lang("ko", "Korean", "한국어"), lang("ku", "Kurdish", "Kurdî"), lang("lo", "Lao", "ລາວ"), lang("lv", "Latvian", "Latviešu"),
	lang("lt", "Lithuanian", "Lietuvių"), lang("mk", "Macedonian", "Македонски"), lang("ms", "Malay", "Bahasa Melayu"), lang("ml", "Malayalam", "മലയാളം"),
	lang("mt", "Maltese", "Malti"), lang("mr", "Marathi", "मराठी"), lang("mn", "Mongolian", "Монгол"), lang("ne", "Nepali", "नेपाली"),
	lang("no", "Norwegian", "Norsk"), lang("ps", "Pashto", "پښتو"), lang("fa", "Persian", "فارسی"), lang("pl", "Polish", "Polski"),
	lang("pt", "Portuguese", "Português"), lang("pa", "Punjabi", "ਪੰਜਾਬੀ"), lang("ro", "Romanian", "Română"), lang("ru", "Russian", "Русский"),
	lang("sr", "Serbian", "Српски"), lang("si", "Sinhala", "සිංහල"), lang("sk", "Slovak", "Slovenčina"), lang("sl", "Slovenian", "Slovenščina"),
	lang("so", "Somali", "Soomaali"), lang("es", "Spanish", "Español"), lang("sw", "Swahili", "Kiswahili"), lang("sv", "Swedish", "Svenska"),
	lang("ta", "Tamil", "தமிழ்"), lang("te", "Telugu", "తెలుగు"), lang("th", "Thai", "ไทย"), lang("tr", "Turkish", "Türkçe"),
	lang("uk", "Ukrainian", "Українська"), lang("ur", "Urdu", "اردو"), lang("uz", "Uzbek", "Oʻzbekcha"), lang("vi", "Vietnamese", "Tiếng Việt"),
	lang("cy", "Welsh", "Cymraeg"), lang("xh", "Xhosa", "isiXhosa"), lang("yo", "Yoruba", "Yorùbá"), lang("zu", "Zulu", "isiZulu"),
	lang("other", "Another language", ""),
}

type judgeProfile struct {
	Questionnaire string         `json:"questionnaire"`
	Questions     []question     `json:"questions"`
	Answers       map[string]any `json:"answers"`
	// Whether the questionnaire has been answered or dismissed (it is offered until then).
	Onboarded bool `json:"onboarded"`
	// Whether the answers show on the judge's public profile.
	Public bool `json:"public"`
	// Only after a save: achievements earned by it.
	Earned []achievementDef `json:"earned,omitempty"`
}

// cleanAnswers keeps known answers only: one id, or a list of ids, per question.
func cleanAnswers(in map[string]json.RawMessage) (map[string]any, bool) {
	out := map[string]any{}
	for _, q := range judgeQuestions {
		raw, ok := in[q.ID]
		if !ok || string(raw) == "null" {
			continue
		}
		valid := func(id string) bool {
			return slices.ContainsFunc(q.Options, func(o option) bool { return o.ID == id })
		}
		if q.Multi {
			var ids []string
			if json.Unmarshal(raw, &ids) != nil {
				return nil, false
			}
			kept := []string{}
			for _, o := range q.Options { // in the questionnaire's order, once each
				if slices.Contains(ids, o.ID) {
					kept = append(kept, o.ID)
				}
			}
			if len(kept) != len(slices.Compact(slices.Sorted(slices.Values(ids)))) {
				return nil, false
			}
			if len(kept) > 0 {
				out[q.ID] = kept
			}
			continue
		}
		var id string
		if json.Unmarshal(raw, &id) != nil || (id != "" && !valid(id)) {
			return nil, false
		}
		if id != "" {
			out[q.ID] = id
		}
	}
	return out, true
}

func (s *Server) loadProfile(r *http.Request, u *user) (judgeProfile, error) {
	p := judgeProfile{Questionnaire: questionnaire, Questions: judgeQuestions, Answers: map[string]any{}}
	var raw []byte
	err := s.db.QueryRow(r.Context(), `SELECT u.onboarded_at IS NOT NULL, u.profile_public,
			(SELECT answers FROM judge_profiles WHERE user_id = u.id ORDER BY created_at DESC, id DESC LIMIT 1)
		FROM users u WHERE u.id = $1`, u.ID).Scan(&p.Onboarded, &p.Public, &raw)
	if err == nil && raw != nil {
		err = json.Unmarshal(raw, &p.Answers)
	}
	return p, err
}

func forbidProfile(w http.ResponseWriter, u *user) bool {
	if u.Kind == "person" {
		return false
	}
	writeErr(w, http.StatusForbidden, "not_person", "Only registered judges have a judge profile.")
	return true
}

// GET /api/me/profile: the questions and this judge's current answers.
func (s *Server) myProfile(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	if forbidProfile(w, u) {
		return
	}
	p, err := s.loadProfile(r, u)
	if err != nil {
		s.internal(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// PUT /api/me/profile {answers?, done?}: save answers (a new snapshot when they
// changed) and earn the achievements of newly answered questions; done marks
// the questionnaire answered or dismissed, so it is no longer offered.
func (s *Server) saveProfile(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Answers map[string]json.RawMessage `json:"answers"`
		Done    bool                       `json:"done"`
		Public  *bool                      `json:"public"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "bad_request", "Invalid request.")
		return
	}
	u := userFrom(r)
	if forbidProfile(w, u) {
		return
	}
	ctx := r.Context()
	earned := []achievementDef{}
	if body.Answers != nil {
		answers, ok := cleanAnswers(body.Answers)
		if !ok {
			writeErr(w, http.StatusBadRequest, "bad_answer", "Unknown answer.")
			return
		}
		cur, err := s.loadProfile(r, u)
		if err != nil {
			s.internal(w, err)
			return
		}
		// Compare as JSON, the form they are stored in.
		was, _ := json.Marshal(cur.Answers)
		now, _ := json.Marshal(answers)
		var a, b any
		_ = json.Unmarshal(was, &a)
		_ = json.Unmarshal(now, &b)
		if !reflect.DeepEqual(a, b) {
			if _, err := s.db.Exec(ctx, `INSERT INTO judge_profiles (user_id, questionnaire, answers) VALUES ($1, $2, $3)`,
				u.ID, questionnaire, now); err != nil {
				s.internal(w, err)
				return
			}
		}
		for _, q := range judgeQuestions {
			if _, ok := answers[q.ID]; !ok {
				continue
			}
			got, err := s.award(ctx, u.ID, q.Achievement)
			if err != nil {
				s.internal(w, err)
				return
			}
			if got != nil {
				earned = append(earned, *got)
			}
		}
	}
	if body.Public != nil {
		if _, err := s.db.Exec(ctx, `UPDATE users SET profile_public = $1 WHERE id = $2`, *body.Public, u.ID); err != nil {
			s.internal(w, err)
			return
		}
	}
	if body.Done {
		if _, err := s.db.Exec(ctx, `UPDATE users SET onboarded_at = coalesce(onboarded_at, now()) WHERE id = $1`, u.ID); err != nil {
			s.internal(w, err)
			return
		}
	}
	p, err := s.loadProfile(r, u)
	if err != nil {
		s.internal(w, err)
		return
	}
	p.Earned = earned
	writeJSON(w, http.StatusOK, p)
}

// aboutAnswer is one answered question as a public profile shows it.
type aboutAnswer struct {
	Question string   `json:"question"`
	Answers  []string `json:"answers"` // option labels
}

// publicAnswers: the judge's current answers in words, when they chose to
// show them (nil otherwise).
func (s *Server) publicAnswers(r *http.Request, userID string) ([]aboutAnswer, error) {
	var public bool
	var raw []byte
	err := s.db.QueryRow(r.Context(), `SELECT u.profile_public,
			(SELECT answers FROM judge_profiles WHERE user_id = u.id ORDER BY created_at DESC, id DESC LIMIT 1)
		FROM users u WHERE u.id = $1`, userID).Scan(&public, &raw)
	if err != nil || !public || raw == nil {
		return nil, err
	}
	var answers map[string]any
	if err := json.Unmarshal(raw, &answers); err != nil {
		return nil, err
	}
	out := []aboutAnswer{}
	for _, q := range judgeQuestions {
		var ids []string
		switch v := answers[q.ID].(type) {
		case string:
			ids = []string{v}
		case []any:
			for _, x := range v {
				if id, ok := x.(string); ok {
					ids = append(ids, id)
				}
			}
		}
		labels := []string{}
		for _, o := range q.Options {
			if slices.Contains(ids, o.ID) {
				labels = append(labels, o.Label)
			}
		}
		if len(labels) > 0 {
			out = append(out, aboutAnswer{Question: q.Title, Answers: labels})
		}
	}
	return out, nil
}

// ── links ─────────────────────────────────────────────────────

const maxLinks = 6

// cleanLinks accepts web addresses, adding https:// when the scheme is left
// out, and drops repeats; ok is false for anything that is not an http(s) URL.
func cleanLinks(in []string) ([]string, string) {
	out := []string{}
	for _, l := range in {
		l = strings.TrimSpace(l)
		if l == "" {
			continue
		}
		if !strings.Contains(l, "://") {
			l = "https://" + l
		}
		u, err := url.Parse(l)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || !strings.Contains(u.Hostname(), ".") || u.User != nil || len(l) > 300 {
			return nil, "That doesn't look like a web address: " + l
		}
		u.Host = strings.ToLower(u.Host)
		if s := u.String(); !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	if len(out) > maxLinks {
		return nil, "Add up to 6 links."
	}
	return out, ""
}

var tasteVisibilities = []string{"full", "aggregate", "hidden"}
