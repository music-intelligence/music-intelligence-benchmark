<script lang="ts">
	// A judge-profile question with too many options for a row of chips (the
	// languages a judge understands): the picked ones as chips that remove on a
	// click, a few suggestions (the browser's own languages first), and a search
	// over every option by its name or its name in the language itself.
	import type { JudgeQuestion } from '#lib/api.ts';
	import { Combobox, createListCollection } from '@ark-ui/svelte/combobox';
	import { Portal } from '@ark-ui/svelte/portal';
	import XIcon from '~icons/iconoir/xmark';

	let { question, value = $bindable() }: { question: JudgeQuestion; value: string | string[] | undefined } = $props();

	type Option = JudgeQuestion['options'][number];
	const selected = $derived(Array.isArray(value) ? value : value ? [value] : []);
	const byId = $derived(new Map(question.options.map((o) => [o.id, o])));
	// Kept in the questionnaire's order, as the API stores them.
	const set = (ids: string[]) => {
		const keep = question.options.filter((o) => ids.includes(o.id)).map((o) => o.id);
		value = keep.length ? keep : undefined;
	};
	const add = (id: string) => !selected.includes(id) && set([...selected, id]);
	const remove = (id: string) => set(selected.filter((x) => x !== id));

	/** The browser's languages (en-GB → en, zh-HK → yue), then the most common ones. */
	const COMMON = ['en', 'es', 'fr', 'de', 'pt', 'zh', 'ja', 'ko', 'hi', 'ar', 'ru', 'it'];
	const browser = typeof navigator === 'undefined' ? [] : (navigator.languages ?? []).map((l) => (/^zh-(hk|mo)/i.test(l) ? 'yue' : l.split('-')[0].toLowerCase()));
	const suggested = $derived([...new Set([...browser, ...COMMON])].filter((id) => byId.has(id) && !selected.includes(id)).slice(0, 8));

	let query = $state('');
	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const matches = $derived.by(() => {
		const q = fold(query.trim());
		return question.options.filter((o) => !selected.includes(o.id) && (!q || fold(o.label).includes(q) || fold(o.native ?? '').includes(q) || o.id === q));
	});
	const collection = $derived(createListCollection<Option>({ items: matches, itemToValue: (o) => o.id, itemToString: (o) => o.label }));
	const label = (o: Option) => (o.native && o.native !== o.label ? `${o.label} · ${o.native}` : o.label);
</script>

<fieldset>
	<legend>{question.title}<span class="hint">{' · pick any'}</span></legend>
	{#if selected.length}
		<ul class="picked" aria-label="Picked">
			{#each selected as id (id)}
				{@const o = byId.get(id)}
				{#if o}
					<li>
						<button type="button" class="chip on" onclick={() => remove(id)} aria-label="Remove {o.label}" title="Remove">
							{o.label}<XIcon aria-hidden="true" />
						</button>
					</li>
				{/if}
			{/each}
		</ul>
	{/if}
	{#if suggested.length}
		<div class="suggested">
			{#each suggested as id (id)}
				<button type="button" class="chip" onclick={() => add(id)}>+ {byId.get(id)!.label}</button>
			{/each}
		</div>
	{/if}
	<Combobox.Root
		{collection}
		bind:inputValue={query}
		value={[]}
		openOnClick
		inputBehavior="autohighlight"
		selectionBehavior="clear"
		positioning={{ sameWidth: true }}
		onValueChange={(d) => d.value[0] && add(d.value[0])}
	>
		<Combobox.Label class="visually-hidden">Find a language</Combobox.Label>
		<Combobox.Control>
			<Combobox.Input placeholder="Find another language…" />
		</Combobox.Control>
		<Portal>
			<Combobox.Positioner>
				<Combobox.Content class="search-choice-list">
					{#each matches as o (o.id)}
						<Combobox.Item item={o}>
							<Combobox.ItemText>{label(o)}</Combobox.ItemText>
						</Combobox.Item>
					{:else}
						<Combobox.Empty>Nothing matches “{query}”. Pick “Another language” for one not listed.</Combobox.Empty>
					{/each}
				</Combobox.Content>
			</Combobox.Positioner>
		</Portal>
	</Combobox.Root>
</fieldset>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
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
	.picked {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.suggested {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font: inherit;
		font-size: 0.92rem;
		padding: 7px 14px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink-2);
		cursor: pointer;
		transition:
			background 0.15s,
			border-color 0.15s;
	}
	.chip:hover {
		border-color: color-mix(in srgb, var(--signal) 60%, var(--line));
	}
	.chip.on {
		background: color-mix(in srgb, var(--signal) 16%, var(--surface));
		border-color: var(--signal);
		color: var(--ink);
		padding-right: 10px;
	}
	.chip :global(svg) {
		width: 14px;
		height: 14px;
		color: var(--muted);
	}
	/* Above the onboarding dialog (z-index 51). */
	:global(.search-choice-list) {
		z-index: 60 !important;
	}
</style>
