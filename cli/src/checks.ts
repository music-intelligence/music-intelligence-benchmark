// Technical checks (spec: music generation, "Technical checks"): signal analysis of
// a take exactly as the system delivered it, before loudness matching. Each check
// flags something to look at, never a verdict: some music clips, cuts or goes
// lo-fi on purpose. Thresholds are versioned; every result records its version.

export const CHECKS_V = 1;

/** The flags, in the order the spec lists them. */
export const CHECK_IDS = ['clipping', 'edge_silence', 'gaps', 'dropouts', 'cut_off', 'dc_offset', 'fake_stereo', 'upsampled'] as const;
export type CheckId = (typeof CHECK_IDS)[number];

// checks@v1 thresholds, as published in the spec.
const T = {
	clipLevel: 0.999, // a sample at full scale
	clipRun: 3, // consecutive samples at full scale count as clipping
	clipShare: 0.0001, // flagged above 0.01% of samples
	silenceDb: -60, // a 50 ms frame quieter than this is silence
	leadS: 2,
	trailS: 4,
	gapS: 1.5,
	dropoutMinMs: 2, // digital silence shorter than 2 ms is a zero crossing, not a dropout
	dropoutMaxMs: 50,
	dropoutAroundDb: -40, // ... and only with music at least this loud within 10 ms on both sides
	jump: 0.6, // a sample-to-sample step this large …
	jumpQuiet: 0.08, // … where the music around it moves less than this
	cutTailS: 0.5,
	cutWithinDb: 10, // the last half second is within 10 dB of the song's typical level
	shortShare: 0.9, // shorter than 90% of a requested length
	dc: 0.01,
	stereoCorr: 0.999,
	bandBelowDb: 60, // content: within 60 dB of the spectrum's peak
	bandMissingHz: 4000, // flagged when content stops 4 kHz short of min(Nyquist, 20 kHz)
	bandCapHz: 20000,
	edgeHz: 1500, // … with a brick wall there: the spectrum falls by 30 dB or more within 1.5 kHz
	edgeDropDb: 30
};

export interface CheckResult {
	v: number;
	flags: CheckId[];
	metrics: {
		clipped_share: number; // share of samples in clipped runs
		clipped_runs: number;
		true_peak_dbtp: number | null;
		lead_s: number;
		trail_s: number;
		gaps: { at_s: number; s: number }[];
		dropouts: number;
		jumps: number;
		tail_db: number | null; // last half second, relative to the song's median loud frame
		short_of_s: number | null; // how much shorter than requested, when a length was requested
		dc: number[];
		stereo_corr: number | null;
		bandwidth_hz: number | null;
		edge_db: number | null; // how sharply the spectrum falls at that frequency
		lra_lu: number | null; // loudness range: reported, never flagged
		plr_db: number | null; // peak to loudness ratio: reported, never flagged
		silent: boolean; // nothing above the silence level at all
	};
}

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** Decode to interleaved 32-bit float PCM at the file's own rate and channels. */
async function decode(path: string, rate: number, channels: number): Promise<Float32Array> {
	const p = Bun.spawn(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:a:0', '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-'], {
		stdout: 'pipe',
		stderr: 'pipe'
	});
	const buf = await new Response(p.stdout).arrayBuffer();
	if ((await p.exited) !== 0) throw new Error(`ffmpeg could not decode ${path}`);
	return new Float32Array(buf, 0, Math.floor(buf.byteLength / 4));
}

/** True peak and loudness range (EBU R128), by ffmpeg. */
async function r128(path: string) {
	const p = Bun.spawn(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
		stdout: 'ignore',
		stderr: 'pipe'
	});
	const log = await new Response(p.stderr).text();
	await p.exited;
	const summary = log.slice(log.lastIndexOf('Summary:'));
	const num = (re: RegExp) => {
		const m = summary.match(re)?.[1];
		return m === undefined || m === '-inf' ? null : Number(m);
	};
	return { lufs: num(/I:\s+(-?[\d.]+|-inf) LUFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/) };
}

/** In-place radix-2 FFT of a real signal; returns the power spectrum (n/2 bins). */
function power(x: Float64Array): Float64Array {
	const n = x.length;
	const re = Float64Array.from(x);
	const im = new Float64Array(n);
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			[re[i], re[j]] = [re[j], re[i]];
		}
	}
	for (let len = 2; len <= n; len <<= 1) {
		const ang = (-2 * Math.PI) / len;
		const wr = Math.cos(ang), wi = Math.sin(ang);
		for (let i = 0; i < n; i += len) {
			let cr = 1, ci = 0;
			for (let k = 0; k < len / 2; k++) {
				const a = i + k, b = a + len / 2;
				const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
				re[b] = re[a] - tr;
				im[b] = im[a] - ti;
				re[a] += tr;
				im[a] += ti;
				const nr = cr * wr - ci * wi;
				ci = cr * wi + ci * wr;
				cr = nr;
			}
		}
	}
	const p = new Float64Array(n / 2);
	for (let i = 0; i < n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
	return p;
}

