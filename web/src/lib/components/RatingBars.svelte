<script lang="ts">
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { systemHref, systemLabel, systemName, type LeaderboardRow, type System } from '#lib/api.ts';
	import { groupRows } from '#lib/boardGroups.ts';

	/**
	 * The ranking at a glance: one bar per rated system, best first, its rating on
	 * top and its maker's logo and name below, in its maker's brand colour (grey if
	 * it has none); open-weights models are hatched.
	 * Ratings have no true zero (like Elo), so the axis starts at a round hundred
 * below the lowest one, which keeps the gaps at the top visible and still gives
 * the last system a bar. Hover a bar for its 95% interval, rank and battles.
	 */
	let {
		rows,
		systems,
		compact = false
	}: {
		rows: LeaderboardRow[];
		systems: Record<string, System>;
		/** Shorter bars and no caption: a preview among other boards (/benchmarks). */
		compact?: boolean;
	} = $props();

	/** One bar per model, shown by its best-rated variant; the others are listed on hover. */
	const bars = $derived(
		groupRows(rows, systems, 'model')
			.filter((g) => g.best.rating != null)
			.map((g) => {
				const r = g.best;
				const s = systems[r.system];
				const variants = g.members.length > 1 ? g.members.map((m) => ({ label: systems[m.system]?.variant ?? systemLabel(systems[m.system], m.system), rating: m.rating })) : [];
				return {
					row: r,
					rating: r.rating!,
					label: systemName(s, r.system), // the model; its variant is on hover
					variant: s?.variant ?? null,
					variants,
					logo: s?.logo,
					href: systemHref(s, r.system),
					open: s?.weights === 'open',
					color: s?.color ?? null
				};
			})
	);
	const top = $derived(Math.max(1, ...bars.map((b) => b.rating)));
	/** Where the axis starts: the round hundred below the lowest rating (469 → 400, 400 → 300), never below zero. */
	const floor = $derived(Math.max(0, Math.floor((Math.min(...bars.map((b) => b.rating)) - 1) / 100) * 100));
	const span = $derived(Math.max(1, top - floor));
	const at = (x: number) => ((x - floor) / span) * 100;
	/** Gridlines at round steps, a handful across the plot (fewer on the shorter compact one). */
	const step = $derived([100, 200, 250, 500, 1000].find((d) => span / d <= (compact ? 4 : 5)) ?? 1000);
	const grid = $derived.by(() => {
		const out = [floor];
		// Skip a line crowding the floor's own label (400 beside 500).
		for (let g = Math.ceil((floor + 1) / step) * step; g <= top; g += step) if (g - floor >= step / 2) out.push(g);
		return out;
	});
	const fmt = (x: number) => String(Math.round(x)); // as in the table: 1359
	const hasOpen = $derived(bars.some((b) => b.open));
	let hover = $state<number | null>(null);
</script>

