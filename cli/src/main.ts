#!/usr/bin/env bun
// mib: the Music Intelligence Benchmark command line.
import { parseArgs } from 'node:util';
import { flacAll, generationDir, importOutputs, plan } from './audio.ts';
import { release, sync, validate } from './catalog.ts';
import { scoreMidi } from './score.ts';
import { CliError, closeDb, db, fail, repoRoot } from './env.ts';
import { callTool, experimentsFor, generate, listTools, login, logoutSystem, missingBriefs } from './generate.ts';
import { server } from './server.ts';
import { web } from './web.ts';
import { judgeMcp, judgePrompt } from './judge.ts';
import { deploy, remote } from './remote.ts';
import { ask, makeItems, score } from './understand.ts';
import { randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const HELP = `mib — Music Intelligence Benchmark tools

Development
  server                           start the local stack: Postgres (if needed) and migrations,
                                   then the API (:8787, which also rates votes) and the web app
                                   (:5173). Ctrl-C stops everything

Benchmark
  validate                         check benchmark/*.yaml against the schemas and each other
  sync                             load benchmark/*.yaml into the database
  release <pool>                   freeze the current briefs of a pool as the next release
  score midi [pool]                make each brief's score (ABC) into its MIDI file and pin it

Generation
  plan <experiment>                write the generation checklist and prompts
  brief generate <brief…> --model <system> [--experiment <id>] [--take <n>] [--import] [--dry-run]
                                   generate takes through the system's MCP server or local API
  brief generate --all --model <system> [--experiment <id>] [--limit <n>] [--import] [--dry-run]
                                   every brief that still needs a take from the system, in every
                                   draft or active experiment it is in (or just --experiment)
  systems tools <system>           list the tools of a system's MCP server
  systems call <system> <tool> [json]
                                   call one tool and print the raw result
  systems login <system>           open the sign-in flow for a system
  systems browser suno             set up a dedicated Chrome profile for Suno playback
  systems logout <system>          forget the stored sign-in
  import <experiment> | --all      import generated audio (a WAV becomes FLAC first); --all: every
                                   experiment with a manifest under generation/
  flac [experiment]                every WAV under generation/ to FLAC: checked lossless (same
                                   decoded samples), tags copied, the WAV's full metadata kept in
                                   <stem>.source.json, then the WAV removed

Results
  ratings [experiment]             recompute leaderboards now (the API does this after votes)

Understanding (reference-scored tasks, F8)
  items <experiment>               make the task's items with known answers (FluidSynth to FLAC)
                                   and run the fixed toolkit on them, under generation/
  ask <experiment> --model <system> [--condition <c>] [--split public|hidden] [--limit <n>] [--dry-run]
                                   ask a system every item it has not answered, in each condition
                                   it takes; answers and provenance go to generation/<exp>/answers
  score <experiment> [--no-write]  accuracy per system and condition with 95% intervals, the
                                   symbolic-audio gap and tool uplift; written to the database

AI judges
  judge-mcp [username] [--url <site>] [--print]
                                   copy an MCP address with the AI judge's key in it, for chat
                                   apps without OAuth (ChatGPT uses <site>/api/mcp with OAuth)
  judge-prompt [username] [-n <count>] [--experiment <id>] [--open-only] [--url <site>] [--print]
                                   copy a prompt for a web chat (ChatGPT…) that judges battles as
                                   that AI judge with curl: deal, download, listen, vote. The key
                                   comes from agents.env (or MIB_API_KEY) and is checked first; the
                                   server is the public site unless --url. --print writes it out

Admin
  admin [username] [--revoke]      let a user open the admin pages (battle log); no name lists admins
  login-link <username>            a one-time sign-in link (30 min) to add a passkey, e.g. after
                                   moving to a new domain

Server (settings in remote.env)
  remote <command…>                run a command against the server's database, then upload new
                                   audio: mib remote import <experiment> (or --all), mib remote ratings
  deploy                           update the server to the latest main and restart it
  web [--login <username>]         this checkout's web app on :5174 against the server's API and
                                   data, to test front-end changes; --login prints a sign-in link
                                   for it (passkeys only work on the real domain)

Systems are named as in benchmark/systems: ace-music/v1 or ace-music__v1.`;

async function main(argv: string[]) {
	// Everything after "remote" is another mib command, with its own options.
	if (argv[0] === 'remote') return remote(argv.slice(1));
	const { values: o, positionals: [cmd, ...rest] } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			model: { type: 'string', short: 'm' },
			experiment: { type: 'string', short: 'e' },
			take: { type: 'string' },
			all: { type: 'boolean' },
			limit: { type: 'string' },
			import: { type: 'boolean' },
			'dry-run': { type: 'boolean' },
			revoke: { type: 'boolean' },
			login: { type: 'string' },
			count: { type: 'string', short: 'n' },
			url: { type: 'string' },
			'open-only': { type: 'boolean' },
			print: { type: 'boolean' },
			condition: { type: 'string' },
			split: { type: 'string' },
			'no-write': { type: 'boolean' },
			help: { type: 'boolean', short: 'h' }
		}
	});
	const need = (v: string | undefined, what: string) => v ?? (console.log(`missing ${what}\n\n${HELP}`), process.exit(2));

	switch (o.help ? 'help' : cmd) {
		case 'server':
			return server();
		case 'validate':
			return void validate();
		case 'sync':
			return sync();
		case 'release':
			return release(need(rest[0], '<pool>'));
		case 'score':
			if (rest[0] !== 'midi') fail('usage: mib score midi [pool]');
			return scoreMidi(rest[1]);
		case 'plan':
			return void plan(need(rest[0], '<experiment>'));
		case 'import': {
			if (!o.all) return void (await importOutputs(need(rest[0], '<experiment>')));
			if (rest.length) fail('mib import takes either <experiment> or --all');
			// Every declared experiment that has a manifest under generation/.
			const ids = readdirSync(join(repoRoot(), 'generation'), { withFileTypes: true })
				.filter((d) => d.isDirectory() && existsSync(join(generationDir(d.name), 'manifest.yaml')) && existsSync(join(repoRoot(), 'benchmark', 'experiments', `${d.name}.yaml`)))
				.map((d) => d.name)
				.sort();
			if (!ids.length) fail('no experiment under generation/ has a manifest');
			await sync(); // once for all of them
			for (const id of ids) {
				console.log(`\n== ${id}`);
				await importOutputs(id, undefined, { sync: false });
			}
			return;
		}
		case 'brief': {
			if (rest[0] !== 'generate') return console.log(HELP);
			const model = need(o.model, '--model <system>');
			const opts = { take: o.take ? Number(o.take) : undefined, dryRun: o['dry-run'], import: o.import };
			if (!o.all) {
				const briefs = rest.slice(1);
				if (!briefs.length) return console.log(`missing <brief>\n\n${HELP}`);
				return generate(briefs, model, { ...opts, experiment: o.experiment });
			}
			// --all: what is missing for this system, in one experiment or in every
			// experiment it takes part in (draft or active), one experiment after another.
			const exps = o.experiment ? [o.experiment] : experimentsFor(model);
			if (!exps.length) return console.log(`${model} is in no draft or active experiment`);
			let left = o.limit ? Number(o.limit) : Infinity;
			const todo = exps.map((e) => ({ e, briefs: missingBriefs(e, model) }));
			for (const t of todo) console.log(`${t.e}: ${t.briefs.length ? `${t.briefs.length} brief${t.briefs.length === 1 ? '' : 's'} to generate` : 'complete'}`);
			if (!todo.some((t) => t.briefs.length)) return console.log('nothing to generate');
			for (const t of todo) {
				const briefs = t.briefs.slice(0, left);
				if (!briefs.length) continue;
				left -= briefs.length;
				console.log(`\n→ ${t.e}`);
				await generate(briefs, model, { ...opts, experiment: t.e });
			}
			return;
		}
		case 'systems':
			if (rest[0] === 'browser' && rest[1] === 'suno') {
				const { setupSunoChrome } = await import('./suno-playback.ts');
				return setupSunoChrome();
			}
			if (rest[0] === 'tools') return listTools(need(rest[1], '<system>'));
			if (rest[0] === 'call') return callTool(need(rest[1], '<system>'), need(rest[2], '<tool>'), rest[3]);
			if (rest[0] === 'login') return login(need(rest[1], '<system>'));
			if (rest[0] === 'logout') return logoutSystem(need(rest[1], '<system>'));
			return console.log(HELP);
		case 'ratings':
			return ratings(rest[0]);
		case 'items':
			return makeItems(need(rest[0], '<experiment>'));
		case 'ask': {
			const model = need(o.model, '--model <system>').replace('__', '/');
			return ask(need(rest[0], '<experiment>'), model, { condition: o.condition, split: o.split, limit: o.limit ? Number(o.limit) : undefined, dryRun: o['dry-run'] });
		}
		case 'score':
			return score(need(rest[0], '<experiment>'), !o['no-write']);
		case 'admin':
			return admin(rest[0], !!o.revoke);
		case 'login-link':
			return loginLink(need(rest[0], '<username>'));
		case 'deploy':
			return deploy();
		case 'web':
			return web(o.login);
		case 'judge-prompt':
			return judgePrompt(rest[0], { count: o.count, experiment: o.experiment, url: o.url, openOnly: o['open-only'], print: o.print });
		case 'flac':
			return flacAll(rest[0]);
		case 'judge-mcp':
			return judgeMcp(rest[0], { url: o.url, print: o.print });
		default:
			console.log(HELP);
	}
}

