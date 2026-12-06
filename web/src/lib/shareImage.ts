/**
 * A benchmark's leaderboard drawn as an image to share on social networks, made
 * in the browser on a canvas (nothing is uploaded). Each rated system is a row:
 * rank, maker logo, name, weights, and its rating as a dot on its 95% interval.
 * Ratings have no true zero, so they are drawn as positions, never as bars.
 */
import { systemLabel, type LeaderboardRow, type System } from '#lib/api.ts';

export type ShareFormat = 'wide' | 'square';
export type ShareTheme = 'dark' | 'light';

/** Wide suits X, LinkedIn, Bluesky and link previews; square suits Instagram and Threads. */
export const FORMATS: Record<ShareFormat, { w: number; h: number; rows: number }> = {
	wide: { w: 1200, h: 675, rows: 6 },
	square: { w: 1080, h: 1080, rows: 10 }
};

// The site's own tokens (app.css), so the image looks like the page it came from.
const THEMES = {
	dark: { bg: '#0e0e10', surface: '#161619', ink: '#edebe5', ink2: '#c9c6be', muted: '#96938a', line: '#2b2b30', signal: '#ff6a3d', ok: '#3ccf9f', tile: '#26262b' },
	light: { bg: '#f3f0e8', surface: '#faf8f3', ink: '#17161a', ink2: '#3a3833', muted: '#6c685f', line: '#d9d3c6', signal: '#ff4d1f', ok: '#13876a', tile: '#e4dfd3' }
};

const SANS = '"Inter Tight Variable", ui-sans-serif, system-ui, sans-serif';
const SERIF = '"Instrument Serif", ui-serif, Georgia, serif';
const MONO = '"JetBrains Mono Variable", ui-monospace, Menlo, monospace';

export interface ShareInput {
	code: string;
	title: string;
	url: string;
	votesRated: number;
	computedAt: string;
	rows: LeaderboardRow[];
	systems: Record<string, System>;
}

const logoCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadLogo(file: string): Promise<HTMLImageElement | null> {
	if (!logoCache.has(file))
		logoCache.set(
			file,
			new Promise((resolve) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => resolve(null);
				img.src = `/logos/${file}`;
			})
		);
	return logoCache.get(file)!;
}

