<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import type { LeaderboardRow, System } from '#lib/api.ts';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { FIXED_LENGTH, familyWeights, seriesHref, systemHref, systemLabel, systemName } from '#lib/api.ts';
	import { SegmentGroup } from '@ark-ui/svelte/segment-group';
	import { boardView, restoreBoardView, setBoardView, type BoardView } from '#lib/boardView.svelte.ts';

	let {
		rows,
		systems,
		limit = 0,
		compact = false
	}: { rows: LeaderboardRow[]; systems: Record<string, System>; limit?: number; compact?: boolean } = $props();

	const rated = $derived(rows.filter((r) => r.rating != null));
	const lo = $derived(Math.min(...rated.map((r) => r.ci_low ?? r.rating!), 900) - 20);
	const hi = $derived(Math.max(...rated.map((r) => r.ci_high ?? r.rating!), 1100) + 20);
	const x = (v: number) => ((v - lo) / (hi - lo)) * 100;

	// Families view: one row per model family, shown by its best-rated model
	// (its rating and interval are that model's; ratings are never pooled).
	type Row = { r: LeaderboardRow; family?: { name: string; members: number; best: string } };
	const familyKey = (id: string) => systems[id]?.series ?? id;
	/** Families with more than one model on this board: only then is there something to switch. */
	const grouped = $derived.by(() => {
		const n = new Map<string, number>();
		for (const r of rows) n.set(familyKey(r.system), (n.get(familyKey(r.system)) ?? 0) + 1);
		return [...n.values()].some((c) => c > 1);
	});
	const families = $derived(grouped && boardView.value === 'families');
	const view = $derived.by((): Row[] => {
		if (!families) return rows.map((r) => ({ r }));
		const by = new Map<string, LeaderboardRow[]>();
		for (const r of rows) by.set(familyKey(r.system), [...(by.get(familyKey(r.system)) ?? []), r]);
		const out = [...by.entries()].map(([key, rs]) => {
			const best = [...rs].sort((a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity))[0];
			const series = systems[best.system]?.series;
			return {
				r: best,
				family: series && rs.length > 1 ? { name: key, members: rs.length, best: systemLabel(systems[best.system], best.system) } : undefined
			};
		});
		out.sort((a, b) => (b.r.rating ?? -Infinity) - (a.r.rating ?? -Infinity));
		let place = 0;
		return out.map((o) => ({ ...o, place: o.r.rating != null ? ++place : null }));
	});
	const shown = $derived(limit ? view.slice(0, limit) : view);
	const rankOf = (it: Row & { place?: number | null }) => (families ? (it.place ?? null) : it.r.rank);
	$effect(restoreBoardView);
</script>

