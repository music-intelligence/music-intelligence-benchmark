<script lang="ts">
	// Reference-scored results (F8): accuracy against an answer key per system and condition,
	// with 95% bootstrap intervals over items. Not a rating and not a ranking from votes.
	import Tip from '#lib/components/ui/Tip.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { systemHref, systemName, type Interval, type ReferenceBoard, type ReferenceCondition } from '#lib/api.ts';
	import { Collapsible } from '@ark-ui/svelte/collapsible';

	let { board }: { board: ReferenceBoard } = $props();

	const CONDS: { id: string; label: string; tip: string }[] = [
		{ id: 'symbolic', label: 'Symbolic', tip: 'Note events only: onset, length, pitch and velocity of every note, no audio.' },
		{ id: 'audio', label: 'Audio', tip: 'The rendered audio only (FLAC), the same notes as the symbolic events.' },
		{ id: 'tool', label: 'Tool', tip: 'The audio plus a fixed toolkit’s output: a Basic Pitch transcription and librosa tempo, beats and onsets.' },
		{ id: 'blind', label: 'Blind', tip: 'The question alone, with no music: what a system gets right from the question’s wording. Should sit near chance.' }
	];
	const TYPES: Record<string, string> = {
		transposition: 'Transposition',
		interval: 'Interval',
		meter: 'Meter',
		syncopation: 'Syncopation',
		motif: 'Motif recurrence'
	};

	const first = $derived(board.rows[0]?.results);
	const chance = $derived(first?.chance ?? 0);
	const conds = $derived(CONDS.filter((c) => board.rows.some((r) => r.results.conditions[c.id])));
	/** Best first: by audio accuracy, then symbolic. */
	const rows = $derived(
		[...board.rows].sort((a, b) => {
			const v = (r: (typeof board.rows)[number], c: string) => r.results.conditions[c]?.estimate ?? -1;
			return v(b, 'audio') - v(a, 'audio') || v(b, 'symbolic') - v(a, 'symbolic');
		})
	);
	const pct = (x: number) => `${Math.round(x * 100)}%`;
	const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(Math.round(x * 100))}`;
	const run = (c?: ReferenceCondition) => !!c?.supported && !!c.n;
</script>

{#snippet acc(c: ReferenceCondition | undefined)}
	{#if !c}
		<span class="muted">–</span>
	{:else if !c.supported}
		<Tip text="This system cannot take this condition (for example, no audio input)."><span class="muted small">unsupported</span></Tip>
	{:else if !c.n}
		<span class="muted small">not run</span>
	{:else}
		<div class="acc">
			<span class="mono strong">{pct(c.estimate!)}</span>
			<div class="bar" title="95% interval {pct(c.lo!)}–{pct(c.hi!)} · {c.correct}/{c.n} items">
				<span class="chance" style:left="{chance * 100}%"></span>
				<span class="range-bar" style:left="{c.lo! * 100}%" style:width="{(c.hi! - c.lo!) * 100}%"></span>
				<span class="point" style:left="{c.estimate! * 100}%"></span>
			</div>
			<span class="mono muted small">{pct(c.lo!)}–{pct(c.hi!)}</span>
		</div>
	{/if}
{/snippet}

{#snippet diff(d: Interval | null)}
	{#if d}
		<span class="mono" class:sig={d.lo > 0 || d.hi < 0} title="95% interval {signed(d.lo)} to {signed(d.hi)} points, {d.n} paired items"
			>{signed(d.estimate)}<span class="muted small"> [{signed(d.lo)}, {signed(d.hi)}]</span></span
		>
	{:else}
		<span class="muted">–</span>
	{/if}
{/snippet}

<div class="table-wrap">
	<table class="compact">
		<thead>
			<tr>
				<th>System</th>
				{#each conds as c (c.id)}
					<th class="ci"><Tip text={c.tip}><span>{c.label}</span></Tip></th>
				{/each}
				<th class="num"><Tip text="Symbolic minus audio accuracy on the same items, in points: the modality gap. Bold when its 95% interval excludes zero."><span>Gap</span></Tip></th>
				<th class="num"><Tip text="Tool minus audio accuracy on the same items, in points: what the fixed toolkit adds, not native hearing."><span>Tool uplift</span></Tip></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as r (r.system)}
				{@const s = board.systems[r.system]}
				<tr>
					<td>
						<div class="cell">
							<span class="sys"
								><MakerLogo logo={s?.logo} name={s?.provider ?? r.system} size={18} /><a href={systemHref(s, r.system)}>{systemName(s, r.system)}</a></span
							>
							{#if s}<WeightsBadge weights={s.weights} variant={s.variant} />{/if}
						</div>
						<div class="muted small mono">
							{r.results.model_versions?.[0] ?? r.results.model}{#if r.results.reasoning} · thinking {r.results.reasoning}{/if}
						</div>
					</td>
					{#each conds as c (c.id)}
						<td class="ci">{@render acc(r.results.conditions[c.id])}</td>
					{/each}
					<td class="num">{@render diff(r.results.gap)}</td>
					<td class="num">{@render diff(r.results.uplift)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
{#if first}
	<p class="muted small legend">
		<span class="chance-key"></span> chance ({pct(chance)}) · {first.items.main} items plus {first.items.controls} controls ({first.items.public} public,
		{first.items.hidden} hidden) · 95% bootstrap intervals over items · an abstention counts as wrong
	</p>

	<Collapsible.Root class="details">
		<Collapsible.Trigger class="details-trigger">By question type, abstentions and controls</Collapsible.Trigger>
		<Collapsible.Content>
			<div class="table-wrap">
				<table class="compact">
					<thead>
						<tr>
							<th>System · condition</th>
							{#each Object.keys(TYPES) as t (t)}<th class="num">{TYPES[t]}</th>{/each}
							<th class="num">Public</th>
							<th class="num">Hidden</th>
							<th class="num">Abstained</th>
							<th class="num"><Tip text="Control items play only an unpitched click, so nothing can be heard to answer: abstaining is right."><span>Controls abstained</span></Tip></th>
						</tr>
					</thead>
					<tbody>
						{#each rows as r (r.system)}
							{#each conds.filter((c) => run(r.results.conditions[c.id])) as c (c.id)}
								{@const x = r.results.conditions[c.id]}
								<tr>
									<td class="small">{systemName(board.systems[r.system], r.system)} · {c.label.toLowerCase()}</td>
									{#each Object.keys(TYPES) as t (t)}
										{@const b = x.by_type?.[t]}
										<td class="num mono small">{b?.n ? `${b.correct}/${b.n}` : '–'}</td>
									{/each}
									{#each ['public', 'hidden'] as sp (sp)}
										{@const b = x.by_split?.[sp]}
										<td class="num mono small">{b?.n ? pct(b.correct / b.n) : '–'}</td>
									{/each}
									<td class="num mono small">{x.abstained ?? 0}</td>
									<td class="num mono small">{x.controls?.n ? `${x.controls.abstained}/${x.controls.n}` : '–'}</td>
								</tr>
							{/each}
						{/each}
					</tbody>
				</table>
			</div>
		</Collapsible.Content>
	</Collapsible.Root>
{/if}

<style>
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
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.76rem;
	}
	.strong {
		font-weight: 600;
		font-size: 0.95rem;
	}
	.sig {
		font-weight: 600;
	}
	.compact td,
	.compact th {
		padding-top: 7px;
		padding-bottom: 7px;
	}
	th.ci,
	td.ci {
		min-width: 120px;
	}
	.acc {
		display: grid;
		grid-template-columns: auto;
		gap: 2px;
	}
	.bar {
		position: relative;
		height: 12px;
	}
	.bar::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 5px;
		height: 2px;
		background: var(--surface-2);
	}
	.range-bar {
		position: absolute;
		top: 3px;
		height: 6px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--signal) 35%, transparent);
	}
	.point {
		position: absolute;
		top: 1px;
		width: 10px;
		height: 10px;
		margin-left: -5px;
		border-radius: 50%;
		background: var(--signal);
		border: 2px solid var(--surface);
	}
	.chance,
	.chance-key {
		position: absolute;
		top: 0;
		width: 0;
		height: 12px;
		border-left: 1px dashed var(--muted);
	}
	.chance-key {
		position: relative;
		display: inline-block;
		vertical-align: middle;
		margin-right: 2px;
	}
	.legend {
		margin: 8px 0 0;
	}
	:global(.details) {
		margin-top: 12px;
	}
	:global(.details-trigger) {
		background: none;
		border: 0;
		padding: 4px 0;
		color: var(--ink-2);
		font-size: 0.85rem;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
</style>