try {
	await main(Bun.argv.slice(2));
} catch (e) {
	if (e instanceof CliError) {
		console.error(`error: ${e.message}`);
		process.exitCode = 1;
	} else throw e;
} finally {
	await closeDb();
}

/** Grant or revoke the admin flag. Only possible from here, never from the web. */
async function admin(username: string | undefined, revoke: boolean) {
	const sql = db();
	if (!username) {
		const rows = await sql`SELECT username FROM users WHERE is_admin ORDER BY username`;
		console.log(rows.length ? rows.map((r) => r.username).join('\n') : 'no admins yet: mib admin <username>');
		return;
	}
	const rows = await sql`UPDATE users SET is_admin = ${!revoke} WHERE lower(username) = lower(${username}) RETURNING username`;
	if (!rows.length) fail(`no user ${username}`);
	console.log(`${rows[0].username} ${revoke ? 'is no longer an admin' : 'is an admin: the battle log is at /admin'}`);
}

/** A one-time sign-in link: passkeys belong to one domain, so this is how an
 * account reaches a new domain (or a listener who lost every passkey gets back). */
async function loginLink(username: string) {
	const token = randomBytes(32).toString('base64url');
	const hash = createHash('sha256').update(token).digest();
	const rows = await db()`INSERT INTO login_links (token_hash, user_id, expires_at)
		SELECT ${hash}, id, now() + interval '30 minutes' FROM users WHERE lower(username) = lower(${username}) AND kind = 'person'
		RETURNING user_id`;
	if (!rows.length) fail(`no listener ${username} (AI judges sign in with API keys)`);
	const base = (process.env.MIB_PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
	console.log(`One-time sign-in link for ${username}, valid 30 minutes:\n${base}/api/auth/link/${token}`);
}

/** Leaderboards are computed in Go (api/internal/ratings), the same code the API
 * runs after votes; this runs it now, against $DATABASE_URL (so also under `mib remote`). */
function ratings(experiment?: string) {
	const r = spawnSync('go', ['run', './cmd/ratings', ...(experiment ? [experiment] : [])], {
		cwd: join(repoRoot(), 'api'),
		stdio: 'inherit'
	});
	if (r.status !== 0) fail('ratings failed');
}
