// brief generate / systems tools: generate takes by calling a system directly.
//
// A system opts in with a `generate:` block in its YAML (see
// packages/schemas/system.json): `kind: mcp` for an MCP server (ACE Music),
// `kind: http` for a local HTTP API (Remiqora, ACE-Step), `kind: command` for a
// local program that writes the song to a file (Stable Audio 3). For MCP, mib connects to the
// server, calls the tool with arguments filled in from the brief, polls if the
// server works asynchronously, downloads the audio and writes a generation
// record (<stem>.json) next to it with everything needed to trace the take:
// server identity, tool schema, exact arguments, every raw response, timings,
// download headers and hashes. Secrets (headers, env) are never recorded.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { AUDIO_EXT, findFile, generationDir, importOutputs, type ManifestEntry, plan, readManifest, slug, writeManifest } from './audio.ts';
import { type Benchmark, type Brief, type Data, load, releaseBriefs, runsIn, sha256 } from './declarations.ts';
import { scoreFile } from './score.ts';
import { fail, rel, repoRoot } from './env.ts';
import { FileOAuthProvider, logout, waitForCode } from './oauth.ts';
import { localMachine, provenance } from './provenance.ts';
import { listeners, watchMemory } from './memory.ts';
import { bar, elapsed, progressOf, track } from './live.ts';

interface Server {
	url?: string;
	transport?: 'streamable-http' | 'sse';
	headers?: Record<string, string>;
	auth?: 'oauth';
	/** OAuth scopes to ask for; the server's default when unset. */
	scope?: string;
	/** OAuth client id as a published metadata document, for servers without dynamic registration (ElevenLabs). */
	client_metadata_url?: string;
	command?: string[];
	env?: Record<string, string>;
	/** http: when the url's ${VAR} is unset, find a local server by asking every listening localhost port for `path`. */
	discover?: { path: string; expect?: string };
	/** http: GET these before generating and keep the answers in every record (versions, engine settings). */
	info?: string[];
	/** http: refuse to generate unless these hold, so a changed setup is never recorded as this system. */
	checks?: { path: string; at: string; equals: string | number | boolean }[];
}

/** kind: command — a local program that writes audio or a batch receipt to {{out}}. */
interface Run {
	cwd?: string;
	command: string[];
	output: 'wav' | 'flac' | 'mp3' | 'json';
	login?: string[];
	/** Run in cwd before generating; their output goes into every record. */
	info?: string[][];
	timeout_s?: number;
	/** Takes in flight at once (default 1). Only for a command that queues on its machine (ssh_worker.py). */
	concurrency?: number;
}

interface GenerateConfig {
	kind: 'mcp' | 'http' | 'command';
	server: Server;
	run?: Run;
	tool?: string;
	arguments?: Record<string, unknown>;
	/**
	 * mcp: more calls after `tool`, in order, for servers where a generation takes
	 * several steps (ElevenLabs: add a music node to a flow, then run it). In each,
	 * {{result.x}} is the previous call's answer and {{steps.N.x}} any earlier one
	 * (steps.0 is `tool`'s). The last call's answer is what poll, download and used
	 * see as `first`.
	 */
	then?: { tool: string; arguments?: Record<string, unknown> }[];
	/** http: the request that starts a generation. Object values of `form` are sent as JSON text. */
	submit?: { method?: string; path: string; json?: unknown; form?: Record<string, unknown> };
	/** Per task: replaces tool/arguments/submit/model_version when generating for that task; run is merged key by key. */
	by_task?: Record<string, Partial<Pick<GenerateConfig, 'tool' | 'arguments' | 'then' | 'submit' | 'run' | 'model_version'>>>;
	poll?: {
		tool?: string;
		/** http: GET this for each value at `each` (e.g. result.jobs[].id → {{item}}). */
		path?: string;
		/** http: the poll's method (default GET); with `json`, the body ({{item}} is the job id). */
		method?: string;
		json?: unknown;
		each?: string;
		arguments?: Record<string, unknown>;
		interval_s?: number;
		timeout_s?: number;
		/** Done when every value at this path equals `ready` (e.g. songs[].status). Without it, polling stops once audio appears. */
		status?: string;
		ready?: string;
		failed?: string[];
		/** mcp: a path that is true when the generation failed (ElevenLabs: has_failures). */
		failed_when?: string;
		/**
		 * http: a path that is empty when the server no longer knows the job (ACE-Step
		 * answers an unknown id with status 0 and no songs, as if it were queued, e.g.
		 * after a restart). Empty there fails the take instead of waiting for the timeout.
		 */
		lost?: string;
		/** http: path to why a failed job failed (default `error`); the message keeps its last line. */
		error?: string;
		/**
		 * http: GET `path` and add up the numbers at `at` (queued + running jobs).
		 * Zero while a job is not done means the server no longer has it: ACE-Step
		 * keeps a job's last state across a restart, so a forgotten job still reads
		 * as in progress. Checked when resuming and on every poll round.
		 */
		active?: { path: string; at: string[] };
	};
	/** One more call per song, when audio comes from a separate download tool. {{item}} is the song. */
	download?: { each: string; tool?: string; arguments?: Record<string, unknown>; url?: string; path?: string };
	/**
	 * Audio is saved by hand: mib makes and records the songs but fetches nothing
	 * (no download tool, so no download credits). `each` is the songs in the last
	 * poll's answer; `id`, `url`, `title` name their fields.
	 */
	manual?: { each: string; id?: string; url?: string; title?: string };
	/**
	 * What the service actually used, per song, when it rewrites the request
	 * (Suno expands the style, ACE-Step writes its own caption and lyrics).
	 * `each` is the songs in the last answer, in the same order as the audio;
	 * `style`, `lyrics`, `title` name their fields. Recorded and shown to
	 * editors only: voters always see the brief's own prompt and lyrics.
	 */
	used?: { each: string; style?: string; lyrics?: string; title?: string };
	/**
	 * http: checked after the jobs finish and before anything is downloaded, like
	 * server.checks. For settings that only exist once a job has run (ACE-Step
	 * loads its language model on the first request). A mismatch fails the take.
	 */
	verify?: { path: string; at: string; equals: string | number | boolean }[];
	timeout_s?: number;
	model_version?: string;
}

/** "ace-music__v1" and "ace-music/v1" both name the same system. */
export const systemId = (s: string) => s.replace('__', '/');

/** ${VAR} (or ${VAR:-default}) from the environment. Used for secrets so they stay out of YAML and records. */
function expandEnv(value: string, what: string): string {
	return value.replace(/\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g, (_, name, dflt) => process.env[name] || (dflt ?? fail(`${what} needs the environment variable ${name}`)));
}

