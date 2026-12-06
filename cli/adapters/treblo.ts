import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { format, parseArgs } from 'node:util';
import { chromium, type Browser, type BrowserContext, type CDPSession, type Locator, type Page, type Response } from 'playwright';

import { connectToChrome, hasMibChrome, openMibChrome } from './chrome.ts';

const origin = 'https://treblo.com';
const createUrl = origin + '/create';
const profile = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'mib', 'treblo', 'browser');
const editorPath = /^\/editor\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i;
const limitMessage = /too many requests|try again later|rate limit|queue is full|generation limit|not enough credits|insufficient credits|verify (?:you are|that you are) human/i;
const blockMessage = /sorry, you have been blocked|you are unable to access treblo\.com/i;

type Submission = {
	request: string;
	workspace: string;
};

type ExportAudio = (page: Page, wav: Locator, file: string) => Promise<void>;

async function exportInExistingChrome(debuggerSession: CDPSession, page: Page, wav: Locator, file: string) {
	const tab = await page.context().newCDPSession(page);
	const [{ frameTree }, { targetInfo }] = await Promise.all([
		tab.send('Page.getFrameTree'), tab.send('Target.getTargetInfo'),
	]).finally(() => tab.detach());
	const directory = realpathSync(mkdtempSync(file + '.chrome-'));
	const browserContextId: string | undefined = targetInfo.browserContextId;
	let pending: { guid: string; suggestedFilename: string } | undefined;
	let cleanup = () => {};
	try {
		await debuggerSession.send('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: directory, eventsEnabled: true });
		const completed = new Promise<string>((resolve, reject) => {
			const begin = (event: { frameId: string; guid: string; suggestedFilename: string }) => {
				if (event.frameId === frameTree.frame.id && !pending) pending = event;
			};
			const progress = (event: { guid: string; state: string; filePath?: string }) => {
				if (!pending || event.guid !== pending.guid) return;
				if (event.state === 'canceled') reject(new Error('Chrome canceled the Treblo download.'));
				if (event.state === 'completed') {
					const path = event.filePath ?? join(directory, basename(pending.suggestedFilename));
					if (dirname(path) === directory && path.toLowerCase().endsWith('.wav')) resolve(path);
					else reject(new Error('Chrome did not report a WAV in the staging folder.'));
				}
			};
			const timer = setTimeout(() => reject(new Error('Chrome did not finish the Treblo download within 90 seconds.')), 90_000);
			cleanup = () => {
				clearTimeout(timer);
				debuggerSession.off('Browser.downloadWillBegin', begin);
				debuggerSession.off('Browser.downloadProgress', progress);
			};
			debuggerSession.on('Browser.downloadWillBegin', begin);
			debuggerSession.on('Browser.downloadProgress', progress);
		});
		const [path] = await Promise.all([completed, wav.click()]);
		renameSync(path, file);
	} finally {
		cleanup();
		await debuggerSession.send('Browser.setDownloadBehavior', { browserContextId, behavior: 'default', eventsEnabled: false }).catch(() => {});
		if (readdirSync(directory).length === 0) rmdirSync(directory);
		else console.error(`Chrome left additional files in ${directory}`);
	}
}

const exportInDedicatedChrome: ExportAudio = async (page, wav, file) => {
	const [audio] = await Promise.all([page.waitForEvent('download', { timeout: 90_000 }), wav.click()]);
	if (!audio.suggestedFilename().toLowerCase().endsWith('.wav')) throw new Error('Treblo did not offer a WAV file.');
	await audio.saveAs(file);
};

function publish(path: string, value: unknown) {
	writeFileSync(path + '.tmp', JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
	renameSync(path + '.tmp', path);
}

function workspaceUrl(raw: string): string | undefined {
	const url = new URL(raw, origin);
	if (url.origin === origin && (url.pathname === '/create' || editorPath.test(url.pathname)))
		return origin + url.pathname;
}

async function rejectBlock(page: Page, response?: Response | null) {
	if (response?.status() === 403 || await page.getByText(blockMessage).filter({ visible: true }).first().isVisible()) {
		const status = response?.status() === 403 ? ' (HTTP 403)' : '';
		const ray = response?.headers()['cf-ray'];
		const reference = ray && /^[a-z0-9-]+$/i.test(ray) ? ` Ray ID: ${ray}.` : '';
		throw new Error(`Treblo blocked access from this browser session${status}.${reference}`);
	}
	if (response?.status() === 429) throw new Error('Treblo rate-limited this browser session.');
}

async function rejectGate(page: Page) {
	await rejectBlock(page);
	if (new URL(page.url()).origin !== origin || new URL(page.url()).pathname === '/login' ||
		await page.getByRole('link', { name: 'Log in', exact: true }).filter({ visible: true }).first().isVisible())
		throw new Error('Treblo sign-in is required. Run: ./mib systems login treblo/melodia-v3');
	const notice = page.getByText(limitMessage).filter({ visible: true }).first();
	if (await notice.isVisible()) throw new Error((await notice.innerText()).trim().slice(0, 250));
}

async function composer(page: Page, prompt: string, lyrics: string | undefined, instrumental = false) {
	await rejectBlock(page, await page.goto(createUrl, { waitUntil: 'domcontentloaded' }));
	const model = page.getByRole('button', { name: 'Model', exact: true }).filter({ visible: true });
	await model.or(page.getByRole('heading', { name: 'Welcome back' })).first().waitFor();
	await rejectGate(page);
	if (!workspaceUrl(page.url())) throw new Error('Treblo opened a page outside the creation workspace.');

	if ((await model.innerText()).trim() !== 'v3') {
		await model.click();
		await page.getByText('v3', { exact: true }).filter({ visible: true }).click();
	}
	if ((await model.innerText()).trim() !== 'v3') throw new Error('Treblo Music v3 could not be verified.');

	const options = page.getByRole('button', { name: 'More options', exact: true }).filter({ visible: true });
	const words = page.getByRole('textbox', { name: 'Write your lyrics. Type / for sections.' }).filter({ visible: true });
	const removeLyrics = page.getByRole('button', { name: 'Remove custom lyrics', exact: true }).filter({ visible: true });
	const turnOffInstrumental = page.getByRole('button', { name: 'Turn off instrumental', exact: true });
	if (instrumental) {
		// Treblo's own instrumental switch, next to Custom Lyrics under More options.
		if (await removeLyrics.isVisible()) await removeLyrics.click();
		if (!(await turnOffInstrumental.isVisible())) {
			await options.click();
			await page.getByRole('menuitemcheckbox', { name: /instrumental/i }).filter({ visible: true }).first().press('Enter');
		}
		if (!(await turnOffInstrumental.isVisible())) throw new Error('Treblo instrumental mode could not be verified.');
	} else if (await turnOffInstrumental.isVisible()) await turnOffInstrumental.click();
	if (lyrics) {
		if (!(await words.isVisible())) {
			await options.click();
			await page.getByRole('menuitemcheckbox', { name: 'Custom Lyrics', exact: true }).press('Enter');
		}
		await words.fill(lyrics);
	} else if (await removeLyrics.isVisible()) {
		await removeLyrics.click();
	}
	await page.getByRole('textbox', { name: lyrics ? 'Style description' : 'Song description', exact: true }).filter({ visible: true }).fill(prompt);
	return page.getByRole('button', { name: 'Generate', exact: true }).filter({ visible: true });
}

async function editor(page: Page, state: Submission, journal: string) {
	const project = () => editorPath.test(new URL(page.url()).pathname) ? workspaceUrl(page.url()) : undefined;
	const deadline = Date.now() + 45_000;
	while (Date.now() < deadline) {
		await rejectGate(page);
		const url = project();
		if (url) {
			state.workspace = url;
			publish(journal, state);
			return;
		}
		await Bun.sleep(1_000);
	}
	throw new Error('Treblo did not open an editor after submission. To recover the existing tracks, set MIB_TREBLO_RESUME_PROJECT to their project editor URL and run the same brief again.');
}

async function verifyRecoveredProject(page: Page, prompt: string, lyrics: string | undefined) {
	const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
	const style = page.getByRole('textbox', { name: 'Style description', exact: true })
		.or(page.getByRole('textbox', { name: 'Song description', exact: true })).filter({ visible: true });
	const content = (field: Locator) => field.evaluate(element =>
		element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement ? element.value : (element as HTMLElement).innerText
	);
	if (normalize(await content(style)) !== normalize(prompt)) throw new Error('The Treblo project prompt does not match this brief.');
	if (lyrics) {
		const words = page.getByRole('textbox', { name: 'Write your lyrics. Type / for sections.' }).filter({ visible: true });
		if (normalize(await content(words)) !== normalize(lyrics)) throw new Error('The Treblo project lyrics do not match this brief.');
	}
}

async function waitForTracks(page: Page) {
	const actions = page.getByRole('button', { name: 'More track actions', exact: true }).filter({ visible: true });
	const pending = page.getByRole('button', { name: 'Cancel generation', exact: true }).filter({ visible: true });
	const deadline = Date.now() + 8 * 60_000;
	while (Date.now() < deadline) {
		await rejectGate(page);
		if (!editorPath.test(new URL(page.url()).pathname)) throw new Error('Treblo left the submitted project.');
		// Treblo v3 creates a pair of tracks. The editor adds both before they finish.
		if (await actions.count() >= 2 && await pending.count() === 0) return actions.all();
		await Bun.sleep(3_000);
	}
	throw new Error('Treblo did not finish both takes in the project. Rerun the same brief to resume downloading without submitting again.');
}

async function downloadTrack(page: Page, action: Locator, file: string, exportAudio: ExportAudio) {
	const title = await action.evaluate(button => {
		let container = button.parentElement;
		while (container && container.querySelectorAll('h3').length === 0) container = container.parentElement;
		const headings = container?.querySelectorAll('h3');
		return headings?.length === 1 ? headings[0].textContent?.trim() ?? null : null;
	});
	await action.click();
	await page.getByText('Download', { exact: true }).filter({ visible: true }).click();
	await exportAudio(page, page.getByText('WAV', { exact: true }).filter({ visible: true }), file);
	const header = Buffer.from(await Bun.file(file).slice(0, 12).arrayBuffer());
	if (!['RIFF', 'RF64'].includes(header.toString('ascii', 0, 4)) || header.toString('ascii', 8, 12) !== 'WAVE')
		throw new Error('Treblo returned a file without a WAV header.');
	await page.keyboard.press('Escape');
	return { file: basename(file), metadata: { url: page.url(), title, model: 'v3', format: 'wav' } };
}

async function generate(page: Page, prompt: string, lyrics: string | undefined, output: string, exportAudio = exportInDedicatedChrome, instrumental = false) {
	const journal = output + '.state';
	const request = createHash('sha256').update(JSON.stringify(instrumental ? { prompt, lyrics, instrumental } : { prompt, lyrics })).digest('hex');
	let state: Submission;
	if (existsSync(journal)) {
		state = JSON.parse(readFileSync(journal, 'utf8'));
		if (state.request !== request || !workspaceUrl(state.workspace))
			throw new Error('The pending Treblo submission belongs to a different request or workspace.');
		const savedEditor = editorPath.test(new URL(state.workspace).pathname);
		const recovery = process.env.MIB_TREBLO_RESUME_PROJECT;
		const project = savedEditor ? state.workspace : recovery && workspaceUrl(recovery);
		if (!project || !editorPath.test(new URL(project).pathname))
			throw new Error('The brief already has a Treblo submission. Set MIB_TREBLO_RESUME_PROJECT to the existing Treblo project editor URL to recover it.');
		await rejectBlock(page, await page.goto(project, { waitUntil: 'domcontentloaded' }));
		await rejectGate(page);
		if (workspaceUrl(page.url()) !== project) throw new Error('Treblo opened a different project.');
		if (!savedEditor) {
			await verifyRecoveredProject(page, prompt, lyrics);
			state.workspace = project;
			publish(journal, state);
		}
	} else {
		if (process.env.MIB_TREBLO_RESUME_PROJECT)
			throw new Error('No pending Treblo submission exists for this brief and take.');
		const submit = await composer(page, prompt, lyrics, instrumental);
		await submit.click({ trial: true });
		await rejectGate(page);
		state = { request, workspace: createUrl };
		writeFileSync(journal, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
		// After the click, recover the same project even if the run is interrupted.
		await submit.click();
		await editor(page, state, journal);
	}
	const actions = await waitForTracks(page);
	const songs = [];
	for (const [index, action] of actions.entries()) songs.push(await downloadTrack(page, action, output + '-' + (index + 1) + '.wav', exportAudio));
	publish(output, { songs });
}

// ── One Chrome connection for many takes ────────────────────────────────────
// Chrome asks the user to approve every new debugging connection, and mib runs
// this adapter once per brief. With MIB_TREBLO_CHROME=existing, the first run
// starts a holder in the background that connects once and runs every later
// login and take over a private socket. It stops after MIB_TREBLO_CHROME_IDLE_MIN
// idle minutes (default 30; 0 connects on every run), when Chrome closes the
// connection, or on `treblo.ts release`.

type Job = { action: string; prompt?: string; lyrics?: string; output?: string; instrumental?: boolean; resume?: string };

const holderDir = dirname(profile);
const holderSocket = join(holderDir, 'chrome.sock');
const holderLog = join(holderDir, 'chrome-holder.log');
const holderIdleMs = Number(process.env.MIB_TREBLO_CHROME_IDLE_MIN ?? 30) * 60_000;

async function runInExistingChrome(browser: Browser, job: Job, onPage?: (page: Page) => void) {
	const contexts = browser.contexts().filter(context => context.pages().some(page => workspaceUrl(page.url())));
	if (contexts.length !== 1)
		throw new Error('Open the signed-in Treblo creator at https://treblo.com/create in exactly one Chrome profile.');
	const [context] = contexts;
	const page = await context.newPage();
	onPage?.(page);
	page.setDefaultTimeout(15_000);
	try {
		if (job.action === 'login') {
			await rejectBlock(page, await page.goto(createUrl, { waitUntil: 'domcontentloaded' }));
			await page.getByRole('button', { name: 'Model', exact: true }).filter({ visible: true }).waitFor();
			await rejectGate(page);
			console.log('Treblo creator opened using the existing Chrome session.');
			return;
		}
		const session = await browser.newBrowserCDPSession();
		try {
			await generate(page, job.prompt!, job.lyrics, job.output!, (tab, wav, file) => exportInExistingChrome(session, tab, wav, file), !!job.instrumental);
		} finally {
			await session.detach().catch(() => {});
		}
	} finally {
		await page.close().catch(() => {});
	}
}

const dial = () => new Promise<Socket>((ok, fail) => {
	const socket = createConnection(holderSocket);
	socket.once('connect', () => ok(socket));
	socket.once('error', fail);
});

/** Newline-delimited JSON in both directions. */
function lines(socket: Socket, each: (message: any) => void) {
	let buffer = '';
	socket.setEncoding('utf8');
	socket.on('data', (chunk: string) => {
		buffer += chunk;
		for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
			const line = buffer.slice(0, i);
			buffer = buffer.slice(i + 1);
			if (line.trim()) each(JSON.parse(line));
		}
	});
}

async function hold() {
	mkdirSync(holderDir, { recursive: true, mode: 0o700 });
	if (await dial().then(socket => (socket.destroy(), true), () => false)) return;
	rmSync(holderSocket, { force: true });
	const browser = await connectToChrome(process.env.MIB_TREBLO_CHROME_DATA_DIR);
	let idle: ReturnType<typeof setTimeout> | undefined;
	const stop = async () => {
		clearTimeout(idle);
		server.close();
		rmSync(holderSocket, { force: true });
		await browser.close().catch(() => {});
		process.exit(0);
	};
	const arm = () => {
		clearTimeout(idle);
		idle = setTimeout(stop, holderIdleMs);
	};
	browser.on('disconnected', () => {
		rmSync(holderSocket, { force: true });
		process.exit(0);
	});
	let queue = Promise.resolve();
	const serve = async (socket: Socket, job: Job) => {
		clearTimeout(idle);
		const send = (message: object) => socket.writable && socket.write(JSON.stringify(message) + '\n');
		if (job.action === 'release') {
			send({ ok: true });
			socket.end();
			return stop();
		}
		const { log, error } = console;
		console.log = (...args: unknown[]) => send({ out: format(...args) });
		console.error = (...args: unknown[]) => send({ err: format(...args) });
		const resume = process.env.MIB_TREBLO_RESUME_PROJECT;
		if (job.resume) process.env.MIB_TREBLO_RESUME_PROJECT = job.resume;
		else delete process.env.MIB_TREBLO_RESUME_PROJECT;
		// Stopping the run (Ctrl-C) closes its socket: close its tab so the take stops too.
		let page: Page | undefined;
		const abandon = () => page?.close().catch(() => {});
		socket.once('close', abandon);
		try {
			await runInExistingChrome(browser, job, p => (page = p));
			send({ ok: true });
		} catch (e) {
			send({ error: e instanceof Error ? e.message : String(e) });
		} finally {
			socket.off('close', abandon);
			console.log = log;
			console.error = error;
			if (resume) process.env.MIB_TREBLO_RESUME_PROJECT = resume;
			else delete process.env.MIB_TREBLO_RESUME_PROJECT;
			socket.end();
			arm();
		}
	};
	const server = createServer(socket => {
		socket.on('error', () => {});
		let taken = false;
		lines(socket, job => {
			if (taken) return;
			taken = true;
			queue = queue.then(() => serve(socket, job));
		});
	});
	await new Promise<void>(ok => server.listen(holderSocket, ok));
	chmodSync(holderSocket, 0o600);
	console.log(`Holding one Chrome connection for Treblo; idle limit ${holderIdleMs / 60_000} min.`);
	arm();
}

async function startHolder() {
	mkdirSync(holderDir, { recursive: true, mode: 0o700 });
	const log = openSync(holderLog, 'w', 0o600);
	const child = spawn(process.execPath, [import.meta.path, 'hold'], { detached: true, stdio: ['ignore', log, log], env: process.env });
	closeSync(log);
	let exited = false;
	child.once('exit', () => (exited = true));
	console.log('Connecting to regular Chrome once for this session. Allow the connection if Chrome asks.');
	const deadline = Date.now() + 3 * 60_000;
	while (Date.now() < deadline) {
		const socket = await dial().catch(() => undefined);
		if (socket) {
			child.unref();
			return socket;
		}
		if (exited) {
			const output = readFileSync(holderLog, 'utf8').trim().split('\n').filter(line => !line.startsWith('Connecting to regular Chrome'));
			throw new Error(output.at(-1) || 'Could not connect to Chrome.');
		}
		await Bun.sleep(500);
	}
	child.kill();
	throw new Error('Chrome did not approve the connection within 3 minutes.');
}

async function viaHolder(job: Job) {
	const socket = await dial().catch(() => startHolder());
	await new Promise<void>((ok, fail) => {
		let done = false;
		lines(socket, message => {
			if ('out' in message) console.log(message.out);
			else if ('err' in message) console.error(message.err);
			else {
				done = true;
				if (message.error) fail(new Error(message.error));
				else ok();
			}
		});
		socket.on('error', fail);
		socket.on('close', () => done || fail(new Error('The Chrome connection for Treblo closed before the run finished. Run it again to reconnect.')));
		socket.write(JSON.stringify(job) + '\n');
	});
	socket.end();
}

async function release() {
	const socket = await dial().catch(() => undefined);
	if (!socket) return console.log('No Treblo Chrome connection is open.');
	await new Promise<void>(ok => {
		lines(socket, () => ok());
		socket.once('end', ok);
		socket.once('close', ok);
		socket.write(JSON.stringify({ action: 'release' }) + '\n');
	});
	socket.destroy();
	console.log('Closed the Treblo Chrome connection.');
}

async function main() {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { prompt: { type: 'string' }, lyrics: { type: 'string' }, output: { type: 'string' }, instrumental: { type: 'boolean' } },
	});
	const [action] = positionals;
	if (action === 'hold') return hold();
	if (action === 'release') return release();
	if (action !== 'login' && (action !== 'generate' || !values.prompt?.trim() || !values.output))
		throw new Error('Usage: treblo.ts login | release | generate --prompt TEXT [--lyrics TEXT | --instrumental] --output PATH');
	if (values.instrumental && values.lyrics !== undefined) throw new Error('An instrumental takes no lyrics.');
	if (action === 'generate' && values.lyrics !== undefined && !values.lyrics.trim()) throw new Error('The provided lyrics are empty.');

	if (process.env.MIB_TREBLO_CHROME === 'existing') {
		const job: Job = { action, prompt: values.prompt, lyrics: values.lyrics, output: values.output && resolve(values.output), instrumental: !!values.instrumental, resume: process.env.MIB_TREBLO_RESUME_PROJECT };
		if (holderIdleMs <= 0) {
			const browser = await connectToChrome(process.env.MIB_TREBLO_CHROME_DATA_DIR);
			try {
				await runInExistingChrome(browser, job);
			} finally {
				await browser.close();
			}
		} else await viaHolder(job);
		return;
	}

	const shared = process.env.MIB_TREBLO_CHROME === 'dedicated' || hasMibChrome();
	if (!shared) mkdirSync(profile, { recursive: true, mode: 0o700 });
	const context = shared
		? await openMibChrome()
		: await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, acceptDownloads: true });
	try {
		const page = context.pages()[0] ?? await context.newPage();
		page.setDefaultTimeout(15_000);
		if (action === 'login') {
			await rejectBlock(page, await page.goto(origin + '/login?redirectUrl=/create', { waitUntil: 'domcontentloaded' }));
			if (!workspaceUrl(page.url())) {
				console.log('Sign in to Treblo in the Chrome window. The CLI will save the browser session when the creator opens.');
			}
			await Promise.race([
				page.waitForURL(url => !!workspaceUrl(url.href), { timeout: 5 * 60_000, waitUntil: 'domcontentloaded' }),
				page.getByText(blockMessage).filter({ visible: true }).first().waitFor({ timeout: 5 * 60_000 }),
			]);
			await rejectBlock(page);
			await page.getByRole('button', { name: 'Model', exact: true }).filter({ visible: true }).waitFor();
			await rejectGate(page);
			console.log('Treblo creation workspace opened. Browser session saved.');
			return;
		}
		await generate(page, values.prompt!, values.lyrics, values.output!, exportInDedicatedChrome, !!values.instrumental);
	} finally {
		await context.close();
	}
}

if (import.meta.main) {
	await main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}
