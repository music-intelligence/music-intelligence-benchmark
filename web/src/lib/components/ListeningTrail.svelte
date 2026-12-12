<script lang="ts">
	// What a person played of each track in a battle (editors): a bar per track
	// with the stretches heard, and every stretch in the order it was played, so
	// seeks, replays and switches between the sides show.
	import type { Listening, PlayedSpan } from '#lib/api.ts';

	let { listening, durations }: { listening: Listening; durations: Partial<Record<'a' | 'b' | 'mix', number>> } = $props();

	const LABEL = { a: 'A', b: 'B', mix: 'Song' } as const;
	const keys = $derived((['mix', 'a', 'b'] as const).filter((k) => listening[k]?.trail?.length || listening[k]?.heard?.length));
	const length = (k: 'a' | 'b' | 'mix') =>
		durations[k] || Math.max(1, ...(listening[k]?.trail ?? []).map((s) => s[1]), ...(listening[k]?.heard ?? []).map((s) => s[1]));
	/** Heard stretches: given for A and B, rebuilt from the trail otherwise. */
	const heardOf = (k: 'a' | 'b' | 'mix') => {
		const h = listening[k]?.heard;
		if (h?.length) return h;
		const all = [...(listening[k]?.trail ?? [])].map((s) => [s[0], s[1]] as [number, number]).sort((x, y) => x[0] - y[0]);
		const out: [number, number][] = [];
		for (const [a, b] of all) {
			const p = out[out.length - 1];
			if (p && a <= p[1] + 0.05) p[1] = Math.max(p[1], b);
			else out.push([a, b]);
		}
		return out;
	};
	const total = (spans: [number, number][]) => spans.reduce((n, [a, b]) => n + b - a, 0);
	/** Every stretch of every track, in play order. */
	const steps = $derived(
		keys
			.flatMap((k) => (listening[k]?.trail ?? []).map((s: PlayedSpan) => ({ k, from: s[0], to: s[1], at: s[2] })))
			.sort((x, y) => x.at - y.at)
	);
	const start = $derived(steps[0]?.at ?? 0);
	const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
	const pct = (x: number, k: 'a' | 'b' | 'mix') => `${Math.min(100, (x / length(k)) * 100)}%`;
	let showAll = $state(false);
	const shown = $derived(showAll ? steps : steps.slice(0, 40));
</script>

<div class="tracks">
	{#each keys as k (k)}
		{@const h = heardOf(k)}
		<div class="track">
			<span class="mono name">{LABEL[k]}</span>
			<span class="bar" title="Stretches played">
				{#each h as [a, b], i (i)}<span class="heard" style:left={pct(a, k)} style:width={pct(b - a, k)}></span>{/each}
			</span>
			<span class="mono muted small">{clock(total(h))} of {clock(length(k))} · {listening[k]?.trail?.length ?? 0} stretch{(listening[k]?.trail?.length ?? 0) === 1 ? '' : 'es'}</span>
		</div>
	{/each}
</div>

{#if steps.length}
	<ol class="steps mono small">
		{#each shown as s, i (i)}
			<li>
				<span class="muted">+{clock((s.at - start) / 1000)}</span>
				<span class="side side-{s.k}">{LABEL[s.k]}</span>
				{clock(s.from)}–{clock(s.to)}
				{#if i > 0 && shown[i - 1].k === s.k && Math.abs(s.from - shown[i - 1].to) >= 0.3}<span class="muted">{s.from < shown[i - 1].to ? '↺ back' : '→ skip'}</span>{/if}
			</li>
		{/each}
	</ol>
	{#if steps.length > 40}
		<button class="btn btn-sm btn-ghost" onclick={() => (showAll = !showAll)}>{showAll ? 'Fewer' : `All ${steps.length} stretches`}</button>
	{/if}
{/if}

<style>
	.tracks {
		display: grid;
		gap: 6px;
	}
	.track {
		display: grid;
		grid-template-columns: 3.5em 1fr auto;
		align-items: center;
		gap: 10px;
	}
	.bar {
		position: relative;
		height: 8px;
		border-radius: 4px;
		background: var(--line);
		overflow: hidden;
	}
	.heard {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--signal);
	}
	.steps {
		list-style: none;
		padding: 0;
		margin: 10px 0 6px;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
	}
	.steps li {
		display: inline-flex;
		gap: 6px;
		white-space: nowrap;
	}
	.side {
		font-weight: 600;
	}
	.small {
		font-size: 0.8rem;
	}
	.muted {
		color: var(--muted);
	}
</style>