/** A string that holds JSON (ACE-Step's `result` is a JSON array inside the JSON answer) is read as that JSON. */
function parsed(o: any): any {
	if (typeof o === 'string' && /^\s*[[{]/.test(o))
		try {
			return JSON.parse(o);
		} catch {
			/* text that only starts like JSON, e.g. lyrics with [verse] */
		}
	return o;
}

/** a.b.c, with `[]` to map over a list: songs[].id → every song's id. Strings holding JSON are entered as JSON. */
function get(obj: any, path: string): any {
	let cur: any = obj;
	let many = false;
	for (const part of path.split('.')) {
		const each = part.endsWith('[]');
		const key = each ? part.slice(0, -2) : part;
		const step = (o: any) => {
			if (!key) return o;
			const v = parsed(o);
			return v == null ? undefined : v[key];
		};
		cur = many ? (cur as any[]).map(step).flat() : step(cur);
		if (each) {
			const list = (v: any) => (v = parsed(v), Array.isArray(v) ? v : v == null ? [] : [v]);
			cur = many ? (cur as any[]).flatMap(list) : list(cur);
			many = true;
		}
	}
	return cur;
}

/** Fill {{name}} placeholders. A value that is only a placeholder keeps its type. */
function fill(template: unknown, vars: Record<string, unknown>): unknown {
	if (typeof template === 'string') {
		const whole = template.match(/^\{\{\s*([\w.[\]]+)\s*\}\}$/);
		if (whole) return get(vars, whole[1]);
		return template.replace(/\{\{\s*([\w.[\]]+)\s*\}\}/g, (_, k) => String(get(vars, k) ?? ''));
	}
	if (Array.isArray(template)) return template.map((t) => fill(t, vars));
	if (template && typeof template === 'object')
		return Object.fromEntries(Object.entries(template).map(([k, v]) => [k, fill(v, vars)]).filter(([, v]) => v !== undefined));
	return template;
}

/**
 * A brief's song (tasks that work on finished audio, such as separation): the lossless
 * file of the output it names, after checking it is the exact file the brief pinned.
 */
function mixFile(brief: Brief): string {
	const m = brief.data.mix;
	if (!m) fail(`${brief.id} has no mix`);
	const o = m.output;
	const path = findFile(generationDir(o.experiment), `${slug(o.system)}/${o.brief}-t${o.take}.flac`);
	if (!path) fail(`${brief.id}: the song ${o.system} ${o.brief} t${o.take} is not in generation/${o.experiment}`);
	const sha = sha256(readFileSync(path));
	if (sha !== m.sha256) fail(`${brief.id}: ${path} is not the pinned song (SHA-256 ${sha.slice(0, 12)}…, expected ${m.sha256.slice(0, 12)}…)`);
	return path;
}

/** The template names a supplied field gives: a score is {{score_midi}} and {{score_abc}}. */
const expand = (supplied: string[]) => supplied.flatMap((k) => (k === 'score' ? ['score_midi', 'score_abc'] : [k]));

/** Template variables a brief provides. */
/**
 * What a model may receive from a brief: only the fields the task supplies
 * (task.inputs.supplied), so every system gets the same information.
 */
function briefVars(brief: Brief, supplied: string[]) {
	const d = brief.data;
	const all: Record<string, unknown> = {
		title: d.title,
		prompt: d.prompt?.trim(),
		lyrics: d.lyrics?.trim(),
		language: d.language,
		vocals: d.vocals,
		genres: (d.genres ?? []).join(', '),
		duration_s: d.constraints?.duration_s
	};
	if (supplied.includes('mix')) all.mix = mixFile(brief);
	const vars: Record<string, unknown> = { id: brief.id };
	for (const k of supplied) vars[k] = all[k];
	// A supplied score (score-to-music): its pinned MIDI file, and the ABC it came from.
	if (supplied.includes('score')) {
		vars.score_midi = scoreFile(brief);
		vars.score_abc = d.score.abc.trim();
		delete vars.score;
	}
	if (supplied.includes('vocals')) vars.instrumental = d.vocals === 'none';
	return vars;
}

/**
 * A job's template variables: the brief's supplied fields, {{max_duration_s}}
 * (the task's limit, the same for everyone: a model that ends its own songs
 * but needs a cap gets this one) and {{duration_s}} for a system that must be
 * told a length (duration: requested).
 */
function jobVars(job: { brief: Brief; supplied: string[]; duration_s?: number; max_duration_s?: number }) {
	const vars = briefVars(job.brief, job.supplied);
	if (job.max_duration_s != null) vars.max_duration_s = job.max_duration_s;
	if (job.duration_s != null) vars.duration_s = job.duration_s;
	return vars;
}

/** Brief placeholders a template uses ({{lyrics}}, …), ignoring result./item./first. */
function placeholders(template: unknown): string[] {
	const out = new Set<string>();
	const walk = (v: unknown) => {
		if (typeof v === 'string') for (const m of v.matchAll(/\{\{\s*([\w]+)[\w.[\]]*\s*\}\}/g)) out.add(m[1]);
		else if (Array.isArray(v)) v.forEach(walk);
		else if (v && typeof v === 'object') Object.values(v).forEach(walk);
	};
	walk(template);
	return [...out].filter((k) => !['result', 'item', 'first', 'steps', 'seed', 'take', 'takes', 'experiment', 'out', 'repo'].includes(k));
}

/** The settings for one task: the system's block with that task's overrides. */
function forTask(cfg: GenerateConfig, task: string): GenerateConfig {
	const { by_task, ...base } = cfg;
	const over = by_task?.[task] ?? {};
	// A task's run keeps the system's other run settings (cwd, info for the record) unless it sets them.
	return { ...base, ...over, ...(over.run && base.run ? { run: { ...base.run, ...over.run } } : {}) };
}

/** A fresh seed per call, recorded with the request so the take can be rerun. */
const newSeed = () => Math.floor(Math.random() * 2_147_483_647);

function configOf(b: Benchmark, system: string): { s: Data; cfg: GenerateConfig } {
	const s = b.systems.get(system) ?? fail(`unknown system '${system}'`);
	const cfg = s.generate as GenerateConfig | undefined;
	if (!cfg) fail(`${system} has no \`generate:\` block in ${s._path}; generate it by hand and save it at the manifest path`);
	return { s, cfg };
}

async function connect(server: Server, system: string, interactive = process.stdin.isTTY ?? false) {
	const client = new Client({ name: 'mib', version: '1' }, { capabilities: {} });
	let transport;
	if (server.command?.length) {
		const env = Object.fromEntries(Object.entries(server.env ?? {}).map(([k, v]) => [k, expandEnv(v, system)]));
		transport = new StdioClientTransport({ command: server.command[0], args: server.command.slice(1), env: { ...process.env, ...env } as Record<string, string>, stderr: 'inherit' });
	} else if (server.url) {
		const headers = Object.fromEntries(Object.entries(server.headers ?? {}).map(([k, v]) => [k, expandEnv(v, system)]));
		const url = new URL(server.url);
		const authProvider = server.auth === 'oauth' ? new FileOAuthProvider(server.url, interactive, server.scope, server.client_metadata_url) : undefined;
		const make = () =>
			server.transport === 'sse'
				? new SSEClientTransport(url, { requestInit: { headers }, authProvider })
				: new StreamableHTTPClientTransport(url, { requestInit: { headers }, authProvider });
		transport = make();
		try {
			await client.connect(transport);
			return client;
		} catch (e) {
			if (!authProvider?.authorizationUrl) throw e;
			if (!interactive) fail(`${system}: not signed in to ${server.url}. Run: mib systems login ${system}`);
			// Sign in in the browser, then connect again with the new tokens.
			const code = await waitForCode();
			await transport.finishAuth(code);
			console.log('signed in ✓');
			transport = make();
		}
	} else fail(`${system}: generate.server needs a url or a command`);
	await client.connect(transport);
	return client;
}

/** Sign in to a system's MCP server (OAuth) and keep the tokens for later runs. */
export async function login(system: string) {
	const { cfg } = configOf(load(), systemId(system));
	if (cfg.kind === 'command') {
		const run = cfg.run!;
		if (!run.login) return console.log(`${system} has no configured sign-in command`);
		const command = fill(run.login, { repo: repoRoot() }) as string[];
		const child = Bun.spawn(command, { cwd: run.cwd ? expandEnv(run.cwd, system) : undefined, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' });
		process.exitCode = await child.exited;
		return;
	}
	if (cfg.server.auth !== 'oauth' || !cfg.server.url) return console.log(`${system} does not sign in with OAuth (see generate.server.auth)`);
	const client = await connect(cfg.server, system, true);
	const info = client.getServerVersion();
	console.log(`connected to ${info?.name ?? cfg.server.url} ${info?.version ?? ''}; tokens kept in ~/.config/mib/oauth/`);
	await client.close();
}

/** Call one tool of a system's server and print the raw result (for exploring a server). */
export async function callTool(system: string, tool: string, args: string | undefined) {
	const { cfg } = configOf(load(), systemId(system));
	const client = await connect(cfg.server, system);
	try {
		console.log(JSON.stringify(await client.callTool({ name: tool, arguments: args ? JSON.parse(args) : {} }), null, 2));
	} finally {
		await client.close();
	}
}

export function logoutSystem(system: string) {
	const { cfg } = configOf(load(), systemId(system));
	if (!cfg.server.url) return;
	console.log(logout(cfg.server.url) ? 'signed out' : 'was not signed in');
}

/** The server as recorded: identity and capabilities, but no header values or env. */
function serverRecord(client: Client, server: Server) {
	return {
		url: server.url ?? null,
		transport: server.command ? 'stdio' : (server.transport ?? 'streamable-http'),
		command: server.command ?? null,
		header_names: Object.keys(server.headers ?? {}),
		auth: server.auth ?? (server.headers && Object.keys(server.headers).length ? 'headers' : 'none'),
		info: client.getServerVersion() ?? null,
		capabilities: client.getServerCapabilities() ?? null,
		instructions: client.getInstructions() ?? null
	};
}

/** Every tool the server has: tools/list is paged, so follow nextCursor. */
async function allTools(client: Client) {
	const tools: Awaited<ReturnType<Client['listTools']>>['tools'] = [];
	let cursor: string | undefined;
	do {
		const page = await client.listTools(cursor ? { cursor } : undefined);
		tools.push(...page.tools);
		cursor = page.nextCursor;
	} while (cursor);
	return tools;
}

export async function listTools(system: string) {
	const b = load();
	const { cfg } = configOf(b, systemId(system));
	const client = await connect(cfg.server, system);
	try {
		const info = client.getServerVersion();
		console.log(`${info?.name ?? 'server'} ${info?.version ?? ''}\n`);
		for (const t of await allTools(client)) {
			console.log(`■ ${t.name}${t.description ? ` — ${t.description.split('\n')[0]}` : ''}`);
			console.log(JSON.stringify(t.inputSchema, null, 2).replace(/^/gm, '    '));
		}
	} finally {
		await client.close();
	}
}

type Content = { type: string; [k: string]: any };

/** Audio a tool result carries: inline audio, embedded blobs, or URLs to fetch. */
function findAudio(result: any): { inline: { data: string; mimeType: string }[]; urls: string[] } {
	const urls = new Set<string>();
	const inline: { data: string; mimeType: string }[] = [];
	const scan = (v: unknown) => {
		if (typeof v === 'string') {
			for (const m of v.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) urls.add(m[0].replace(/[.,;]+$/, ''));
			const t = v.trim();
			if ((t.startsWith('{') || t.startsWith('[')) && t.length < 2_000_000) try { scan(JSON.parse(t)); } catch {}
		} else if (Array.isArray(v)) v.forEach(scan);
		else if (v && typeof v === 'object') Object.values(v).forEach(scan);
	};
	for (const c of (result?.content ?? []) as Content[]) {
		if (c.type === 'audio' && c.data) inline.push({ data: c.data, mimeType: c.mimeType });
		else if (c.type === 'resource' && c.resource?.blob && String(c.resource.mimeType).startsWith('audio/'))
			inline.push({ data: c.resource.blob, mimeType: c.resource.mimeType });
		else if (c.type === 'resource_link' && c.uri) urls.add(c.uri);
		else scan(c);
	}
	scan(result?.structuredContent);
	// Every URL is tried; only those that answer with audio count. Order is the server's.
	return { inline, urls: [...urls] };
}

/** Parsed JSON of a result, so a poll can refer to {{result.task_id}}. */
function resultValue(result: any): unknown {
	if (result?.structuredContent) return result.structuredContent;
	for (const c of (result?.content ?? []) as Content[]) if (c.type === 'text') try { return JSON.parse(c.text); } catch {}
	return result;
}

const EXT_BY_TYPE: Record<string, string> = {
	'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav',
	'audio/flac': '.flac', 'audio/x-flac': '.flac', 'audio/mp4': '.m4a', 'audio/aac': '.m4a', 'audio/x-m4a': '.m4a', 'audio/ogg': '.ogg'
};

function extFor(type: string | null, url?: string) {
	const fromType = type ? EXT_BY_TYPE[type.split(';')[0].trim().toLowerCase()] : undefined;
	const fromUrl = url?.match(/\.(mp3|wav|flac|m4a|ogg)(\?|$)/i)?.[1];
	return fromType ?? (fromUrl ? '.' + fromUrl.toLowerCase() : undefined);
}

/** A take that must not be generated again: kept, failed, or made with its audio still to be saved. */
const taken = (o: ManifestEntry) => o.status === 'done' || o.status === 'failed' || o.status === 'generated';

interface Target {
	experiment: string;
	entry: ManifestEntry;
}

/** The experiment and manifest entry a take belongs to. */
function target(b: Benchmark, briefId: string, system: string, experiment?: string, take?: number, includeQueued = false): Target {
	const candidates = [...b.experiments.values()].filter((e) => {
		if (experiment ? e.id !== experiment : e.status === 'closed') return false;
		if (!runsIn(e, system)) return false;
		try {
			return releaseBriefs(b, b.tasks.get(e.task)!.inputs.brief).some((x) => x.id === briefId);
		} catch {
			return false;
		}
	});
	if (!candidates.length) {
		// Say why: which experiments use the brief, and whether the system could take part in them.
		const using = [...b.experiments.values()].filter((e) => {
			try {
				return releaseBriefs(b, b.tasks.get(e.task)!.inputs.brief).some((x) => x.id === briefId);
			} catch {
				return false;
			}
		});
		const why = using.map((e) => {
			const task = b.tasks.get(e.task)!;
			const supplied: string[] = task.inputs?.supplied ?? [];
			const cfg = b.systems.get(system)?.generate ? forTask(b.systems.get(system)!.generate, e.task) : undefined;
			const needs = cfg ? placeholders([cfg.arguments, cfg.submit]).filter((k) => !['id', 'instrumental', ...expand(supplied)].includes(k)) : [];
			return `  ${e.id} (${task.title}, systems get: ${supplied.join(' + ')}): ${
				needs.length
					? `${system} needs ${needs.join(', ')}, which this task does not supply, so it cannot do ${task.title.toLowerCase()} on its own`
					: `${system} is not in its systems list`
			}`;
		});
		fail(`no ${experiment ? `experiment ${experiment}` : 'open experiment'} has ${system} and brief ${briefId}${why.length ? `:\n${why.join('\n')}` : ''}`);
	}
	if (candidates.length > 1) fail(`${briefId} with ${system} is in several experiments (${candidates.map((e) => e.id).join(', ')}); pass --experiment`);
	const exp = candidates[0].id;
	plan(exp, true);
	const entries = readManifest(exp).outputs.filter((o) => o.system === system && o.brief === briefId);
	const entry = take
		? (entries.find((o) => o.take === take) ?? fail(`${exp} has no take ${take} for ${briefId}`))
		: (entries.find((o) => !taken(o)) ??
			(includeQueued ? entries.find((o) => o.status === 'generated') : undefined) ??
			fail(`every take of ${briefId} by ${system} in ${exp} is done; pass --take to replace one`));
	return { experiment: exp, entry };
}

export interface GenerateOptions {
	experiment?: string;
	take?: number;
	dryRun?: boolean;
	import?: boolean;
}

type Job = Target & { brief: Brief; supplied: string[]; task: string; cfg: GenerateConfig; duration_s?: number; max_duration_s?: number };

export async function generate(briefIds: string[], model: string, opts: GenerateOptions = {}) {
	const b = load();
	if (b.errors.length) fail('benchmark/ has errors; run `mib validate`');
	const system = systemId(model);
	const { s, cfg: base } = configOf(b, system);
	const suno = system.startsWith('suno/') && base.kind === 'mcp' && !!base.manual;
	const findBrief = (id: string) => [...b.pools.values()].map((p) => p.items.get(id)).find(Boolean) ?? fail(`unknown brief '${id}'`);
	const taskOf = (exp: string) => b.experiments.get(exp)!.task as string;
	const supplied = (exp: string) => (b.tasks.get(taskOf(exp))!.inputs?.supplied ?? ['prompt']) as string[];
	// A system that cannot choose its own length is told the task's requested length,
	// the same for every such system (unless the task supplies each brief's own duration).
	// A system that must be told a length gets the brief's own (a 30-second jingle) when it sets one, else the task's.
	const durationFor = (exp: string, brief: Brief) => {
		if (s.duration !== 'requested' || supplied(exp).includes('duration_s')) return undefined;
		const own = Number(brief.data.constraints?.duration_s);
		if (own > 0) return own;
		const task = b.tasks.get(taskOf(exp))!;
		return (task.output?.requested_duration_s as number | undefined) ?? fail(`${system} must be told a length (duration: requested), but task ${task.id} sets no output.requested_duration_s`);
	};
	const jobs: Job[] = briefIds.map((id) => {
		const t = target(b, id, system, opts.experiment, opts.take, suno);
		return { brief: findBrief(id), ...t, supplied: supplied(t.experiment), task: taskOf(t.experiment), cfg: forTask(base, taskOf(t.experiment)), duration_s: durationFor(t.experiment, findBrief(id)), max_duration_s: b.tasks.get(taskOf(t.experiment))!.output?.max_duration_s };
	});
	for (const job of jobs) {
		const { cfg, task } = job;
		if (cfg.kind === 'mcp' && !cfg.tool)
			fail(`${system}: generate.tool is not set for ${task} in ${s._path}. \`mib systems tools ${model}\` lists what the server offers.`);
		if (cfg.kind === 'http' && !cfg.submit) fail(`${system}: generate.submit is not set for ${task} in ${s._path}`);
		if (cfg.kind === 'command' && !cfg.run) fail(`${system}: generate.run is not set for ${task} in ${s._path}`);
		if (cfg.kind !== 'command' && !cfg.server) fail(`${system}: generate.server is not set in ${s._path}`);
		// A system may only use what the task supplies; anything else would give it more information than the others.
		const allowed = new Set(['id', 'instrumental', ...expand(job.supplied), ...(job.max_duration_s != null ? ['max_duration_s'] : []), ...(job.duration_s != null ? ['duration_s'] : [])]);
		const extra = placeholders([cfg.arguments, cfg.submit, cfg.run?.command, cfg.poll?.arguments, cfg.download?.arguments, cfg.then?.map((t) => t.arguments)]).filter((k) => !allowed.has(k));
		if (extra.length) fail(`${system} uses {{${extra.join('}}, {{')}}} for ${task}, which the task does not supply (supplies: ${job.supplied.join(', ')})`);
	}

	if (opts.dryRun) {
		for (const j of jobs) {
			if (suno && j.entry.status === 'generated') {
				console.log(`${j.experiment} · ${system} · ${j.brief.id} → resume queued audio${opts.import ? ' and import' : ''}`);
				continue;
			}
			const vars = { ...jobVars(j), seed: '<seed>', take: j.entry.take, experiment: j.experiment };
			if (j.cfg.kind === 'command') {
				console.log(`${j.experiment} · ${system} · ${j.brief.id} t${j.entry.take} → ${j.cfg.run!.cwd ? `(in ${expandEnv(j.cfg.run!.cwd, system)}) ` : ''}`);
				const takes = Math.max(1, Math.min(Number((s.output_policy as { per_call?: number } | undefined)?.per_call ?? 1), openTakes(system, j.experiment, j.brief.id, j.entry.take).length));
				console.log(JSON.stringify(fill(j.cfg.run!.command, { ...vars, takes, out: '<out>', repo: repoRoot() }), null, 2));
				continue;
			}
			console.log(`${j.experiment} · ${system} · ${j.brief.id} t${j.entry.take} → ${j.cfg.kind === 'http' ? `${j.cfg.submit!.method ?? 'POST'} ${j.cfg.submit!.path}` : j.cfg.tool}`);
			console.log(JSON.stringify(fill(j.cfg.kind === 'http' ? j.cfg.submit : (j.cfg.arguments ?? {}), vars), null, 2));
			for (const t of j.cfg.then ?? []) console.log(`  then → ${t.tool} ${JSON.stringify(t.arguments ?? {})}`);
			if (suno) console.log(`  then → save Suno Toolkit playback in Chrome${opts.import ? ' and import' : ''}`);
		}
		return;
	}

	const done: Job[] = [];
	// Every system ends with the same number of takes per brief. A call may fill
	// one take (YuE2) or several (Suno and ACE Music return two), so without
	// --take, call again until the brief has no open take left. A call that
	// fills nothing (it failed) stops the brief: failures are never retried here.
	const everyTake = async (job: Job, run: (j: Job) => Promise<number[]>) => {
		let j = job;
		for (;;) {
			const takes = await run(j);
			for (const take of takes) done.push({ ...j, entry: { ...j.entry, take } });
			if (opts.take || !takes.length) return;
			let next: Target;
			try {
				next = target(b, j.brief.id, system, j.experiment);
			} catch {
				return; // every take is done
			}
			j = { ...j, ...next };
		}
	};
	const toGenerate = suno ? jobs.filter(job => job.entry.status !== 'generated') : jobs;
	if (base.kind === 'command') {
		const info = await commandInfo(base.run!, system);
		// concurrency 2: while one take's songs copy home from a GPU worker, the next
		// is already queued there (ssh_worker.py lets one run at a time use the GPU).
		const lanes = Math.max(1, Math.floor(base.run!.concurrency ?? 1));
		const queue = [...jobs];
		await Promise.all(Array.from({ length: Math.min(lanes, queue.length) }, async () => {
			for (let job = queue.shift(); job; job = queue.shift()) await everyTake(job, (j) => generateCommand(info, s, j));
		}));
	} else if (base.kind === 'http') {
		const server = await httpServer(base.server, system);
		for (const job of jobs) await everyTake(job, (j) => generateHttp(server, s, j));
	} else if (toGenerate.length) {
		const client = await connect(base.server, system);
		try {
			const tools = await allTools(client);
			const server = serverRecord(client, base.server);
			for (const job of toGenerate) {
				const tool = tools.find((t) => t.name === job.cfg.tool) ?? fail(`${system}: the server has no tool '${job.cfg.tool}' (has: ${tools.map((t) => t.name).join(', ')})`);
				for (const name of [...(job.cfg.then ?? []).map((t) => t.tool), job.cfg.poll?.tool, job.cfg.download?.tool])
					if (name && !tools.some((t) => t.name === name)) fail(`${system}: the server has no tool '${name}'`);
				await everyTake(job, (j) => generateOne(client, server, tool, s, j.cfg, j));
			}
		} finally {
			await client.close();
		}
	}
	// Import syncs the declarations once, however many experiments it covers.
	let synced = false;
	if (suno) {
		const { sunoPlayback } = await import('./suno-playback.ts');
		const completed = new Set<string>();
		let saved = 0;
		for (const exp of new Set(jobs.map(job => job.experiment))) {
			const briefs = new Set(jobs.filter(job => job.experiment === exp).map(job => job.brief.id));
			const created = new Set(done.filter(job => job.experiment === exp).map(job => `${job.brief.id}|${job.entry.take}`));
			const takes = await sunoPlayback(exp, entry => entry.system === system && briefs.has(entry.brief) &&
				(!opts.take || entry.take === opts.take || created.has(`${entry.brief}|${entry.take}`)));
			saved += takes.length;
			for (const entry of takes) completed.add(entry.brief);
			if (opts.import && takes.length) {
				const keys = new Set(takes.map(entry => `${entry.brief}|${entry.take}`));
				await importOutputs(exp, entry => entry.system === system && keys.has(`${entry.brief}|${entry.take}`), { sync: !synced });
				synced = true;
			}
		}
		console.log(`${completed.size} of ${jobs.length} Suno briefs saved locally (${saved} takes)`);
		if (completed.size < jobs.length) process.exitCode = 1;
		return;
	}
	if (opts.import && done.length) {
		for (const exp of new Set(done.map((d) => d.experiment))) {
			const keys = new Set(done.filter((d) => d.experiment === exp).map((d) => `${d.entry.brief}|${d.entry.take}`));
			await importOutputs(exp, (o) => o.system === system && keys.has(`${o.brief}|${o.take}`), { sync: !synced });
			synced = true;
		}
	}
	const ok = new Set(done.map((d) => d.brief.id)).size;
	console.log(`${ok} of ${jobs.length} briefs generated (${done.length} takes)${ok < jobs.length ? '; see the .json records of the others' : ''}`);
	if (ok < jobs.length) process.exitCode = 1;
}

type Song = { bytes: Uint8Array; ext: string; download: Record<string, unknown> | null };

/** One entry per song: the style, lyrics and title the service reports it used. */
function usedBy(cfg: GenerateConfig, ctx: Record<string, unknown>, brief: Brief): Record<string, unknown>[] | undefined {
	const u = cfg.used;
	if (!u) return undefined;
	const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
	const norm = (v: string | null) => v?.replace(/\s+/g, ' ').trim().toLowerCase() ?? null;
	return [get(ctx, u.each)].flat().filter((x) => x != null).map((item, index) => {
		const style = u.style ? str(get(item, u.style)) : null;
		const lyrics = u.lyrics ? str(get(item, u.lyrics)) : null;
		const prompt = str(brief.data.prompt);
		const given = str(brief.data.lyrics);
		return {
			index,
			title: u.title ? str(get(item, u.title)) : null,
			style,
			lyrics,
			// Did the service change what it was given? (whitespace and case ignored)
			style_changed: style != null && prompt != null ? norm(style) !== norm(prompt) : null,
			lyrics_changed: lyrics != null ? (given == null ? 'written' : norm(lyrics) !== norm(given)) : null
		};
	});
}

/** The `used` entry for the song at `index`, with the take it filled. */
const usedFor = (record: Record<string, any>, index: number) => (record.used as any[] | undefined)?.find((u) => u.index === index);

/**
 * Keep every song one call produced, in the server's order: they fill this take
 * and the brief's next open takes, the rest are kept as extras. Nothing is picked.
 */
/** The takes a call starting at `take` fills: that one and later ones not yet taken, in order. */
function openTakes(system: string, experiment: string, brief: string, take: number, m = readManifest(experiment)) {
	return m.outputs
		.filter((x) => x.system === system && x.brief === brief && (x.take === take || (x.take > take && !taken(x))))
		.sort((x, y) => x.take - y.take);
}

function keepSongs(songs: Song[], record: Record<string, any>, save: () => void, cfg: GenerateConfig, system: string, job: Target & { brief: Brief }) {
	const { experiment, entry, brief } = job;
	const dir = join(generationDir(experiment), slug(system));
	const m = readManifest(experiment);
	const open = openTakes(system, experiment, brief.id, entry.take, m);
	const finished = new Date();
	const files: Record<string, unknown>[] = [];
	songs.forEach((song, i) => {
		if (!AUDIO_EXT.includes(song.ext)) throw new Error(`unsupported audio type ${song.ext}`);
		const slot = open[i];
		const name = slot ? `${brief.id}-t${slot.take}${song.ext}` : `${brief.id}-t${entry.take}-x${i - open.length + 1}${song.ext}`;
		writeFileSync(join(dir, name), song.bytes);
		files.push({ name, take: slot?.take ?? null, extra: !slot, index: i, bytes: song.bytes.length, sha256: sha256(song.bytes), download: song.download });
		const u = usedFor(record, i);
		if (u) u.take = slot?.take ?? null;
	});
	Object.assign(record, {
		finished_at: finished.toISOString(),
		duration_ms: finished.getTime() - new Date(record.started_at).getTime(),
		songs: songs.length,
		files
	});
	save();
	// Every take filled by this call carries the same record.
	for (const f of files) if (f.take !== null && f.take !== entry.take) writeFileSync(join(dir, `${brief.id}-t${f.take}.json`), JSON.stringify(record, null, 2) + '\n');

	const fixed = (v: unknown): unknown =>
		typeof v === 'string' ? (v.includes('{{') ? undefined : v) : Array.isArray(v) ? v : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixed(x)]).filter(([, x]) => x !== undefined)) : v;
	for (const f of files) {
		if (f.take === null) continue;
		const o = m.outputs.find((x) => x.system === system && x.brief === brief.id && x.take === f.take)!;
		Object.assign(o, {
			file: `${slug(system)}/${f.name}`,
			status: 'done',
			generated_at: finished.toISOString(),
			model_version: record.model_version,
			settings: cfg.kind === 'command'
				? { command: cfg.run?.command, ...(record.duration_s != null ? { requested_duration_s: record.duration_s } : {}) }
				: fixed(cfg.kind === 'http' ? (cfg.submit?.json ?? cfg.submit?.form) : (cfg.arguments ?? {})),
			...(songs.length > 1 ? { notes: `Song ${(f.index as number) + 1} of ${songs.length} from one call.` } : {})
		});
	}
	writeManifest(m, m.outputs.filter((o) => o.system === system && o.brief === brief.id && files.some((f) => f.take === o.take)));
	process.stdout.write('\r');
	for (const f of files)
		console.log(`  ✓ ${rel(join(dir, f.name as string))} (${((f.bytes as number) / 1e6).toFixed(1)} MB)${f.extra ? ' · extra, not used in battles' : ''}`);
	// On a GPU worker, the time on the GPU, apart from waiting for it and copying back.
	const w = record.worker as { run_s?: number; prepare_s?: number; gpu_wait_s?: number; copy_back_s?: number } | undefined;
	const sec = (v?: number) => (v && v >= 1 ? `${Math.round(v)}s` : '');
	const parts = w?.run_s != null ? [`${Math.round(w.run_s)}s on the GPU`, sec(w.prepare_s) && `${sec(w.prepare_s)} preparing`, sec(w.gpu_wait_s) && `${sec(w.gpu_wait_s)} waiting for it`, sec(w.copy_back_s) && `${sec(w.copy_back_s)} copying back`].filter(Boolean) : [];
	console.log(`    ${songs.length} song${songs.length > 1 ? 's' : ''} in ${parts.length ? parts.join(', ') : `${Math.round(record.duration_ms / 1000)}s`}`);
	return files.filter((f) => f.take !== null).map((f) => f.take as number);
}

/**
 * Songs made but not fetched: each fills a take in order (extras are only
 * recorded) and the take becomes `generated` until its audio is saved at the
 * listed file name. The record of the call sits at that take's .json already.
 */
function keepManual(found: unknown, record: Record<string, any>, save: () => void, cfg: GenerateConfig, system: string, job: Target & { brief: Brief }) {
	const m = cfg.manual!;
	const songs = [found].flat().filter((x) => x != null) as any[];
	if (!songs.length) throw new Error(`no songs at ${m.each}`);
	const { experiment, entry, brief } = job;
	const dir = join(generationDir(experiment), slug(system));
	const manifest = readManifest(experiment);
	const open = manifest.outputs
		.filter((x) => x.system === system && x.brief === brief.id && (x.take === entry.take || (x.take > entry.take && !taken(x))))
		.sort((x, y) => x.take - y.take);
	const finished = new Date();
	const pending = songs.map((s, i) => ({
		take: open[i]?.take ?? null,
		extra: !open[i],
		id: get(s, m.id ?? 'id') ?? null,
		url: get(s, m.url ?? 'url') ?? null,
		title: get(s, m.title ?? 'title') ?? null,
		file: open[i] ? open[i].file.replace(/\.[a-z0-9]+$/i, '') + '.<mp3|wav>' : null
	}));
	pending.forEach((p, i) => {
		const u = usedFor(record, i);
		if (u) u.take = p.take;
	});
	Object.assign(record, { finished_at: finished.toISOString(), duration_ms: finished.getTime() - new Date(record.started_at).getTime(), songs: songs.length, audio: 'manual', pending_audio: pending });
	save();
	for (const p of pending) if (p.take !== null && p.take !== entry.take) writeFileSync(join(dir, `${brief.id}-t${p.take}.json`), JSON.stringify(record, null, 2) + '\n');
	process.stdout.write('\r');
	for (const p of pending) {
		if (p.take === null) {
			console.log(`  · extra song ${p.title ?? p.id} (${p.url}): recorded, not used`);
			continue;
		}
		const o = manifest.outputs.find((x) => x.system === system && x.brief === brief.id && x.take === p.take)!;
		Object.assign(o, {
			status: 'generated',
			generated_at: finished.toISOString(),
			model_version: record.model_version,
			settings: Object.fromEntries(Object.entries(cfg.arguments ?? {}).filter(([, v]) => !(typeof v === 'string' && v.includes('{{')))),
			notes: `"${p.title}" ${p.url}${songs.length > 1 ? ` (song ${pending.indexOf(p) + 1} of ${songs.length} from one call)` : ''}`
		});
		console.log(`  ✓ t${p.take} "${p.title}" ${p.url}`);
		if (!system.startsWith('suno/'))
			console.log(`    save it as generation/${experiment}/${o.file.replace(/\.[a-z0-9]+$/i, '')}.mp3 (or .wav; mib import keeps WAVs as FLAC)`);
	}
	writeManifest(manifest, manifest.outputs.filter((o) => o.system === system && o.brief === brief.id && pending.some((p) => p.take === o.take)));
	return pending.filter((p) => p.take !== null).map((p) => p.take as number);
}

function failed(record: Record<string, any>, save: () => void, stem: string, e: unknown) {
	Object.assign(record, { error: String((e as Error).message ?? e), finished_at: new Date().toISOString() });
	save();
	process.stdout.write('\r');
	console.log(`  ✗ ${record.brief}: ${record.error}`);
	const lost = /no longer known|will never finish/.test(record.error);
	console.log(`    record: ${rel(stem + '.json')}. ${lost ? 'The server lost the job: run the same command again to start this take over.' : 'If the system refused or produced no usable song, mark the take failed in the manifest.'}`);
	return [] as number[];
}

async function generateOne(client: Client, server: unknown, tool: any, s: Data, cfg: GenerateConfig, job: Job) {
	const system = s.id as string;
	const { experiment, entry, brief } = job;
	const dir = join(generationDir(experiment), slug(system));
	mkdirSync(dir, { recursive: true });
	const stem = join(dir, `${brief.id}-t${entry.take}`);
	const args = fill(cfg.arguments ?? {}, { ...jobVars(job), seed: newSeed(), take: entry.take, experiment }) as Record<string, unknown>;
	const calls: unknown[] = [];
	const started = new Date();
	const record: Record<string, any> = {
		schema: 'mib.generation/1',
		method: 'mcp',
		system,
		model_version: cfg.model_version ?? s.name,
		experiment,
		task: job.task,
		brief: brief.id,
		brief_sha256: brief.sha256,
		take: entry.take,
		server,
		// `tool` is mib itself (provenance, below); the server's tool is mcp_tool.
		mcp_tool: { name: tool.name, description: tool.description ?? null, input_schema: tool.inputSchema, input_schema_sha256: sha256(JSON.stringify(tool.inputSchema)) },
		arguments: args,
		calls,
		started_at: started.toISOString(),
		...(await provenance())
	};
	const save = () => writeFileSync(stem + '.json', JSON.stringify(record, null, 2) + '\n');
	const call = async (name: string, a: Record<string, unknown>) => {
		const t0 = Date.now();
		const result = await client.callTool({ name, arguments: a }, undefined, {
			timeout: (cfg.timeout_s ?? 900) * 1000,
			resetTimeoutOnProgress: true,
			onprogress: (p) => process.stdout.write(`\r  ${brief.id}: ${p.message ?? ''} ${p.total ? Math.round((100 * p.progress) / p.total) + '%' : p.progress}   `)
		});
		calls.push({ tool: name, arguments: a, at: new Date(t0).toISOString(), duration_ms: Date.now() - t0, result });
		save();
		return result as any;
	};

	console.log(`${brief.id} t${entry.take} · ${system} → ${cfg.tool}`);
	try {
		let result = await call(cfg.tool!, args);
		if (result.isError) throw new Error(`tool error: ${JSON.stringify(result.content).slice(0, 300)}`);
		const steps: unknown[] = [resultValue(result)];
		for (const t of cfg.then ?? []) {
			result = await call(t.tool, fill(t.arguments ?? {}, { ...jobVars(job), result: steps.at(-1), steps }) as Record<string, unknown>);
			if (result.isError) throw new Error(`${t.tool} error: ${JSON.stringify(result.content).slice(0, 300)}`);
			steps.push(resultValue(result));
		}
		let audio = findAudio(result);
		const first = resultValue(result);
		// Asynchronous servers: poll until the songs are ready (poll.status) or the result carries audio.
		const poll = cfg.poll;
		const hasAudio = () => audio.inline.length > 0 || audio.urls.length > 0;
		const statuses = () => (poll?.status ? [get(resultValue(result), poll.status)].flat().map((v) => String(v).toLowerCase()) : []);
		const ready = () => (poll?.status ? statuses().length > 0 && statuses().every((v) => v === (poll.ready ?? 'ready').toLowerCase()) : hasAudio());
		if (poll?.tool && !(poll.status ? false : hasAudio())) {
			const deadline = Date.now() + (poll.timeout_s ?? 900) * 1000;
			const failedWords = (poll.failed ?? ['failed', 'error', 'cancelled', 'canceled']).map((w) => w.toLowerCase());
			do {
				if (Date.now() > deadline) throw new Error(`not ready after ${poll.timeout_s ?? 900}s of polling`);
				await Bun.sleep((poll.interval_s ?? 10) * 1000);
				result = await call(poll.tool, fill(poll.arguments ?? {}, { ...jobVars(job), result: first, steps }) as Record<string, unknown>);
				if (result.isError) throw new Error(`poll error: ${JSON.stringify(result.content).slice(0, 300)}`);
				const st = poll.status ? statuses() : [String((resultValue(result) as any)?.status ?? '').toLowerCase()];
				const bad = st.find((v) => failedWords.includes(v));
				if (bad) throw new Error(`generation ${bad}`);
				if (poll.failed_when && get(resultValue(result), poll.failed_when) === true) throw new Error(`generation failed: ${JSON.stringify(resultValue(result)).slice(0, 400)}`);
				if (poll.status) process.stdout.write(`\r  ${brief.id}: ${st.join(', ')} (${Math.round((Date.now() - started.getTime()) / 1000)}s)   `);
				audio = findAudio(result);
			} while (!ready());
		}
		const used = usedBy(cfg, { result: resultValue(result), first }, brief);
		if (used) record.used = used;
		if (cfg.manual) return keepManual(get({ result: resultValue(result), first }, cfg.manual.each), record, save, cfg, system, job);
		// Servers whose answer links each song in a known field (ElevenLabs also links the
		// same file as a "thumbnail"): take only that field, one song per item.
		if (cfg.download && !cfg.download.tool && cfg.download.url) {
			const items = [get({ result: resultValue(result), first }, cfg.download.each)].flat().filter((x) => x != null);
			const links = items.map((item) => get(item, cfg.download!.url!)).filter((u): u is string => typeof u === 'string');
			if (!links.length) throw new Error(`no audio links at ${cfg.download.each} → ${cfg.download.url}`);
			audio = { inline: [], urls: links };
		}
		// Servers that hand out audio through a download tool: one call per song, in order.
		if (cfg.download?.tool) {
			const items = [get({ result: resultValue(result), first }, cfg.download.each)].flat().filter((x) => x != null);
			if (!items.length) throw new Error(`no songs at ${cfg.download.each}`);
			audio = { inline: [], urls: [] };
			for (const item of items) {
				const r = await call(cfg.download.tool, fill(cfg.download.arguments ?? {}, { ...jobVars(job), result: resultValue(result), first, item }) as Record<string, unknown>);
				if (r.isError) throw new Error(`download error: ${JSON.stringify(r.content).slice(0, 300)}`);
				const found = findAudio(r);
				audio.inline.push(...found.inline);
				// download.url names the link's field; otherwise the first link in the answer.
				const link = cfg.download.url ? get(resultValue(r), cfg.download.url) : found.urls[0];
				if (typeof link === 'string') audio.urls.push(link);
			}
		}

		// Every song the call returned, in the server's order. Generators often
		// return two versions per prompt: each one is kept, none is picked.
		const songs: Song[] = [];
		for (const a of audio.inline) songs.push({ bytes: Uint8Array.from(Buffer.from(a.data, 'base64')), ext: extFor(a.mimeType) ?? '.mp3', download: null });
		const skipped: { url: string; status: number; type: string | null }[] = [];
		for (const url of audio.urls) {
			const t0 = Date.now();
			const res = await fetch(url);
			const type = res.headers.get('content-type');
			const ext = extFor(type, url);
			if (!res.ok || !(type?.startsWith('audio/') || ext)) {
				skipped.push({ url, status: res.status, type }); // cover art, pages, …
				continue;
			}
			songs.push({ bytes: new Uint8Array(await res.arrayBuffer()), ext: ext ?? '.mp3', download: { url, status: res.status, headers: Object.fromEntries(res.headers), duration_ms: Date.now() - t0 } });
		}
		if (!songs.length) throw new Error(`the result has no audio (URLs tried: ${audio.urls.join(', ') || 'none'})`);
		if (skipped.length) record.urls_skipped = skipped;
		return keepSongs(songs, record, save, cfg, system, job);
	} catch (e) {
		return failed(record, save, stem, e);
	}
}

// ── Local HTTP servers (Remiqora and the like) ──────────────────────────────

interface HttpServer {
	base: string;
	record: Record<string, unknown>;
}

/** Every port something listens on at localhost (macOS/Linux lsof). */
function localPorts(): number[] {
	const out = Bun.spawnSync(['lsof', '-nP', '-iTCP', '-sTCP:LISTEN']).stdout.toString();
	const ports = [...out.matchAll(/(?:127\.0\.0\.1|localhost|\[::1\]|\*):(\d+) \(LISTEN\)/g)].map((m) => Number(m[1]));
	return [...new Set(ports)];
}

async function discover(d: NonNullable<Server['discover']>, system: string): Promise<string> {
	for (const port of localPorts()) {
		const base = `http://127.0.0.1:${port}`;
		try {
			const res = await fetch(base + d.path, { signal: AbortSignal.timeout(1500) });
			if (res.ok && (!d.expect || (await res.text()).includes(d.expect))) return base;
		} catch {
			/* not this one */
		}
	}
	return fail(`${system}: no local server answers ${d.path}; is the app running? (or set the url's variable)`);
}

/** Resolve the address, read the server's own description and check the setup before anything is generated. */
async function httpServer(server: Server, system: string): Promise<HttpServer> {
	if (!server.url) fail(`${system}: generate.server.url is not set`);
	const missing = [...server.url!.matchAll(/\$\{([A-Z0-9_]+)\}/g)].map((m) => m[1]).filter((n) => !process.env[n]); // ${VAR:-default} is never missing
	const base = (missing.length && server.discover ? await discover(server.discover, system) : expandEnv(server.url!, system)).replace(/\/$/, '');
	const info: Record<string, unknown> = {};
	for (const path of server.info ?? []) {
		const res = await fetch(base + path).catch((e) => fail(`${system}: ${base} does not answer (${(e as Error).message})`));
		info[path] = res.ok ? await res.json().catch(async () => await res.text()) : { status: res.status };
	}
	for (const c of server.checks ?? []) {
		const value = get(info[c.path] ?? (await (await fetch(base + c.path)).json()), c.at);
		if (value !== c.equals)
			fail(`${system}: ${c.path} ${c.at} is ${JSON.stringify(value)}, the system is declared with ${JSON.stringify(c.equals)}. Change the app's setting or declare a new system.`);
	}
	console.log(`${system}: ${base}`);
	return { base, record: { url: base, declared_url: server.url, discovered: missing.length > 0, info, checks: server.checks ?? [] } };
}

async function httpCall(base: string, method: string, path: string, body?: { json?: unknown; form?: Record<string, unknown> }) {
	const init: RequestInit = { method };
	if (body?.form) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(body.form)) fd.append(k, typeof v === 'string' ? v : JSON.stringify(v));
		init.body = fd;
	} else if (body?.json !== undefined) {
		init.body = JSON.stringify(body.json);
		init.headers = { 'content-type': 'application/json' };
	}
	const url = /^https?:/.test(path) ? path : base + (path.startsWith('/') ? path : '/' + path);
	const res = await fetch(url, init);
	const text = await res.text();
	let data: unknown = text;
	try {
		data = JSON.parse(text);
	} catch {
		/* not JSON */
	}
	if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
	return data;
}

