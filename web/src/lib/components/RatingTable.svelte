<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import type { LeaderboardRow, System } from '#lib/api.ts';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { FIXED_LENGTH, familyWeights, seriesHref, systemHref, systemLabel, systemName } from '#lib/api.ts';
	import { SegmentGroup } from '@ark-ui/svelte/segment-group';
	import { boardView, restoreBoardView, setBoardView, type BoardView } from '#lib/boardView.svelte.ts';
	import { groupRows, hasGroups } from '#lib/boardGroups.ts';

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

	// Three views (boardView): every variant on its own row; one row per model,
	// shown by its best-rated variant (the default); one row per model family,
	// shown by its best-rated model. A group's rating, interval and battles are
	// its best member's own; ratings are never pooled.
	type Row = { r: LeaderboardRow; group?: { kind: 'model' | 'family'; name: string; members: number; rated: number; best: string }; place?: number | null };
	const hasVariants = $derived(hasGroups(rows, systems, 'model'));
	const hasFamilies = $derived(hasGroups(rows, systems, 'family'));
	/** The switch only offers views that change something; with none, there is no switch. */
	const options = $derived([
		...(hasVariants ? [{ value: 'variants', label: 'All variants' }] : []),
		{ value: 'models', label: 'Models' },
		...(hasFamilies ? [{ value: 'families', label: 'Families' }] : [])
	]);
	const mode = $derived<BoardView>(options.some((o) => o.value === boardView.value) ? boardView.value : 'models');
	const families = $derived(mode === 'families');
	const view = $derived.by((): Row[] => {
		if (mode === 'variants' || (mode === 'models' && !hasVariants)) return rows.map((r) => ({ r }));
		const by = mode === 'families' ? 'family' : 'model';
		return groupRows(rows, systems, by).map((g) => {
			const s = systems[g.best.system];
			const named = by === 'family' ? !!s?.series : !!s?.model;
			return {
				r: g.best,
				place: g.place,
				group:
					named && g.members.length > 1
						? { kind: by, name: g.key, members: g.members.length, rated: g.members.filter((m) => m.rating != null).length, best: by === 'family' ? systemLabel(s, g.best.system) : (s?.variant ?? '') }
						: undefined
			};
		});
	});
	const shown = $derived(limit ? view.slice(0, limit) : view);
	const grouped = $derived(mode !== 'variants' && (mode === 'families' || hasVariants));
	const rankOf = (it: Row) => (grouped ? (it.place ?? null) : it.r.rank);
	$effect(restoreBoardView);
</script>

<!-- In the Families view a family's weights are those of all its models, not only the best one.
     Variant tags (Q8_0, BF16) only in All variants: the other views list models. -->
{#snippet weightsOf(it: Row, s: System)}
	{#if it.group?.kind === 'family' && s.seriesWeights?.length}<WeightsBadge weights={familyWeights(s.seriesWeights)} members={s.seriesWeights} />{:else}<WeightsBadge weights={s.weights} variant={mode === 'variants' ? s.variant : null} />{/if}
{/snippet}

{#if options.length > 1}
	<div class="viewbar" class:compact>
		<SegmentGroup.Root class="viewseg" orientation="horizontal" value={mode} aria-label="Show" onValueChange={(d) => d.value && setBoardView(d.value as BoardView)}>
			{#each options as o (o.value)}
				<SegmentGroup.Item value={o.value}><SegmentGroup.ItemText>{o.label}</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
			{/each}
		</SegmentGroup.Root>
		{#if families}<span class="muted note">Each family shown by its best model: its rating, interval and battles</span>
		{:else if grouped}<span class="muted note">Each model shown by its best variant: its rating, interval and battles</span>{/if}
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
						{#if rankOf(it)}{rankOf(it)}{#if !grouped && !compact && r.rank_low != null && r.rank_low !== r.rank_high}<span class="muted range">
									{r.rank_low}–{r.rank_high}</span
								>{/if}{:else}–{/if}
					</td>
					<td>
						<div class="cell">
						{#if it.group?.kind === 'family'}
							<span class="sys"
								><MakerLogo logo={s?.logo} name={s?.provider ?? r.system} size={compact ? 18 : 20} /><span class="fam"
									><a href={seriesHref(it.group.name)}>{it.group.name}</a><span class="muted sub"
										>best: <a href={systemHref(s, r.system)}>{it.group.best}</a> · {it.group.members} models</span
									></span
								></span
							>
						{:else if it.group}
							<span class="sys"
								><MakerLogo logo={s?.logo} name={s?.provider ?? r.system} size={compact ? 18 : 20} /><span class="fam"
									><a href={systemHref(s, r.system)}>{systemName(s, r.system)}</a><span class="muted sub"
										>{it.group.rated > 1 ? `best of ${it.group.rated} variants` : `${it.group.rated || 'none'} of ${it.group.members} variants rated`}</span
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
	/* A group's note sits on the name's line, so every row keeps one height. */
	.fam {
		display: inline-flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.fam .sub {
		font-size: 0.78rem;
		white-space: nowrap;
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
