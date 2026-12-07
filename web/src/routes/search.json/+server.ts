// The command palette's index: every page worth jumping to, as one small list.
// Built from the API (cached for a minute), so new models and judges appear
// without a deploy; specification pages come from the build.
import { PUBLIC_SPEC_URL } from '$app/env/public';
import { AREA_LABEL, seriesHref } from '#lib/api.ts';
import { siteData } from '#lib/server/site.ts';
import type { SearchItem } from '#lib/search.ts';
import { DISCORD_URL } from '#lib/components/Seo.svelte';

const KIND: Record<string, string> = { model: 'Model', app: 'App', plugin: 'Plugin', library: 'Library' };

export async function GET({ fetch }) {
	const d = await siteData(fetch);
	const title = new Map(d.families.map((f) => [f.code, f.title]));
	const items: SearchItem[] = [];

	const page = (t: string, href: string, sub: string, terms = '') => items.push({ kind: 'page', title: t, href, sub, terms });
	page('Battle', '/battle', 'Listen to two tracks and vote', 'vote listen arena play');
	page('Benchmarks', '/benchmarks', 'All benchmarks and their leaderboards', 'leaderboards rankings');
	page('Models', '/models', 'Every model, app, plugin and library', 'catalog tools list apps plugins libraries');
	page('Compare', '/compare', 'Models side by side', 'versus vs');
	page('Community', '/community', 'Judges, the Discord and how to take part', 'judges leaderboard xp discord people join');
	page('Makers', '/vendors', 'Companies and labs behind the models', 'vendors companies');
	page('Rules', '/rules', 'How voting works and what counts', 'guidelines');
	page('Settings', '/settings', 'Your account and preferences', 'account profile');
	page('Home', '/', 'Leaderboards, latest results and how MIB works', 'start front main');
	page('Inference', '/inference', 'Running the open models: speed, hardware, GPU memory', 'speed fast time realtime gpu memory vram hardware open weights local inference performance');
	page('Data', '/data', 'Open data: votes, results and downloads', 'statistics stats numbers csv json download open aggregates');
	page('Your battles', '/battles', 'Every battle you voted in', 'history votes my');
	page('Your XP', '/xp', 'Your level, achievements and rewards', 'experience level achievements points');
	page('Sign in', '/signin', 'With a passkey or a linked account', 'log in login');
	page('Join', '/signup', 'Create an account so your votes count', 'sign up register account');
	// Personal and admin pages are added in the browser, from the signed-in account.
	items.push({ kind: 'page', title: 'Source code', href: 'https://github.com/music-intelligence/music-intelligence-benchmark', sub: 'On GitHub, MIT licence', terms: 'github code repository open source', external: true });
	items.push({ kind: 'page', title: 'Discord', href: DISCORD_URL, sub: 'Talk to the editors and other judges', terms: 'chat community help', external: true });

	for (const f of d.families) {
		const board = d.boards.find((b) => b.family.code === f.code)?.board;
		items.push({
			kind: 'benchmark',
			title: f.title,
			href: `/benchmarks/${f.slug}`,
			code: f.code,
			area: f.area,
			sub: `${AREA_LABEL[f.area]} · ${f.status === 'active' ? `live${board ? `, ${board.rows.length} systems` : ''}` : 'in preparation'}`,
			terms: 'benchmark leaderboard ranking',
			boost: f.status === 'active' ? 10 : 0
		});
	}

	for (const e of d.catalog) {
		const best = Object.entries(e.ratings).sort((a, b) => b[1].rating - a[1].rating)[0];
		const rank = best && best[1].rank ? `#${best[1].rank} in ${title.get(best[0]) ?? best[0]}` : '';
		items.push({
			kind: 'model',
			title: e.name,
			href: `/models/${e.id}`,
			logo: e.logo,
			sub: [e.vendorName, KIND[e.kind] ?? e.kind, rank || (e.status === 'announced' ? 'Announced' : '')].filter(Boolean).join(' · '),
			terms: [e.vendorName, e.vendor, e.id, e.meta.series, e.weights === 'open' ? 'open weights' : '', ...e.capabilities.map((c) => title.get(c) ?? '')].join(' '),
			boost: best ? 20 - Math.min(best[1].rank ?? 20, 20) + 5 : 0
		});
	}

	const series = new Map<string, typeof d.catalog>();
	for (const e of d.catalog) if (e.meta.series) series.set(e.meta.series, [...(series.get(e.meta.series) ?? []), e]);
	for (const [name, es] of series) {
		if (es.length < 2) continue; // a family of one is just its model
		const makers = [...new Set(es.map((e) => e.vendorName))];
		items.push({
			kind: 'family',
			title: name,
			href: seriesHref(name),
			logo: es[0].logo,
			sub: `${makers.join(' & ')} · ${es.length} models`,
			terms: [...makers, ...es.map((e) => e.name)].join(' '),
			boost: es.some((e) => Object.keys(e.ratings).length) ? 10 : 0
		});
	}

	for (const v of d.vendors) {
		items.push({
			kind: 'maker',
			title: v.name,
			href: `/vendors/${v.id}`,
			logo: v.meta?.logo ?? null,
			sub: `${v.models} model${v.models === 1 ? '' : 's'}`,
			terms: v.id
		});
	}

	for (const j of d.judges.filter((j) => j.battles > 0)) {
		items.push({ kind: 'judge', title: j.username, href: `/u/${j.username}`, sub: `Judge · ${j.battles} battle${j.battles === 1 ? '' : 's'}`, terms: 'judge' });
	}

	for (const doc of __MIB_SPEC_DOCS__) {
		items.push({ kind: 'spec', title: doc.title, href: `${PUBLIC_SPEC_URL}/${doc.id}`, sub: doc.description, terms: 'specification spec', external: true });
	}

	return new Response(JSON.stringify(items), {
		headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=600' }
	});
}