{#if bars.length >= 2}
	<figure class="bars" class:compact aria-label="Ratings, best first">
		<div class="legend">
			<span class="key muted">Bars in each maker's colour</span>
			{#if hasOpen}<span class="key"><span class="sw hatched"></span>Open weights</span>{/if}
		</div>
		<div class="scroll">
			<div class="plot" style:--n={bars.length}>
				<span class="gridlayer" aria-hidden="true">
					{#each grid as g (g)}
						<span class="grid" class:base={g === floor} style:bottom="{at(g)}%"><span class="mono">{fmt(g)}</span></span>
					{/each}
				</span>
				{#each bars as b, i (b.row.system)}
					<a
						class="col"
						href={b.href}
						onmouseenter={() => (hover = i)}
						onmouseleave={() => (hover = null)}
						onfocus={() => (hover = i)}
						onblur={() => (hover = null)}
						aria-label="{b.label}: rating {fmt(b.rating)}, rank {b.row.rank ?? '–'}"
					>
						<span class="bar-area">
							<span class="value mono">{fmt(b.rating)}</span>
							<span class="bar" class:hatched={b.open} class:dim={hover !== null && hover !== i} style:--c={b.color} style:height="{Math.max(1.5, at(b.rating))}%"></span>
						</span>
						<span class="logo"><MakerLogo logo={b.logo} name={b.label} size={18} /></span>
						<span class="name">{b.label}</span>
						{#if hover === i}
							<span class="tip" class:right={i > bars.length / 2} role="tooltip">
								<strong>{b.label}{#if b.variant}<span class="muted"> · {b.variant}</span>{/if}</strong>
								<span class="row"><span class="sw" class:hatched={b.open} style:--c={b.color}></span>{b.open ? 'Open weights' : 'Closed'}</span>
								<span class="row mono">Rating {fmt(b.rating)}{#if b.row.ci_low != null && b.row.ci_high != null}&nbsp;({fmt(b.row.ci_low)}–{fmt(b.row.ci_high)}){/if}</span>
								{#if b.row.rank != null}<span class="row mono">Rank {b.row.rank}{#if b.row.rank_low != null && b.row.rank_high != null && b.row.rank_low !== b.row.rank_high}&nbsp;({b.row.rank_low}–{b.row.rank_high}){/if}</span>{/if}
								<span class="row mono">{b.row.battles} battles · {b.row.wins}–{b.row.ties}–{b.row.losses}</span>
								{#if b.variants.length}
									<span class="row muted">{b.variants.length} variants:</span>
									{#each b.variants as v (v.label)}
										<span class="row mono" class:best={v.label === b.variant}>{v.label} · {v.rating != null ? fmt(v.rating) : 'not rated yet'}</span>
									{/each}
								{/if}
							</span>
						{/if}
					</a>
				{/each}
			</div>
		</div>
		{#if !compact}<figcaption class="muted">Rating, best first, on an axis starting at {floor}; each model by its best variant. Hover a bar for its 95% interval and variants; the table below has every number.</figcaption>{/if}
	</figure>
{/if}

<style>
	.bars {
		--neutral: #9a958b;
		margin: 0 0 18px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 14px 16px 10px;
	}
	.legend {
		display: flex;
		gap: 6px 18px;
		font-size: 0.85rem;
		color: var(--ink-2);
		margin-bottom: 6px;
	}
	.key,
	.row {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		flex: none;
	}
	.sw,
	.bar {
		background-color: var(--c, var(--neutral));
	}
	/* Open weights: a light diagonal hatch over the maker's colour. */
	.hatched {
		background-image: repeating-linear-gradient(135deg, rgb(255 255 255 / 0.32) 0 2px, transparent 2px 6px);
	}
	.legend .sw.hatched {
		--c: var(--muted);
	}
	.scroll {
		overflow-x: auto;
		overflow-y: hidden;
		padding-bottom: 6px;
		padding-left: 62px; /* the gridline values, and the first slanted name */
	}
	.plot {
		position: relative;
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(34px, 1fr));
		gap: 2px;
		min-width: calc(var(--n) * 36px);
		--h: 220px; /* the bars' height */
		--label-h: 128px; /* logo and slanted name below */
	}
	.compact .plot {
		--h: 150px;
	}
	.gridlayer {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: var(--h);
		pointer-events: none;
	}
	.grid {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 1px dashed var(--line);
	}
	.grid.base {
		border-top-color: transparent; /* the bars' baseline is drawn under them */
	}
	.grid span {
		position: absolute;
		right: calc(100% + 6px);
		top: -0.6em;
		font-size: 0.7rem;
		color: var(--muted);
	}
	.col {
		position: relative;
		display: grid;
		grid-template-rows: var(--h) 26px calc(var(--label-h) - 26px);
		justify-items: center;
		text-decoration: none;
		color: inherit;
		min-width: 0;
	}
	.bar-area {
		position: relative;
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
		border-bottom: 1px solid var(--line-strong);
	}
	.bar {
		width: min(76%, 38px);
		border-radius: 4px 4px 0 0;
		transition: opacity 0.12s;
	}
	.bar.dim {
		opacity: 0.45;
	}
	.value {
		font-size: 0.72rem;
		color: var(--ink-2);
		margin-bottom: 3px;
		white-space: nowrap;
	}
	.logo {
		display: grid;
		place-items: center;
		padding-top: 6px;
	}
	.name {
		/* Slanted so its end sits under the bar, as on a printed chart. */
		position: absolute;
		/* The end of the name, at its middle, sits right under the logo's centre. */
		top: calc(var(--h) + 34px - 0.575em);
		right: 50%;
		max-width: 118px;
		font-size: 0.74rem;
		line-height: 1.15;
		color: var(--ink-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		transform-origin: center right;
		transform: rotate(-55deg);
	}
	.col:hover .name,
	.col:focus-visible .name {
		color: var(--ink);
	}
	.tip {
		position: absolute;
		left: 50%;
		z-index: 3;
		display: grid;
		gap: 3px;
		min-width: 190px;
		padding: 8px 10px;
		border: 1px solid var(--line-strong);
		border-radius: 8px;
		background: var(--surface);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.15);
		font-size: 0.8rem;
		pointer-events: none;
		white-space: nowrap;
		top: 4px;
	}
	.tip .best {
		font-weight: 600;
	}
	.tip.right {
		left: auto;
		right: 50%;
	}
	figcaption {
		font-size: 0.78rem;
		margin-top: 2px;
	}
	.muted {
		color: var(--muted);
	}
</style>
