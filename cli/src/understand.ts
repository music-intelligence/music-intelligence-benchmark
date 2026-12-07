// Reference-scored tasks (F8 music understanding): generate items with known answers,
// ask systems, score their answers. No listeners and no ratings: accuracy with a 95% interval.
//
//   mib items <experiment>                      make the item set and run the toolkit on it
//   mib ask <experiment> --model <system> [--condition c] [--split s] [--limit n] [--dry-run]
//   mib score <experiment> [--no-write]         accuracy per system and condition, into the database
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { type Benchmark, load } from './declarations.ts';
import { db, fail, repoRoot } from './env.ts';
import { generationDir } from './audio.ts';
import { provenance } from './provenance.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;

export type Condition = 'symbolic' | 'audio' | 'tool' | 'blind';
export const CONDITIONS: Condition[] = ['symbolic', 'audio', 'tool', 'blind'];

interface Choice {
	id: string;
	label: string;
}
interface Item {
	id: string;
	split: 'public' | 'hidden';
	type: string;
	variant: string;
	question: string;
	choices: Choice[];
	answer: string;
	events: { onset_s: number; dur_s: number; pitch: number; name: string; velocity: number; track: string }[];
	audio: string;
	audio_sha256: string;
	duration_s: number;
	setting: Data;
}
interface Answer {
	item: string;
	system: string;
	condition: Condition;
	answer: string | null;
	valid: boolean;
	[k: string]: unknown;
}

function reference(b: Benchmark, experiment: string) {
	const e = b.experiments.get(experiment) ?? fail(`unknown experiment '${experiment}'`);
	const task = b.tasks.get(e.task)!;
	const protocol = b.protocols.get(task.protocol)!;
	if (protocol.kind !== 'reference') fail(`${experiment} is not a reference-scored experiment (protocol ${protocol.id})`);
	return { e, task, protocol };
}

const itemsDir = (experiment: string) => join(generationDir(experiment), 'items');
const answersDir = (experiment: string, system: string) => join(generationDir(experiment), 'answers', system.replace('/', '__'));

function readItems(experiment: string): Item[] {
	const dir = itemsDir(experiment);
	const files = ['public.jsonl', 'hidden.jsonl'].filter((f) => existsSync(join(dir, f)));
	if (!files.length) fail(`no items for ${experiment} yet: run mib items ${experiment}`);
	return files.flatMap((f) => readFileSync(join(dir, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Item));
}

const readJsonl = <T>(path: string): T[] =>
	existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as T) : [];

// --- mib items ---------------------------------------------------------------------------------

export function makeItems(experiment: string) {
	const b = load();
	const { task } = reference(b, experiment);
	const dir = itemsDir(experiment);
	const root = repoRoot();
	const it = task.items;
	if (existsSync(join(dir, 'public.jsonl'))) console.log(`items exist in ${dir}; keeping them (delete the folder to make them again)`);
	else {
		const sf2 = process.env.F8_SOUNDFONT || join(root, '.data', 'soundfonts', 'GeneralUser-GS-2.0.3.sf2');
		if (!existsSync(sf2)) fail(`SoundFont not found: ${sf2} (set F8_SOUNDFONT)`);
		const r = spawnSync(
			'python3',
			[join(root, it.generator), '--out', dir, '--soundfont', sf2, '--seed', it.seed,
				'--hidden-seed-file', join(root, '.data', 'f8', `${it.set.replace('@', '-')}.hidden-seed`),
				'--per-type', String(it.per_type ?? 16), '--controls', String(it.controls ?? 0),
				'--hidden-per-type', String(it.hidden_per_type ?? 0), '--hidden-controls', String(it.hidden_controls ?? 0)],
			{ stdio: 'inherit' }
		);
		if (r.status !== 0) fail('item generation failed');
	}
	if (task.conditions.includes('tool')) {
		const py = process.env.F8_TOOLS_PYTHON || join(root, '.data', 'f8-tools', '.venv', 'bin', 'python');
		if (!existsSync(py)) fail(`toolkit venv not found: ${py} (set F8_TOOLS_PYTHON)`);
		const r = spawnSync(py, [join(root, 'cli', 'adapters', 'f8_tools.py'), '--items', dir], { stdio: ['ignore', 'ignore', 'inherit'] });
		if (r.status !== 0) fail('toolkit run failed');
	}
	const items = readItems(experiment);
	const by = (k: (i: Item) => string) => Object.entries(Object.groupBy(items, k)).map(([t, l]) => `${t} ${l!.length}`).join(', ');
	console.log(`${items.length} items in ${dir}: ${by((i) => i.split)}; ${by((i) => i.type)}`);
}

