package server

import (
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// nvidiaSMI finds a GPU line of nvidia-smi --query-gpu=name,memory.total in a runner's info output.
var nvidiaSMI = regexp.MustCompile(`(NVIDIA [^,\n"\\]+), (\d+) MiB`)

// systemSpeed is how fast a system made its songs, from the generation records
// imported with them (outputs.meta.generation).
type systemSpeed struct {
	system
	Where string `json:"where"` // hosted | local | remote-gpu
	// What its takes did: the benchmark family of their task (F1 music generation,
	// F5 source separation…), so the page compares like with like.
	Family      string `json:"family"`
	FamilyTitle string `json:"familyTitle"`
	FamilySort  int    `json:"familySort"`
	Access      string `json:"access,omitempty"`
	GPU         string `json:"gpu,omitempty"`
	// The GPU's own memory (VRAM), in MiB, as nvidia-smi reports it.
	GPUMemoryMiB float64 `json:"gpuMemoryMib,omitempty"`
	// The machine a local run used ("Mac mini (Apple M4, 16 GB)"), when its records say.
	Machine string `json:"machine,omitempty"`
	Engine  string `json:"engine,omitempty"`
	// Size of the weights the engine loaded, from their download manifest.
	WeightsBytes float64 `json:"weightsBytes,omitempty"`
	Takes        int     `json:"takes"`
	// Medians over takes. A run that made several songs counts its time once per
	// song: seconds per song = the run's time / its songs.
	SecondsPerSong float64 `json:"secondsPerSong"`
	SecondsPerRun  float64 `json:"secondsPerRun"`
	SongsPerRun    int     `json:"songsPerRun"`
	SongSeconds    float64 `json:"songSeconds"`
	Realtime       float64 `json:"realtime"` // seconds of music per second of generation
	// Highest peak GPU memory any take recorded, in MiB (engines that report it).
	PeakGPUMiB float64 `json:"peakGpuMib,omitempty"`
	// PeakGPUMiB is a Mac's unified memory (the process tree's footprint), not a card's own.
	PeakUnified bool `json:"peakUnified,omitempty"`
	// WeightsBytes came from the Weights section (the published size of the set the
	// system runs), not from the engine measuring the files it loaded.
	WeightsListed bool `json:"weightsListed,omitempty"`
	// Takes whose time is the GPU's alone (worker.run_s), without queueing or copying.
	GPUTimed int `json:"gpuTimed"`
}

func median(xs []float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	if n := len(s); n%2 == 1 {
		return s[n/2]
	} else {
		return (s[n/2-1] + s[n/2]) / 2
	}
}

func (s *Server) speed(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rows, err := s.db.Query(ctx, `SELECT o.system_id, o.duration_s,
			(g->>'duration_ms')::float8 / 1000,
			coalesce((g->>'songs')::int, 1),
			(g->'worker'->>'run_s')::float8,
			coalesce(g->'adapter'->'gpu'->'gpus'->0->>'name', ''),
			coalesce((g->'adapter'->'gpu'->'gpus'->0->>'memory_mib')::float8, 0),
			coalesce((g->'runner'->'info')::text, ''),
			coalesce(g->'machine'->>'name', ''),
			coalesce((g->'adapter'->>'peak_vram_mib')::float8, (g->'memory'->>'peak_mib')::float8),
			g->'adapter'->>'peak_vram_mib' IS NULL AND coalesce((g->'memory'->>'unified')::bool, false),
			coalesce(g->>'method', ''),
			coalesce(s.meta->>'access', ''),
			coalesce(g->'adapter'->>'engine', ''),
			coalesce((g->'adapter'->'weights'->>'total_bytes')::float8, 0) + coalesce((g->'adapter'->'vae_weights'->>'total_bytes')::float8, 0),
			f.code, f.title, f.sort
		FROM outputs o JOIN systems s ON s.id = o.system_id
			JOIN experiments e ON e.id = o.experiment_id JOIN tasks t ON t.id = e.task_id JOIN families f ON f.code = t.family_code,
			LATERAL (SELECT o.meta->'generation' AS g) x
		WHERE g ? 'duration_ms' AND o.duration_s > 0 AND NOT coalesce((g ? 'error'), false)
			AND o.system_id IS DISTINCT FROM e.config->>'reference'`) // an experiment's reference rendering is no contestant
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	type acc struct {
		perSong, perRun, song, realtime []float64
		songs                           map[int]int
		gpus, machines                  map[string]int
		gpuMem                          map[string]float64
		engine                          string
		peak, weights                   float64
		peakUnified                     bool
		gpuTimed                        int
		method, access                  string
		families                        map[string]int
		familyTitle                     map[string]string
		familySort                      map[string]int
	}
	by := map[string]*acc{}
	for rows.Next() {
		var (
			id, gpu, method, access, engine string
			info, machine                   string
			fam, famTitle                   string
			famSort                         int
			dur, wall, weights, gpuMem      float64
			songs                           int
			run, peak                       *float64
			unified                         bool
		)
		if err := rows.Scan(&id, &dur, &wall, &songs, &run, &gpu, &gpuMem, &info, &machine, &peak, &unified, &method, &access, &engine, &weights, &fam, &famTitle, &famSort); err != nil {
			s.internal(w, err)
			return
		}
		a := by[id]
		if a == nil {
			a = &acc{songs: map[int]int{}, gpus: map[string]int{}, machines: map[string]int{}, gpuMem: map[string]float64{}, method: method, access: access,
				families: map[string]int{}, familyTitle: map[string]string{}, familySort: map[string]int{}}
			by[id] = a
		}
		a.families[fam]++
		a.familyTitle[fam], a.familySort[fam] = famTitle, famSort
		t := wall
		if run != nil && *run > 0 {
			t = *run
			a.gpuTimed++
		}
		if songs < 1 {
			songs = 1
		}
		if t <= 0 {
			continue
		}
		per := t / float64(songs)
		a.perSong = append(a.perSong, per)
		a.perRun = append(a.perRun, t)
		a.song = append(a.song, dur)
		a.realtime = append(a.realtime, dur/per)
		a.songs[songs]++
		// Early takes on a worker have no GPU report from the adapter, but the
		// runner's info check ran nvidia-smi: "NVIDIA RTX PRO 4000 Blackwell, 24467 MiB, …".
		if gpu == "" {
			if m := nvidiaSMI.FindStringSubmatch(info); m != nil {
				gpu = m[1]
				gpuMem, _ = strconv.ParseFloat(m[2], 64)
			}
		}
		if gpu != "" {
			a.gpus[gpu]++
			if gpuMem > 0 {
				a.gpuMem[gpu] = gpuMem
			}
		}
		if machine != "" {
			a.machines[machine]++
		}
		if engine != "" {
			a.engine = engine
		}
		if weights > a.weights {
			a.weights = weights
		}
		if peak != nil && *peak > a.peak {
			a.peak = *peak
			a.peakUnified = unified
		}
	}
	rows.Close()

	// The published size of the weights a system runs, for takes whose engine did not measure
	// them (every Mac run). A precision made as the model loads uses its set's full files.
	listed := map[string]float64{}
	lrows, err := s.db.Query(ctx, `SELECT s.id, coalesce(
			CASE WHEN coalesce((p->>'on_load')::bool, false)
				THEN (SELECT (q->>'size_gb')::float8 FROM jsonb_array_elements(d->'precisions') WITH ORDINALITY AS x(q, n)
					WHERE NOT coalesce((q->>'on_load')::bool, false) AND q ? 'size_gb' ORDER BY n LIMIT 1)
				ELSE (p->>'size_gb')::float8 END, 0)
		FROM systems s JOIN models m ON m.id = s.model_id,
			jsonb_array_elements(coalesce(m.meta->'downloads', '[]')) d, jsonb_array_elements(d->'precisions') p
		WHERE d->>'id' = s.meta->'download'->>'id' AND p->>'id' = s.meta->'download'->>'precision'`)
	if err != nil {
		s.internal(w, err)
		return
	}
	for lrows.Next() {
		var id string
		var gb float64
		if err := lrows.Scan(&id, &gb); err != nil {
			lrows.Close()
			s.internal(w, err)
			return
		}
		if gb > 0 {
			listed[id] = gb * 1e9
		}
	}
	lrows.Close()

	srows, err := s.db.Query(ctx, systemSelect)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer srows.Close()
	out := []systemSpeed{}
	for srows.Next() {
		x, err := scanSystem(srows)
		if err != nil {
			s.internal(w, err)
			return
		}
		a := by[x.ID]
		if a == nil || len(a.perSong) == 0 {
			continue
		}
		where := "local"
		switch {
		case strings.Contains(a.access, "remote GPU"):
			where = "remote-gpu"
		case a.method == "mcp" || strings.Contains(strings.ToLower(a.access), "api") || x.Weights != "open":
			where = "hosted"
		}
		weightsListed := false
		if a.weights == 0 && listed[x.ID] > 0 {
			a.weights, weightsListed = listed[x.ID], true
		}
		mostSongs, mostGPU, mostMachine, mostFamily := 1, "", "", ""
		for f, c := range a.families {
			if c > a.families[mostFamily] || (c == a.families[mostFamily] && f < mostFamily) {
				mostFamily = f
			}
		}
		for m, c := range a.machines {
			if c > a.machines[mostMachine] {
				mostMachine = m
			}
		}
		for n, c := range a.songs {
			if c > a.songs[mostSongs] {
				mostSongs = n
			}
		}
		for g, c := range a.gpus {
			if c > a.gpus[mostGPU] {
				mostGPU = g
			}
		}
		out = append(out, systemSpeed{system: x, Where: where, Family: mostFamily, FamilyTitle: a.familyTitle[mostFamily], FamilySort: a.familySort[mostFamily], Access: a.access, GPU: mostGPU, GPUMemoryMiB: a.gpuMem[mostGPU], Machine: mostMachine, Engine: a.engine, WeightsBytes: a.weights, Takes: len(a.perSong),
			SecondsPerSong: median(a.perSong), SecondsPerRun: median(a.perRun), SongsPerRun: mostSongs,
			SongSeconds: median(a.song), Realtime: median(a.realtime), PeakGPUMiB: a.peak, PeakUnified: a.peakUnified, WeightsListed: weightsListed, GPUTimed: a.gpuTimed})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SecondsPerSong < out[j].SecondsPerSong })
	writeJSON(w, http.StatusOK, out)
}
