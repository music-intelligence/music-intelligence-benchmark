<script lang="ts">
	import Select from '#lib/components/ui/Select.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import type { DataOutcomes } from '#lib/api.ts';

	let { data } = $props();
	const rep = $derived(data.report);
	const t = $derived(rep.totals);

	/** People's votes and AI judges' votes are never pooled: one or the other is shown. */
	let judges = $state<'people' | 'ai'>('people');
	const hasAI = $derived(t.aiVotes > 0);

	const n = (x: number) => x.toLocaleString('en');
	const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
	const secs = (s: number) => (s ? `${Math.round(s)} s` : '–');
	const langName = (() => {
		const names = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'language' }) : null;
		return (code: string) => {
			try {
				return names?.of(code) ?? code;
			} catch {
				return code;
			}
		};
	})();
	const sliceLabel = (kind: string, value: string) => (kind === 'language' ? langName(value) : value.replace(/-/g, ' '));
	const KIND: Record<string, string> = { language: 'Language', prompt_style: 'Prompt style' };

	// Votes per week: people and AI judges stacked, each with its own colour and legend.
	const maxWeek = $derived(Math.max(1, ...rep.weeks.map((w) => w.votes + (hasAI ? w.aiVotes : 0))));
	const weekLabel = (w: string) => new Date(w + 'T00:00:00Z').toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' });

	const updated = $derived(new Date(rep.updated).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }));
</script>

<svelte:head>
	<title>Open data · MIB</title>
	<meta name="description" content="Aggregated results of the Music Intelligence Benchmark: votes, systems and slices, free to reuse under CC BY 4.0." />
</svelte:head>

