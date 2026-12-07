<script lang="ts">
	import { WEIGHTS_LABEL, mixedText, type FamilyWeights, type Weights } from '#lib/api.ts';
	import Tip from '#lib/components/ui/Tip.svelte';
	import OpenIcon from '~icons/iconoir/download';
	/**
	 * A system's variant ("BF16", "Q8_0") as a tag of its own, then its weights: open
	 * weights get a download icon, closed ones nothing. A family's "mixed" lists what
	 * its models have in a tooltip.
	 * `full` spells "Open weights" out, for page headers. `planned`: open weights the
	 * maker has announced but not released yet (the model is still to come).
	 */
	let {
		weights,
		members = [],
		variant = null,
		full = false,
		planned = false
	}: { weights: FamilyWeights; members?: Weights[]; variant?: string | null; full?: boolean; planned?: boolean } = $props();
</script>

<!-- The variant as its own tag, then the weights tag. -->
{#if weights === 'open' && planned}<span class="tags"
		><Tip text="Open weights planned: the maker says anyone will be able to download and run it once it is out"
			><span class="badge w-open w-planned"><OpenIcon aria-hidden="true" />{full ? 'Open weights planned' : 'Planned'}</span></Tip
		></span
	>{:else if weights === 'open'}<span class="tags"
		>{#if variant}<span class="badge variant">{variant}</span>{/if}<Tip text="Open weights: anyone can download and run this model"
			><span class="badge w-open" class:icon-only={!full} aria-label="Open weights"><OpenIcon aria-hidden="true" />{#if full}Open weights{/if}</span></Tip
		></span
	>{:else if weights === 'mixed'}<span class="tags"><Tip text={mixedText(members)}><span class="badge w-mixed"><OpenIcon aria-hidden="true" />Mixed</span></Tip></span
	>{:else if weights === 'closed'}{#if variant}<span class="tags"><span class="badge variant">{variant}</span></span>{/if}{:else}<span class="tags"
		><span class="badge w-{weights}">{WEIGHTS_LABEL[weights] ?? weights}</span>{#if variant}<span class="badge variant">{variant}</span>{/if}</span
	>{/if}

<style>
	.badge :global(svg) {
		width: 1.1em;
		height: 1.1em;
		flex: none;
	}
	.badge {
		gap: 4px;
	}
	.w-open {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.tags {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		vertical-align: middle;
	}
	.variant {
		color: var(--ink-2);
		text-transform: none;
	}
	.icon-only {
		padding: 3px;
	}
	.w-planned {
		border-style: dashed;
		cursor: help;
	}
	.w-mixed {
		color: var(--ink-2);
		border-style: dashed;
		cursor: help;
	}
</style>
