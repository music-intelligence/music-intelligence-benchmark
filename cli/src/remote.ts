// remote / deploy: run mib against the server, where the web app, API and the
// real database live, while generation keeps running on this machine.
//
//   mib remote <command…>   runs any mib command with the server's database
//                           (through an SSH tunnel), then uploads new audio and
//                           generation manifests, so `mib remote import <exp>`
//                           publishes what was generated here.
//   mib deploy              updates the server to the latest main and restarts it.
//
// Settings come from remote.env at the repository root (git-ignored; see
// remote.env.example). The database password never leaves the server: it is read
// from the server's mib.env over SSH for each run.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { join } from 'node:path';
import { fail, mediaDir, repoRoot } from './env.ts';

interface Remote {
	ssh: string; // user@host
	dir: string; // the app folder on the server (holds mib.env, repo/, data/)
	url: string; // the public site, e.g. https://musicintelligence.xyz
}

function config(): Remote {
	const path = join(repoRoot(), 'remote.env');
	const vars: Record<string, string> = {};
	if (existsSync(path)) {
		for (const line of readFileSync(path, 'utf8').split('\n')) {
			const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
			if (m) vars[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
		}
	}
	const ssh = process.env.MIB_REMOTE_SSH || vars.MIB_REMOTE_SSH;
	const dir = process.env.MIB_REMOTE_DIR || vars.MIB_REMOTE_DIR;
	if (!ssh || !dir) fail('Set MIB_REMOTE_SSH and MIB_REMOTE_DIR in remote.env (see remote.env.example).');
	const url = (process.env.MIB_REMOTE_URL || vars.MIB_REMOTE_URL || 'https://musicintelligence.xyz').replace(/\/$/, '');
	return { ssh, dir, url };
}

/** The public site of the server (MIB_REMOTE_URL in remote.env). */
export const remoteUrl = () => config().url;

/** Run a bash script on the server; returns stdout. */
function onServer(r: Remote, script: string, inherit = false): string {
	const res = spawnSync('ssh', ['-o', 'BatchMode=yes', r.ssh, 'bash', '-s'], {
		input: script,
		encoding: 'utf8',
		stdio: inherit ? ['pipe', 'inherit', 'inherit'] : ['pipe', 'pipe', 'pipe']
	});
	if (res.status !== 0) fail(`ssh ${r.ssh} failed${res.stderr ? `: ${res.stderr.trim()}` : ''}`);
	return res.stdout ?? '';
}

/** The server's settings (mib.env), read fresh each time. */
function serverEnv(r: Remote): Record<string, string> {
	const out = onServer(r, `cat ${JSON.stringify(r.dir + '/mib.env')}`);
	const vars: Record<string, string> = {};
	for (const line of out.split('\n')) {
		const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
		if (m) vars[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
	}
	return vars;
}

const freePort = () =>
	new Promise<number>((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const port = (s.address() as { port: number }).port;
			s.close(() => res(port));
		});
	});

const reachable = (port: number) =>
	new Promise<boolean>((res) => {
		const c = connect(port, '127.0.0.1');
		c.once('connect', () => (c.destroy(), res(true)));
		c.once('error', () => res(false));
	});

/** Commands that can write audio or manifests, whose files must follow to the server. */
const UPLOADS = new Set(['import', 'brief', 'plan']);

/** publicUrl: where links the command prints should point (default: the server's PUBLIC_URL). */
export async function remote(args: string[], o: { publicUrl?: string } = {}) {
	if (!args.length) fail('usage: mib remote <command…>, e.g. mib remote import <experiment>');
	const r = config();
	const env = serverEnv(r);
	const url = new URL(env.DATABASE_URL ?? fail(`DATABASE_URL missing in ${r.dir}/mib.env`));
	const port = await freePort();
	const tunnel = spawn('ssh', ['-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-L', `${port}:${url.hostname}:${url.port || 5432}`, r.ssh], {
		stdio: 'ignore'
	});
	try {
		for (let i = 0; !(await reachable(port)); i++) {
			if (i > 50 || tunnel.exitCode !== null) fail('could not open the SSH tunnel to the server database');
			await Bun.sleep(200);
		}
		url.hostname = '127.0.0.1';
		url.port = String(port);
		console.log(`→ ${r.ssh} (${env.PUBLIC_URL ?? 'server'}): mib ${args.join(' ')}`);
		const child = spawnSync('bun', [join(import.meta.dir, 'main.ts'), ...args], {
			stdio: 'inherit',
			env: { ...process.env, DATABASE_URL: url.toString(), MIB_PUBLIC_URL: o.publicUrl ?? env.PUBLIC_URL ?? '', MIB_TARGET: r.ssh }
		});
		if (UPLOADS.has(args[0])) upload(r);
		if (child.status) process.exitCode = child.status;
	} finally {
		tunnel.kill();
	}
}

/** Audio is named by content hash, so the upload only adds files; manifests and
 * records (not the raw generated audio) let editors see takes not imported yet. */
function upload(r: Remote) {
	const root = repoRoot();
	const steps: [string, string[]][] = [
		['audio', ['-a', '--ignore-existing', `${mediaDir()}/audio/`, `${r.ssh}:${r.dir}/data/media/audio/`]],
		['generation records', ['-a', '--exclude=.mib-hashes.json', '--include=*/', '--include=*.yaml', '--include=*.json', '--exclude=*', '--prune-empty-dirs', `${root}/generation/`, `${r.ssh}:${r.dir}/data/generation/`]]
	];
	for (const [what, a] of steps) {
		if (!existsSync(a.at(-2)!.replace(/\/$/, ''))) continue;
		const res = spawnSync('rsync', a, { stdio: ['ignore', 'ignore', 'inherit'] });
		console.log(res.status === 0 ? `uploaded ${what}` : `warning: uploading ${what} failed`);
		if (res.status !== 0) process.exitCode = 1;
	}
}

/** Bring the server to the latest main: pull, build, migrate, sync, restart. */
export function deploy() {
	const r = config();
	console.log(`→ deploying main to ${r.ssh}:${r.dir}`);
	onServer(r, `exec bash ${JSON.stringify(r.dir + '/repo/deploy/deploy.sh')}`, true);
}