/**
 * One generation through a local HTTP API: submit, poll each job until it is
 * done, download every song. The record keeps the exact request (with its seed),
 * the server's own description, each status change and the final job answers.
 */
async function generateHttp(server: HttpServer, s: Data, job: Job) {
	const system = s.id as string;
	const { cfg, experiment, entry, brief } = job;
	const dir = join(generationDir(experiment), slug(system));
	mkdirSync(dir, { recursive: true });
	const stem = join(dir, `${brief.id}-t${entry.take}`);
	// A run that stopped after submitting (Ctrl-C, closed terminal) left its record:
	// keep watching the jobs it started instead of submitting the same take twice.
	const previous = existsSync(stem + '.json') ? JSON.parse(readFileSync(stem + '.json', 'utf8')) : null;
	const resume = previous?.method === 'http' && !previous.error && !previous.files && previous.calls?.[0]?.response ? previous : null;
	const seed: number = resume?.seed ?? newSeed();
	const vars = { ...jobVars(job), seed, take: entry.take, experiment };
	const submit = cfg.submit!;
	const body = { json: fill(submit.json, vars), form: fill(submit.form, vars) as Record<string, unknown> | undefined };
	const calls: unknown[] = resume?.calls ?? [];
	const started = resume ? new Date(resume.started_at) : new Date();
	const record: Record<string, any> = resume ? { ...resume, calls, resumed_at: [...(resume.resumed_at ?? []), new Date().toISOString()] } : {
		schema: 'mib.generation/1',
		method: 'http',
		system,
		model_version: cfg.model_version ?? s.name,
		experiment,
		task: job.task,
		brief: brief.id,
		brief_sha256: brief.sha256,
		take: entry.take,
		server: server.record,
		request: { method: submit.method ?? 'POST', path: submit.path, ...(body.form ? { form: body.form } : { json: body.json }) },
		seed,
		calls,
		started_at: started.toISOString(),
		...(await provenance())
	};
	const save = () => writeFileSync(stem + '.json', JSON.stringify(record, null, 2) + '\n');
	const call = async (method: string, path: string, b?: { json?: unknown; form?: Record<string, unknown> }) => {
		const t0 = Date.now();
		const response = await httpCall(server.base, method, path, b);
		return { response, at: new Date(t0).toISOString(), duration_ms: Date.now() - t0 };
	};

	console.log(`${brief.id} t${entry.take} · ${system} → ${resume ? 'resuming the jobs submitted at ' + resume.calls[0].at : `${record.request.method} ${submit.path}`}`);
	// A service on this machine: follow the memory of whatever listens on its port, and its workers.
	const url = new URL(server.base);
	const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
	const stopMemory = local ? watchMemory(() => listeners(Number(url.port || (url.protocol === 'https:' ? 443 : 80)))) : async () => undefined;
	if (local && !record.machine) {
		const machine = await localMachine();
		if (machine) (record.machine = machine), save();
	}
	try {
		let first: { response: unknown };
		if (resume) first = resume.calls[0];
		else {
			first = await call(record.request.method, submit.path, body);
			calls.push({ method: record.request.method, path: submit.path, ...first });
			save();
		}
		let results: unknown[] = [first.response];
		const poll = cfg.poll;
		if (poll?.path) {
			const ids = [get({ result: first.response }, poll.each ?? 'result')].flat().filter((x) => x != null);
			if (!ids.length) throw new Error(`no jobs at ${poll.each}`);
			const deadline = Date.now() + (poll.timeout_s ?? 3600) * 1000;
			const failedWords = (poll.failed ?? ['failed', 'error', 'cancelled', 'canceled']).map((w) => w.toLowerCase());
			const last = new Map<unknown, string>();
			const answers = new Map<unknown, unknown>();
			let idle = false;
			let answered = false;
			while (true) {
				for (const id of ids) {
					if (answers.has(id)) continue;
					const pv = { ...vars, item: id, result: first.response };
					const path = fill(poll.path, pv) as string;
					const method = poll.method ?? 'GET';
					const json = poll.json === undefined ? undefined : fill(poll.json, pv);
					let r: Awaited<ReturnType<typeof call>>;
					try {
						r = await call(method, path, json === undefined ? undefined : { json });
					} catch (e) {
						// A busy local server (ACE-Step loading its models) can drop a poll; the job is still
						// running, so a dropped connection is retried until the deadline. HTTP errors are not.
						const msg = (e as Error).message;
						if (/: HTTP \d+/.test(msg) || Date.now() > deadline) throw e;
						(record.poll_errors ??= []).push({ at: new Date().toISOString(), path, error: msg });
						save();
						continue;
					}
					if (poll.lost) {
						const v = get(r.response, poll.lost);
						if (v == null || (Array.isArray(v) && v.length === 0)) {
							calls.push({ method, path, ...(json === undefined ? {} : { json }), ...r });
							throw new Error(`job ${id} is no longer known to the server (it restarted or dropped the queue); nothing was kept`);
						}
					}
					const st = String(get(r.response, poll.status ?? 'status') ?? '').toLowerCase();
					const stage = (r.response as any)?.stage ?? '';
					// Only changes are recorded: a long local generation would otherwise fill the record with identical answers.
					if (last.get(id) !== `${st}|${stage}`) {
						last.set(id, `${st}|${stage}`);
						calls.push({ method, path, ...(json === undefined ? {} : { json }), ...r });
						save();
					}
					if (failedWords.includes(st)) {
						// poll.error names where the server says why; its last line is the reason (a traceback ends with it).
						const why = [poll.error ? get(r.response, poll.error) : (r.response as any)?.error].flat().filter((x) => x != null && x !== '');
						const reason = why.map(String).join('\n').trim().split('\n').filter((l) => l.trim()).pop() ?? 'no reason given';
						throw new Error(`job ${id} ${st}: ${reason.slice(0, 400)}`);
					}
					if (st === (poll.ready ?? 'done').toLowerCase()) {
						answers.set(id, r.response);
						answered = true;
					}
				}
				if (poll.active && answers.size < ids.length && !answered) {
					// Nothing queued or running while a job is not done: the server lost it. A job that
					// finished between the poll and this check is caught on the next round instead.
					const st = (await call('GET', poll.active.path)).response;
					const busy = poll.active.at.reduce((n, at) => n + (Number(get(st, at)) || 0), 0);
					if (busy === 0) {
						if (idle) {
							(record.lost_check ??= []).push({ at: new Date().toISOString(), path: poll.active.path, response: st });
							throw new Error(`the server has no queued or running jobs, so job${ids.length > 1 ? 's' : ''} ${ids.filter((id) => !answers.has(id)).join(', ')} will never finish (it restarted); nothing was kept`);
						}
						idle = true;
						continue; // poll once more right away before giving up
					}
					idle = false;
				}
				answered = false;
				const states = ids.map((id) => (last.get(id) ?? 'no answer yet|').replace('|', ' · ')).join(', ');
				process.stdout.write(`\r  ${brief.id}: ${states} (${Math.round((Date.now() - started.getTime()) / 1000)}s)   `);
				if (answers.size === ids.length) break;
				if (Date.now() > deadline) throw new Error(`not done after ${poll.timeout_s ?? 3600}s; the jobs keep running in the app`);
				await Bun.sleep((poll.interval_s ?? 10) * 1000);
			}
			results = ids.map((id) => answers.get(id));
			record.jobs = results;
		}
		if (cfg.verify?.length) {
			record.verified = [];
			for (const c of cfg.verify) {
				const r = await call('GET', c.path);
				const value = get(r.response, c.at);
				record.verified.push({ ...c, value, response: r.response, at_time: r.at });
				save();
				if (value !== c.equals)
					throw new Error(`${c.path} ${c.at} is ${JSON.stringify(value)} after the job, the system is declared with ${JSON.stringify(c.equals)}; the songs were not kept`);
			}
		}
		const used = usedBy(cfg, { result: results }, brief);
		if (used) record.used = used;
		// Every song of every job, in the server's order.
		const dl = cfg.download ?? fail(`${system}: generate.download is not set`);
		const items = [get({ result: results }, dl.each)].flat().filter((x) => x != null);
		if (!items.length) throw new Error(`no songs at ${dl.each}`);
		const songs: Song[] = [];
		for (const item of items) {
			const path = fill(dl.path ?? '{{item}}', { ...vars, item }) as string;
			const url = /^https?:/.test(path) ? path : server.base + path;
			const t0 = Date.now();
			const res = await fetch(url);
			if (!res.ok) throw new Error(`download ${path}: HTTP ${res.status}`);
			const type = res.headers.get('content-type');
			const ext = extFor(type, (item as any)?.filename ?? url) ?? fail(`download ${path}: not audio (${type})`);
			songs.push({ bytes: new Uint8Array(await res.arrayBuffer()), ext, download: { url, status: res.status, headers: Object.fromEntries(res.headers), duration_ms: Date.now() - t0 } });
		}
		process.stdout.write('\r');
		const memory = await stopMemory();
		if (memory) record.memory = memory;
		return keepSongs(songs, record, save, cfg, system, job);
	} catch (e) {
		await stopMemory();
		return failed(record, save, stem, e);
	}
}

