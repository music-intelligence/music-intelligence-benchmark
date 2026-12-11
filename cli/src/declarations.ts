// Load and validate the declarative benchmark (benchmark/**/*.yaml).
//
// YAML files are the source of truth. Every file is checked against its JSON
// Schema in packages/schemas, then cross-references are checked (families,
// protocols, systems, genres, brief releases).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import YAML from 'yaml';
import { rel, repoRoot } from './env.ts';

/** A version joined to its qualifier by a hyphen in a display name, like "v1-preview". */
const VERSION_HYPHEN = /\bv?\d+(?:\.\d+)*-(?:preview|mini|wild|beta|alpha|flash|turbo|base|large|medium|small|lite|pro|max|plus|instruct|thinking|hd|xl)\b/i;

export type Data = Record<string, any> & { _path: string };

export interface Brief {
	id: string;
	data: Data;
	path: string;
	sha256: string;
}

export interface Pool {
	id: string;
	data: Data;
	dir: string;
	items: Map<string, Brief>;
	releases: Map<string, Data>; // "v1" → release
}

export interface Benchmark {
	root: string;
	families: Map<string, Data>;
	vendors: Map<string, Data>;
	models: Map<string, Data>;
	systems: Map<string, Data>;
	protocols: Map<string, Data>;
	tasks: Map<string, Data>;
	experiments: Map<string, Data>;
	taxonomies: Map<string, Data>;
	/** The capability registry (benchmark/capabilities.yaml): features and specs. */
	capabilities: Data | null;
	/** The licence registry (benchmark/licences.yaml): what each licence allows. */
	licences: Data | null;
	pools: Map<string, Pool>;
	errors: string[];
	warnings: string[];
}

export const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');

/** Every *.yaml below dir, sorted, recursively. */
function yamlFiles(dir: string, recursive = true): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const name of readdirSync(dir).sort()) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) {
			if (recursive) out.push(...yamlFiles(p));
		} else if (name.endsWith('.yaml')) out.push(p);
	}
	return out;
}

class Loader {
	b: Benchmark;
	ajv = new Ajv2020({ allErrors: true, strict: false });
	validators = new Map<string, ValidateFunction>();

	constructor(public root: string) {
		addFormats(this.ajv);
		this.b = {
			root,
			families: new Map(),
			vendors: new Map(),
			models: new Map(),
			systems: new Map(),
			protocols: new Map(),
			tasks: new Map(),
			experiments: new Map(),
			taxonomies: new Map(),
			capabilities: null,
			licences: null,
			pools: new Map(),
			errors: [],
			warnings: []
		};
	}

	validator(name: string): ValidateFunction {
		let v = this.validators.get(name);
		if (!v) {
			const schema = JSON.parse(readFileSync(join(this.root, 'packages', 'schemas', `${name}.json`), 'utf8'));
			v = this.ajv.compile(schema);
			this.validators.set(name, v);
		}
		return v;
	}

