// validate / sync / release: the declarative benchmark.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Benchmark, type Data, load, strip } from './declarations.ts';
import { spawnSync } from 'node:child_process';
import { db, fail, rel, repoRoot } from './env.ts';

/** When each declaration under a folder was first and last committed (ISO 8601 time), from git.
 * The catalog shows what is new without a date field in every file; without git, nothing. */
function gitDates(dir: string): Map<string, { added: string; updated: string }> {
	const out = new Map<string, { added: string; updated: string }>();
	const r = spawnSync('git', ['log', '--name-only', '--format=%x00%cI', '--', dir], { cwd: repoRoot(), encoding: 'utf8', maxBuffer: 64 << 20 });
	if (r.status !== 0) return out;
	// Newest first: the first date seen is the last change, the last one seen is when it was added.
	for (const block of r.stdout.split('\0').slice(1)) {
		const [date, ...files] = block.trim().split('\n');
		for (const f of files.map((x) => x.trim()).filter(Boolean)) {
			const d = out.get(f);
			if (d) d.added = date;
			else out.set(f, { added: date, updated: date });
		}
	}
	return out;
}

export function validate(quiet = false): Benchmark {
	const b = load();
	for (const w of b.warnings) console.log(`warning: ${w}`);
	for (const e of b.errors) console.log(`error:   ${e}`);
	if (b.errors.length) fail(`${b.errors.length} error(s) in benchmark/`);
	if (!quiet) {
		const briefs = [...b.pools.values()].reduce((n, p) => n + p.items.size, 0);
		console.log(
			`ok: ${b.families.size} families, ${b.systems.size} systems, ${b.tasks.size} tasks, ` +
				`${b.experiments.size} experiments, ${briefs} briefs in ${b.pools.size} pools`
		);
	}
	return b;
}

