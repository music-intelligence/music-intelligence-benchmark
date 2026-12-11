import { existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { CDPSession, Page } from 'playwright';
import { connectToChrome, hasMibChrome, mibChromeReadyFile, openMibChrome } from '../adapters/chrome.ts';
import { findFile, generationDir, readManifest, writeManifest, type ManifestEntry } from './audio.ts';
import { fail } from './env.ts';

const origin = 'https://suno.com';
const library = origin + '/me';
const songPath = /^\/song\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i;
const toolkitButton = /^Download via Suno Toolkit \(does not count against limit\)$/i;
const toolkitLibrary = 'chrome-extension://cbinfbjojidpdefinlgihmogjffnldim/library.html';
const toolkitStore = 'https://chromewebstore.google.com/detail/suno-toolkit-generate%E3%83%BBupl/cbinfbjojidpdefinlgihmogjffnldim';

type QueuedTake = { entry: ManifestEntry; id: string; url: string; stem: string; recordPath: string };

export async function setupSunoChrome() {
	const context = await openMibChrome().catch(error =>
		fail(`Could not open MIB's Suno Chrome profile: ${String(error).split('\n')[0]}`));
	try {
		const page = context.pages()[0] ?? await context.newPage();
		await page.goto(library, { waitUntil: 'domcontentloaded' });
		const toolkit = page.getByRole('button', { name: toolkitButton }).filter({ visible: true }).first();
		if (!await toolkit.waitFor({ timeout: 4_000 }).then(() => true, () => false)) {
			const store = await context.newPage();
			await store.goto(toolkitStore, { waitUntil: 'domcontentloaded' });
			console.log('In the MIB Chrome window, install Suno Toolkit, sign in to Suno, then open or reload your Suno Library.');
			await toolkit.waitFor({ timeout: 10 * 60_000 }).catch(() =>
				fail('Setup did not find the Toolkit button in Suno Library. Sign in, enable Toolkit’s Suno integration, and rerun setup.'));
		}
		writeFileSync(mibChromeReadyFile(), 'ready\n', { mode: 0o600 });
		console.log('Suno Library and Toolkit are ready. Normal Suno generation will now use this dedicated Chrome profile.');
	} finally {
		await context.close();
	}
}

async function playbackChrome() {
	if (!process.env.MIB_SUNO_CHROME_DATA_DIR && process.env.MIB_SUNO_CHROME !== 'existing' && hasMibChrome()) {
		const context = await openMibChrome();
		return { context, close: () => context.close() };
	}
	const browser = await connectToChrome(process.env.MIB_SUNO_CHROME_DATA_DIR);
	const contexts = browser.contexts().filter(context => context.pages().some(page => URL.parse(page.url())?.origin === origin));
	if (contexts.length === 1) return { context: contexts[0], close: () => browser.close() };
	await browser.close();
	fail('Open a signed-in Suno tab in exactly one Chrome profile, or run ./mib systems browser suno to set up a dedicated profile.');
}

function queuedTake(root: string, entry: ManifestEntry): QueuedTake {
	const stem = join(root, entry.file.replace(/\.[a-z0-9]+$/i, ''));
	const recordPath = stem + '.json';
	if (!existsSync(recordPath)) fail(`${entry.brief} t${entry.take} has no MCP generation record`);
	const record = JSON.parse(readFileSync(recordPath, 'utf8'));
	const pending = record.pending_audio?.find((song: { take: number }) => song.take === entry.take);
	const url = typeof pending?.url === 'string' ? URL.parse(pending.url) : null;
	const id = url && songPath.exec(url.pathname)?.[1];
	if (record.method !== 'mcp' || record.system !== entry.system || record.brief !== entry.brief ||
		!url || url.origin !== origin || !id || pending.id !== id)
		fail(`${entry.brief} t${entry.take} has no matching Suno song in its MCP record`);
	return { entry, id, url: origin + '/song/' + id, stem, recordPath };
}

async function libraryPlaybackButton(page: Page, take: QueuedTake) {
	if (page.url() !== toolkitLibrary) {
		await page.goto(toolkitLibrary, { waitUntil: 'domcontentloaded' }).catch(() =>
			fail('Could not open Suno Toolkit Library. Check that Toolkit is installed in this Chrome profile.'));
	}
	const details = page.locator(`tr[data-id="${take.id}"]`).getByRole('button', { name: /^Open the details of / });
	if (!await details.waitFor({ timeout: 3_000 }).then(() => true, () => false)) {
		const search = page.getByRole('searchbox', { name: 'Search title, styles, lyrics', exact: true });
		await search.fill(take.id, { timeout: 60_000 }).catch(() =>
			fail('Toolkit Library did not load. Check the Suno sign-in in this Chrome profile.'));
		if (!await details.waitFor({ timeout: 4_000 }).then(() => true, () => false)) {
			const update = page.getByRole('button', { name: 'Update', exact: true });
			if (await update.isEnabled()) await update.click();
			await search.fill(take.id);
		}
	}
	await details.waitFor({ timeout: 45_000 }).catch(() =>
		fail(`Suno Toolkit Library did not find queued song ${take.id}. Check that the signed-in Suno account owns it and that Library filters are clear.`));
	if (await details.count() !== 1) fail(`Toolkit showed multiple matches for queued song ${take.id}.`);
	await details.click();
	const song = page.getByRole('link', { name: 'Open on Suno', exact: true });
	const href = await song.getAttribute('href');
	if (!href || URL.parse(href, origin)?.href !== take.url)
		fail('Toolkit opened a different song. No playback file was saved.');
	const picker = page.getByRole('button', { name: 'Choose the download format', exact: true });
	await picker.click();
	await page.getByRole('menu', { name: 'Download format', exact: true })
		.getByRole('menuitemradio', { name: 'M4A', exact: true }).click();
	return page.getByRole('button', { name: 'Download', exact: true }).filter({ visible: true });
}

async function toolkitFile(page: Page, session: CDPSession, take: QueuedTake) {
	const button = await libraryPlaybackButton(page, take);
	const tab = await page.context().newCDPSession(page);
	const { targetInfo } = await tab.send('Target.getTargetInfo').finally(() => tab.detach());
	const browserContextId: string | undefined = targetInfo.browserContextId;
	const directory = mkdtempSync(join(dirname(take.stem), '.suno-playback-'));
	let saved = false;
	try {
		await session.send('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: directory });
		await button.click({ timeout: 5_000 });
		const deadline = Date.now() + 90_000;
		while (Date.now() < deadline) {
			const files = readdirSync(directory);
			const ready = files.filter(file => extname(file).toLowerCase() === '.m4a');
			if (ready.length > 1) fail('Chrome saved several audio files while exporting one Suno take. The files were left in the staging folder.');
			if (ready.length === 1 && files.length === 1) {
				const file = join(directory, ready[0]);
				const probe = Bun.spawnSync(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', file]);
				if (probe.exitCode !== 0 || !probe.stdout.toString().trim()) fail('The Toolkit file is not readable audio.');
				const format = 'm4a';
				const destination = take.stem + '.' + format;
				if (findFile(dirname(destination), basename(destination))) fail('An audio file already exists for this take.');
				const record = JSON.parse(readFileSync(take.recordPath, 'utf8'));
				const source = { kind: 'suno_playback', method: 'Suno Toolkit Library in Chrome', url: take.url, format, encoding: 'as_served' };
				record.audio_source = source;
				writeFileSync(take.recordPath + '.tmp', JSON.stringify(record, null, 2) + '\n');
				renameSync(take.recordPath + '.tmp', take.recordPath);
				// Publish only after recording provenance. Never replace an existing take.
				linkSync(file, destination);
				take.entry.settings = { ...take.entry.settings, audio_source: source };
				take.entry.file = take.entry.file.replace(/\.[a-z0-9]+$/i, '.' + format);
				saved = true;
				return { directory, file };
			}
			await Bun.sleep(750);
		}
		fail('Chrome did not save an M4A from Toolkit Library within 90 seconds.');
	} finally {
		await session.send('Browser.setDownloadBehavior', { browserContextId, behavior: 'default' }).catch(() => {});
		if (readdirSync(directory).length === 0) rmdirSync(directory);
		else if (!saved) console.error(`Chrome left files in ${directory}`);
	}
}

export async function sunoPlayback(experiment: string, selected: (entry: ManifestEntry) => boolean): Promise<ManifestEntry[]> {
	const manifest = readManifest(experiment);
	const root = generationDir(experiment);
	const candidates = manifest.outputs.filter(entry => entry.status === 'generated' && selected(entry));
	const pending = candidates
		.filter(entry => !findFile(root, entry.file))
		.map(entry => queuedTake(root, entry));

	// Use existing audio, including playback files saved before an interruption.
	const captured = new Set(candidates.filter(entry => {
		if (!findFile(root, entry.file)) return false;
		const path = join(root, entry.file.replace(/\.[a-z0-9]+$/i, '.json'));
		const source = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).audio_source : undefined;
		if (source?.kind === 'suno_playback') entry.settings = { ...entry.settings, audio_source: source };
		return true;
	}));
	let failure: unknown;
	if (pending.length) try {
		const { context, close } = await playbackChrome();
		try {
			const browser = context.browser();
			if (!browser) fail('Chrome did not make its download controls available.');
			const page = await context.newPage();
			page.setDefaultTimeout(15_000);
			const session = await browser.newBrowserCDPSession();
			try {
				for (const take of pending) {
					console.log(`${take.entry.system} ${take.entry.brief} t${take.entry.take} · saving Toolkit playback`);
					const saved = await toolkitFile(page, session, take);
					writeManifest(manifest, [take.entry]);
					captured.add(take.entry);
					console.log(`  saved ${take.entry.file}`);
					unlinkSync(saved.file);
					if (readdirSync(saved.directory).length === 0) rmdirSync(saved.directory);
				}
			} finally {
				await session.detach().catch(() => {});
				await page.close();
			}
		} finally {
			await close();
		}
	} catch (error) {
		failure = error;
	}
	if (captured.size) {
		for (const entry of captured) entry.status = 'done';
		writeManifest(manifest, [...captured]);
	}
	if (failure) {
		console.error('Suno takes are still queued. Rerun the same generate command to resume.');
		fail(failure instanceof Error ? failure.message : String(failure));
	}
	return [...captured];
}
