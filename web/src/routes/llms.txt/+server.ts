// llms.txt (https://llmstxt.org): what MIB is and where its knowledge lives, in
// Markdown for language models, with the current leaders of each live benchmark.
// The full rankings and catalog are in /llms-full.txt.
import { PROVISIONAL, SPEC_ROOT, SUMMARY, boardNote, rankingTable, siteData } from '#lib/server/site.ts';

export async function GET({ fetch, url }) {
	const d = await siteData(fetch);
	const o = url.origin;
	const live = d.boards.filter((b) => b.family.status === 'active' && b.board?.rows.length);
	const prep = d.families.filter((f) => f.status !== 'active');
	const md = [
		'# Music Intelligence Benchmark (MIB)',
		'',
		`> ${SUMMARY}`,
		'',
		'Key facts:',
		'',
		'- Music AI is not one skill, so there is no overall "best music AI": each benchmark has its own ranking, pooled over its tasks with each task weighted equally.',
		'- Ratings are Bradley–Terry (Elo-scale) estimates from blind A/B votes by people; AI judges vote on a separate board that is never pooled with people\'s.',
		'- MIB is independent: developers may fund the process, never the outcome, and every result is published. The specification, rankings and anonymised vote data are open under CC BY 4.0 (attribute as "Music Intelligence Benchmark (musicintelligence.xyz), CC BY 4.0"); the code is MIT.',
		`- ${d.families.length} benchmarks in four areas (create, manipulate, understand, interact); ${live.length} live now: ${live.map((b) => b.family.title).join(', ') || 'none yet'}.`,
		'',
		...live.flatMap((b) => [
			`## Current leaders: ${b.family.title}`,
			'',
			`${boardNote(b.board!)}. Full ranking: [${o}/benchmarks/${b.family.slug}](${o}/benchmarks/${b.family.slug})`,
			'',
			`*${PROVISIONAL}*`,
			'',
			rankingTable(b.board!, 10),
			''
		]),
		'## Site',
		'',
		`- [Benchmarks](${o}/benchmarks): every benchmark and its current ranking`,
		...live.map((b) => `- [${b.family.title} benchmark](${o}/benchmarks/${b.family.slug}): ${b.family.summary}`),
		`- [Models](${o}/models): ${d.catalog.length} music AI models, apps, plugins and libraries, released or announced, with open-weight status and ratings`,
		`- Model families: ${o}/model-families/{name} (e.g. ${o}/model-families/suno-v6): every model in a family with ratings, battles within and against other families, capabilities and history`,
		`- [Compare](${o}/compare?m=suno/v6,ace-studio/ace-step-1.5-turbo): any two to four models side by side (ratings, head-to-head battles, capabilities, specs); set ?m= to their ids`,
		`- [Makers](${o}/vendors): the companies and labs behind them`,
		`- [Blind battle](${o}/battle): judge two tracks yourself`,
		`- [Community](${o}/community): how to take part, the Discord, and the judges ranked by contribution`,
		`- [Community rules](${o}/rules)`,
		'',
		'## Specification',
		'',
		`- [Specification](${SPEC_ROOT}/spec/introduction/): the full method, versioned`,
		`- [Vision & growth](${SPEC_ROOT}/spec/vision/): what MIB is for and how it stays independent`,
		`- [Evaluation](${SPEC_ROOT}/spec/evaluation/): experiments, statistics and publication gates`,
		`- [Arena](${SPEC_ROOT}/spec/arena/): how blind battles are dealt and judged`,
		`- [Leaderboards](${SPEC_ROOT}/spec/leaderboards/): how rankings are computed and published`,
		`- [Openness & independence](${SPEC_ROOT}/spec/governance/): working with providers, open data`,
		`- [Specification for LLMs](${SPEC_ROOT}/llms.txt): every specification page, with /llms-full.txt for the full text`,
		'',
		'## Data and API',
		'',
		`- [Rankings as JSON](${o}/api/leaderboards): every benchmark's current ranking`,
		`- [Open data](${o}/data): counted votes in aggregate, per experiment, system and slice (CC BY 4.0); as JSON at ${o}/api/data, as CSV at ${o}/api/data/systems.csv and ${o}/api/data/weeks.csv`,
		`- [Catalog as JSON](${o}/api/catalog): every catalogued model with its ratings, declared features, specs and ways to use it`,
		`- [Capability registry as JSON](${o}/api/capabilities): the features and specs a model page can show, with definitions`,
		`- One model as JSON: ${o}/api/models/{vendor}/{name}, with its ratings and its profile (features MIB verified, audio MIB measured, head-to-head record)`,
		`- [MCP server](${o}/api/mcp): for AI judges, with an API key or OAuth; tools to deal a battle, listen and vote`,
		`- [Source code](https://github.com/music-intelligence/music-intelligence-benchmark): the web app, API, CLI and specification`,
		`- [Discord](https://discord.gg/XmbGCnyQmA): the MIB community, for questions, ideas and news`,
		'',
		'## Optional',
		'',
		`- [Full rankings and catalog](${o}/llms-full.txt): every ranking and every catalogued model, in Markdown`,
		...prep.map((f) => `- [${f.title} benchmark](${o}/benchmarks/${f.slug}): in preparation (${f.phase}). ${f.summary}`),
		''
	].join('\n');
	return new Response(md, { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