// --- prompts -----------------------------------------------------------------------------------

const SYSTEM = [
	'You are taking a music perception test. Each question is about one short piece of music.',
	'Answer only from the material you are given with the question.',
	'If it does not let you answer, choose "abstain" rather than guessing.',
	'Reply only with JSON: {"answer": "<choice id>"}.'
].join(' ');

const fmt = (n: number) => n.toFixed(3);

function material(item: Item, condition: Condition, tools?: Data): string {
	switch (condition) {
		case 'symbolic': {
			const rows = item.events.map((e) => `${fmt(e.onset_s)} ${fmt(e.dur_s)} ${e.pitch} ${e.name} ${e.velocity} ${e.track}`);
			return [
				'The music is given as note events, not audio. Times are in seconds from the start; pitch is the MIDI note number and its name.',
				'Track "click" is an unpitched percussion click (its pitch number selects the click sound); every other track is pitched.',
				'',
				'onset_s dur_s pitch name velocity track',
				...rows
			].join('\n');
		}
		case 'audio':
			return 'The music is the attached audio recording.';
		case 'tool': {
			const t = tools!;
			const v = t.versions;
			const notes = t.transcription.map((n: Data) => `${fmt(n.onset_s)} ${fmt(n.offset_s)} ${n.pitch} ${n.name} ${n.amplitude}`);
			return [
				'The music is the attached audio recording. A fixed analysis toolkit was run on it and its output follows; it may contain errors.',
				'',
				`Basic Pitch ${v['basic-pitch']} transcription (note events found in the audio):`,
				'onset_s offset_s pitch name amplitude',
				...(notes.length ? notes : ['(no notes found)']),
				'',
				`librosa ${v.librosa}: tempo estimate ${t.tempo_bpm} BPM`,
				`beats at (s): ${t.beats_s.map(fmt).join(' ') || '(none)'}`,
				`onsets at (s): ${t.onsets_s.map(fmt).join(' ') || '(none)'}`
			].join('\n');
		}
		case 'blind':
			return 'No music is provided with this question.';
	}
}

export function prompt(item: Item, condition: Condition, tools?: Data): string {
	return [
		material(item, condition, tools),
		'',
		`Question: ${item.question}`,
		'',
		'Choices:',
		...item.choices.map((c) => `- ${c.id}: ${c.label}`),
		'',
		'Answer with the id of exactly one choice.'
	].join('\n');
}

// --- adapters ----------------------------------------------------------------------------------

function geminiKey(): string {
	const k = process.env.GEMINI_API_KEY?.trim();
	if (k) return k;
	const f = join(repoRoot(), '.data', 'f8', 'gemini-key');
	if (existsSync(f)) return readFileSync(f, 'utf8').trim();
	fail('no Gemini API key: set GEMINI_API_KEY or save it to .data/f8/gemini-key');
}

interface Reply {
	text: string;
	model_version: string | null;
	response_id: string | null;
	finish_reason: string | null;
	usage: Data | null;
}

