/**
 * Live status lines at the bottom of the terminal: one per running take,
 * redrawn in place a few times a second. Anything printed with console.log or
 * console.error while they are up goes above them. Off when stdout is not a
 * terminal (logs and pipes get the plain lines only).
 *
 * While they are up, keys typed are swallowed instead of echoed: an echoed key
 * moves the cursor and the next redraw would land in the wrong rows. Ctrl-C
 * still interrupts the whole run, as it does without the lines.
 */
const tty = Boolean(process.stdout.isTTY) && !process.env.CI;
const rows = new Map<number, () => string>();
let next = 0;
let drawn = 0;
let shown = '';
let timer: ReturnType<typeof setInterval> | undefined;
const orig = { log: console.log, error: console.error };

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const width = () => Math.max(20, (process.stdout.columns ?? 100) - 1);

// Redraws never blank the lines first: each frame is written over the last one
// in place (cursor up, overwrite, clear the rest of each line), inside the
// terminal's synchronized-update mode where it has one, and only when the text
// changed. The cursor is hidden while the lines are up.
const SYNC_ON = '\x1b[?2026h';
const SYNC_OFF = '\x1b[?2026l';

function clear() {
	if (drawn) process.stdout.write(`${SYNC_ON}\x1b[${drawn}F\x1b[J`);
	drawn = 0;
	shown = '';
}

const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';

function frame() {
	const w = width();
	const spin = SPIN[Math.floor(Date.now() / 100) % SPIN.length];
	return [...rows.values()].map((render) => {
		let text = '';
		try {
			text = spin + render().replace(ANSI, '').replace(/[\r\n\t]+/g, ' ');
		} catch {}
		return text.length > w ? text.slice(0, w - 1) + '…' : text;
	});
}

function draw(force = false) {
	const lines = frame();
	const text = lines.join('\n');
	if (!force && text === shown && lines.length === drawn) return;
	let out = SYNC_ON + (drawn ? `\x1b[${drawn}F` : '');
	for (const l of lines) out += l + '\x1b[K\n';
	if (lines.length < drawn) out += '\x1b[J';
	process.stdout.write(out + SYNC_OFF);
	drawn = lines.length;
	shown = text;
}

function around<T extends (...a: any[]) => void>(f: T) {
	return (...a: unknown[]) => {
		clear();
		f(...a);
		draw(true);
	};
}

const keys = Boolean(process.stdin.isTTY);
const restore = () => {
	process.stdout.write(SYNC_OFF + '\x1b[?25h');
	if (keys) process.stdin.setRawMode(false);
};
const onSigint = () => {
	clear();
	restore();
	process.exit(130);
};
// Raw mode: keys reach us instead of the screen. Ctrl-C (0x03) is passed on as
// SIGINT to the whole process group, so the running command stops too.
const onKey = (d: Buffer) => {
	if (d.includes(3)) process.kill(0, 'SIGINT');
};

/** Show a status line until the returned function is called. */
export function track(render: () => string): () => void {
	if (!tty) return () => {};
	const id = next++;
	rows.set(id, render);
	if (!timer) {
		console.log = around(orig.log);
		console.error = around(orig.error);
		process.stdout.write('\x1b[?25l');
		if (keys) {
			process.stdin.setRawMode(true);
			process.stdin.on('data', onKey);
			process.stdin.resume();
		}
		process.on('exit', restore);
		process.on('SIGINT', onSigint);
		timer = setInterval(draw, 100);
	}
	draw(true);
	return () => {
		if (!rows.delete(id)) return;
		if (rows.size) return draw(true);
		clear();
		restore();
		if (keys) {
			process.stdin.off('data', onKey);
			process.stdin.pause();
		}
		process.off('exit', restore);
		process.off('SIGINT', onSigint);
		clearInterval(timer);
		timer = undefined;
		console.log = orig.log;
		console.error = orig.error;
	};
}

/** 12/48 or 45% in a log line, as a fraction. */
export function progressOf(line: string): number | undefined {
	const pct = line.match(/(\d{1,3}(?:\.\d+)?)\s?%/);
	if (pct && Number(pct[1]) <= 100) return Number(pct[1]) / 100;
	const of = line.match(/(?:^|[\s[(])(\d+)\s?\/\s?(\d+)(?=$|[\s\]),:])/);
	if (of && Number(of[2]) > 1 && Number(of[1]) <= Number(of[2])) return Number(of[1]) / Number(of[2]);
	return undefined;
}

export function bar(f: number, cells = 12) {
	const eighths = Math.round(Math.max(0, Math.min(1, f)) * cells * 8);
	const full = Math.floor(eighths / 8);
	const part = eighths % 8 ? '▏▎▍▌▋▊▉'[(eighths % 8) - 1] : '';
	return '▕' + '█'.repeat(full) + part + ' '.repeat(cells - full - (part ? 1 : 0)) + '▏';
}

export function elapsed(ms: number) {
	const s = Math.floor(ms / 1000);
	return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}
