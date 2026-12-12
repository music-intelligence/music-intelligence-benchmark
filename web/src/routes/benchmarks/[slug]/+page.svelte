<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import { page } from '$app/state';
	import Ago from '#lib/components/Ago.svelte';
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import { AREA_LABEL, type LeaderboardRow } from '#lib/api.ts';
	import ProgressChart from '#lib/components/ProgressChart.svelte';
	import RatingTable from '#lib/components/RatingTable.svelte';
	import RatingBars from '#lib/components/RatingBars.svelte';
	import ReferenceTable from '#lib/components/ReferenceTable.svelte';
	import ShareBoard from '#lib/components/ShareBoard.svelte';

	let { data } = $props();
	const f = $derived(data.family);
	/** Experiments rated from votes; reference-scored ones (F8: answers checked against a key) are shown apart. */
	const experiments = $derived(data.experiments.filter((e) => e.kind !== 'reference'));
	const referenceExps = $derived(data.experiments.filter((e) => e.kind === 'reference'));
	const referenceBoards = $derived(data.lb.reference ?? []);
	/** A reference-scored pilot with results: shown even while the family is in preparation. */
	const scoredPilot = $derived(referenceBoards.some((r) => r.rows.length > 0));
	const board = $derived(data.lb.board);
	/** AI judges' ranking: same method, their votes only, never pooled with people's. */
	const aiBoard = $derived(data.lb.aiBoard?.votesRated ? data.lb.aiBoard : null);
	const systems = $derived(board?.systems ?? {});
	const specUrl = $derived(`${PUBLIC_SPEC_URL}/${f.spec}`);
	const live = $derived(experiments.some((e) => e.status === 'active'));

	const unrated = (system: string): LeaderboardRow => ({ system, rating: null, rank: null, battles: 0, wins: 0, losses: 0, ties: 0, both_bad: 0 });
	/** Rated systems first (the API's order), then every other system entered, so no model is missing. */
	const withAll = (rows: LeaderboardRow[], entered: string[]) => {
		const seen = new Set(rows.map((r) => r.system));
		return [...rows, ...entered.filter((s) => !seen.has(s)).map(unrated)];
	};
	const allSystems = $derived([...new Set(experiments.flatMap((e) => e.systems))]);
	const overall = $derived(withAll(board?.rows ?? [], allSystems));
	const rowsOf = (id: string, entered: string[]) => withAll(data.lb.experiments.find((x) => x.experiment.id === id)?.rows ?? [], entered);
	const ratedCount = (rows: LeaderboardRow[]) => rows.filter((r) => r.rating != null).length;

	const ld = $derived([
		{
			'@context': 'https://schema.org',
			'@type': 'Dataset',
			name: `MIB ${f.title} benchmark`,
			description: f.summary,
			url: page.url.origin + page.url.pathname,
			license: 'https://creativecommons.org/licenses/by/4.0/',
			isAccessibleForFree: true,
			creator: { '@type': 'Organization', name: 'Music Intelligence Benchmark', url: page.url.origin + '/' },
			keywords: ['music AI', 'benchmark', 'leaderboard', 'blind listening test', f.title],
			...(board ? { dateModified: board.computedAt } : {})
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Benchmarks', item: page.url.origin + '/benchmarks' },
				{ '@type': 'ListItem', position: 2, name: f.title, item: page.url.origin + page.url.pathname }
			]
		}
	]);
</script>

<Seo title="{f.title} benchmark ({f.code})" description="{f.summary} {f.status === 'active' ? 'Live rankings with a 95% interval on every rating.' : `In preparation: ${f.phase}.`}" jsonld={ld} />