async function askGemini(cfg: Data, item: Item, text: string, audio: Buffer | null): Promise<Reply> {
	const parts: Data[] = [];
	if (audio) parts.push({ inlineData: { mimeType: 'audio/flac', data: audio.toString('base64') } });
	parts.push({ text });
	const generationConfig: Data = {
		responseMimeType: 'application/json',
		responseSchema: { type: 'OBJECT', properties: { answer: { type: 'STRING', enum: item.choices.map((c) => c.id) } }, required: ['answer'] }
	};
	if (cfg.temperature != null) generationConfig.temperature = cfg.temperature;
	if (cfg.reasoning) generationConfig.thinkingConfig = /^\d+$/.test(cfg.reasoning) ? { thinkingBudget: Number(cfg.reasoning) } : { thinkingLevel: cfg.reasoning };
	const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts }], generationConfig };
	const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
	for (let attempt = 1; ; attempt++) {
		// A stalled request (seen under heavy load) is abandoned after 5 minutes and retried.
		let res: Response;
		try {
			res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey() }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
		} catch (e) {
			if (attempt < 6) {
				console.log(`  ${(e as Error).name}; retrying`);
				continue;
			}
			throw e;
		}
		if (res.ok) {
			const j: Data = await res.json();
			const c = j.candidates?.[0];
			return {
				text: (c?.content?.parts ?? []).filter((p: Data) => !p.thought).map((p: Data) => p.text ?? '').join(''),
				model_version: j.modelVersion ?? null,
				response_id: j.responseId ?? null,
				finish_reason: c?.finishReason ?? j.promptFeedback?.blockReason ?? null,
				usage: j.usageMetadata ?? null
			};
		}
		const msg = (await res.text()).slice(0, 600);
		// A daily or free-tier quota will not clear by waiting a few seconds: stop.
		if (res.status === 429 && /per day|limit: 0/.test(msg)) fail(`Gemini quota: ${msg}`);
		// Per-minute limits and "high demand" 503s clear with time: back off, up to a minute a try.
		if ((res.status === 429 || res.status >= 500) && attempt < 10) {
			const wait = Math.min(2 ** attempt, 60) * 1000;
			console.log(`  ${res.status}; retrying in ${wait / 1000}s`);
			await Bun.sleep(wait);
			continue;
		}
		fail(`Gemini ${res.status}: ${msg}`);
	}
}