/**
 * Analyse one take. `requestedS` is the length the system was asked for, when it
 * was told one (systems that cannot choose their own length).
 */
export async function analyse(path: string, info: { sample_rate: number | null; channels: number | null }, requestedS?: number): Promise<CheckResult> {
	const rate = info.sample_rate || 48000;
	const ch = Math.max(1, Math.min(info.channels || 2, 2));
	const [pcm, loud] = await Promise.all([decode(path, rate, ch), r128(path)]);
	const frames = Math.floor(pcm.length / ch);
	const flags = new Set<CheckId>();

	// Clipping: runs of consecutive full-scale samples, per channel.
	let clipped = 0, runs = 0;
	for (let c = 0; c < ch; c++) {
		let run = 0;
		for (let i = 0; i <= frames; i++) {
			const at = i < frames && Math.abs(pcm[i * ch + c]) >= T.clipLevel;
			if (at) run++;
			else {
				if (run >= T.clipRun) {
					clipped += run;
					runs++;
				}
				run = 0;
			}
		}
	}
	const clippedShare = clipped / Math.max(1, frames * ch);
	if (clippedShare > T.clipShare) flags.add('clipping');

	// DC offset and stereo correlation.
	const sum = new Float64Array(ch);
	let sl = 0, sr = 0, slr = 0;
	for (let i = 0; i < frames; i++) {
		for (let c = 0; c < ch; c++) sum[c] += pcm[i * ch + c];
		if (ch === 2) {
			const l = pcm[i * 2], r = pcm[i * 2 + 1];
			sl += l * l;
			sr += r * r;
			slr += l * r;
		}
	}
	const dc = [...sum].map((s) => s / Math.max(1, frames));
	if (dc.some((x) => Math.abs(x) > T.dc)) flags.add('dc_offset');
	const corr = ch === 2 && sl > 0 && sr > 0 ? slr / Math.sqrt(sl * sr) : null;
	if (corr !== null && corr > T.stereoCorr) flags.add('fake_stereo');

	// 50 ms frames of RMS level (all channels): silences, gaps, the ending.
	const hop = Math.round(rate * 0.05);
	const levels: number[] = [];
	for (let f = 0; f + hop <= frames; f += hop) {
		let e = 0;
		for (let i = f * ch; i < (f + hop) * ch; i++) e += pcm[i] * pcm[i];
		levels.push(db(Math.sqrt(e / (hop * ch))));
	}
	const sound = levels.map((l) => l > T.silenceDb);
	const first = sound.indexOf(true), last = sound.lastIndexOf(true);
	const silent = first < 0;
	const leadS = silent ? frames / rate : first * 0.05;
	const trailS = silent ? frames / rate : (levels.length - 1 - last) * 0.05 + (frames - levels.length * hop) / rate;
	if (!silent && (leadS > T.leadS || trailS > T.trailS)) flags.add('edge_silence');
	const gaps: { at_s: number; s: number }[] = [];
	if (!silent) {
		let start = -1;
		for (let i = first; i <= last; i++) {
			if (!sound[i] && start < 0) start = i;
			if (sound[i] && start >= 0) {
				const s = (i - start) * 0.05;
				if (s > T.gapS) gaps.push({ at_s: round(start * 0.05, 2), s: round(s, 2) });
				start = -1;
			}
		}
	}
	if (gaps.length) flags.add('gaps');

	// The ending: a song that stops at full level, with no fade or final note.
	let tailDb: number | null = null;
	if (!silent && last > 20) {
		const loudFrames = levels.slice(first, last + 1).filter((l) => l > T.silenceDb).sort((a, b) => a - b);
		const typical = loudFrames[Math.floor(loudFrames.length / 2)];
		const n = Math.round(T.cutTailS / 0.05);
		const tail = levels.slice(Math.max(0, levels.length - n));
		const tailLevel = db(Math.sqrt(tail.reduce((a, l) => a + 10 ** (l / 10), 0) / tail.length));
		tailDb = round(tailLevel - typical, 1);
		if (tailDb > -T.cutWithinDb && trailS < 0.25) flags.add('cut_off');
	}
	const durationS = frames / rate;
	const shortOf = requestedS ? Math.max(0, requestedS - durationS) : null;
	if (requestedS && durationS < requestedS * T.shortShare) flags.add('cut_off');

	// Dropouts (digital silence of 2–50 ms inside loud music) and jumps (a step far
	// larger than the music around it), on the first channel.
	let dropouts = 0, jumps = 0;
	if (!silent) {
		const lo = first * hop, hi = Math.min(frames, (last + 1) * hop);
		const minRun = Math.round((rate * T.dropoutMinMs) / 1000), maxRun = Math.round((rate * T.dropoutMaxMs) / 1000);
		// The music right next to a silence: its RMS over the 10 ms before or after it,
		// so a silence where the music fades or stops does not count, only a hole in it.
		const near = Math.round(rate * 0.01);
		const rmsDb = (from: number, to: number) => {
			from = Math.max(0, from);
			to = Math.min(frames, to);
			let e = 0;
			for (let i = from * ch; i < to * ch; i++) e += pcm[i] * pcm[i];
			return db(Math.sqrt(e / Math.max(1, (to - from) * ch)));
		};
		let run = 0;
		for (let i = lo; i < hi; i++) {
			let zero = true;
			for (let c = 0; c < ch; c++) if (Math.abs(pcm[i * ch + c]) > 1e-5) zero = false;
			if (zero) run++;
			else {
				if (run >= minRun && run <= maxRun && rmsDb(i - run - near, i - run) > T.dropoutAroundDb && rmsDb(i, i + near) > T.dropoutAroundDb) dropouts++;
				run = 0;
			}
			if (i > lo + 8 && i < hi - 8) {
				const step = Math.abs(pcm[i * ch] - pcm[(i - 1) * ch]);
				if (step > T.jump) {
					let around = 0;
					for (let k = 2; k <= 8; k++) around = Math.max(around, Math.abs(pcm[(i - k) * ch] - pcm[(i - k - 1) * ch]), Math.abs(pcm[(i + k) * ch] - pcm[(i + k - 1) * ch]));
					if (around < T.jumpQuiet) jumps++;
				}
			}
		}
	}
	if (dropouts + jumps > 0) flags.add('dropouts');

	// Bandwidth: the highest frequency with real content, from the averaged spectrum
	// of up to 32 windows across the music.
	let bandwidth: number | null = null;
	let edgeDb: number | null = null;
	if (!silent) {
		const N = 8192;
		const lo = first * hop, hi = Math.min(frames, (last + 1) * hop) - N;
		if (hi > lo) {
			const spec = new Float64Array(N / 2);
			const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
			const count = Math.min(32, Math.max(1, Math.floor((hi - lo) / N)));
			for (let w = 0; w < count; w++) {
				const start = lo + Math.floor(((hi - lo) * (w + 0.5)) / count);
				const x = new Float64Array(N);
				for (let i = 0; i < N; i++) {
					let s = 0;
					for (let c = 0; c < ch; c++) s += pcm[(start + i) * ch + c];
					x[i] = (s / ch) * win[i];
				}
				const p = power(x);
				for (let i = 0; i < p.length; i++) spec[i] += p[i];
			}
			// Smooth over ~100 Hz so single tones and noise don't decide the edge.
			const binHz = rate / N;
			const k = Math.max(1, Math.round(100 / binHz));
			const smooth = Array.from(spec, (_, i) => {
				let s = 0, n = 0;
				for (let j = Math.max(0, i - k); j <= Math.min(spec.length - 1, i + k); j++, n++) s += spec[j];
				return s / n;
			});
			const peak = Math.max(...smooth.slice(Math.round(50 / binHz)));
			const floor = peak / 10 ** (T.bandBelowDb / 10);
			let top = 0;
			for (let i = smooth.length - 1; i > 0; i--)
				if (smooth[i] > floor) {
					top = i;
					break;
				}
			bandwidth = Math.round(top * binHz);
			// Upsampled audio has a brick wall where the old rate ended; music that is
			// simply dark rolls off gradually. Measure the fall across the edge.
			const at = (hz: number) => 10 * Math.log10(smooth[Math.min(smooth.length - 1, Math.max(0, Math.round(hz / binHz)))] || 1e-30);
			const beyond = smooth.slice(Math.round((bandwidth + 500) / binHz), Math.round(Math.min(rate / 2, bandwidth + T.edgeHz + 500) / binHz));
			edgeDb = beyond.length ? round(at(bandwidth - T.edgeHz) - Math.max(...beyond.map((v) => 10 * Math.log10(v || 1e-30))), 1) : null;
			if (bandwidth < Math.min(rate / 2, T.bandCapHz) - T.bandMissingHz && edgeDb !== null && edgeDb >= T.edgeDropDb) flags.add('upsampled');
		}
	}

	return {
		v: CHECKS_V,
		flags: CHECK_IDS.filter((id) => flags.has(id)),
		metrics: {
			clipped_share: round(clippedShare, 6),
			clipped_runs: runs,
			true_peak_dbtp: loud.truePeak,
			lead_s: round(leadS, 2),
			trail_s: round(trailS, 2),
			gaps,
			dropouts,
			jumps,
			tail_db: tailDb,
			short_of_s: shortOf === null ? null : round(shortOf, 1),
			dc: dc.map((x) => round(x, 4)),
			stereo_corr: corr === null ? null : round(corr, 4),
			bandwidth_hz: bandwidth,
			edge_db: edgeDb,
			lra_lu: loud.lra,
			plr_db: loud.truePeak !== null && loud.lufs !== null ? round(loud.truePeak - loud.lufs, 1) : null,
			silent
		}
	};
}
