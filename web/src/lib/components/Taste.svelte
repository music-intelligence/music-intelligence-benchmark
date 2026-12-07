<script module lang="ts">
	/** One vote: the systems on sides A and B and the choice (a, b, tie or both_bad). */
	export interface LastVote {
		a: string;
		b: string;
		choice: string;
	}
</script>

<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	// One judge's own rankings, one per benchmark: which systems won their
	// battles. Only that person's taste: no rating model, no uncertainty.
	import { withVariant, type Preference, type TasteBoard } from '#lib/api.ts';

	import WeightsBadge from '#lib/components/WeightsBadge.svelte';

	let {
		boards,
		/** Show each benchmark's name (off when there is only the one in view). */
		titles = true,
		/** Rows shown before "Show all". */
		limit = 8,
		/** Whose votes these are, for the empty state ("you" or "@name"). */
		who = 'you',
		/** The vote just cast: its two systems' rows are marked, with how they moved. */
		last = null
	}: { boards: TasteBoard[]; titles?: boolean; limit?: number; who?: string; last?: LastVote | null } = $props();

	/** Fewer battles than this: shown faded, the share says little yet. */
	const FEW = 5;

	let open = $state<Record<string, boolean>>({});
	const pct = (x: number) => `${Math.round(x * 100)}%`;
	const lost = (p: Preference) => p.losses + p.bothBad;
	const share = (n: number, p: Preference) => `${(n / p.battles) * 100}%`;
	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	// Same order as the server's: share, then wins, then battles, then name.
	const order = (x: Preference, y: Preference) =>
		y.score - x.score || y.wins - x.wins || y.battles - x.battles || x.name.localeCompare(y.name);
	const outcome = (side: 'a' | 'b', choice: string) =>
		choice === 'tie' ? 'tied' : choice === 'both_bad' ? 'lost' : choice === side ? 'won' : 'lost';

	/** Per system in the last vote: what it got and how many places it moved (up is positive). */
	function moves(b: TasteBoard, v: LastVote | null) {
		const out = new Map<string, { result: string; moved: number; isNew: boolean }>();
		if (!v || v.a === v.b) return out;
		const sides = { [v.a]: outcome('a', v.choice), [v.b]: outcome('b', v.choice) };
		// The board before this vote: take the vote back out and sort again.
		const before = b.systems
			.map((p) => {
				const r = sides[p.system];
				if (!r) return p;
				const q = { ...p, battles: p.battles - 1 };
				if (r === 'won') q.wins--;
				else if (r === 'tied') q.ties--;
				else if (v.choice === 'both_bad') q.bothBad--;
				else q.losses--;
				q.score = q.battles ? (q.wins + q.ties / 2) / q.battles : 0;
				return q;
			})
			.filter((p) => p.battles > 0)
			.sort(order);
		for (const [sys, result] of Object.entries(sides)) {
			const now = b.systems.findIndex((p) => p.system === sys);
			if (now < 0) continue;
			const was = before.findIndex((p) => p.system === sys);
			out.set(sys, { result, moved: was < 0 ? 0 : was - now, isNew: was < 0 });
		}
		return out;
	}

	const badge = (c: { result: string; moved: number; isNew: boolean }) =>
		(c.result === 'won' ? '+1 win' : c.result === 'tied' ? '+1 tie' : '+1 loss') +
		(c.isNew ? ' · new' : c.moved > 0 ? ` · ▲${c.moved}` : c.moved < 0 ? ` · ▼${-c.moved}` : '');

	const tip = (p: Preference) =>
		`${withVariant(p.name, p.variant)}: won ${p.wins}, tied ${p.ties}, lost ${lost(p)}${p.bothBad ? ` (${p.bothBad} both bad)` : ''} of ${plural(p.battles, 'battle')}`;
</script>