// ── Local commands (Stable Audio 3 and the like) ───────────────────────────

interface CommandInfo {
	cwd: string;
	record: Record<string, unknown>;
}

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const clean = (t: string) => t.replace(ANSI, '').replace(/\r(?!\n)/g, '\n');

/** A stream's whole text, passing each line (and an unfinished one) to onLine as it comes. */
async function drain(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void) {
	const dec = new TextDecoder();
	let all = '';
	let buf = '';
	for await (const chunk of stream) {
		const t = dec.decode(chunk, { stream: true });
		all += t;
		const parts = (buf + t).split(/\r\n|\r|\n/);
		buf = parts.pop() ?? '';
		for (const l of parts) onLine(l);
		if (buf.trim()) onLine(buf);
	}
	return all + dec.decode();
}

/** Resolve the folder and run the info commands once, before any take. */
async function commandInfo(run: Run, system: string): Promise<CommandInfo> {
	const cwd = run.cwd ? expandEnv(run.cwd, system) : process.cwd();
	if (!existsSync(cwd)) fail(`${system}: ${cwd} does not exist (generate.run.cwd)`);
	console.log(`${system}: ${cwd}`);
	return { cwd, record: { cwd, declared_cwd: run.cwd ?? null, info: await runInfo(run, cwd) } };
}

