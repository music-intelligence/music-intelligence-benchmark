<script lang="ts">
	import type { Family } from '#lib/api.ts';

	/** A benchmark family as a chip in its area's colour, with its code, linked to the catalog (href null: not a link, for use inside one). */
	let { family, href = `/models?type=${family.slug}` }: { family: Family; href?: string | null } = $props();
</script>

<svelte:element this={href == null ? 'span' : 'a'} class="fam-chip tone-{family.area}" {href}><span class="code">{family.code}</span>{family.title}</svelte:element>

<style>
	.fam-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 1px 10px 1px 3px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
		background: color-mix(in srgb, var(--c) 8%, transparent);
		color: var(--ink);
		font-size: 0.88rem;
		line-height: 1.6;
		text-decoration: none;
		white-space: nowrap;
	}
	a.fam-chip:hover {
		border-color: var(--c);
	}
	.code {
		border-radius: 999px;
		padding: 0 6px;
		font-size: 0.68rem;
		line-height: 1.5;
	}
</style>
