package server

import (
	"net/http"
	"sort"
	"strings"
)

// systemSpeed is how fast a system made its songs, from the generation records
// imported with them (outputs.meta.generation).
type systemSpeed struct {
	system
	Where  string `json:"where"` // hosted | local | remote-gpu
	Access string `json:"access,omitempty"`
	GPU    string `json:"gpu,omitempty"`
	Engine string `json:"engine,omitempty"`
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
			(g->'adapter'->>'peak_vram_mib')::float8,
			coalesce(g->>'method', ''),
			coalesce(s.meta->>'access', ''),
			coalesce(g->'adapter'->>'engine', ''),
			coalesce((g->'adapter'->'weights'->>'total_bytes')::float8, 0) + coalesce((g->'adapter'->'vae_weights'->>'total_bytes')::float8, 0)
		FROM outputs o JOIN systems s ON s.id = o.system_id,
			LATERAL (SELECT o.meta->'generation' AS g) x
		WHERE g ? 'duration_ms' AND o.duration_s > 0 AND NOT coalesce((g ? 'error'), false)`)
	if err != nil {
		s.internal(w, err)
		return
	}
	defer rows.Close()
	type acc struct {
		perSong, perRun, song, realtime []float64
		songs                           map[int]int
		gpus                            map[string]int
		engine                          string
		peak, weights                   float64
		gpuTimed                        int
		method, access                  string
	}
	by := map[string]*acc{}
	for rows.Next() {
		var (
			id, gpu, method, access, engine string
			dur, wall, weights              float64
			songs                           int
			run, peak                       *float64
		)
		if err := rows.Scan(&id, &dur, &wall, &songs, &run, &gpu, &peak, &method, &access, &engine, &weights); err != nil {
			s.internal(w, err)
			return
		}
		a := by[id]
		if a == nil {
			a = &acc{songs: map[int]int{}, gpus: map[string]int{}, method: method, access: access}
			by[id] = a
		}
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
		if gpu != "" {
			a.gpus[gpu]++
		}
		if engine != "" {
			a.engine = engine
		}
		if weights > a.weights {
			a.weights = weights
		}
		if peak != nil && *peak > a.peak {
			a.peak = *peak
		}
	}
	rows.Close()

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
		mostSongs, mostGPU := 1, ""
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
		out = append(out, systemSpeed{system: x, Where: where, Access: a.access, GPU: mostGPU, Engine: a.engine, WeightsBytes: a.weights, Takes: len(a.perSong),
			SecondsPerSong: median(a.perSong), SecondsPerRun: median(a.perRun), SongsPerRun: mostSongs,
			SongSeconds: median(a.song), Realtime: median(a.realtime), PeakGPUMiB: a.peak, GPUTimed: a.gpuTimed})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SecondsPerSong < out[j].SecondsPerSong })
	writeJSON(w, http.StatusOK, out)
}
