<script lang="ts">
	// "Licence": what its weights' licence allows, use by use, in plain words.
	// Answers come from benchmark/licences.yaml, read from each licence's text, plus
	// the model's own exceptions (a maker's extra permission). A summary, never
	// legal advice: every answer names its section, and the licence is linked.
	import { LICENCE_KIND, TERM_LABEL, type ModelTerms } from '#lib/api.ts';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { Collapsible } from '@ark-ui/svelte/collapsible';

	let { terms }: { terms: ModelTerms } = $props();

	const groups = $derived([
		{ key: 'outputs', title: 'What it makes', uses: terms.uses.filter((u) => u.group === 'outputs') },
		{ key: 'model', title: 'The model itself', uses: terms.uses.filter((u) => u.group === 'model') }
	]);
	const date = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
</script>

<p class="head">
	<a href={terms.licence.url} rel="external noopener"><strong>{terms.licence.name}</strong></a>
	<span class="badge kind-{terms.licence.kind}">{LICENCE_KIND[terms.licence.kind]}</span>
</p>
<p class="summary">{terms.licence.summary}</p>
{#if terms.note}<p class="muted small">{terms.note}</p>{/if}

<div class="groups">
	{#each groups as g (g.key)}
		<div>
			<p class="eyebrow">{g.title}</p>
			<ul class="uses">
				{#each g.uses as u (u.id)}
					<li>
						<span class="ans a-{u.answer}" aria-hidden="true">{TERM_LABEL[u.answer].mark}</span>
						<Tip text={[u.exception ? 'Maker’s own permission.' : '', u.note ?? '', u.ref ? `Section ${u.ref}.` : ''].filter(Boolean).join(' ') || u.definition}
							><span class="label">{u.label}</span></Tip
						>
						<span class="verdict a-{u.answer}">{TERM_LABEL[u.answer].text}{#if u.exception}<sup class="exc" title="Maker’s own permission">*</sup>{/if}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</div>

{#if terms.licence.conditions.length}
	<Collapsible.Root class="conds-box">
		<Collapsible.Trigger class="conds-trigger">Main conditions <span class="muted">({terms.licence.conditions.length})</span></Collapsible.Trigger>
		<Collapsible.Content>
			<ul class="conds">
				{#each terms.licence.conditions as c (c)}<li>{c}</li>{/each}
			</ul>
		</Collapsible.Content>
	</Collapsible.Root>
{/if}
{#if terms.uses.some((u) => u.exception)}<p class="muted small exc-key"><sup>*</sup> The maker’s own permission, on top of the licence.</p>{/if}

<p class="muted small foot">
	A summary of the licence’s text{terms.as_of ? `, read on ${date(terms.as_of)}` : ''}, not legal advice. The
	<a href={terms.licence.url} rel="external noopener">licence</a>{#if terms.source && terms.source !== terms.licence.url}{' '}and <a
			href={terms.source}
			rel="external noopener">the maker’s statement</a
		>{/if}{' '}decide; read them before relying on this.
</p>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin: 0 0 4px;
	}
	.summary {
		margin: 0 0 8px;
		max-width: 70ch;
	}
	.badge.kind-permissive {
		color: var(--ok);
	}
	.badge.kind-non-commercial {
		color: var(--bad);
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
		gap: 4px 28px;
		margin: 14px 0 6px;
	}
	.eyebrow {
		margin: 0 0 6px;
	}
	.uses {
		list-style: none;
		margin: 0 0 8px;
		padding: 0;
		display: grid;
		gap: 0;
	}
	.uses li {
		display: grid;
		grid-template-columns: 20px minmax(0, 1fr) auto;
		gap: 10px;
		align-items: baseline;
		padding: 6px 0;
		border-bottom: 1px solid var(--line);
	}
	.ans {
		font-weight: 700;
		text-align: center;
		color: var(--muted);
	}
	.ans.a-yes,
	.ans.a-conditions {
		color: var(--ok);
	}
	.ans.a-no,
	.ans.a-ask {
		color: var(--bad);
	}
	.label {
		font-size: 0.94rem;
	}
	.verdict {
		font-size: 0.82rem;
		color: var(--muted);
		white-space: nowrap;
		text-align: right;
	}
	.verdict.a-yes,
	.verdict.a-conditions {
		color: var(--ok);
	}
	.verdict.a-no,
	.verdict.a-ask {
		color: var(--bad);
	}
	.exc {
		margin-left: 1px;
	}
	.exc-key {
		margin: 4px 0 0;
	}
	:global(.conds-trigger) {
		border: 0;
		background: none;
		padding: 4px 0;
		font: inherit;
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--ink);
		cursor: pointer;
	}
	:global(.conds-trigger)::before {
		content: '▸ ';
		color: var(--muted);
	}
	:global(.conds-trigger[data-state='open'])::before {
		content: '▾ ';
	}
	.conds {
		margin: 0 0 10px;
		padding-left: 18px;
		display: grid;
		gap: 3px;
		max-width: 80ch;
	}
	.foot {
		margin: 8px 0 0;
	}
</style>