/** The text cut to fit maxWidth, with an ellipsis. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
	if (ctx.measureText(text).width <= maxWidth) return text;
	let t = text;
	while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
	return t.trimEnd() + '…';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
}

/** Draws the image on the canvas (sized for the format, at 2× for sharp text). */
export async function drawShareImage(canvas: HTMLCanvasElement, input: ShareInput, format: ShareFormat, theme: ShareTheme) {
	const { w, h, rows: maxRows } = FORMATS[format];
	const c = THEMES[theme];
	const scale = 2;
	canvas.width = w * scale;
	canvas.height = h * scale;
	const ctx = canvas.getContext('2d')!;
	ctx.setTransform(scale, 0, 0, scale, 0, 0);

	await Promise.all([
		document.fonts.load(`40px ${SERIF}`),
		document.fonts.load(`600 20px ${SANS}`),
		document.fonts.load(`400 20px ${SANS}`),
		document.fonts.load(`16px ${MONO}`)
	]).catch(() => {});
	const rated = input.rows.filter((r) => r.rating != null).slice(0, maxRows);
	const logos = await Promise.all(rated.map((r) => (input.systems[r.system]?.logo ? loadLogo(input.systems[r.system]!.logo!) : Promise.resolve(null))));

	const pad = format === 'wide' ? 56 : 64;
	ctx.fillStyle = c.bg;
	ctx.fillRect(0, 0, w, h);
	ctx.textBaseline = 'alphabetic';

	// ── Masthead: the MIB mark and name, the benchmark's code ──
	let y = pad;
	const bars: [number, number, number][] = [
		[2, 14, 12],
		[7.5, 6, 20],
		[13, 10, 16],
		[18.5, 2, 24],
		[24, 17, 9]
	];
	bars.forEach(([bx, by, bh], i) => {
		ctx.fillStyle = i === 4 ? c.signal : c.ink;
		roundRect(ctx, pad + bx, y + by, 3, bh, 1.5);
		ctx.fill();
	});
	ctx.fillStyle = c.ink;
	ctx.font = `600 20px ${SANS}`;
	const brand = 'Music Intelligence ';
	ctx.fillText(brand, pad + 40, y + 21);
	const brandW = ctx.measureText(brand).width;
	ctx.font = `italic 22px ${SERIF}`;
	ctx.fillText('Benchmark', pad + 40 + brandW, y + 21);
	ctx.font = `500 15px ${MONO}`;
	const code = input.code;
	const cw = ctx.measureText(code).width + 22;
	ctx.strokeStyle = c.line;
	ctx.lineWidth = 1.5;
	roundRect(ctx, w - pad - cw, y - 1, cw, 30, 15);
	ctx.stroke();
	ctx.fillStyle = c.ink2;
	ctx.fillText(code, w - pad - cw + 11, y + 19);

	// ── Title and what the ranking stands on ──
	y += format === 'wide' ? 96 : 120;
	ctx.fillStyle = c.ink;
	ctx.font = `${format === 'wide' ? 54 : 64}px ${SERIF}`;
	ctx.fillText(fit(ctx, input.title, w - pad * 2), pad, y);
	y += format === 'wide' ? 34 : 42;
	ctx.fillStyle = c.muted;
	ctx.font = `500 15px ${MONO}`;
	const date = new Date(input.computedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();
	ctx.fillText(`LEADERBOARD · ${input.votesRated} BLIND VOTES · ${date}`, pad, y);

	// ── Rows ──
	const footerH = 56;
	const top = y + (format === 'wide' ? 26 : 40);
	const rowH = Math.min(format === 'wide' ? 56 : 66, (h - pad - footerH - top) / Math.max(rated.length, 1));
	const rankW = 44;
	const logoS = Math.round(rowH * 0.56);
	const nameX = pad + rankW + logoS + 16;
	const ratingW = 70;
	const plotR = w - pad - ratingW - 12;
	const plotL = Math.max(nameX + (format === 'wide' ? 360 : 400), plotR - (format === 'wide' ? 520 : 380));
	const lo = Math.min(...rated.map((r) => r.ci_low ?? r.rating!)) - 15;
	const hi = Math.max(...rated.map((r) => r.ci_high ?? r.rating!)) + 15;
	const px = (v: number) => plotL + ((v - lo) / (hi - lo || 1)) * (plotR - plotL);

	rated.forEach((r, i) => {
		const s = input.systems[r.system];
		const rowTop = top + i * rowH;
		const mid = rowTop + rowH / 2;
		if (i > 0) {
			ctx.strokeStyle = c.line;
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.moveTo(pad, rowTop);
			ctx.lineTo(w - pad, rowTop);
			ctx.stroke();
		}
		// Rank
		ctx.fillStyle = r.rank === 1 ? c.ink : c.muted;
		ctx.font = `500 ${Math.round(rowH * 0.32)}px ${MONO}`;
		ctx.fillText(String(r.rank ?? '–'), pad, mid + rowH * 0.11);
		// Logo: an app icon fills its tile, a vector mark sits on a light tile, else the initial.
		const lx = pad + rankW;
		const ly = mid - logoS / 2;
		const img = logos[i];
		const svg = s?.logo?.endsWith('.svg');
		ctx.save();
		roundRect(ctx, lx, ly, logoS, logoS, logoS * 0.26);
		ctx.fillStyle = img && svg ? '#f4f2ec' : c.tile;
		ctx.fill();
		ctx.clip();
		if (img) {
			const m = svg ? logoS * 0.16 : 0;
			ctx.drawImage(img, lx + m, ly + m, logoS - m * 2, logoS - m * 2);
		} else {
			ctx.fillStyle = c.ink2;
			ctx.font = `600 ${Math.round(logoS * 0.5)}px ${SANS}`;
			const ch = ((s?.name ?? r.system).match(/[A-Za-z0-9]/)?.[0] ?? '?').toUpperCase();
			ctx.fillText(ch, lx + (logoS - ctx.measureText(ch).width) / 2, mid + logoS * 0.18);
		}
		ctx.restore();
		// Name, then the weights as words
		const open = s?.weights === 'open';
		ctx.font = `600 ${Math.round(rowH * 0.36)}px ${SANS}`;
		const badge = open ? 'Open weights' : '';
		const nameMax = plotL - nameX - 24 - (badge ? 120 : 0);
		const name = fit(ctx, systemLabel(s, r.system), nameMax);
		ctx.fillStyle = c.ink;
		ctx.fillText(name, nameX, mid + rowH * 0.12);
		if (badge) {
			const bx = nameX + ctx.measureText(name).width + 12;
			ctx.font = `500 ${Math.round(rowH * 0.22)}px ${SANS}`;
			const bw = ctx.measureText(badge).width + 16;
			const bh = rowH * 0.42;
			ctx.strokeStyle = theme === 'dark' ? 'rgba(60,207,159,0.45)' : 'rgba(19,135,106,0.45)';
			ctx.lineWidth = 1.2;
			roundRect(ctx, bx, mid - bh / 2, bw, bh, bh / 2);
			ctx.stroke();
			ctx.fillStyle = c.ok;
			ctx.fillText(badge, bx + 8, mid + rowH * 0.08);
		}
		// 95% interval (thin line) and the rating (dot)
		if (r.ci_low != null && r.ci_high != null) {
			ctx.strokeStyle = c.muted;
			ctx.globalAlpha = 0.55;
			ctx.lineWidth = 2;
			ctx.lineCap = 'round';
			ctx.beginPath();
			ctx.moveTo(px(r.ci_low), mid);
			ctx.lineTo(px(r.ci_high), mid);
			ctx.stroke();
			ctx.globalAlpha = 1;
		}
		ctx.fillStyle = c.signal;
		ctx.strokeStyle = c.bg;
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.arc(px(r.rating!), mid, Math.max(5, rowH * 0.11), 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		// Rating
		ctx.fillStyle = c.ink;
		ctx.font = `500 ${Math.round(rowH * 0.32)}px ${MONO}`;
		const val = String(Math.round(r.rating!));
		ctx.fillText(val, w - pad - ctx.measureText(val).width, mid + rowH * 0.11);
	});

	// ── Footer: where to see it all and vote ──
	const fy = h - pad + 6;
	ctx.strokeStyle = c.line;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(pad, fy - 34);
	ctx.lineTo(w - pad, fy - 34);
	ctx.stroke();
	ctx.font = `500 16px ${MONO}`;
	ctx.fillStyle = c.ink2;
	ctx.fillText(input.url.replace(/^https?:\/\//, ''), pad, fy);
	// Legend: the two marks, drawn as in the rows, each named in text.
	ctx.font = `400 15px ${SANS}`;
	const l2 = '95% interval';
	const l1 = 'Rating';
	let lx = w - pad - ctx.measureText(l2).width;
	ctx.fillStyle = c.muted;
	ctx.fillText(l2, lx, fy);
	lx -= 34;
	ctx.strokeStyle = c.muted;
	ctx.globalAlpha = 0.55;
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(lx, fy - 5);
	ctx.lineTo(lx + 26, fy - 5);
	ctx.stroke();
	ctx.globalAlpha = 1;
	lx -= 20 + ctx.measureText(l1).width;
	ctx.fillText(l1, lx, fy);
	ctx.fillStyle = c.signal;
	ctx.beginPath();
	ctx.arc(lx - 11, fy - 5, 5, 0, Math.PI * 2);
	ctx.fill();
}

/** The canvas as a PNG file. */
export function canvasFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
	return new Promise((resolve, reject) =>
		canvas.toBlob((b) => (b ? resolve(new File([b], name, { type: 'image/png' })) : reject(new Error('Could not make the image'))), 'image/png')
	);
}
