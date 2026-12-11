<script lang="ts">
	// "Licence": what its weights' licence allows, use by use, in plain words.
	// Answers come from benchmark/licences.yaml, read from each licence's text, plus
	// the model's own exceptions (a maker's extra permission). A summary, never
	// legal advice: every answer names its section, and the licence is linked.
	import { LICENCE_KIND, TERM_LABEL, type ModelTerms } from '#lib/api.ts';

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
						<span class="ans a-{u.answer}" title={TERM_LABEL[u.answer].text}><span aria-hidden="true">{TERM_LABEL[u.answer].mark}</span></span>
						<div>
							<span class="label" title={u.definition}>{u.label}</span>
							<span class="verdict a-{u.answer}">{TERM_LABEL[u.answer].text}</span>
							{#if u.note || u.ref || u.exception}
								<span class="note small">
									{#if u.exception}<span class="exc">Maker’s own permission.</span>{/if}
									{u.note ?? ''}
									{#if u.ref}<span class="muted mono ref">§ {u.ref}</span>{/if}
									{#if u.source}<a class="muted" href={u.source} rel="external noopener">source</a>{/if}
								</span>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</div>

{#if terms.licence.conditions.length}
	<p class="eyebrow">Main conditions</p>
	<ul class="conds">
		{#each terms.licence.conditions as c (c)}<li>{c}</li>{/each}
	</ul>
{/if}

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
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: 4px 32px;
		margin: 14px 0 6px;
	}
	.eyebrow {
		margin: 0 0 6px;
	}
	.uses {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
		display: grid;
		gap: 9px;
	}
	.uses li {
		display: grid;
		grid-template-columns: 22px 1fr;
		gap: 8px;
		align-items: start;
	}
	.ans {
		width: 20px;
		height: 20px;
		border-radius: 999px;
		display: inline-grid;
		place-items: center;
		font-size: 0.72rem;
		font-weight: 700;
		border: 1px solid var(--line-strong);
		color: var(--muted);
		margin-top: 1px;
	}
	.ans.a-yes {
		background: var(--ok);
		border-color: var(--ok);
		color: var(--surface);
	}
	.ans.a-conditions {
		border-color: var(--ok);
		color: var(--ok);
	}
	.ans.a-no {
		background: var(--bad);
		border-color: var(--bad);
		color: var(--surface);
	}
	.ans.a-ask {
		border-color: var(--bad);
		color: var(--bad);
	}
	.label {
		font-weight: 600;
		cursor: help;
	}
	.verdict {
		margin-left: 6px;
		font-size: 0.82rem;
		color: var(--muted);
	}
	.verdict.a-yes,
	.verdict.a-conditions {
		color: var(--ok);
	}
	.verdict.a-no,
	.verdict.a-ask {
		color: var(--bad);
	}
	.note {
		display: block;
		color: var(--ink-2);
		margin-top: 1px;
	}
	.exc {
		font-weight: 600;
	}
	.ref {
		margin-left: 4px;
		font-size: 0.75rem;
		white-space: nowrap;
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