<div class="wrap page tone-{f.area}">
	<p class="crumbs mono"><a href="/benchmarks">Benchmarks</a> / <span style:color="var(--c)">{AREA_LABEL[f.area]}</span></p>
	<div class="head">
		<span class="code big">{f.code}</span>
		{#if f.status === 'active'}
			<span class="badge badge-signal dot">Live</span>
		{:else}
			<span class="badge">In preparation</span>
		{/if}
		<span class="badge">{f.phase}</span>
	</div>
	<h1>{f.title}</h1>
	<p class="lede">{f.summary}</p>

	{#snippet scored()}
		{#each referenceBoards.filter((r) => r.rows.length) as rb (rb.experiment)}
			{@const e = referenceExps.find((x) => x.id === rb.experiment)}
			<section id={rb.experiment} class="board">
				<div class="board-head">
					<div>
						<h2>{f.status === 'active' ? e?.task : 'Pilot results'}</h2>
						<p class="mono muted">
							{e?.task} · {rb.rows.length} systems{#if rb.computedAt} · scored <Ago at={rb.computedAt} />{/if}
						</p>
					</div>
				</div>
				<p class="intro">
					The same musical question asked three ways: as note events, as audio, and as audio with a fixed analysis toolkit's
					output. Every item has a known answer, so these are accuracies against an answer key, not ratings from votes. The gap
					between symbolic and audio accuracy shows how much a model loses when it has to hear the music.
				</p>
				<ReferenceTable board={rb} />
			</section>
		{/each}
	{/snippet}

	{#if f.status !== 'active' && !live && scoredPilot}
		<div class="notice prep">
			<h3>A pilot is being scored</h3>
			<p>
				This benchmark is still in preparation (planned for <strong>{f.phase}</strong>), but its first pilot is running: generated
				questions with known answers, scored automatically with no listeners. It is a small item set and a few systems, so read the
				results as early signs, not the benchmark's ranking.
			</p>
			<div class="actions">
				<a class="btn btn-primary" href="{specUrl}#the-paired-perceptionreasoning-experiment">How the pilot works →</a>
			</div>
		</div>
		{@render scored()}
	{:else if f.status !== 'active' && !live}
		<div class="notice prep">
			<h3>This benchmark is in preparation</h3>
			<p>
				Its tasks, evidence and scoring are specified, but it is not collecting results yet. According to the roadmap it is
				planned for <strong>{f.phase}</strong>. Until then you can read how it will work, or help where it is already live.
			</p>
			<div class="actions">
				<a class="btn btn-primary" href={specUrl}>Read the specification →</a>
				<a class="btn" href="/benchmarks/music-generation">Vote in music generation</a>
			</div>
		</div>
	{:else}
		{#if f.status !== 'active'}
			<!-- In preparation, but a pilot task is collecting votes: its results are shown, marked as a pilot. -->
			<div class="notice prep">
				<h3>A pilot is collecting votes</h3>
				<p>
					This benchmark is still in preparation (planned for <strong>{f.phase}</strong>), but a first pilot task is open for voting. Its
					results are below. They come from a small pool and few votes, so read them as early signs, not the benchmark's ranking.
				</p>
				<div class="actions">
					<a class="btn btn-primary" href="/battle">Listen & vote</a>
					<a class="btn" href={specUrl}>Read the specification →</a>
				</div>
			</div>
		{/if}
		<section id="leaderboard" class="board">
			<div class="board-head">
				<div>
					<h2>{f.status === 'active' ? 'Leaderboard' : 'Pilot results'}</h2>
					<p class="mono muted">
						{#if board}{board.votesRated} votes rated · {experiments.length}
							{experiments.length === 1 ? 'task' : 'tasks'} · updated <Ago at={board.computedAt} />{:else}No votes rated yet{/if}
					</p>
				</div>
				<div class="board-actions">
					{#if f.status === 'active' && board && board.rows.filter((r) => r.rating != null).length >= 2}
						<ShareBoard
							slug={f.slug}
							input={{ code: f.code, title: f.title, url: page.url.origin + page.url.pathname, votesRated: board.votesRated, computedAt: board.computedAt, rows: board.rows, systems }}
						/>
					{/if}
					{#if live && f.status === 'active'}<a class="btn btn-signal" href="/battle">Listen & vote</a>{/if}
				</div>
			</div>
			<p class="intro">
				One ranking for the whole benchmark, pooled over the votes of {experiments.length === 1 ? 'its task' : 'all its tasks'}, each task
				counting equally however many votes it has. Systems without enough votes yet are listed without a rating.
			</p>
			{#if overall.length}
				<RatingBars rows={overall} {systems} />
				<RatingTable rows={overall} {systems} />
				{#if board?.rows.some((r) => r.rating != null && systems[r.system]?.released)}
					<h3 class="progress-head">Progress over time</h3>
					<p class="muted">Each rated system at its model's release date. The dashed lines follow the best rating open and closed models had reached by then.</p>
					<ProgressChart rows={overall} {systems} />
				{/if}
			{:else}
				<div class="notice"><p>No experiment is collecting votes yet. The first one opens soon.</p></div>
			{/if}
		</section>

		{#if experiments.length}
			<h2 class="by-task">By task</h2>
			<p class="muted">Each task also has its own ranking, using only its votes.</p>
			{#each experiments as e (e.id)}
				{@const rows = rowsOf(e.id, e.systems)}
				<section id={e.id} class="task">
					<div class="board-head">
						<div>
							<h3>
								{e.task}
								{#if e.status === 'active'}<span class="badge badge-signal">Collecting votes</span>{:else}<span class="badge">{e.status}</span>{/if}
							</h3>
							<p class="mono muted">{e.id} · {e.systems.length} systems · {e.outputs} outputs · {e.votes} votes</p>
						</div>
					</div>
					{#if ratedCount(rows) < 2}
						<p class="muted small">Not enough votes for ratings in this task yet.</p>
					{/if}
					<RatingTable {rows} {systems} />
				</section>
			{/each}
		{/if}

		{#if aiBoard}
			<section id="ai-judges" class="task ai">
				<div class="board-head">
					<div>
						<h2>AI judges</h2>
						<p class="mono muted">{aiBoard.votesRated} votes rated · updated <Ago at={aiBoard.computedAt} /></p>
					</div>
				</div>
				<p class="intro">
					The same battles judged by models that listen to both songs through an agent and say why they chose. Their votes make this
					separate ranking and never count toward the leaderboard above, which is people's alone.
				</p>
				{#if data.lb.judges.length}
					<ul class="judges">
						{#each data.lb.judges as j (j.username)}
							<li><a href="/u/{j.username}" title={j.note || undefined}>@{j.username}</a> <span class="mono muted">{j.votes}</span></li>
						{/each}
					</ul>
				{/if}
				<RatingTable rows={withAll(aiBoard.rows, allSystems)} systems={{ ...systems, ...aiBoard.systems }} />
			</section>
		{/if}

		<p class="hint method">
			Bradley-Terry ratings on an Elo-like scale centred at 1000; ties and "both bad" count as half a win each. Intervals and rank
			ranges come from bootstrapping the votes; overlapping intervals mean the systems cannot yet be told apart.
			{#if board}<span class="mono">Method: {board.method}.</span>{/if}
			<a href={PUBLIC_SPEC_URL + '/evaluation#statistics'}>Statistics in the specification</a> ·
			<a href={specUrl}>{f.title} in the specification</a>.
		</p>
		{@render scored()}
	{/if}

	{#if f.tracks.length}
		<h2>Task tracks</h2>
		<ul class="tracks">
			{#each f.tracks as t (t)}<li>{t}</li>{/each}
		</ul>
	{/if}
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 1000px;
	}
	.crumbs {
		color: var(--muted);
	}
	.crumbs a {
		color: inherit;
	}
	.head {
		display: flex;
		gap: 8px;
		align-items: center;
		margin: 18px 0 14px;
	}
	.code.big {
		font-size: 0.85rem;
		padding: 4px 9px;
	}
	.prep {
		margin-top: 28px;
	}
	.prep h3 {
		margin-top: 0;
	}
	.actions {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		margin-top: 14px;
	}
	.board,
	.task {
		scroll-margin-top: 80px;
	}
	.board {
		margin-top: 36px;
	}
	.board-actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.board-head {
		display: flex;
		justify-content: space-between;
		align-items: end;
		gap: 12px;
		flex-wrap: wrap;
	}
	.board-head h2,
	.board-head h3 {
		margin: 0;
	}
	.board-head p {
		margin: 4px 0 0;
	}
	.intro {
		color: var(--ink-2);
		max-width: 72ch;
		margin: 12px 0 14px;
	}
	.by-task {
		margin-top: 48px;
	}
	.task {
		margin-top: 28px;
	}
	.task h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.ai {
		margin-top: 48px;
	}
	.judges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		list-style: none;
		padding: 0;
		margin: 0 0 14px;
	}
	.judges li {
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 0.88rem;
	}
	.judges a {
		text-decoration: none;
	}
	.task .board-head {
		margin-bottom: 10px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.9rem;
		margin: 0 0 8px;
	}
	.method {
		margin-top: 28px;
		max-width: 72ch;
	}
	.tracks {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		list-style: none;
		padding: 0;
	}
	.tracks li {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: 999px;
		padding: 6px 12px;
		font-size: 0.9rem;
	}
	.progress-head {
		margin: 36px 0 4px;
	}
</style>