<div class="wrap page">
	<p class="eyebrow mono">Open data · {rep.licence}</p>
	<h1>The benchmark in numbers</h1>
	<p class="lede">
		Everything here comes from counted votes: people's and AI judges' are kept apart, as in the rankings, and guests' are
		never included. It is free to reuse under <a href="https://creativecommons.org/licenses/by/4.0/" rel="external noopener">CC BY 4.0</a>;
		please credit “Music Intelligence Benchmark”. These are raw counts, not rankings: for those, see the
		<a href="/benchmarks">benchmarks</a>. Nothing here links a single song to its system, so battles stay blind.
	</p>

	<div class="stats">
		<div class="card stat"><span class="n">{n(t.votes)}</span><span class="mono muted">votes by people</span></div>
		<div class="card stat"><span class="n">{n(t.judges)}</span><span class="mono muted">judges</span></div>
		{#if hasAI}
			<div class="card stat"><span class="n">{n(t.aiVotes)}</span><span class="mono muted">votes by AI judges</span></div>
			<div class="card stat"><span class="n">{n(t.aiJudges)}</span><span class="mono muted">AI judges</span></div>
		{/if}
		<div class="card stat"><span class="n">{n(t.takes)}</span><span class="mono muted">songs in battles</span></div>
		<div class="card stat"><span class="n">{n(t.briefs)}</span><span class="mono muted">briefs</span></div>
		<div class="card stat"><span class="n">{n(t.systems)}</span><span class="mono muted">systems</span></div>
		<div class="card stat"><span class="n">{n(t.experiments)}</span><span class="mono muted">experiments</span></div>
	</div>

	{#if rep.weeks.length}
		<section>
			<h2>Votes per week</h2>
			{#if hasAI}
				<div class="legend">
					<span><i class="sw people"></i>People</span>
					<span><i class="sw ai"></i>AI judges</span>
				</div>
			{/if}
			<div class="chart" role="img" aria-label="Votes per week: {rep.weeks.map((w) => `${weekLabel(w.week)} ${w.votes}`).join(', ')}">
				{#each rep.weeks as w (w.week)}
					<div class="col" title="Week of {weekLabel(w.week)}: {w.votes} by people{hasAI ? `, ${w.aiVotes} by AI judges` : ''}">
						<span class="v mono">{w.votes + (hasAI ? w.aiVotes : 0)}</span>
						<div class="bars">
							{#if hasAI && w.aiVotes}<span class="bar ai" style:height="{(w.aiVotes / maxWeek) * 100}%"></span>{/if}
							<span class="bar people" style:height="{(w.votes / maxWeek) * 100}%"></span>
						</div>
						<span class="x mono">{weekLabel(w.week)}</span>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section>
		<div class="head">
			<h2>By experiment</h2>
			{#if hasAI}
				<Select
					label="Judges"
					value={judges}
					options={[
						{ value: 'people', label: 'People' },
						{ value: 'ai', label: 'AI judges' }
					]}
					onchange={(v) => (judges = v as 'people' | 'ai')}
				/>
			{/if}
		</div>

		{#each rep.experiments as e (e.id)}
			<article class="card exp">
				<header>
					<h3>{e.task} <span class="mono muted small">{e.id}</span></h3>
					<p class="facts">
						<span><span class="k">Briefs</span> <span class="mono">{e.briefs}</span></span>
						<span><span class="k">Songs</span> {n(e.takes)} of {n(e.planned)} planned</span>
						<span><span class="k">Votes</span> {n(judges === 'ai' ? e.aiVotes : e.votes)}</span>
						<span><span class="k">Status</span> {e.status}</span>
					</p>
				</header>

				{#if (judges === 'ai' ? e.aiVotes : e.votes) === 0}
					<p class="muted small">No counted votes yet. Systems: {e.systems.map((s) => s.name).join(', ')}.</p>
				{:else}
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>System</th>
									<th class="num">Songs</th>
									<th class="num">Battles</th>
									<th class="num">Won</th>
									<th class="num">Lost</th>
									<th class="num">Tie</th>
									<th class="num">Both bad</th>
									<th class="num"><Tip text="Battles won ÷ battles. Raw, not a rating: opponents differ."><span>Win rate</span></Tip></th>
									<th class="num"><Tip text="How often judges said its song follows the request more closely, of the votes that answered"><span>Follows</span></Tip></th>
									<th class="num"><Tip text="How often a judge marked its song unlistenable (noise, broken audio, garbled singing)"><span>Unlistenable</span></Tip></th>
									<th class="num"><Tip text="Mean time judges listened to its song before voting"><span>Listened</span></Tip></th>
								</tr>
							</thead>
							<tbody>
								{#each [...e.systems].sort((a, b) => (judges === 'ai' ? b.ai.votes - a.ai.votes : b.people.votes - a.people.votes)) as s (s.id)}
									{@const o: DataOutcomes = judges === 'ai' ? s.ai : s.people}
									<tr>
										<td><a href="/systems/{s.id}">{s.name}</a></td>
										<td class="num">{s.takes || '–'}</td>
										<td class="num">{o.votes || '–'}</td>
										<td class="num">{o.votes ? (o.won ?? 0) : '–'}</td>
										<td class="num">{o.votes ? (o.lost ?? 0) : '–'}</td>
										<td class="num">{o.votes ? o.ties : '–'}</td>
										<td class="num">{o.votes ? o.bothBad : '–'}</td>
										<td class="num mono"><strong>{pct(o.won ?? 0, o.votes)}</strong></td>
										<td class="num mono">{pct(o.followsWon, o.followsOf)}</td>
										<td class="num mono">{o.votes ? pct(o.unlistenable, o.votes) : '–'}</td>
										<td class="num mono">{secs(o.listenS)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}

				{#if e.slices.length && judges === 'people' && e.votes > 0}
					<h4>How votes went, by brief</h4>
					<p class="muted small">
						A slice is shown once it has at least {rep.sliceMin} votes from {rep.sliceJudges} or more people; smaller ones are hidden, so
						no one's votes can be picked out.
					</p>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th></th>
									<th></th>
									<th class="num">Votes</th>
									<th class="num"><Tip text="One song chosen over the other"><span>Decided</span></Tip></th>
									<th class="num">Tie</th>
									<th class="num">Both bad</th>
									<th class="num"><Tip text="Votes where a song was marked unlistenable"><span>Unlistenable</span></Tip></th>
									<th class="num"><Tip text="Mean time listened to each song"><span>Listened</span></Tip></th>
								</tr>
							</thead>
							<tbody>
								{#each e.slices as sl, i (sl.kind + sl.value)}
									<tr>
										<td class="k">{i === 0 || e.slices[i - 1].kind !== sl.kind ? KIND[sl.kind] : ''}</td>
										<td>{sliceLabel(sl.kind, sl.value)}</td>
										{#if sl.shown && sl.data}
											<td class="num">{sl.data.votes}</td>
											<td class="num mono">{pct(sl.data.decisive ?? 0, sl.data.votes)}</td>
											<td class="num mono">{pct(sl.data.ties, sl.data.votes)}</td>
											<td class="num mono">{pct(sl.data.bothBad, sl.data.votes)}</td>
											<td class="num mono">{pct(sl.data.unlistenable, sl.data.votes)}</td>
											<td class="num mono">{secs(sl.data.listenS)}</td>
										{:else}
											<td colspan="6" class="muted small hidden">not enough votes yet</td>
										{/if}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</article>
		{/each}
	</section>

	<section class="downloads">
		<h2>Download</h2>
		<ul>
			<li><a href="/api/data/systems.csv" download>mib-systems.csv</a> <span class="muted">one row per experiment, system and kind of judge</span></li>
			<li><a href="/api/data/weeks.csv" download>mib-votes-by-week.csv</a> <span class="muted">counted votes per week</span></li>
			<li><a href="/api/data">/api/data</a> <span class="muted">everything on this page as JSON</span></li>
			<li><a href="/api/leaderboards">/api/leaderboards</a> <span class="muted">every ranking as JSON</span></li>
		</ul>
		<p class="muted small">
			Updated {updated}; refreshed every few minutes. Individual votes will be released per experiment, anonymised, as the
			<a href="{PUBLIC_SPEC_URL}/governance#open-data">open data policy</a> describes.
		</p>
	</section>
</div>

<style>
	.page {
		padding-top: 28px;
		padding-bottom: 40px;
		max-width: 1200px;
	}
	.eyebrow {
		color: var(--signal-ink);
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		margin: 0 0 6px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.8rem;
	}
	section {
		margin-top: 36px;
	}
	h2 {
		font-size: 1.2rem;
		margin: 0 0 12px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: end;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.head h2 {
		margin: 0;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 10px;
		margin-top: 24px;
	}
	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 12px 16px;
	}
	.stat .n {
		font-size: 1.6rem;
		font-variant-numeric: tabular-nums;
	}
	.stat .mono {
		font-size: 0.75rem;
	}
	.legend {
		display: flex;
		gap: 16px;
		font-size: 0.85rem;
		margin-bottom: 8px;
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 2px;
		display: inline-block;
	}
	.people {
		background: var(--signal);
	}
	.ai {
		background: var(--manipulate);
	}
	.chart {
		display: flex;
		align-items: stretch;
		gap: 6px;
		height: 180px;
		padding: 8px 0 0;
		overflow-x: auto;
		overflow-y: hidden;
	}
	.col {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 34px;
		max-width: 64px;
		flex: 1;
	}
	.bars {
		flex: 1;
		width: 100%;
		padding: 0 20%;
		box-sizing: border-box;
		border-bottom: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 2px;
	}
	.bar {
		display: block;
		width: 100%;
	}
	.bars .bar:first-child {
		border-radius: 4px 4px 0 0;
	}
	.v {
		font-size: 0.7rem;
		color: var(--ink-2);
		margin-bottom: 2px;
	}
	.x {
		font-size: 0.65rem;
		color: var(--muted);
		margin-top: 4px;
		white-space: nowrap;
	}
	.exp {
		padding: 16px;
		margin-bottom: 18px;
	}
	.exp h3 {
		margin: 0 0 6px;
		font-size: 1.05rem;
	}
	.exp h4 {
		margin: 18px 0 4px;
		font-size: 0.95rem;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 22px;
		font-size: 0.88rem;
		margin: 0 0 12px;
	}
	.k {
		color: var(--muted);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		margin-right: 4px;
	}
	td.k {
		white-space: nowrap;
	}
	table {
		font-size: 0.88rem;
	}
	th,
	td {
		padding: 6px 10px;
	}
	th {
		white-space: nowrap;
	}
	.hidden {
		font-style: italic;
	}
	.downloads ul {
		list-style: none;
		padding: 0;
		margin: 0 0 12px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.downloads a {
		font-family: var(--font-mono);
		font-size: 0.9rem;
	}
</style>