/** The info commands' answers (versions, weight files). */
/** The info commands' answers (versions, weight files). Never blocks: live lines keep drawing meanwhile. */
async function runInfo(run: Run, cwd: string) {
	const info: Record<string, string> = {};
	for (const raw of run.info ?? []) {
		const cmd = (fill(raw, { repo: repoRoot() }) as unknown[]).map((a) => String(a ?? ''));
		const p = Bun.spawn(cmd, { cwd, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
		const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
		// A GPU worker's own timing line changes every call: not part of the answer.
		info[raw.join(' ')] = clean(out + err).split('\n').filter((l) => !l.startsWith('MIB_WORKER ')).join('\n').trim();
	}
	return info;
}

/**
 * One take from a local program: run it with the brief filled in, wait, keep the
 * file it wrote at {{out}}. The record keeps the exact command (with its seed),
 * the program's output and the info commands' answers.
 */
async function generateCommand(info: CommandInfo, s: Data, job: Job) {
	const system = s.id as string;
	const { cfg, experiment, entry, brief } = job;
	const run = cfg.run!;
	const dir = join(generationDir(experiment), slug(system));
	mkdirSync(dir, { recursive: true });
	const stem = join(dir, `${brief.id}-t${entry.take}`);
	const out = `${stem}.partial.${run.output}`;
	const seed = newSeed();
	// {{takes}}: how many songs this call should make: the open takes it will fill
	// (this one and later ones not yet taken), at most per_call. A batching engine
	// asks for exactly that many, so a brief with one take left gets one song.
	const perCall = Number((s.output_policy as { per_call?: number } | undefined)?.per_call ?? 1);
	const open = openTakes(system, experiment, brief.id, entry.take);
	const takes = Math.max(1, Math.min(perCall, open.length));
	// The takes this call fills, for the screen: t1, or t1+t2 for a batch.
	const label = takes > 1 ? open.slice(0, takes).map((o) => `t${o.take}`).join('+') : `t${entry.take}`;
	const command = (fill(run.command, { ...jobVars(job), seed, take: entry.take, takes, experiment, out, repo: repoRoot() }) as unknown[]).map((a) => String(a ?? ''));
	const started = new Date();
	const record: Record<string, any> = {
		schema: 'mib.generation/1',
		method: 'command',
		system,
		model_version: cfg.model_version ?? s.name,
		experiment,
		task: job.task,
		brief: brief.id,
		brief_sha256: brief.sha256,
		take: entry.take,
		runner: info.record,
		command,
		seed,
		...(job.duration_s != null ? { duration_s: job.duration_s } : {}),
		started_at: started.toISOString(),
		// The machine, for a command run here (a rented GPU's worker reports its own GPU).
		...(command.some((c) => c.includes('ssh_worker.py')) ? {} : { machine: await localMachine() }),
		...(await provenance())
	};
	const save = () => writeFileSync(stem + '.json', JSON.stringify(record, null, 2) + '\n');
	save();

	console.log(`${brief.id} ${label} · ${system} → ${command[0]}${job.duration_s != null ? ` (${job.duration_s}s)` : ''}`);
	try {
		rmSync(out, { force: true });
		const proc = Bun.spawn(command, { cwd: info.cwd, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', env: { ...process.env, NO_COLOR: '1' } });
		// Run here (not on a rented GPU through ssh_worker.py): follow the command and its children.
		const stopMemory = record.machine ? watchMemory(() => [proc.pid]) : async () => undefined;
		const timeout = (run.timeout_s ?? 3600) * 1000;
		const timer = setTimeout(() => proc.kill(), timeout);
		// Live: elapsed time, a bar when the log shows a step count or percentage,
		// and the newest log line (cut to the terminal width).
		let last = 'starting';
		let progress: { f: number; at: number } | undefined;
		// The clock shows the current phase: waiting for a GPU worker, then the run itself.
		let phase = started.getTime();
		let waiting = false;
		const onLine = (l: string) => {
			const t = clean(l).trim();
			if (!t || /^MIB_[A-Z0-9_]+ \{/.test(t)) return;
			if (t.startsWith('ssh_worker: waiting for the GPU')) {
				waiting = true;
				phase = Date.now();
			} else if (t === 'ssh_worker: got the GPU') {
				waiting = false;
				phase = Date.now();
				last = 'on the GPU';
				return;
			}
			last = t;
			const f = progressOf(t);
			if (f !== undefined) progress = { f, at: Date.now() };
		};
		const untrack = track(() => {
			const p = progress && Date.now() - progress.at < 15000 ? `${bar(progress.f)} ${Math.round(progress.f * 100)}%  ` : '';
			if (waiting) return `  ${brief.id} ${label}  queued ${elapsed(Date.now() - phase)}  waiting for the GPU (another take is on it)`;
			return `  ${brief.id} ${label}  ${elapsed(Date.now() - phase)}  ${p}${last}`;
		});
		let stdout: string, stderr: string, code: number;
		try {
			[stdout, stderr, code] = await Promise.all([drain(proc.stdout, onLine), drain(proc.stderr, onLine), proc.exited]);
		} finally {
			clearTimeout(timer);
			untrack();
			const memory = await stopMemory();
			if (memory) record.memory = memory;
		}
		// The last lines are enough to trace a run; a long progress log would only fill the record.
		// An adapter's own report (one "MIB_<NAME> {json}" line: GPU, timings, weights…)
		// is kept as structured data rather than a line of text in stdout; so is the
		// GPU worker's (MIB_WORKER: lock wait, run, copy back).
		const report = /^MIB_[A-Z0-9_]+ \{/;
		const parse = (l: string | undefined) => {
			try {
				return l ? JSON.parse(l.slice(l.indexOf(' ') + 1)) : undefined;
			} catch {
				return undefined;
			}
		};
		const lines = clean(stdout).split('\n');
		const line = lines.findLast((l) => report.test(l) && !l.startsWith('MIB_WORKER '));
		const adapter = parse(line);
		const worker = parse(clean(stderr).split('\n').findLast((l) => l.startsWith('MIB_WORKER {')));
		const tail = (t: string) => clean(t).split('\n').filter((l) => l.trim() && !(report.test(l) && parse(l) !== undefined)).slice(-80).join('\n');
		Object.assign(record, { exit_code: code, signal: proc.signalCode ?? null, stdout: tail(stdout), stderr: tail(stderr) });
		if (adapter !== undefined) record.adapter = adapter;
		if (worker !== undefined) record.worker = worker;
		save();
		if (code !== 0) {
			const reason = clean(stderr.trim() ? stderr : stdout).split('\n').filter((l) => l.trim()).pop() ?? '';
			throw new Error(Date.now() - started.getTime() >= timeout ? `stopped after ${run.timeout_s ?? 3600}s` : `exit ${code}: ${reason.slice(0, 400)}`);
		}
		if (!existsSync(out)) throw new Error(`the command finished but wrote nothing at {{out}}`);
		// Again after the run: the first run downloads the weights, and those are what made the song.
		const after = await runInfo(run, info.cwd);
		const changed = Object.fromEntries(Object.entries(after).filter(([k, v]) => (info.record.info as Record<string, string>)[k] !== v));
		if (Object.keys(changed).length) record.info_after = changed;
		if (run.output === 'json') {
			const receipt = JSON.parse(readFileSync(out, 'utf8'));
			if (!Array.isArray(receipt.songs) || !receipt.songs.length) throw new Error('the command receipt has no songs');
			const paths = new Set<string>();
			const songs = receipt.songs.map((item: { file?: string; metadata?: Record<string, unknown> }): Song => {
				const file = item.file;
				if (typeof file !== 'string' || basename(file) !== file || !file.startsWith(basename(out) + '-'))
					throw new Error('the command receipt names a file outside its staging prefix');
				const ext = extname(file).toLowerCase();
				const path = join(dir, file);
				if (!AUDIO_EXT.includes(ext) || paths.has(path)) throw new Error(`invalid batch audio file ${file}`);
				paths.add(path);
				return { bytes: new Uint8Array(readFileSync(path)), ext, download: item.metadata ?? null };
			});
			const used = usedBy(cfg, { result: receipt }, brief);
			if (used) record.used = used;
			const takes = keepSongs(songs, record, save, cfg, system, job);
			for (const path of [...paths, out, out + '.state']) rmSync(path, { force: true });
			return takes;
		}
		const bytes = new Uint8Array(readFileSync(out));
		rmSync(out, { force: true });
		process.stdout.write('\r');
		return keepSongs([{ bytes, ext: '.' + run.output, download: null }], record, save, cfg, system, job);
	} catch (e) {
		rmSync(out, { force: true });
		return failed(record, save, stem, e);
	}
}

/** Briefs of an experiment that still need a take from this system. */
/** Experiments a system takes part in that still take outputs (draft or active), in id order. */
export function experimentsFor(model: string): string[] {
	const system = systemId(model);
	const b = load();
	return [...b.experiments.values()]
		.filter((e) => e.status !== 'closed' && runsIn(e, system))
		.map((e) => e.id as string)
		.sort();
}

export function missingBriefs(experiment: string, model: string): string[] {
	const system = systemId(model);
	plan(experiment, true);
	const m = readManifest(experiment);
	return [...new Set(m.outputs.filter((o) => o.system === system &&
		((system.startsWith('suno/') && o.status === 'generated') || (!taken(o) && !findFile(generationDir(experiment), o.file)))).map((o) => o.brief))];
}
