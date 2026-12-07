<script lang="ts">
	// A tooltip (Ark UI) around inline content: shown on hover and keyboard focus.
	// Styled by the site's [data-scope='tooltip'] rules in app.css. Written without
	// whitespace around the trigger, so it sits in running text like a word.
	import type { Snippet } from 'svelte';
	import { Portal } from '@ark-ui/svelte/portal';
	import { Tooltip } from '@ark-ui/svelte/tooltip';

	/** text: a plain tip; content: a richer one (lines, emphasis), used instead of text. */
	let { text = '', content, children }: { text?: string; content?: Snippet; children: Snippet } = $props();
</script>

{#if text || content}<Tooltip.Root openDelay={250} closeDelay={80} positioning={{ placement: 'top' }}><Tooltip.Trigger>{#snippet asChild(props)}<button type="button" {...props()} class="tip-trigger">{@render children()}</button>{/snippet}</Tooltip.Trigger><Portal><Tooltip.Positioner><Tooltip.Content>{#if content}{@render content()}{:else}{text}{/if}</Tooltip.Content></Tooltip.Positioner></Portal></Tooltip.Root>{:else}{@render children()}{/if}
