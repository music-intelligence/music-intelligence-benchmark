<script lang="ts">
	// One question of the judge questionnaire as a row of chips: pick one, or
	// several where the question allows; picking a chosen one again clears it.
	import type { JudgeQuestion } from '#lib/api.ts';
	import { ToggleGroup } from '@ark-ui/svelte/toggle-group';
	import SearchChoiceField from '#lib/components/SearchChoiceField.svelte';

	let { question, value = $bindable() }: { question: JudgeQuestion; value: string | string[] | undefined } = $props();

	const selected = $derived(Array.isArray(value) ? value : value ? [value] : []);
	function change(next: string[]) {
		value = question.multi ? (next.length ? next : undefined) : next[0];
	}
</script>

{#if question.search}
	<SearchChoiceField {question} bind:value />
{:else}
	<fieldset>
		<legend>{question.title}{#if question.multi}<span class="hint">{' · pick any'}</span>{/if}</legend>
		<ToggleGroup.Root class="chips" value={selected} multiple={question.multi} deselectable onValueChange={(d) => change(d.value)}>
			{#each question.options as o (o.id)}
				<ToggleGroup.Item class="chip" value={o.id}>{o.label}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</fieldset>
{/if}

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 12px;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.hint {
		font-weight: 400;
		color: var(--muted);
		font-size: 0.85rem;
	}
	fieldset :global(.chips) {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	fieldset :global(.chip) {
		font: inherit;
		font-size: 0.92rem;
		padding: 7px 14px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		cursor: pointer;
		transition:
			background 0.15s,
			border-color 0.15s;
	}
	fieldset :global(.chip:hover) {
		border-color: color-mix(in srgb, var(--signal) 60%, var(--line));
	}
	fieldset :global(.chip[data-state='on']) {
		background: color-mix(in srgb, var(--signal) 16%, var(--surface));
		border-color: var(--signal);
		color: var(--ink);
	}
</style>
