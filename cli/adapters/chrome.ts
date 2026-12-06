import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

// Keep the directory used by the original Suno setup so its session and Toolkit persist.
const mibChromeConfig = () => join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'mib', 'suno');
export const mibChromeReadyFile = () => join(mibChromeConfig(), 'chrome-ready');
export const hasMibChrome = () => existsSync(mibChromeReadyFile());

export async function openMibChrome() {
	const profile = join(mibChromeConfig(), 'chrome');
	mkdirSync(profile, { recursive: true, mode: 0o700 });
	return chromium.launchPersistentContext(profile, {
		channel: 'chrome',
		headless: false,
		acceptDownloads: true,
		ignoreDefaultArgs: ['--disable-extensions'],
	});
}

export async function connectToChrome(profileDir?: string) {
	const dataDir = profileDir ??
		(process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'Google', 'Chrome') : undefined);
	const portFile = dataDir && join(dataDir, 'DevToolsActivePort');
	if (!portFile || !existsSync(portFile))
		throw new Error('No Chrome debugging session is available. Enable it in chrome://inspect/#remote-debugging and allow the connection in Chrome.');
	let endpoint: string;
	try {
		endpoint = readFileSync(portFile, 'utf8');
	} catch (error) {
		if (['EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? ''))
			throw new Error('macOS denied access to Chrome’s debugging endpoint. Run the existing-session command from the terminal you used to approve the Chrome connection.');
		throw error;
	}
	const [port, path] = endpoint.trim().split(/\r?\n/);
	if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535 ||
		!/^\/devtools\/browser\/[a-f0-9-]+$/i.test(path ?? ''))
		throw new Error('Chrome did not publish a valid local debugging address.');
	console.log('Connecting to regular Chrome. Allow the connection if Chrome asks.');
	try {
		return await chromium.connectOverCDP(`ws://127.0.0.1:${port}${path}`, { noDefaults: true, isLocal: true });
	} catch (error) {
		const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
		if (message.includes('ECONNREFUSED'))
			throw new Error(`Chrome is not listening on its saved debugging port (${port}). In your signed-in Chrome window, open chrome://inspect/#remote-debugging and enable remote debugging. If it is already enabled, turn it off and back on, then retry and approve Chrome’s prompt.`);
		throw new Error(`${message} Check Chrome’s remote debugging setting and approve the connection if prompted.`);
	}
}