<!-- In the Families view a family's weights are those of all its models, not only the best one. -->
{#snippet weightsOf(it: Row, s: System)}
	{#if it.family && s.seriesWeights?.length}<WeightsBadge weights={familyWeights(s.seriesWeights)} members={s.seriesWeights} />{:else}<WeightsBadge weights={s.weights} variant={s.variant} />{/if}
{/snippet}

{#if grouped}
	<div class="viewbar" class:compact>
		<SegmentGroup.Root class="viewseg" orientation="horizontal" value={boardView.value} aria-label="Show" onValueChange={(d) => d.value && setBoardView(d.value as BoardView)}>
			<SegmentGroup.Item value="models"><SegmentGroup.ItemText>Models</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
			<SegmentGroup.Item value="families"><SegmentGroup.ItemText>Families</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
		</SegmentGroup.Root>
		{#if families}<span class="muted note">Each family shown by its best model: its rating, interval and battles</span>{/if}
	</div>
{/if}

<div class="table-wrap">
	<table class:compact>
		<thead>
			<tr>
				<th class="num">Rank</th>
				<th>{families ? 'Family' : 'System'}</th>
				<th class="num">Rating</th>
				<th class="ci">95% interval</th>
				{#if !compact}<th class="num">Win rate</th>{/if}
				<th class="num">Battles</th>
			</tr>
		</thead>
		<tbody>
			{#each shown as it (it.r.system)}
				{@const r = it.r}
				{@const s = systems[r.system]}
				<tr>
					<td class="num mono">
						{#if rankOf(it)}{rankOf(it)}{#if !families && !compact && r.rank_low != null && r.rank_low !== r.rank_high}<span class="muted range">
									{r.rank_low}–{r.rank_high}</span
								>{/if}{:else}–{/if}
					</td>
					<td>
						<div class="cell">
						{#if it.family}
							<span class="sys"
								><MakerLogo logo={s?.logo} name={s?.provider ?? r.system} size={compact ? 18 : 20} /><span class="fam"
									><a href={seriesHref(it.family.name)}>{it.family.name}</a><span class="muted sub"
										>best: <a href={systemHref(s, r.system)}>{it.family.best}</a> · {it.family.members} models</span
									></span
								></span
							>
						{:else}
							<span class="sys"><MakerLogo logo={s?.logo} name={s?.provider ?? r.system} size={compact ? 18 : 20} /><a href={systemHref(s, r.system)}>{systemName(s, r.system)}</a></span>
						{/if}
						{#if s}{@render weightsOf(it, s)}{/if}
						{#if s?.meta?.duration === 'requested'}<Tip text={FIXED_LENGTH}><span class="badge">Fixed length</span></Tip>{/if}
						</div>
					</td>
					<td class="num mono strong">{r.rating != null ? Math.round(r.rating) : '–'}</td>
					<td class="ci">
						{#if r.rating != null && r.ci_low != null && r.ci_high != null}
							<div class="bar" title="{Math.round(r.ci_low)}–{Math.round(r.ci_high)}">
								<span class="range-bar" style:left="{x(r.ci_low)}%" style:width="{x(r.ci_high) - x(r.ci_low)}%"></span>
								<span class="point" style:left="{x(r.rating)}%"></span>
							</div>
						{/if}
					</td>
					{#if !compact}<td class="num mono">{r.win_rate != null ? Math.round(r.win_rate * 100) + '%' : '–'}</td>{/if}
					<td class="num mono">{r.battles}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.viewbar {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0 0 10px;
	}
	.viewbar .note {
		font-size: 0.82rem;
	}
	.viewbar :global(.viewseg) {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--bg);
	}
	.viewbar :global(.viewseg [data-part='item']) {
		font-size: 0.8rem;
		padding: 3px 11px;
		border-radius: 999px;
		color: var(--ink-2);
		cursor: pointer;
	}
	.viewbar :global(.viewseg [data-part='item'][data-hover]:not([data-state='checked'])) {
		background: var(--surface-2);
	}
	.viewbar :global(.viewseg [data-part='item'][data-state='checked']) {
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
	}
	.viewbar :global(.viewseg [data-part='item'][data-focus-visible]) {
		outline: 2px solid var(--signal);
		outline-offset: 1px;
	}
	.fam {
		display: inline-flex;
		flex-direction: column;
		line-height: 1.25;
	}
	.fam .sub {
		font-size: 0.78rem;
	}
	.fam .sub a {
		color: inherit;
	}
	.cell {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}
	.sys {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin-right: 4px;
	}
	.muted {
		color: var(--muted);
	}
	.strong {
		font-weight: 600;
		font-size: 0.95rem;
	}
	.range {
		font-size: 0.7rem;
		margin-left: 4px;
	}
	.compact td,
	.compact th {
		padding-top: 7px;
		padding-bottom: 7px;
	}
	td :global(.badge) {
		margin-left: 6px;
	}
	th.ci,
	td.ci {
		width: 30%;
		min-width: 140px;
	}
	.bar {
		position: relative;
		height: 14px;
	}
	.bar::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 6px;
		height: 2px;
		background: var(--surface-2);
	}
	.range-bar {
		position: absolute;
		top: 4px;
		height: 6px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--signal) 35%, transparent);
	}
	.point {
		position: absolute;
		top: 1px;
		width: 12px;
		height: 12px;
		margin-left: -6px;
		border-radius: 50%;
		background: var(--signal);
		border: 2px solid var(--surface);
	}
</style>
