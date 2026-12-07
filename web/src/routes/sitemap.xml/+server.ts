// Every public page, for search engines. Built from the API on each request
// (cached for an hour), so new models and benchmarks appear without a deploy.
import { siteData } from '#lib/server/site.ts';
import { seriesHref } from '#lib/api.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function GET({ fetch, url }) {
	const d = await siteData(fetch);
	const updated = new Map(d.boards.filter((b) => b.board).map((b) => [b.family.slug, b.board!.computedAt.slice(0, 10)]));
	const latest = [...updated.values()].sort().at(-1);
	// Catalog pages change when their declaration does (its last commit, from mib sync);
	// a maker's page when any of its models does.
	const day = (iso?: string) => iso?.slice(0, 10);
	const makerUpdated = new Map<string, string>();
	for (const e of d.catalog) {
		const u = day(e.meta.updated);
		if (u && u > (makerUpdated.get(e.vendor) ?? '')) makerUpdated.set(e.vendor, u);
	}
	const pages: { path: string; lastmod?: string; priority: number; changefreq: string }[] = [
		{ path: '/', priority: 1, changefreq: 'daily', lastmod: latest },
		{ path: '/benchmarks', priority: 0.9, changefreq: 'daily', lastmod: latest },
		{ path: '/battle', priority: 0.8, changefreq: 'weekly' },
		{ path: '/models', priority: 0.8, changefreq: 'weekly' },
		{ path: '/compare', priority: 0.6, changefreq: 'weekly' },
		{ path: '/vendors', priority: 0.6, changefreq: 'weekly' },
		{ path: '/data', priority: 0.6, changefreq: 'daily' },
		{ path: '/inference', priority: 0.6, changefreq: 'daily' },
		{ path: '/community', priority: 0.5, changefreq: 'daily' },
		{ path: '/rules', priority: 0.4, changefreq: 'monthly' },
		{ path: '/signup', priority: 0.5, changefreq: 'monthly' },
		...d.families.map((f) => ({
			path: `/benchmarks/${f.slug}`,
			priority: f.status === 'active' ? 0.9 : 0.6,
			changefreq: f.status === 'active' ? 'daily' : 'monthly',
			lastmod: updated.get(f.slug)
		})),
		...[...new Set(d.catalog.map((e) => e.meta.series).filter((x): x is string => !!x))].map((s) => ({ path: seriesHref(s), priority: 0.6, changefreq: 'weekly' })),
		...d.catalog.map((e) => ({ path: `/models/${e.id}`, priority: e.benchmarked.length ? 0.7 : 0.5, changefreq: 'weekly', lastmod: day(e.meta.updated) })),
		...d.vendors.map((v) => ({ path: `/vendors/${v.id}`, priority: 0.5, changefreq: 'weekly', lastmod: makerUpdated.get(v.id) })),
		...d.judges.filter((j) => j.battles > 0).map((j) => ({ path: `/u/${j.username}`, priority: 0.3, changefreq: 'weekly' }))
	];
	const xml = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...pages.map(
			(p) =>
				`<url><loc>${esc(url.origin + p.path)}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}<changefreq>${p.changefreq}</changefreq><priority>${p.priority.toFixed(1)}</priority></url>`
		),
		'</urlset>',
		''
	].join('\n');
	return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
