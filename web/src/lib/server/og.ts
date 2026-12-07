// Link preview images (Open Graph, 1200 × 630) for model and maker pages, in the
// style of the site's own og.png: drawn with satori (layout to SVG) and resvg
// (SVG to PNG) on the server, from the same catalog data the pages show.
// Node's type definitions aren't installed (as in vite.config.ts); this file runs in Node.
// @ts-expect-error -- see above
import { readFileSync, existsSync } from 'node:fs';
// @ts-expect-error -- see above
import { createRequire } from 'node:module';
// @ts-expect-error -- see above
import { join } from 'node:path';
import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

declare const process: { cwd(): string };

const require = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(require.resolve(`${pkg}/files/${file}`));

let ready: Promise<void> | null = null;
let fonts: { name: string; data: Uint8Array; weight: 400 | 600; style: 'normal' | 'italic' }[] = [];
function setup() {
	ready ??= (async () => {
		// Once per process: a module reloaded in development finds it already started.
		await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'))).catch((e: Error) => {
			if (!/already initialized/i.test(e.message)) throw e;
		});
		// Satori reads TTF, OTF and WOFF, not WOFF2: the static (non-variable) font packages have WOFF.
		fonts = [
			{ name: 'Inter Tight', data: font('@fontsource/inter-tight', 'inter-tight-latin-400-normal.woff'), weight: 400, style: 'normal' },
			{ name: 'Inter Tight', data: font('@fontsource/inter-tight', 'inter-tight-latin-600-normal.woff'), weight: 600, style: 'normal' },
			{ name: 'Instrument Serif', data: font('@fontsource/instrument-serif', 'instrument-serif-latin-400-normal.woff'), weight: 400, style: 'normal' },
			{ name: 'Instrument Serif', data: font('@fontsource/instrument-serif', 'instrument-serif-latin-400-italic.woff'), weight: 400, style: 'italic' },
			{ name: 'JetBrains Mono', data: font('@fontsource/jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff'), weight: 400, style: 'normal' }
		];
	})().catch((e) => {
		ready = null;
		throw e;
	});
	return ready;
}

// The site's dark palette (app.css).
const C = { bg: '#0e0e10', ink: '#edebe5', ink2: '#c9c6bd', muted: '#96938a', line: '#2b2b30', signal: '#ff6a3d' };

/** A logo file from /logos as a data URL: from static/ in development, the built client in production. */
function logoData(file?: string | null): string | null {
	if (!file || !/^[\w.-]+\.(png|svg|webp|jpe?g)$/.test(file)) return null;
	for (const dir of ['static/logos', 'build/client/logos']) {
		const p = join(process.cwd(), dir, file);
		if (!existsSync(p)) continue;
		const type = file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.webp') ? 'image/webp' : file.endsWith('.png') ? 'image/png' : 'image/jpeg';
		return `data:${type};base64,${base64(readFileSync(p))}`;
	}
	return null;
}

function base64(b: Uint8Array) {
	let s = '';
	for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
	return btoa(s);
}

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: unknown[]): Node => ({
	type,
	props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children.filter((c) => c != null && c !== false) }
});

const mark = (): Node => ({
	type: 'svg',
	props: {
		width: 38,
		height: 38,
		viewBox: '0 0 28 28',
		children: [
			[2, 14, 12],
			[7.5, 6, 20],
			[13, 10, 16],
			[18.5, 2, 24],
			[24, 17, 9]
		].map(([x, y, hh], i) => ({ type: 'rect', props: { x, y, width: 3, height: hh, rx: 1.5, fill: i === 4 ? C.signal : C.ink } }))
	}
});

export interface Card {
	/** Small capitals above the name: "Model · Suno", "Maker". */
	eyebrow: string;
	name: string;
	logo?: string | null;
	/** One line under the name: what it is. */
	facts: string[];
	/** The headline result, in the signal colour; or a muted note when there is none. */
	highlight?: string;
	note?: string;
	/** The site's domain, bottom right (platforms show the full link themselves). */
	address: string;
}

function layout(c: Card): Node {
	const logo = logoData(c.logo);
	const vector = c.logo?.endsWith('.svg');
	const size = c.name.length <= 14 ? 112 : c.name.length <= 22 ? 92 : c.name.length <= 32 ? 74 : 60;
	return h(
		'div',
		{
			width: 1200,
			height: 630,
			boxSizing: 'border-box', // the padding is inside the 630 px, not added to it
			flexDirection: 'column',
			justifyContent: 'space-between',
			padding: '72px 80px 64px',
			backgroundColor: C.bg,
			backgroundImage: 'radial-gradient(circle at 100% 0%, rgba(255,106,61,0.22), rgba(14,14,16,0) 55%)',
			color: C.ink,
			fontFamily: 'Inter Tight'
		},
		h(
			'div',
			{ alignItems: 'center', gap: 16, fontSize: 32, fontWeight: 600 },
			mark(),
			h('div', { gap: 9, alignItems: 'baseline' }, 'Music Intelligence', h('span', { fontFamily: 'Instrument Serif', fontStyle: 'italic', fontWeight: 400, fontSize: 36 }, 'Benchmark'))
		),
		h(
			'div',
			{ flexDirection: 'column', gap: 22 },
			h('div', { fontFamily: 'JetBrains Mono', fontSize: 24, letterSpacing: 4, color: C.muted, textTransform: 'uppercase' }, c.eyebrow),
			h(
				'div',
				{ alignItems: 'center', gap: 36 },
				logo
					? h(
							'div',
							{
								width: 132,
								height: 132,
								flexShrink: 0,
								borderRadius: 30,
								overflow: 'hidden',
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: vector ? '#ffffff' : 'transparent'
							},
							{ type: 'img', props: { src: logo, width: vector ? 100 : 132, height: vector ? 100 : 132, style: { objectFit: 'contain' } } }
						)
					: null,
				h('div', { fontFamily: 'Instrument Serif', fontSize: size, lineHeight: 1.02, maxWidth: logo ? 860 : 1040 }, c.name)
			),
			c.facts.length ? h('div', { fontSize: 30, color: C.ink2 }, c.facts.join('  ·  ')) : null
		),
		h(
			'div',
			{ justifyContent: 'space-between', alignItems: 'flex-end', gap: 40 },
			c.highlight
				? h('div', { fontSize: 34, fontWeight: 600, color: C.signal, maxWidth: 760 }, c.highlight)
				: h('div', { fontSize: 30, color: C.muted, maxWidth: 760 }, c.note ?? ''),
			h('div', { fontFamily: 'JetBrains Mono', fontSize: 26, color: C.ink2 }, c.address)
		)
	);
}

/** Rendered images, by their content: a page's image is only drawn again when what it shows changes. */
const cache = new Map<string, Uint8Array>();

export async function render(card: Card): Promise<Uint8Array> {
	const key = JSON.stringify(card);
	const hit = cache.get(key);
	if (hit) return hit;
	await setup();
	const svg = await satori(layout(card) as never, { width: 1200, height: 630, fonts });
	const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
	if (cache.size > 400) cache.delete(cache.keys().next().value!);
	cache.set(key, png);
	return png;
}

export const pngResponse = (png: Uint8Array) =>
	new Response(png as BodyInit, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } });
