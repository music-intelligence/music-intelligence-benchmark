// Scores for score-to-music. A brief's score is written in ABC notation (its
// source, readable and diffable); `mib score midi` derives the MIDI file systems
// get, with abcjs, and pins it in the brief by its SHA-256 and length. The same
// ABC always gives the same MIDI, so the pin can be checked again at any time.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import abcjs from 'abcjs';
import { load, sha256, type Brief, type Pool } from './declarations.ts';
import { fail, rel } from './env.ts';

/** The MIDI file for an ABC score: one Standard MIDI File, every voice on its own channel. */
export function abcToMidi(abc: string): Uint8Array {
	const tunes = abcjs.parseOnly(abc);
	if (tunes.length !== 1) throw new Error(`the ABC holds ${tunes.length} tunes; a score is exactly one`);
	const warnings: string[] = tunes[0].warnings ?? [];
	if (warnings.length) throw new Error(`the ABC has problems: ${warnings.map((w) => w.replace(/<[^>]+>/g, '')).join('; ')}`);
	const out = abcjs.synth.getMidiFile(abc, { midiOutputType: 'binary' });
	const bytes = Array.isArray(out) ? out[0] : out;
	if (!(bytes instanceof Uint8Array) || bytes.length < 20) throw new Error('abcjs made no MIDI');
	return bytes;
}

/** How long a MIDI file plays, in seconds: its last event, at its tempo changes. */
export function midiSeconds(m: Uint8Array): number {
	const u16 = (i: number) => (m[i] << 8) | m[i + 1];
	const u32 = (i: number) => ((m[i] << 24) >>> 0) + (m[i + 1] << 16) + (m[i + 2] << 8) + m[i + 3];
	if (String.fromCharCode(...m.slice(0, 4)) !== 'MThd') throw new Error('not a MIDI file');
	const division = u16(12);
	if (division & 0x8000) throw new Error('SMPTE time division is not supported');
	const tempos: [number, number][] = []; // [tick, microseconds per quarter]
	let last = 0;
	let p = 8 + u32(4);
	while (p < m.length) {
		const len = u32(p + 4);
		const end = p + 8 + len;
		let i = p + 8, tick = 0, status = 0;
		const vlq = () => {
			let v = 0, b;
			do {
				b = m[i++];
				v = (v << 7) | (b & 0x7f);
			} while (b & 0x80);
			return v;
		};
		while (i < end) {
			tick += vlq();
			let s = m[i];
			if (s & 0x80) i++;
			else s = status; // running status
			if (s === 0xff) {
				const type = m[i++];
				const n = vlq();
				if (type === 0x51) tempos.push([tick, (m[i] << 16) | (m[i + 1] << 8) | m[i + 2]]);
				i += n;
			} else if (s === 0xf0 || s === 0xf7) i += vlq();
			else {
				status = s;
				i += (s & 0xf0) === 0xc0 || (s & 0xf0) === 0xd0 ? 1 : 2;
			}
		}
		last = Math.max(last, tick);
		p = end;
	}
	tempos.sort((a, b) => a[0] - b[0]);
	let seconds = 0, at = 0, us = 500000;
	for (const [t, v] of tempos) {
		if (t >= last) break;
		seconds += ((t - at) / division) * (us / 1e6);
		at = t;
		us = v;
	}
	return Math.round((seconds + ((last - at) / division) * (us / 1e6)) * 100) / 100;
}

export const midiPath = (pool: Pool, file: string) => join(pool.dir, file);

/** Pools whose briefs carry scores. */
const scorePools = (pools: Iterable<Pool>) => [...pools].filter((p) => [...p.items.values()].some((x) => x.data.score));

/**
 * Write each score's MIDI file and pin it in its brief (score.midi: file, sha256,
 * duration_s). A released brief is never rewritten: its MIDI must already match.
 */
export function scoreMidi(poolId?: string) {
	const b = load();
	const pools = poolId ? [b.pools.get(poolId) ?? fail(`unknown pool '${poolId}'`)] : scorePools(b.pools.values());
	if (!pools.length) fail('no brief pool has scores');
	let written = 0, same = 0;
	for (const pool of pools) {
		const released = new Set([...pool.releases.values()].flatMap((r) => r.items.map((i: { id: string }) => i.id)));
		for (const brief of [...pool.items.values()].sort((a, b) => a.id.localeCompare(b.id))) {
			const abc: string | undefined = brief.data.score?.abc;
			if (!abc) continue;
			let midi: Uint8Array;
			try {
				midi = abcToMidi(abc);
			} catch (e) {
				fail(`${rel(brief.path)}: ${(e as Error).message}`);
			}
			const file = `midi/${brief.id}.mid`;
			const pin = { file, sha256: sha256(midi), duration_s: midiSeconds(midi) };
			const old = brief.data.score.midi;
			const path = midiPath(pool, file);
			if (old && old.file === pin.file && old.sha256 === pin.sha256 && old.duration_s === pin.duration_s && existsSync(path) && sha256(readFileSync(path)) === pin.sha256) {
				same++;
				continue;
			}
			if (released.has(brief.id)) fail(`${rel(brief.path)}: released, but its MIDI no longer matches its ABC (was abcjs updated?). Released briefs are immutable.`);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, midi);
			pinInBrief(brief, pin);
			console.log(`${brief.id}: ${rel(path)} · ${pin.duration_s}s · sha256 ${pin.sha256.slice(0, 12)}…`);
			written++;
		}
	}
	console.log(`${written} MIDI file(s) written, ${same} already up to date`);
}

/** Put score.midi in the brief's YAML, keeping its comments and layout. */
function pinInBrief(brief: Brief, pin: { file: string; sha256: string; duration_s: number }) {
	const doc = YAML.parseDocument(readFileSync(brief.path, 'utf8'));
	doc.setIn(['score', 'midi'], doc.createNode(pin, { flow: true }));
	writeFileSync(brief.path, doc.toString({ lineWidth: 0 }));
}

/** A brief's MIDI file, after checking it is the exact file the brief pinned. */
export function scoreFile(brief: Brief): string {
	const b = load();
	const pool = [...b.pools.values()].find((p) => p.items.get(brief.id) === brief || p.items.has(brief.id));
	const pin = brief.data.score?.midi;
	if (!pool || !pin) fail(`${brief.id} has no MIDI yet: run mib score midi`);
	const path = midiPath(pool, pin.file);
	if (!existsSync(path)) fail(`${brief.id}: ${rel(path)} is missing: run mib score midi`);
	const sha = sha256(readFileSync(path));
	if (sha !== pin.sha256) fail(`${brief.id}: ${rel(path)} is not the pinned MIDI (SHA-256 ${sha.slice(0, 12)}…, expected ${pin.sha256.slice(0, 12)}…)`);
	return path;
}
