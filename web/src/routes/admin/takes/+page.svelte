<script lang="ts">
	import Select from '#lib/components/ui/Select.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { goto } from '$app/navigation';
	import { takeHref, type AdminTakeRow } from '#lib/api.ts';
	import { CHECKS, CHECK_LABEL } from '#lib/checks.ts';

	let { data } = $props();
	const takes = $derived(data.takes);

	let experiment = $state('');
	let system = $state('');
	let show = $state('all');
	let query = $state('');

	const experiments = $derived([...new Set(takes.map((t) => t.experiment))]);
	const systems = $derived([...new Map(takes.map((t) => [t.system, t.systemName])).entries()].sort((a, b) => a[1].localeCompare(b[1])));

	const winRate = (t: AdminTakeRow) => (t.votes ? t.wins / t.votes : -1);
	const adherence = (t: AdminTakeRow) => (t.adherenceVotes ? t.adherenceWins / t.adherenceVotes : -1);
	const avgListen = (t: AdminTakeRow) => (t.listens ? t.listenedS / t.listens : -1);

	type Key = 'brief' | 'system' | 'durationS' | 'listenedS' | 'avgListen' | 'votes' | 'wins' | 'losses' | 'ties' | 'bothBad' | 'unlistenable' | 'rate' | 'adherence';
	let sort = $state<Key | ''>('');
	let desc = $state(true);
	const value = (t: AdminTakeRow, k: Key): number | string =>
		k === 'rate' ? winRate(t) : k === 'adherence' ? adherence(t) : k === 'avgListen' ? avgListen(t) : k === 'brief' ? t.brief : k === 'system' ? t.systemName : t[k];
	function sortBy(k: Key) {
		if (sort === k) desc = !desc;
		else {
			sort = k;
			desc = k !== 'brief' && k !== 'system';
		}
	}

	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const shown = $derived.by(() => {
		const q = fold(query.trim());
		const rows = takes.filter(
			(t) =>
				(!experiment || t.experiment === experiment) &&
				(!system || t.system === system) &&
				(show === 'all' ||
					(show === 'voted' && t.votes > 0) ||
					(show === 'unvoted' && t.votes === 0) ||
					(show === 'unlistenable' && t.unlistenable > 0) ||
					(show === 'flagged' && !!t.flags?.length) ||
					t.flags?.includes(show)) &&
				(!q || fold(`${t.brief} ${t.briefTitle} ${t.systemName} ${t.system}`).includes(q))
		);
		if (!sort) return rows;
		const k = sort;
		const dir = desc ? -1 : 1;
		return [...rows].sort((a, b) => {
			const x = value(a, k);
			const y = value(b, k);
			const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
			return c * dir || b.votes - a.votes;
		});
	});

	const total = $derived(shown.reduce((n, t) => n + t.votes, 0) / 2);
	const unvoted = $derived(shown.filter((t) => t.votes === 0).length);
	const broken = $derived(shown.filter((t) => t.unlistenable > 0).length);
	const flagged = $derived(shown.filter((t) => t.flags?.length).length);
	const checked = $derived(shown.filter((t) => t.flags).length);
	const listened = $derived(shown.reduce((n, t) => n + t.listenedS, 0));

	const pct = (x: number) => (x < 0 ? '–' : `${Math.round(x * 100)}%`);
	const len = (s: number) => {
		const r = Math.round(s);
		return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
	};
	/** Long spans of listening: "3 h 12 min", "14 min", "40 s". */
	const span = (s: number) => {
		const m = Math.round(s / 60);
		return s < 60 ? `${Math.round(s)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
	};
	const COLUMNS: { key: Key; label: string; num?: boolean; tip?: string }[] = [
		{ key: 'brief', label: 'Brief' },
		{ key: 'system', label: 'System' },
		{ key: 'durationS', label: 'Length', num: true },
		{ key: 'listenedS', label: 'Listened', num: true, tip: 'Time judges spent listening to this take, over all its voted battles' },
		{ key: 'avgListen', label: 'Avg listen', num: true, tip: 'Listening time per voted battle, and how much of the take that is' },
		{ key: 'votes', label: 'Battles', num: true, tip: 'Voted battles this take was in, guests included' },
		{ key: 'wins', label: 'Won', num: true },
		{ key: 'losses', label: 'Lost', num: true, tip: 'Includes battles where it was marked unlistenable' },
		{ key: 'ties', label: 'Tie', num: true },
		{ key: 'bothBad', label: 'Both bad', num: true },
		{ key: 'unlistenable', label: 'Unlist.', num: true, tip: 'Times a judge marked this take unlistenable' },
		{ key: 'rate', label: 'Win %', num: true, tip: 'Won ÷ battles' },
		{ key: 'adherence', label: 'Follows', num: true, tip: 'How often judges said it follows the request more closely than the other take' }
	];
</script>

<svelte:head><title>Admin · Takes · MIB</title></svelte:head>

<div class="wrap page">
	<h1>Takes</h1>
	<p class="lede">
		Every imported take of every brief, with how it did in voted battles. Votes from guests count here, though not in
		leaderboards. Marking a take unlistenable makes the other one win, so it also counts as a loss. Click a column to sort, a row to open the take.
	</p>

	<div class="stats">
		<div class="card stat"><span class="n">{shown.length}</span><span class="mono muted">takes</span></div>
		<div class="card stat"><span class="n">{total}</span><span class="mono muted">battles</span></div>
		<div class="card stat"><span class="n">{unvoted}</span><span class="mono muted">never in a battle</span></div>
		<div class="card stat"><span class="n">{broken}</span><span class="mono muted">marked unlistenable</span></div>
		{#if checked}<div class="card stat"><span class="n">{flagged}</span><span class="mono muted">with technical flags</span></div>{/if}
		<div class="card stat"><span class="n">{span(listened)}</span><span class="mono muted">listened in total</span></div>
	</div>

	<div class="filters">
		<Select
			label="Experiment"
			value={experiment}
			options={[{ value: '', label: 'All' }, ...experiments.map((e) => ({ value: e, label: e }))]}
			onchange={(v) => (experiment = v)}
		/>
		<Select label="System" value={system} options={[{ value: '', label: 'All' }, ...systems.map(([id, name]) => ({ value: id, label: name }))]} onchange={(v) => (system = v)} />
		<Select
			label="Show"
			value={show}
			options={[
				{ value: 'all', label: 'All takes' },
				{ value: 'voted', label: 'In at least one battle' },
				{ value: 'unvoted', label: 'Never in a battle' },
				{ value: 'unlistenable', label: 'Marked unlistenable' },
				{ value: 'flagged', label: 'Any technical flag' },
				...CHECKS.map((c) => ({ value: c.id, label: `Flag: ${c.label}` }))
			]}
			onchange={(v) => (show = v)}
		/>
		<label class="search">
			<span>Find</span>
			<input type="text" bind:value={query} placeholder="Brief or system…" />
		</label>
	</div>

	{#if shown.length === 0}
		<div class="notice"><p>No takes{takes.length ? ' match these filters' : ' imported yet'}.</p></div>
	{:else}
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						{#each COLUMNS as c (c.key)}
							<th class:num={c.num} aria-sort={sort === c.key ? (desc ? 'descending' : 'ascending') : undefined}>
								<button type="button" class="sort" onclick={() => sortBy(c.key)}>
									{#if c.tip}<Tip text={c.tip}><span>{c.label}</span></Tip>{:else}{c.label}{/if}{#if sort === c.key}<span aria-hidden="true">{desc ? ' ↓' : ' ↑'}</span>{/if}
								</button>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each shown as t (`${t.experiment}/${t.brief}/${t.system}/${t.take}`)}
						{@const href = takeHref(t.brief, t.experiment, t.system, t.take)}
						<tr class="row" onclick={() => goto(href)}>
							<td>
								<a {href}><span class="mono">{t.brief}</span></a>
								<span class="muted">{t.briefTitle}</span>
								{#if !experiment && experiments.length > 1}<span class="mono muted exp">{t.experiment}</span>{/if}
							</td>
							<td>
								{t.systemName} <span class="mono muted">t{t.take}</span>
								{#each t.flags ?? [] as f (f)}<span class="flag">{CHECK_LABEL[f] ?? f}</span>{/each}
							</td>
							<td class="num mono">{len(t.durationS)}</td>
							<td class="num mono">{t.listenedS >= 1 ? span(t.listenedS) : '–'}</td>
							<td class="num mono">
								{#if t.listens}{len(avgListen(t))}{#if t.durationS > 0}<span class="muted share"> {Math.min(100, Math.round((100 * avgListen(t)) / t.durationS))}%</span>{/if}{:else}–{/if}
							</td>
							<td class="num">{t.votes || '–'}{#if t.guestVotes}<Tip text="{t.guestVotes} from guests"><span class="muted g"> ·{t.guestVotes}g</span></Tip>{/if}</td>
							<td class="num" class:good={t.wins > 0}>{t.wins || '–'}</td>
							<td class="num">{t.losses || '–'}</td>
							<td class="num">{t.ties || '–'}</td>
							<td class="num">{t.bothBad || '–'}</td>
							<td class="num" class:bad={t.unlistenable > 0}>{t.unlistenable || '–'}</td>
							<td class="num mono"><strong>{pct(winRate(t))}</strong></td>
							<td class="num mono">{pct(adherence(t))}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<style>
	.flag {
		display: inline-block;
		margin-left: 4px;
		padding: 0 6px;
		border-radius: 999px;
		font-size: 0.72rem;
		color: var(--bad);
		border: 1px solid color-mix(in srgb, var(--bad) 45%, transparent);
		white-space: nowrap;
	}
	.page {
		padding-top: 20px;
		max-width: 1200px;
	}
	.muted {
		color: var(--muted);
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin: 22px 0;
	}
	.stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 12px 16px;
		min-width: 110px;
	}
	.stat .n {
		font-size: 1.6rem;
		font-variant-numeric: tabular-nums;
	}
	.filters {
		display: flex;
		gap: 16px;
		align-items: end;
		flex-wrap: wrap;
		margin-bottom: 14px;
	}
	.search {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.search input {
		width: 220px;
		padding: 7px 11px;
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
	.sort {
		all: unset;
		cursor: pointer;
	}
	.sort:focus-visible {
		outline: 2px solid var(--signal);
		outline-offset: 2px;
	}
	.row {
		cursor: pointer;
	}
	.row:hover {
		background: color-mix(in srgb, var(--ink) 4%, transparent);
	}
	.exp {
		font-size: 0.75rem;
		margin-left: 6px;
	}
	.g {
		font-size: 0.75rem;
	}
	.share {
		font-size: 0.75rem;
	}
	.good {
		color: var(--good, inherit);
		font-weight: 600;
	}
	.bad {
		color: var(--bad);
		font-weight: 600;
	}
</style>
