// Everything a language model needs to answer questions about MIB's results:
// every benchmark with its full ranking, and the whole catalog, in Markdown.
import { PROVISIONAL, SPEC_ROOT, SUMMARY, boardNote, rankingTable, siteData } from '#lib/server/site.ts';
import { AREA_LABEL } from '#lib/api.ts';

export async function GET({ fetch, url }) {
	const d = await siteData(fetch);
	const o = url.origin;
	const vendorName = new Map(d.vendors.map((v) => [v.id, v.name]));
	const familyTitle = new Map(d.families.map((f) => [f.code, f.title]));
	const md = [
		'# Music Intelligence Benchmark (MIB): full rankings and catalog',
		'',
		`> ${SUMMARY}`,
		'',
		`Source: ${o} · Method: ${SPEC_ROOT}/spec/introduction/ · Licence: CC BY 4.0, attribute as "Music Intelligence Benchmark (musicintelligence.xyz), CC BY 4.0" · Generated ${new Date().toISOString().slice(0, 10)}`,
		'',
		'Ratings are Bradley–Terry estimates on an Elo-like scale from blind pairwise votes by people. The 95% interval shows the uncertainty: systems whose intervals overlap are not clearly different. There is no overall score across benchmarks.',
		'',
		`*${PROVISIONAL}*`,
		'',
		'## Benchmarks',
		'',
		...d.boards.flatMap((b) => {
			const f = b.family;
			const head = [`### ${f.code} ${f.title} (${AREA_LABEL[f.area]})`, '', f.summary, '', `Page: ${o}/benchmarks/${f.slug} · Status: ${f.status === 'active' ? 'live' : `in preparation, ${f.phase}`}`, ''];
			if (!b.board?.rows.length) return head;
			return [...head, `${boardNote(b.board)}.`, '', rankingTable(b.board), ''];
		}),
		'## Models',
		'',
		'| Name | Maker | Kind | Status | Weights | Does | Rating | Page |',
		'| --- | --- | --- | --- | --- | --- | --- | --- |',
		...d.catalog.map((e) => {
			const ratings = Object.entries(e.ratings ?? {})
				.map(([code, x]) => `${familyTitle.get(code) ?? code}: ${Math.round(x.rating)} (#${x.rank})`)
				.join('; ');
			const does = (e.capabilities ?? []).map((c) => familyTitle.get(c) ?? c).join(', ');
			const expected = e.meta?.expected ? ` (expected ${e.meta.expected})` : '';
			return `| ${e.name} | ${vendorName.get(e.vendor) ?? e.vendorName} | ${e.kind} | ${e.status}${expected} | ${e.weights} | ${does || '–'} | ${ratings || '–'} | ${o}/models/${e.id} |`;
		}),
		''
	].join('\n');
	return new Response(md, { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