{#if boards.length === 0}
	<p class="muted">No votes yet: once {who} vote{who === 'you' ? '' : 's'}, the systems {who === 'you' ? 'you' : 'they'} prefer show up here.</p>
{/if}
{#each boards as b (b.family)}
	{@const changed = moves(b, last)}
	<!-- The vote's rows always show, even past the limit. -->
	{@const rows = open[b.family] ? b.systems : b.systems.filter((p, i) => i < limit || changed.has(p.system))}
	<section class="board">
		<header>
			{#if titles}
				<h3><a href="/benchmarks/{b.slug}">{b.title}</a></h3>
			{/if}
			<span class="mono muted count">{plural(b.votes, 'vote')}</span>
			<span class="legend" aria-hidden="true">
				<span><i class="sw won"></i>Won</span>
				<span><i class="sw tied"></i>Tied</span>
				<span><i class="sw lost"></i>Lost</span>
			</span>
		</header>
		<ol class="card list">
			{#each rows as p (p.system)}
				{@const c = changed.get(p.system)}
				<li class:few={p.battles < FEW} class:changed={!!c} class={c?.result} title={tip(p)}>
					<span class="rank mono">{b.systems.indexOf(p) + 1}</span>
					<span class="sys">
						<MakerLogo logo={p.logo} name={p.name} size={20} /><span class="name">{p.name}</span>
						<WeightsBadge weights={p.weights} variant={p.variant} />
						{#if c}
							<Tip text="This vote: {c.result}{c.moved ? `, ${Math.abs(c.moved)} place${Math.abs(c.moved) === 1 ? '' : 's'} ${c.moved > 0 ? 'up' : 'down'}` : ''}"><span class="delta mono">
								{badge(c)}
							</span></Tip>
						{/if}
					</span>
					<span class="bar" role="img" aria-label={tip(p)}>
						{#if p.wins}<span class="seg won" style:width={share(p.wins, p)}></span>{/if}
						{#if p.ties}<span class="seg tied" style:width={share(p.ties, p)}></span>{/if}
						{#if lost(p)}<span class="seg lost" style:width={share(lost(p), p)}></span>{/if}
					</span>
					<span class="pct mono">{pct(p.score)}</span>
					<span class="wtl mono muted">
						{p.wins}–{p.ties}–{lost(p)}
						<span class="n">{plural(p.battles, 'battle')}</span>
					</span>
				</li>
			{/each}
		</ol>
		<footer>
			{#if b.systems.length > limit}
				<button class="link" onclick={() => (open[b.family] = !open[b.family])}>
					{open[b.family] ? 'Show fewer' : `Show all ${b.systems.length}`}
				</button>
			{/if}
			{#if rows.some((p) => p.battles < FEW)}
				<span class="muted note">Faded: fewer than {FEW} battles, too few to say much yet.</span>
			{/if}
		</footer>
	</section>
{/each}

<style>
	.board + .board {
		margin-top: 28px;
	}
	header {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 10px;
	}
	h3 {
		font-size: 1.1rem;
		margin: 0;
	}
	h3 a {
		text-decoration: none;
	}
	.count {
		font-size: 0.8rem;
	}
	.legend {
		margin-left: auto;
		display: flex;
		gap: 14px;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}
	.muted {
		color: var(--muted);
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 6px 0;
	}
	.list li {
		display: grid;
		grid-template-columns: 28px minmax(0, 1.25fr) minmax(120px, 1fr) 44px 108px;
		align-items: center;
		gap: 16px;
		padding: 11px 20px;
	}
	.list li + li {
		border-top: 1px solid var(--line);
	}
	.list li:hover {
		background: color-mix(in srgb, var(--ink) 3%, transparent);
	}
	.list li.few {
		opacity: 0.55;
	}
	/* The two systems of the vote just cast. */
	.list li.changed {
		opacity: 1;
		background: color-mix(in srgb, var(--signal) 9%, transparent);
		box-shadow: inset 3px 0 0 var(--signal);
		animation: flash 1.6s ease-out;
	}
	.list li.changed.lost,
	.list li.changed.tied {
		background: color-mix(in srgb, var(--ink) 5%, transparent);
		box-shadow: inset 3px 0 0 color-mix(in srgb, var(--ink) 40%, transparent);
	}
	@keyframes flash {
		from {
			background: color-mix(in srgb, var(--signal) 28%, transparent);
		}
	}
	.delta {
		flex-shrink: 0;
		font-size: 0.7rem;
		padding: 1px 7px;
		border-radius: 999px;
		white-space: nowrap;
		color: var(--ink-2);
		border: 1px solid var(--line);
	}
	.won .delta {
		color: var(--signal);
		border-color: color-mix(in srgb, var(--signal) 50%, transparent);
	}
	.seg {
		transition: width 0.6s ease-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.list li.changed {
			animation: none;
		}
	}
	.rank {
		color: var(--muted);
		font-size: 0.85rem;
		text-align: right;
	}
	.sys {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.name {
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sys :global(.badge) {
		flex-shrink: 0;
		font-size: 0.62rem;
		padding: 1px 7px;
	}

	/* One bar per system: won, tied, lost, side by side, with a 2px gap between parts. */
	.bar {
		display: flex;
		gap: 2px;
		height: 10px;
	}
	.seg {
		height: 100%;
		min-width: 3px;
	}
	.seg:first-child {
		border-radius: 4px 0 0 4px;
	}
	.seg:last-child {
		border-radius: 0 4px 4px 0;
	}
	.seg:only-child {
		border-radius: 4px;
	}
	.won {
		background: var(--signal);
	}
	.tied {
		background: color-mix(in srgb, var(--ink) 38%, transparent);
	}
	.lost {
		background: color-mix(in srgb, var(--ink) 12%, transparent);
	}
	.pct {
		font-size: 0.95rem;
		text-align: right;
		color: var(--ink);
	}
	.wtl {
		font-size: 0.82rem;
		text-align: right;
		line-height: 1.25;
	}
	.wtl .n {
		display: block;
		font-size: 0.7rem;
	}

	footer {
		display: flex;
		gap: 16px;
		align-items: baseline;
		flex-wrap: wrap;
		margin-top: 10px;
	}
	.note {
		font-size: 0.8rem;
	}
	.link {
		background: none;
		border: 0;
		padding: 0;
		color: var(--ink-2);
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
		font-size: 0.9rem;
	}

	/* Phones: name and share on the first line, the bar and W–T–L under them. */
	@media (max-width: 640px) {
		.list li {
			grid-template-columns: 18px minmax(0, 1fr) auto;
			gap: 6px 12px;
			padding: 10px 14px;
		}
		.rank {
			grid-area: 1 / 1;
		}
		.sys {
			grid-area: 1 / 2;
		}
		.pct {
			grid-area: 1 / 3;
		}
		.bar {
			grid-area: 2 / 2;
			align-self: center;
		}
		.wtl {
			grid-area: 2 / 3;
			white-space: nowrap;
		}
		.wtl .n {
			display: none;
		}
		.legend {
			margin-left: 0;
		}
	}
</style>