/** Upsert every declaration into the database. YAML stays the source of truth. */
export async function sync() {
	const b = validate(true);
	const sql = db();
	let n = 0;
	await sql.begin(async (tx) => {
		for (const f of b.families.values()) {
			await tx`INSERT INTO families (code, slug, title, area, status, phase, sort, summary, spec, tracks)
				VALUES (${f.code}, ${f.slug}, ${f.title}, ${f.area}, ${f.status}, ${f.phase}, ${f.order},
					${f.summary.trim()}, ${f.spec}, ${f.tracks ?? []})
				ON CONFLICT (code) DO UPDATE SET slug=EXCLUDED.slug, title=EXCLUDED.title, area=EXCLUDED.area,
					status=EXCLUDED.status, phase=EXCLUDED.phase, sort=EXCLUDED.sort, summary=EXCLUDED.summary,
					spec=EXCLUDED.spec, tracks=EXCLUDED.tracks`;
		}
		for (const v of b.vendors.values()) {
			const { id, name, ...meta } = strip(v);
			await tx`INSERT INTO vendors (id, name, meta) VALUES (${id}, ${name}, ${tx.json(meta)})
				ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, meta=EXCLUDED.meta`;
		}
		const dates = gitDates('benchmark/models');
		for (const m of b.models.values()) {
			const { id, vendor, name, weights, ...meta } = strip(m);
			const d = dates.get(rel(m._path));
			if (d) Object.assign(meta, { added: d.added, updated: d.updated });
			if (meta.terms) meta.terms = resolveTerms(meta.terms, b.licences);
			await tx`INSERT INTO models (id, vendor_id, name, weights, meta)
				VALUES (${id}, ${vendor}, ${name}, ${weights}, ${tx.json(meta)})
				ON CONFLICT (id) DO UPDATE SET vendor_id=EXCLUDED.vendor_id, name=EXCLUDED.name,
					weights=EXCLUDED.weights, meta=EXCLUDED.meta`;
		}
		const reg = b.capabilities;
		if (reg) {
			const groups: Data[] = reg.groups ?? [];
			const caps: [string, Data][] = [
				...(reg.features ?? []).map((x: Data) => ['feature', x] as [string, Data]),
				...(reg.specs ?? []).map((x: Data) => ['spec', x] as [string, Data])
			];
			for (const [i, g] of groups.entries())
				await tx`INSERT INTO capability_groups (id, label, sort) VALUES (${g.id}, ${g.label}, ${i})
					ON CONFLICT (id) DO UPDATE SET label=EXCLUDED.label, sort=EXCLUDED.sort`;
			for (const [i, [kind, c]] of caps.entries())
				await tx`INSERT INTO capabilities (id, kind, grp, label, definition, families, type, unit, sort)
					VALUES (${c.id}, ${kind}, ${c.group}, ${c.label}, ${c.definition.trim()}, ${c.families ?? []}, ${c.type ?? null}, ${c.unit ?? null}, ${i})
					ON CONFLICT (id) DO UPDATE SET kind=EXCLUDED.kind, grp=EXCLUDED.grp, label=EXCLUDED.label,
						definition=EXCLUDED.definition, families=EXCLUDED.families, type=EXCLUDED.type, unit=EXCLUDED.unit, sort=EXCLUDED.sort`;
			// Ids are permanent, but one taken out of the registry leaves the site.
			await tx`DELETE FROM capabilities WHERE NOT (id = ANY(${caps.map(([, c]) => c.id)}))`;
			await tx`DELETE FROM capability_groups WHERE NOT (id = ANY(${groups.map((g) => g.id)}))`;
		}
		for (const s of b.systems.values()) {
			const { id, name, provider, weights, model, variant, ...meta } = strip(s);
			await tx`INSERT INTO systems (id, name, provider, weights, model_id, variant, meta)
				VALUES (${id}, ${name}, ${provider}, ${weights}, ${model ?? null}, ${variant ?? null}, ${tx.json(meta)})
				ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, provider=EXCLUDED.provider,
					weights=EXCLUDED.weights, model_id=EXCLUDED.model_id, variant=EXCLUDED.variant, meta=EXCLUDED.meta`;
		}
		for (const p of b.protocols.values()) {
			await tx`INSERT INTO protocols (id, config) VALUES (${p.id}, ${tx.json(strip(p))})
				ON CONFLICT (id) DO UPDATE SET config=EXCLUDED.config`;
		}
		for (const t of b.tasks.values()) {
			await tx`INSERT INTO tasks (id, family_code, title, protocol, config)
				VALUES (${t.id}, ${t.family}, ${t.title}, ${t.protocol}, ${tx.json(strip(t))})
				ON CONFLICT (id) DO UPDATE SET family_code=EXCLUDED.family_code, title=EXCLUDED.title,
					protocol=EXCLUDED.protocol, config=EXCLUDED.config`;
		}
		for (const pool of b.pools.values()) {
			const pd = pool.data;
			await tx`INSERT INTO brief_pools (id, title, description, owner, source)
				VALUES (${pool.id}, ${pd.title}, ${(pd.description ?? '').trim()}, ${pd.owner ?? ''}, ${tx.json(pd.source ?? {})})
				ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, description=EXCLUDED.description,
					owner=EXCLUDED.owner, source=EXCLUDED.source`;
			for (const brief of pool.items.values()) {
				const { id, title, prompt, ...meta } = strip(brief.data);
				await tx`INSERT INTO briefs (id, pool, title, prompt, sha256, meta)
					VALUES (${id}, ${pool.id}, ${title}, ${prompt.trim()}, ${brief.sha256}, ${tx.json(meta)})
					ON CONFLICT (id) DO UPDATE SET pool=EXCLUDED.pool, title=EXCLUDED.title, prompt=EXCLUDED.prompt,
						sha256=EXCLUDED.sha256, meta=EXCLUDED.meta`;
				n++;
			}
			for (const [version, rd] of pool.releases) {
				const ids: string[] = rd.items.map((i: { id: string }) => i.id);
				await tx`INSERT INTO brief_releases (pool, version, frozen, briefs)
					VALUES (${pool.id}, ${version}, ${rd.frozen ?? null}, ${ids})
					ON CONFLICT (pool, version) DO UPDATE SET frozen=EXCLUDED.frozen, briefs=EXCLUDED.briefs`;
			}
		}
		const before = new Map<string, string>();
		for (const r of await tx`SELECT id, systems, status FROM experiments`) before.set(r.id, `${r.status}|${[...r.systems].sort().join(',')}`);
		for (const e of b.experiments.values()) {
			await tx`INSERT INTO experiments (id, task_id, status, systems, config)
				VALUES (${e.id}, ${e.task}, ${e.status}, ${e.systems}, ${tx.json(strip(e))})
				ON CONFLICT (id) DO UPDATE SET task_id=EXCLUDED.task_id, status=EXCLUDED.status,
					systems=EXCLUDED.systems, config=EXCLUDED.config`;
			// Ratings are saved boards, refreshed after votes. A system added, parked or removed, or a
			// status change, changes what the boards should show: queue the same refresh a vote does
			// (it rebuilds the experiment's board and its benchmark's), unless one is already queued.
			const was = before.get(e.id);
			if (was !== undefined && was !== `${e.status}|${[...(e.systems as string[])].sort().join(',')}`) {
				await tx`INSERT INTO jobs (kind, payload)
					SELECT 'ratings', jsonb_build_object('experiment', ${e.id}::text)
					WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE kind = 'ratings' AND status = 'queued' AND payload->>'experiment' = ${e.id}::text)`;
				console.log(`queued: ratings for ${e.id} (its systems or status changed)`);
			}
		}
		// A saved board that still lists a system its experiments no longer run (parked or removed
		// before this check existed) is refreshed the same way.
		const stale = await tx`WITH latest AS (
				SELECT DISTINCT ON (coalesce(experiment_id, family_code), judges) id, rows,
					CASE WHEN experiment_id IS NOT NULL THEN ARRAY[experiment_id] ELSE experiments END AS exps
				FROM leaderboards ORDER BY coalesce(experiment_id, family_code), judges, computed_at DESC)
			SELECT DISTINCT l.exps[1] AS id FROM latest l, jsonb_array_elements(l.rows) r
			WHERE cardinality(l.exps) > 0
				AND NOT EXISTS (SELECT 1 FROM experiments e WHERE e.id = ANY(l.exps) AND r->>'system' = ANY(e.systems))`;
		for (const { id } of stale) {
			if (!b.experiments.has(id)) continue;
			await tx`INSERT INTO jobs (kind, payload)
				SELECT 'ratings', jsonb_build_object('experiment', ${id}::text)
				WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE kind = 'ratings' AND status = 'queued' AND payload->>'experiment' = ${id}::text)`;
			console.log(`queued: ratings for ${id} (a saved board lists a system no longer in it)`);
		}
	});
	// Declarations that exist only in the database. Systems, models and vendors
	// nothing refers to are removed (in that order, so a removed system frees its
	// model); anything with outputs, votes or other rows stays and is reported.
	const declared = { systems: b.systems, models: b.models, vendors: b.vendors, families: b.families, experiments: b.experiments };
	const removable = new Set(['systems', 'models', 'vendors']);
	for (const [table, ids] of Object.entries(declared)) {
		const col = table === 'families' ? 'code' : 'id';
		for (const row of await sql`SELECT ${sql(col)} AS id FROM ${sql(table)}`) {
			if (ids.has(row.id)) continue;
			if (removable.has(table)) {
				try {
					await sql`DELETE FROM ${sql(table)} WHERE id = ${row.id}`;
					console.log(`removed: ${table} ${row.id} (no longer in benchmark/)`);
					continue;
				} catch (e) {
					if ((e as { code?: string }).code !== '23503') throw e; // only "still referenced" is expected
				}
			}
			console.log(`note: ${table} ${row.id} is in the database but no longer in benchmark/${removable.has(table) ? ' (kept: other rows refer to it)' : ''}`);
		}
	}
	console.log(`synced ${b.families.size} families, ${b.vendors.size} vendors, ${b.models.size} models, ${b.systems.size} systems, ${b.tasks.size} tasks, ${b.experiments.size} experiments, ${n} briefs`);
}

