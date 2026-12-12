<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import Ago from '#lib/components/Ago.svelte';
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import RatingTable from '#lib/components/RatingTable.svelte';
	import RatingBars from '#lib/components/RatingBars.svelte';
	let { data } = $props();
	const live = $derived(data.boards.filter((x) => x.family.status === 'active'));
	const prep = $derived(data.boards.filter((x) => x.family.status !== 'active'));
	// The roadmap's phases (spec: Roadmap). A family starts in the first phase its
	// phase line names ("Phase 1 pilot · Phase 3 full" starts in Phase 1).
	const PHASES: Record<number, string> = { 1: 'Alongside the flagship', 2: 'Composition, voice and sound', 3: 'Manipulate and understand', 4: 'Advanced studies' };
	const startOf = (phase: string) => Number(/Phase (\d+)/.exec(phase)?.[1] ?? 9);
	/** "Phase 1 pilot · Phase 3 full" → "Pilot first, full in Phase 3"; a single phase has no note. */
	const noteOf = (phase: string) => {
		const parts = phase.split('·').map((p) => /Phase (\d+)\s*(.*)/.exec(p.trim())).filter((m): m is RegExpExecArray => !!m && !!m[2]);
		if (parts.length < 2) return '';
		const [first, ...later] = parts;
		const text = [`${first[2]} first`, ...later.map((m) => `${m[2]} in Phase ${m[1]}`)].join(', ');
		return text.charAt(0).toUpperCase() + text.slice(1);
	};
	const phases = $derived.by(() => {
		const by = new Map<number, typeof prep>();
		for (const x of prep) by.set(startOf(x.family.phase), [...(by.get(startOf(x.family.phase)) ?? []), x]);
		return [...by.entries()].sort((a, b) => a[0] - b[0]);
	});
</script>

<Seo
	title="Benchmarks: rankings of music AI"
	description="Rankings of music AI systems from blind listening battles, one per benchmark, each rating with a 95% interval. Music generation is live; nine more benchmarks are in preparation."
/>

<div class="wrap page">
	<p class="eyebrow">Ten benchmarks · four areas</p>
	<h1>Benchmarks</h1>
	<p class="lede">
		Music AI is not one skill, so there is no overall "best music AI". Each benchmark covers one family of abilities and has its own ranking, pooled over its tasks
		with each task weighted equally, and a 95% interval on every rating.
	</p>

	{#each live as x (x.family.code)}
		{@const rows = x.board?.rows ?? []}
		<section class="board tone-{x.family.area}">
			<div class="board-head">
				<div class="title">
					<span class="code">{x.family.code}</span>
					<h2><a href="/benchmarks/{x.family.slug}">{x.family.title}</a></h2>
					<span class="badge badge-signal dot">Live</span>
				</div>
				<a class="btn btn-sm" href="/benchmarks/{x.family.slug}">Tasks and per-task rankings →</a>
			</div>
			<p class="summary">{x.family.summary}</p>
			{#if rows.length}
				<RatingBars {rows} systems={x.board!.systems} compact />
				<RatingTable {rows} systems={x.board!.systems} compact />
				<p class="mono muted meta">
					{x.board!.votesRated} votes · {x.board!.experiments.length}
					{x.board!.experiments.length === 1 ? 'task' : 'tasks'} · updated <Ago at={x.board!.computedAt} />
				</p>
			{:else}
				<p class="muted">No votes rated yet.</p>
			{/if}
		</section>
	{:else}
		<p class="muted">No benchmark is open for voting yet.</p>
	{/each}

	{#if prep.length}
		<section class="roadmap">
			<h2 class="later">Coming next</h2>
			<p class="muted">Each benchmark gets its own ranking when it opens for voting, phase by phase as in the <a href={PUBLIC_SPEC_URL + '/roadmap'} rel="external">roadmap</a>.</p>
			<ol class="phases">
				{#each phases as [n, items] (n)}
					<li class="phase">
						<div class="ph">
							<span class="ph-n mono">Phase {n}</span>
							<span class="ph-name">{PHASES[n] ?? ''}</span>
						</div>
						<ul class="fams">
							{#each items as x (x.family.code)}
								{@const note = noteOf(x.family.phase)}
								<li class="tone-{x.family.area}">
									<a class="fam" href="/benchmarks/{x.family.slug}">
										<span class="code">{x.family.code}</span>
										<span class="ft">{x.family.title}</span>
										<span class="fs">{x.family.summary}</span>
										{#if note}<span class="note mono">{note}</span>{/if}
									</a>
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ol>
		</section>
	{/if}
</div>

<style>
	.page {
		padding-top: 48px;
	}
	.muted {
		color: var(--muted);
	}
	.board {
		margin-top: 36px;
	}
	.board-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.title {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.title h2 {
		margin: 0;
		font-size: 1.8rem;
	}
	.title h2 a {
		text-decoration: none;
	}
	.summary {
		margin: 6px 0 14px;
		color: var(--ink-2);
		max-width: 70ch;
	}
	.meta {
		margin: 8px 0 0;
		font-size: 0.85rem;
	}
	.later {
		margin: 56px 0 4px;
	}
	.phases {
		list-style: none;
		padding: 0;
		margin: 20px 0 0;
		border-top: 1px solid var(--line);
	}
	.phase {
		display: grid;
		grid-template-columns: 220px minmax(0, 1fr);
		gap: 8px 28px;
		padding: 18px 0;
		border-bottom: 1px solid var(--line);
	}
	.ph {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: 6px;
	}
	.ph-n {
		font-size: 0.75rem;
		color: var(--muted);
		letter-spacing: 0.04em;
	}
	.ph-name {
		font-weight: 500;
	}
	.fams {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 2px;
	}
	.fam {
		display: grid;
		grid-template-columns: 44px minmax(160px, 240px) minmax(0, 1fr);
		align-items: baseline;
		gap: 2px 14px;
		padding: 8px 10px;
		margin-inline: -10px;
		border-radius: 10px;
		color: inherit;
		text-decoration: none;
	}
	.fam:hover {
		background: color-mix(in srgb, var(--c) 9%, transparent);
	}
	.fam:hover .ft {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.fam .code {
		justify-self: start;
	}
	.ft {
		font-weight: 500;
	}
	.fs {
		color: var(--ink-2);
		font-size: 0.92rem;
	}
	.note {
		grid-column: 3;
		font-size: 0.72rem;
		color: var(--c);
	}
	@media (max-width: 760px) {
		.phase {
			grid-template-columns: 1fr;
		}
		.ph {
			flex-direction: row;
			align-items: baseline;
			gap: 10px;
			padding-top: 0;
		}
		.fam {
			grid-template-columns: 44px minmax(0, 1fr);
		}
		.fs,
		.note {
			grid-column: 2;
		}
	}
</style>
