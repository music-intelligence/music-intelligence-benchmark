<script lang="ts">
	// "How to judge": a battle protocol's guide for listeners who aren't musicians:
	// what the two sides are, what good sounds like, and each reason in a sentence.
	// Open for a judge's first few battles of a kind, then folded away (one click opens it).
	import { Collapsible } from '@ark-ui/svelte/collapsible';
	import type { JudgeGuide } from '#lib/api.ts';

	let { guide, kind }: { guide: JudgeGuide; /** Which battles this guide is for (the task), to count how often it was shown. */ kind: string } = $props();

	const SHOW_FIRST = 3;
	const storeKey = $derived(`mib.guide.${kind}`);
	let open = $state(false);
	let counted = '';

	$effect(() => {
		const key = storeKey;
		if (counted === key) return;
		counted = key;
		let seen = 0;
		try {
			seen = Number(localStorage.getItem(key)) || 0;
			localStorage.setItem(key, String(seen + 1));
		} catch {
			/* private browsing: always open */
		}
		open = seen < SHOW_FIRST;
	});

	const reasons = $derived(Object.entries(guide.reasons ?? {}));
</script>

<Collapsible.Root class="guide" {open} onOpenChange={(d) => (open = d.open)}>
	<Collapsible.Trigger class="guide-trigger">
		<svg class="chev" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
		How to judge
	</Collapsible.Trigger>
	<Collapsible.Content class="guide-body">
		<p class="summary">{guide.summary}</p>
		<div class="cols">
			{#if guide.good?.length}
				<div>
					<p class="eyebrow">Good sounds like</p>
					<ul class="good">
						{#each guide.good as g (g)}<li>{g}</li>{/each}
					</ul>
				</div>
			{/if}
			{#if reasons.length}
				<div>
					<p class="eyebrow">The reasons you can tick</p>
					<dl>
						{#each reasons as [r, what] (r)}<dt>{r}</dt><dd>{what}</dd>{/each}
					</dl>
				</div>
			{/if}
		</div>
		{#if guide.tip}<p class="tip">{guide.tip}</p>{/if}
	</Collapsible.Content>
</Collapsible.Root>

<style>
	:global(.guide) {
		margin: 24px 0 0;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--surface);
	}
	:global(.guide-trigger) {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 11px 16px;
		border: 0;
		background: transparent;
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		font-size: 0.95rem;
		cursor: pointer;
		text-align: left;
	}
	.chev {
		transition: transform 0.15s;
		color: var(--muted);
	}
	:global(.guide-trigger[data-state='open']) .chev {
		transform: rotate(90deg);
	}
	:global(.guide-body) {
		padding: 0 16px 14px 36px;
	}
	.summary {
		margin: 0 0 12px;
		max-width: 68ch;
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 8px 28px;
	}
	.eyebrow {
		margin: 0 0 6px;
	}
	ul.good {
		margin: 0;
		padding-left: 18px;
		font-size: 0.9rem;
		color: var(--ink-2);
		display: grid;
		gap: 4px;
	}
	dl {
		margin: 0;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 12px;
		font-size: 0.9rem;
	}
	dt {
		font-weight: 600;
		white-space: nowrap;
	}
	dd {
		margin: 0;
		color: var(--ink-2);
	}
	.tip {
		margin: 12px 0 0;
		font-size: 0.88rem;
		color: var(--muted);
	}
	@media (max-width: 520px) {
		:global(.guide-body) {
			padding-left: 16px;
		}
		dl {
			grid-template-columns: 1fr;
			gap: 0;
		}
		dd {
			margin-bottom: 6px;
		}
	}
</style>