/** Freeze every brief currently in a pool as the next release. */
export function release(poolId: string) {
	const b = load();
	const blocking = b.errors.filter((e) => !e.includes('does not exist yet')); // the release we are creating
	for (const e of blocking) console.log(`error:   ${e}`);
	if (blocking.length) fail(`${blocking.length} error(s) in benchmark/`);
	const pool = b.pools.get(poolId) ?? fail(`unknown pool '${poolId}'`);
	const versions = [...pool.releases.keys()].map((v) => Number(v.slice(1))).sort((a, b) => a - b);
	const version = `v${(versions.at(-1) ?? 0) + 1}`;
	const path = join(pool.dir, 'releases', `${version}.yaml`);
	const lines = [
		'# yaml-language-server: $schema=../../../../packages/schemas/release.json',
		'# Frozen by `mib release`. Never edit: released briefs are immutable.',
		`pool: ${poolId}`,
		`version: ${version}`,
		`frozen: ${new Date().toISOString().slice(0, 10)}`,
		'items:',
		...[...pool.items.values()].sort((a, b) => a.id.localeCompare(b.id)).map((br) => `  - { id: ${br.id}, sha256: ${br.sha256} }`)
	];
	mkdirSync(dirname(path), { recursive: true }); // a new pool has no releases folder yet
	writeFileSync(path, lines.join('\n') + '\n');
	console.log(`released ${poolId}@${version} with ${pool.items.size} briefs → ${rel(path)}`);
}

/**
 * A model's licence terms, resolved for the web: the licence's own answers to each use,
 * in the registry's order, with the model's exceptions in their place (marked, so pages
 * can say which answers come from the maker rather than the licence).
 */
function resolveTerms(t: Data, reg: Data | null): Record<string, unknown> {
	const l = (reg?.licences ?? []).find((x: Data) => x.id === t.licence);
	if (!l) return t;
	const uses = (reg!.uses ?? []).map((u: Data) => {
		const own = t.exceptions?.[u.id];
		return { id: u.id, group: u.group, label: u.label, definition: u.definition.trim(), ...(own ? { ...own, exception: true } : l.terms[u.id]) };
	});
	return {
		licence: { id: l.id, name: l.name, kind: l.kind, url: l.url, summary: l.summary.trim(), conditions: l.conditions ?? [] },
		uses,
		...(t.note ? { note: t.note.trim() } : {}),
		...(t.source ? { source: t.source } : {}),
		as_of: t.as_of ?? l.as_of ?? null
	};
}