	load(path: string, schema: string): Data | null {
		const where = rel(path);
		let data: unknown;
		try {
			data = YAML.parse(readFileSync(path, 'utf8'));
		} catch (e) {
			this.b.errors.push(`${where}: invalid YAML: ${(e as Error).message}`);
			return null;
		}
		if (!data || typeof data !== 'object' || Array.isArray(data)) {
			this.b.errors.push(`${where}: expected a mapping`);
			return null;
		}
		const validate = this.validator(schema);
		if (!validate(data)) {
			for (const err of validate.errors ?? []) {
				const at = err.instancePath.replace(/^\//, '') || '(root)';
				const extra = err.keyword === 'additionalProperties' ? ` (${(err.params as any).additionalProperty})` : '';
				this.b.errors.push(`${where}: ${at}: ${err.message}${extra}`);
			}
		}
		return { ...(data as object), _path: where } as Data;
	}

	collect(sub: string, schema: string, target: Map<string, Data>, key = 'id') {
		for (const path of yamlFiles(join(this.root, 'benchmark', sub))) {
			const data = this.load(path, schema);
			if (!data || !(key in data)) continue;
			if (target.has(data[key])) this.b.errors.push(`${rel(path)}: duplicate ${key} ${JSON.stringify(data[key])}`);
			target.set(data[key], data);
		}
	}

	run(): Benchmark {
		const b = this.b;
		this.collect('families', 'family', b.families, 'code');
		this.collect('vendors', 'vendor', b.vendors);
		this.collect('models', 'model', b.models);
		this.collect('systems', 'system', b.systems);
		this.collect('protocols', 'protocol', b.protocols);
		this.collect('tasks', 'task', b.tasks);
		this.collect('experiments', 'experiment', b.experiments);
		this.collect('taxonomy', 'taxonomy', b.taxonomies);
		const caps = join(this.root, 'benchmark', 'capabilities.yaml');
		if (existsSync(caps)) b.capabilities = this.load(caps, 'capabilities');
		const lics = join(this.root, 'benchmark', 'licences.yaml');
		if (existsSync(lics)) b.licences = this.load(lics, 'licences');
		this.loadPools();
		this.crossCheck();
		return b;
	}

	loadPools() {
		const dir = join(this.root, 'benchmark', 'briefs');
		if (!existsSync(dir)) return;
		for (const name of readdirSync(dir).sort()) {
			const poolFile = join(dir, name, 'pool.yaml');
			if (!existsSync(poolFile)) continue;
			const data = this.load(poolFile, 'pool');
			if (!data) continue;
			const pool: Pool = { id: data.id, data, dir: join(dir, name), items: new Map(), releases: new Map() };
			for (const item of yamlFiles(join(pool.dir, 'items'), false)) {
				const bd = this.load(item, 'brief');
				if (!bd) continue;
				if (!String(bd.id).startsWith(pool.id + '-')) this.b.errors.push(`${rel(item)}: brief id must start with ${pool.id}-`);
				if (pool.items.has(bd.id)) this.b.errors.push(`${rel(item)}: duplicate brief id ${bd.id}`);
				pool.items.set(bd.id, { id: bd.id, data: bd, path: item, sha256: sha256(readFileSync(item)) });
			}
			for (const file of yamlFiles(join(pool.dir, 'releases'), false)) {
				if (!basename(file).startsWith('v')) continue;
				const rd = this.load(file, 'release');
				if (rd) pool.releases.set(rd.version, rd);
			}
			this.b.pools.set(pool.id, pool);
		}
	}

	crossCheck() {
		const b = this.b;
		const err = (m: string) => b.errors.push(m);
		const warn = (m: string) => b.warnings.push(m);
		const ids = (t: string) => new Set<string>((b.taxonomies.get(t)?.items ?? []).map((g: any) => g.id));
		const genres = ids('genres');
		const languages = ids('languages');

		for (const pool of b.pools.values()) {
			for (const brief of pool.items.values()) {
				const where = rel(brief.path);
				for (const g of brief.data.genres ?? []) {
					if (!genres.has(g)) err(`${where}: unknown genre '${g}' (add it to benchmark/taxonomy/genres.yaml)`);
				}
				const lang = brief.data.language;
				if (lang && !languages.has(lang)) err(`${where}: unknown language '${lang}'`);
			}
			// A score's MIDI (score-to-music) must be the file its brief pinned.
			for (const brief of pool.items.values()) {
				const pin = brief.data.score?.midi;
				if (!pin) continue;
				const p = join(pool.dir, pin.file);
				if (!existsSync(p)) err(`${rel(brief.path)}: ${pin.file} is missing (mib score midi)`);
				else if (sha256(readFileSync(p)) !== pin.sha256) err(`${rel(brief.path)}: ${pin.file} is not the pinned MIDI (mib score midi)`);
			}
			for (const [version, rd] of pool.releases) {
				for (const item of rd.items) {
					const brief = pool.items.get(item.id);
					if (!brief) err(`${rd._path}: brief ${item.id} no longer exists`);
					else if (brief.sha256 !== item.sha256)
						err(`${rd._path}: ${item.id} changed after release ${version}. Released briefs are immutable: add a new brief instead.`);
				}
			}
		}

		// Vendors → models → systems (the variants MIB rates).
		for (const x of [...b.vendors.values(), ...b.models.values(), ...b.systems.values()])
			if (x.logo && !existsSync(join(repoRoot(), 'web/static/logos', x.logo))) err(`${x._path}: logo ${x.logo} is not in web/static/logos`);
		for (const m of b.models.values()) {
			if (!b.vendors.has(m.vendor)) err(`${m._path}: unknown vendor ${m.vendor} (add benchmark/vendors/${m.vendor}.yaml)`);
			else if (!String(m.id).startsWith(m.vendor + '/')) err(`${m._path}: id must start with its vendor, ${m.vendor}/`);
			for (const c of m.capabilities ?? []) if (!b.families.has(c)) err(`${m._path}: unknown family ${c} in capabilities`);
			// Display names separate a version from its qualifier with a space: "Suno v6 mini", "ACE Music v1.1 preview".
			const joined = String(m.name ?? '').match(VERSION_HYPHEN);
			if (joined) err(`${m._path}: name "${m.name}" joins "${joined[0]}" with a hyphen; write it with a space ("${joined[0].replace('-', ' ')}")`);
		}
		const variants = new Map<string, Data[]>();
		for (const s of b.systems.values()) {
			if (s.model && !b.models.has(s.model)) err(`${s._path}: unknown model ${s.model} (add benchmark/models/${s.model}.yaml)`);
			if (s.model) variants.set(s.model, [...(variants.get(s.model) ?? []), s]);
		}
		for (const [model, list] of variants) {
			if (list.length > 1)
				for (const s of list) if (!s.variant) err(`${s._path}: ${model} has ${list.length} variants, so each needs a variant label`);
			const labels = list.map((s) => s.variant).filter(Boolean);
			if (new Set(labels).size < labels.length) err(`${b.models.get(model)?._path ?? model}: two variants share a label`);
		}
		// A model without variants is fine: the catalog lists what MIB has not benchmarked (yet) too.

		// Downloads: what people can run themselves. Every set its maker publishes and every
		// set a system runs belong; community sets are capped (two per format, plus any MIB
		// runs) so the list stays a guide, with more_downloads pointing to the rest.
		for (const m of b.models.values()) {
			const list: Data[] = m.downloads ?? [];
			if (list.length && m.weights !== 'open') err(`${m._path}: downloads need open weights`);
			const ids = new Set<string>();
			for (const d of list) {
				if (ids.has(d.id)) err(`${m._path}: two downloads share the id ${d.id}`);
				ids.add(d.id);
				if (d.by === 'community' && !d.publisher) err(`${m._path}: download ${d.id} is a community set: name its publisher`);
				const ps = (d.precisions ?? []).map((p: Data) => p.id);
				if (new Set(ps).size < ps.length) err(`${m._path}: download ${d.id} lists a precision twice`);
			}
			const runs = new Set((variants.get(m.id) ?? []).map((s) => s.download?.id).filter(Boolean));
			const community = new Map<string, number>();
			for (const d of list) if (d.by === 'community' && !runs.has(d.id)) community.set(d.format, (community.get(d.format) ?? 0) + 1);
			for (const [format, n] of community)
				if (n > 2) err(`${m._path}: ${n} community ${format} downloads that MIB does not run; keep the two most used and link the rest in more_downloads`);
		}
		for (const s of b.systems.values()) {
			if (!s.download) continue;
			const d = (b.models.get(s.model)?.downloads ?? []).find((x: Data) => x.id === s.download.id);
			if (!d) err(`${s._path}: download ${s.download.id} is not among ${s.model}'s downloads`);
			else if (!d.precisions.some((p: Data) => p.id === s.download.precision))
				err(`${s._path}: download ${s.download.id} has no precision ${s.download.precision} (it lists ${d.precisions.map((p: Data) => p.id).join(', ')})`);
		}

		// The licence registry: every licence answers every use, and models point at
		// licences it has, with exceptions only for uses it knows.
		const lr = b.licences;
		const uses = new Set<string>((lr?.uses ?? []).map((u: Data) => u.id));
		const licences = new Map<string, Data>();
		for (const l of lr?.licences ?? []) {
			if (licences.has(l.id)) err(`${lr!._path}: duplicate licence ${l.id}`);
			licences.set(l.id, l);
			for (const u of uses) if (!l.terms?.[u]) err(`${lr!._path}: licence ${l.id} does not answer ${u}`);
			for (const u of Object.keys(l.terms ?? {})) if (!uses.has(u)) err(`${lr!._path}: licence ${l.id}: unknown use ${u}`);
		}
		for (const m of b.models.values()) {
			if (!m.terms) continue;
			if (m.weights === 'closed') err(`${m._path}: terms describe a weights licence, but its weights are closed`);
			if (!licences.has(m.terms.licence)) err(`${m._path}: unknown licence ${m.terms.licence} in terms (add it to benchmark/licences.yaml)`);
			for (const u of Object.keys(m.terms.exceptions ?? {})) if (!uses.has(u)) err(`${m._path}: unknown use ${u} in terms.exceptions`);
		}

		// The capability registry, and what models and tasks say about it.
		const reg = b.capabilities;
		const features = new Map<string, Data>();
		const specs = new Map<string, Data>();
		if (reg) {
			const groups = new Set((reg.groups ?? []).map((g: Data) => g.id));
			for (const [kind, list, into] of [
				['feature', reg.features ?? [], features],
				['spec', reg.specs ?? [], specs]
			] as const) {
				for (const x of list) {
					if (features.has(x.id) || specs.has(x.id)) err(`${reg._path}: duplicate id ${x.id}`);
					if (!groups.has(x.group)) err(`${reg._path}: ${kind} ${x.id}: unknown group ${x.group}`);
					for (const f of x.families ?? []) if (!b.families.has(f)) err(`${reg._path}: ${kind} ${x.id}: unknown family ${f}`);
					into.set(x.id, x);
				}
			}
		}
		const where = (path: string) => `${path} (add it to benchmark/capabilities.yaml)`;
		for (const m of b.models.values()) {
			for (const id of Object.keys(m.features ?? {})) if (!features.has(id)) err(`${m._path}: unknown feature ${id} in features; ${where('a known feature id')}`);
			for (const [id, raw] of Object.entries<any>(m.specs ?? {})) {
				const spec = specs.get(id);
				if (!spec) {
					err(`${m._path}: unknown spec ${id} in specs; ${where('a known spec id')}`);
					continue;
				}
				const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.value : raw;
				const numeric = spec.type === 'number' || spec.type === 'duration';
				if (numeric && typeof v !== 'number') err(`${m._path}: spec ${id} is a ${spec.type}: give a number${spec.type === 'duration' ? ' of seconds' : ''}`);
			}
			for (const r of m.relations ?? []) {
				if (!b.models.has(r.model)) err(`${m._path}: relation ${r.type}: unknown model ${r.model}`);
				else if (r.model === m.id) err(`${m._path}: relation ${r.type} points at itself`);
			}
		}
		for (const t of b.tasks.values())
			for (const id of t.exercises ?? []) if (!features.has(id)) err(`${t._path}: unknown feature ${id} in exercises; ${where('a known feature id')}`);

		for (const s of b.systems.values()) {
			const op = s.output_policy;
			if (op?.policy === 'best_of_n' && (!op.n || !op.rule))
				err(`${s._path}: best_of_n needs n and the rule that picks the kept output`);
			// Local generation runs on this machine's memory: one song per call (mib already waits
			// for each call before the next). Two at once ran ACE-Step out of memory on 16 GB.
			if (s.access === 'local inference' && op?.per_call != null && op.per_call !== 1)
				err(`${s._path}: local systems make one song per call (per_call: 1, batch size 1), not ${op.per_call}`);
		}

		for (const t of b.tasks.values()) {
			if (!b.families.has(t.family)) err(`${t._path}: unknown family ${t.family}`);
			if (!b.protocols.has(t.protocol)) err(`${t._path}: unknown protocol ${t.protocol}`);
			// Reference-scored tasks (F8) answer generated items with known answers; every other
			// protocol compares outputs made from briefs.
			if (b.protocols.get(t.protocol)?.kind === 'reference') {
				if (!t.items || !t.conditions) err(`${t._path}: a reference-scored task needs items and conditions`);
				if (t.inputs) err(`${t._path}: a reference-scored task uses items, not briefs (inputs)`);
				continue;
			}
			if (!t.inputs) err(`${t._path}: needs inputs (the brief release and what systems get)`);
			if (t.items || t.conditions) err(`${t._path}: items and conditions belong to reference-scored tasks`);
			// Every brief must carry what the task supplies, and lyrics decide the track:
			// supplied lyrics make it lyrics-to-song, briefs with lyrics cannot feed a task that withholds them.
			const ref: string | undefined = t.inputs?.brief;
			const supplied: string[] = t.inputs?.supplied ?? [];
			if (!ref) continue;
			// Before the release is frozen, check the briefs it would freeze.
			const [poolId, version] = ref.split('@');
			const pool = b.pools.get(poolId);
			if (!pool) {
				err(`${t._path}: unknown brief pool ${poolId}`);
				continue;
			}
			const briefs = pool.releases.has(version) ? releaseBriefs(b, ref) : [...pool.items.values()];
			for (const brief of briefs) {
				if (t.capability === 'generate_instrumental' && brief.data.vocals !== 'none')
					err(`${t._path}: ${brief.id} is not marked vocals: none; native instrumental briefs must be vocal-free`);
				for (const f of supplied)
					if (brief.data[f] == null || brief.data[f] === '') err(`${t._path}: supplies ${f}, but ${brief.id} has none`);
				if (!supplied.includes('lyrics') && brief.data.lyrics)
					err(`${t._path}: ${brief.id} has lyrics the task does not supply; a task that gives lyrics is lyrics-to-song`);
			}
		}

		for (const e of b.experiments.values()) {
			const task = b.tasks.get(e.task);
			if (!task) {
				err(`${e._path}: unknown task ${e.task}`);
				continue;
			}
			const policies = new Map<string, string[]>();
			const reference = b.protocols.get(task.protocol)?.kind === 'reference';
			for (const sid of e.systems) {
				const s = b.systems.get(sid);
				if (!s) {
					err(`${e._path}: unknown system ${sid}`);
					continue;
				}
				if (reference) {
					// Answers, not audio: the system needs an answer adapter that takes at least one of the task's conditions.
					const can: string[] = s.answer?.conditions ?? [];
					if (!s.answer) err(`${e._path}: ${sid} has no answer adapter (answer:) for a reference-scored task`);
					else if (!can.some((c) => task.conditions?.includes(c))) err(`${e._path}: ${sid} takes none of the task's conditions`);
					continue;
				}
				// A system that cannot choose its length is told one; the task decides it, the same for all.
				if (s.duration === 'requested' && task.output?.requested_duration_s == null && !task.inputs?.supplied?.includes('duration_s'))
					err(`${e._path}: ${sid} must be told a length (duration: requested), but task ${task.id} sets no output.requested_duration_s`);
				// Spec: no cherry-picking. Outputs chosen by people, or by an undocumented
				// process, cannot be compared with outputs kept under a declared policy.
				const p = s.output_policy?.policy;
				if (p === 'curated' || p === 'unknown')
					err(`${e._path}: ${sid} has output policy '${p}'; only configurations with a declared policy (all, first, best_of_n) can be compared`);
				const key = p === 'best_of_n' ? `best_of_${s.output_policy.n}` : p;
				policies.set(key, [...(policies.get(key) ?? []), sid]);
			}
			if (policies.size > 1)
				warn(`${e._path}: systems keep outputs under different policies (${[...policies].map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ')}); the leaderboard must say so`);
			for (const sid of Object.keys(e.takes_by_system ?? {}))
				if (!e.systems.includes(sid)) err(`${e._path}: takes_by_system names ${sid}, which is not in systems`);
			// The reference (the input played plainly, beside every battle) is made like a take but never battled.
			if (e.reference) {
				if (!b.systems.has(e.reference)) err(`${e._path}: unknown reference system ${e.reference}`);
				if (e.systems.includes(e.reference)) err(`${e._path}: ${e.reference} is the reference, so it cannot also be in systems (it would be battled against the others)`);
			}
			const ref: string | undefined = task.inputs?.brief;
			if (ref) {
				const [poolId, version] = ref.split('@');
				const pool = b.pools.get(poolId);
				if (!pool) err(`${task._path}: unknown brief pool ${poolId}`);
				else if (!pool.releases.has(version)) {
					const msg = `${task._path}: brief release ${ref} does not exist yet (run \`mib release ${poolId}\` when the briefs are ready)`;
					(e.status !== 'draft' ? err : warn)(msg);
				}
			}
		}
	}
}

export const load = (root = repoRoot()) => new Loader(root).run();

/** Briefs of a release reference such as "lyrics@v1". */
export function releaseBriefs(b: Benchmark, ref: string): Brief[] {
	const [poolId, version] = ref.split('@');
	const pool = b.pools.get(poolId);
	const release = pool?.releases.get(version);
	if (!pool || !release) throw new Error(`release ${ref} does not exist`);
	return release.items.map((i: { id: string }) => pool.items.get(i.id)!);
}

/** The systems that make takes for an experiment: those it battles, and its reference (never battled). */
export const runSystems = (e: Data): string[] => [...(e.systems ?? []), ...(e.reference ? [e.reference] : [])];
/** Whether a system makes takes for an experiment (one it battles, or its reference). */
export const runsIn = (e: Data, system: string) => runSystems(e).includes(system);

/** Drop loader-only keys (_path) before storing. */
export const strip = (d: Data) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('_')));
