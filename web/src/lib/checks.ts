// Technical checks (spec: music generation, "Technical checks"): their names and
// what each flags, as the CLI measures them on import (cli/src/checks.ts).
export const CHECKS: { id: string; label: string; what: string }[] = [
	{ id: 'clipping', label: 'Clipping', what: 'Runs of samples at full scale: distortion that turning the song down does not remove' },
	{ id: 'edge_silence', label: 'Silence at the edges', what: 'More than 2 s of silence at the start or 4 s at the end' },
	{ id: 'gaps', label: 'Gaps', what: 'A silence of more than 1.5 s inside the song' },
	{ id: 'dropouts', label: 'Dropouts', what: 'Very short digital silences or sudden jumps inside the music' },
	{ id: 'cut_off', label: 'Cut off', what: 'Ends at full level with no fade or final note, or is shorter than the length asked for' },
	{ id: 'dc_offset', label: 'DC offset', what: 'The waveform is shifted away from zero' },
	{ id: 'fake_stereo', label: 'Fake stereo', what: 'A stereo file whose two channels are the same' },
	{ id: 'upsampled', label: 'Upsampled', what: 'Content stops well below what the sample rate allows' }
];
export const CHECK_LABEL: Record<string, string> = Object.fromEntries(CHECKS.map((c) => [c.id, c.label]));

/** 95% Wilson interval for k of n, as shares. */
export function wilson(k: number, n: number): [number, number] {
	if (!n) return [0, 1];
	const z = 1.96, p = k / n, d = 1 + (z * z) / n;
	const c = (p + (z * z) / (2 * n)) / d;
	const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
	return [Math.max(0, c - h), Math.min(1, c + h)];
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** "6% (2–16%)", or "none" */
export function rateText(k: number, n: number): string {
	if (!k) return 'none';
	const [lo, hi] = wilson(k, n);
	return `${pct(k / n)} (${pct(lo)}–${pct(hi)})`;
}