function parseAnswer(text: string, item: Item): string | null {
	const ids = new Set(item.choices.map((c) => c.id));
	try {
		const a = JSON.parse(text)?.answer;
		if (typeof a === 'string' && ids.has(a.trim())) return a.trim();
	} catch {
		/* not JSON: try a bare id below */
	}
	const bare = text.trim().replace(/^["']|["']$/g, '');
	return ids.has(bare) ? bare : null;
}

// --- mib ask -----------------------------------------------------------------------------------

export async function ask(experiment: string, system: string, opts: { condition?: string; split?: string; limit?: number; dryRun?: boolean }) {
	const b = load();
	const { e, task } = reference(b, experiment);
	if (!e.systems.includes(system)) fail(`${system} is not in ${experiment}`);
	const s = b.systems.get(system)!;
	const cfg = s.answer ?? fail(`${system} has no answer adapter`);
	const conditions = (task.conditions as Condition[]).filter((c) => cfg.conditions.includes(c) && (!opts.condition || c === opts.condition));
	if (!conditions.length) fail(`${system} takes none of the conditions asked for (${opts.condition ?? task.conditions.join(', ')})`);
	const items = readItems(experiment).filter((i) => !opts.split || i.split === opts.split);
	const dir = answersDir(experiment, system);
	mkdirSync(dir, { recursive: true });
	const prov = await provenance();
	let asked = 0;
	let last = -Infinity;
	for (const condition of conditions) {
		const file = join(dir, `${condition}.jsonl`);
		const done = new Set(readJsonl<Answer>(file).filter((a) => a.answer !== undefined).map((a) => a.item));
		const todo = items.filter((i) => !done.has(i.id));
		console.log(`${system} · ${condition}: ${done.size} answered, ${todo.length} to ask`);
		let right = 0;
		let n = 0;
		for (const item of todo) {
			if (opts.limit != null && asked >= opts.limit) return;
			const tools = condition === 'tool' ? JSON.parse(readFileSync(join(itemsDir(experiment), 'tools', `${item.id}.json`), 'utf8')) : undefined;
			const text = prompt(item, condition, tools);
			const audioBytes = condition === 'audio' || condition === 'tool' ? readFileSync(join(itemsDir(experiment), item.audio)) : null;
			if (opts.dryRun) {
				console.log(`--- ${item.id} (${condition})${audioBytes ? ` + ${item.audio} (${audioBytes.length} bytes)` : ''}\n${text}\n`);
				asked++;
				continue;
			}
			// F8_GAP_MS spaces requests out, to stay under a free tier's requests-per-minute limit.
			const gap = Number(process.env.F8_GAP_MS ?? 0) - (performance.now() - last);
			if (gap > 0) await Bun.sleep(gap);
			last = performance.now();
			const t0 = performance.now();
			const reply = await askGemini(cfg, item, text, audioBytes);
			const answer = parseAnswer(reply.text, item);
			const record = {
				item: item.id,
				split: item.split,
				system,
				condition,
				answer,
				valid: answer != null,
				raw: reply.text,
				endpoint: { kind: cfg.kind, model: cfg.model, model_version: reply.model_version, response_id: reply.response_id },
				reasoning: cfg.reasoning ?? null,
				temperature: cfg.temperature ?? null,
				audio_preprocessing: audioBytes ? (cfg.audio ?? 'item FLAC sent unchanged') : null,
				audio_sha256: audioBytes ? item.audio_sha256 : null,
				toolkit: tools ? tools.versions : null,
				prompt_sha256: createHash('sha256').update(SYSTEM + '\n' + text).digest('hex'),
				finish_reason: reply.finish_reason,
				usage: reply.usage,
				latency_ms: Math.round(performance.now() - t0),
				at: new Date().toISOString(),
				...prov
			};
			appendFileSync(file, JSON.stringify(record) + '\n');
			asked++;
			n++;
			if (answer === item.answer) right++;
			process.stdout.write(`  ${item.id} ${answer ?? '(invalid)'} ${answer === item.answer ? '✓' : '✗'}  ${right}/${n}\n`);
		}
	}
}

// --- mib score ---------------------------------------------------------------------------------

/** A small seeded PRNG (mulberry32), so intervals are the same on every run. */
function rng(seed: number) {
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function quantile(sorted: number[], q: number) {
	const i = (sorted.length - 1) * q;
	const lo = Math.floor(i);
	return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
}

/** Mean of xs with a percentile bootstrap interval over items. */
function bootstrap(xs: number[], resamples: number, level: number, seed: number) {
	if (!xs.length) return null;
	const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
	const r = rng(seed);
	const means: number[] = [];
	for (let k = 0; k < resamples; k++) {
		let s = 0;
		for (let i = 0; i < xs.length; i++) s += xs[Math.floor(r() * xs.length)];
		means.push(s / xs.length);
	}
	means.sort((a, b) => a - b);
	const round = (x: number) => Math.round(x * 10000) / 10000;
	return { estimate: round(mean), lo: round(quantile(means, (1 - level) / 2)), hi: round(quantile(means, 1 - (1 - level) / 2)), n: xs.length };
}

export async function score(experiment: string, write = true) {
	const b = load();
	const { e, task, protocol } = reference(b, experiment);
	const sc = protocol.scoring ?? {};
	const resamples = sc.interval?.resamples ?? 2000;
	const level = sc.interval?.level ?? 0.95;
	const excluded = new Set<string>(sc.excluded ?? []);
	const items = readItems(experiment);
	const byId = new Map(items.map((i) => [i.id, i]));
	const main = items.filter((i) => !excluded.has(i.type));
	// Chance: picking uniformly among an item's real choices (not abstain).
	const chance = main.reduce((a, i) => a + 1 / i.choices.filter((c) => c.id !== 'abstain').length, 0) / main.length;
	const types = [...new Set(main.map((i) => i.type))];
	const out: { system: string; results: Data }[] = [];

	for (const system of e.systems as string[]) {
		const cfg = b.systems.get(system)?.answer;
		const dir = answersDir(experiment, system);
		const conds: Data = {};
		const correctBy: Record<string, Map<string, number>> = {};
		const versions = new Set<string>();
		for (const condition of task.conditions as Condition[]) {
			if (!cfg?.conditions.includes(condition)) {
				conds[condition] = { supported: false };
				continue;
			}
			// The latest answer per item counts.
			const answers = new Map(readJsonl<Answer>(join(dir, `${condition}.jsonl`)).map((a) => [a.item, a]));
			if (!answers.size) {
				conds[condition] = { supported: true, n: 0 };
				continue;
			}
			for (const a of answers.values()) if ((a.endpoint as Data)?.model_version) versions.add((a.endpoint as Data).model_version);
			const ok = (i: Item) => (answers.get(i.id)?.answer === i.answer ? 1 : 0);
			const answered = main.filter((i) => answers.has(i.id));
			correctBy[condition] = new Map(answered.map((i) => [i.id, ok(i)]));
			const seed = [...`${experiment}:${system}:${condition}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
			const ctrl = items.filter((i) => excluded.has(i.type) && answers.has(i.id));
			conds[condition] = {
				supported: true,
				...bootstrap(answered.map(ok), resamples, level, seed),
				correct: answered.reduce((a, i) => a + ok(i), 0),
				of: main.length,
				abstained: answered.filter((i) => answers.get(i.id)!.answer === 'abstain').length,
				invalid: answered.filter((i) => !answers.get(i.id)!.valid).length,
				by_type: Object.fromEntries(types.map((t) => {
					const l = answered.filter((i) => i.type === t);
					return [t, { n: l.length, correct: l.reduce((a, i) => a + ok(i), 0) }];
				})),
				by_split: Object.fromEntries(['public', 'hidden'].map((sp) => {
					const l = answered.filter((i) => i.split === sp);
					return [sp, { n: l.length, correct: l.reduce((a, i) => a + ok(i), 0) }];
				})),
				controls: { n: ctrl.length, abstained: ctrl.filter((i) => answers.get(i.id)!.answer === 'abstain').length }
			};
		}
		// Paired differences on the items both conditions answered.
		const paired = (a: string, c: string) => {
			const A = correctBy[a];
			const C = correctBy[c];
			if (!A || !C) return null;
			const ids = [...A.keys()].filter((id) => C.has(id) && byId.has(id));
			const seed = [...`${experiment}:${system}:${a}-${c}`].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 11);
			return bootstrap(ids.map((id) => A.get(id)! - C.get(id)!), resamples, level, seed);
		};
		out.push({
			system,
			results: {
				conditions: conds,
				gap: paired('symbolic', 'audio'), // symbolic minus audio: the modality gap
				uplift: paired('tool', 'audio'), // tool minus audio: what the toolkit adds
				model: cfg?.model ?? null,
				model_versions: [...versions],
				reasoning: cfg?.reasoning ?? null,
				chance: Math.round(chance * 10000) / 10000,
				items: { main: main.length, controls: items.length - main.length, public: items.filter((i) => i.split === 'public').length, hidden: items.filter((i) => i.split === 'hidden').length },
				interval: { method: 'bootstrap', unit: 'item', level, resamples }
			}
		});
	}

	// Print a compact table.
	const pct = (x?: number) => (x == null ? '   —  ' : `${(x * 100).toFixed(1).padStart(5)}%`);
	const cell = (c: Data) => (!c?.supported ? 'unsupported'.padEnd(22) : !c.n ? 'not run'.padEnd(22) : `${pct(c.estimate)} [${pct(c.lo)}, ${pct(c.hi)}]`.padEnd(22));
	console.log(`${experiment}: ${main.length} items (+${items.length - main.length} controls), chance ${pct(chance)}`);
	console.log(['system'.padEnd(34), ...task.conditions.map((c: string) => c.padEnd(22)), 'gap (sym−aud)', ' uplift (tool−aud)'].join(' '));
	for (const r of out) {
		const d = (x: Data | null) => (x ? `${x.estimate >= 0 ? '+' : ''}${(x.estimate * 100).toFixed(1)} [${(x.lo * 100).toFixed(1)}, ${(x.hi * 100).toFixed(1)}]` : '—');
		console.log([r.system.padEnd(34), ...task.conditions.map((c: string) => cell(r.results.conditions[c])), d(r.results.gap).padEnd(16), d(r.results.uplift)].join(' '));
	}
	if (!write) return;
	const sql = db();
	await sql.begin(async (tx) => {
		for (const r of out) {
			const any = Object.values(r.results.conditions as Data).some((c: Data) => c.n);
			if (!any) {
				await tx`DELETE FROM reference_scores WHERE experiment_id = ${experiment} AND system_id = ${r.system}`;
				continue;
			}
			await tx`INSERT INTO reference_scores (experiment_id, system_id, results) VALUES (${experiment}, ${r.system}, ${tx.json(r.results)})
				ON CONFLICT (experiment_id, system_id) DO UPDATE SET results = EXCLUDED.results, computed_at = now()`;
		}
	});
	console.log(`wrote ${out.length} rows to reference_scores`);
}
