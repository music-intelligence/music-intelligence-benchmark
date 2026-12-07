<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { LANGUAGE_LABEL, genreLabel, systemHref, systemName, takeHref } from '#lib/api.ts';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';

	let { data } = $props();
	const b = $derived(data.brief);
	const m = $derived(b.meta);
	const exps = $derived(data.experiments);
	const constraints = $derived(Object.entries((m.constraints ?? {}) as Record<string, unknown>));
	const fmt = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v));
	const dur = (s?: number) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
	const vocals: Record<string, string> = { required: 'Vocals', none: 'Instrumental', optional: 'Vocals optional' };
	type Take = (typeof exps)[number]['takes'][number];
	/** Takes grouped by system, in order, with the model version most of them recorded (shown once). */
	function bySystem(takes: Take[]) {
		const groups: { system: string; takes: Take[]; version: string }[] = [];
		for (const t of takes) {
			const last = groups.at(-1);
			if (last?.system === t.system) last.takes.push(t);
			else groups.push({ system: t.system, takes: [t], version: '' });
		}
		for (const g of groups) {
			const count = new Map<string, number>();
			for (const t of g.takes) if (t.modelVersion) count.set(t.modelVersion, (count.get(t.modelVersion) ?? 0) + 1);
			g.version = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
		}
		return groups;
	}
</script>

<svelte:head><title>{b.title} · Briefs · MIB</title></svelte:head>

<div class="wrap page">
	<p class="crumbs mono"><a href="/admin/briefs">Briefs</a> / <a href="/admin/briefs?pool={b.pool}">{data.pool?.title ?? b.pool}</a></p>
	<h1>{b.title}</h1>
	<div class="badges">
		<span class="badge mono">{b.id}</span>
		{#if m.vocals}<span class="badge">{vocals[m.vocals] ?? m.vocals}</span>{/if}
		{#if m.language}<span class="badge">{LANGUAGE_LABEL[m.language] ?? m.language}</span>{/if}
		{#each (m.genres ?? []) as g (g)}<span class="badge">{genreLabel(g)}</span>{/each}
		{#each data.releases as r (r)}<span class="badge badge-ok">{b.pool}@{r}</span>{:else}<span class="badge">Unreleased</span>{/each}
	</div>

	<h2>Prompt</h2>
	<p class="prompt card">{b.prompt}</p>

	{#if m.lyrics}
		<details class="lyrics card">
			<summary>Lyrics <span class="muted">({m.lyrics.trim().split('\n').length} lines)</span></summary>
			<pre>{m.lyrics}</pre>
		</details>
	{/if}

	<dl class="facts">
		{#each constraints as [k, v] (k)}<dt>{k.replaceAll('_', ' ')}</dt><dd>{fmt(v)}</dd>{/each}
		{#if m.author}<dt>Author</dt><dd>{m.author}</dd>{/if}
		{#if m.license}<dt>Licence</dt><dd class="mono">{m.license}</dd>{/if}
		{#if m.source?.url}<dt>Source</dt><dd><a href={m.source.url} rel="external noopener">{m.source.url}</a>{#if m.source.id} <span class="mono muted">#{m.source.id}</span>{/if}</dd>{/if}
		<dt>SHA-256</dt><dd class="mono small">{b.sha256}</dd>
	</dl>

	<h2>Generation</h2>
	{#if exps.length === 0}
		<p class="muted">No experiment uses this brief yet. A brief is generated once its pool is released and a task points at it.</p>
	{/if}
	{#each exps as e (e.id)}
		{@const imported = e.takes.filter((t) => t.status === 'imported').length}
		<section class="exp">
			<div class="exp-head">
				<div>
					<h3>{e.task}</h3>
					<p class="mono muted">
						{e.id} · {e.status}{#if !e.released} · planned (release {e.pool}@{e.release} not frozen yet){/if}
					</p>
				</div>
			</div>
			{#if e.takes.length === 0}
				<p class="muted">Nothing generated yet.</p>
			{:else}
			<div class="table-wrap">
				<table>
					<thead>
						<tr><th class="num">Take</th><th>Status</th><th class="num">Length</th><th class="num">Votes</th><th class="wide"></th></tr>
					</thead>
					{#each bySystem(e.takes) as g (g.system)}
						{@const s = data.systems[g.system]}
						<tbody>
							<tr class="sys-row">
								<th colspan="5" scope="rowgroup">
									<div class="sys-head">
										<span class="who"><MakerLogo logo={s?.logo} name={s?.provider ?? g.system} size={18} /><a href={systemHref(s, g.system)}>{systemName(s, g.system)}</a></span>
										{#if s}<WeightsBadge weights={s.weights} variant={s.variant} />{/if}
										{#if g.version}<span class="version mono muted small" title={g.version}>{g.version}</span>{/if}
									</div>
								</th>
							</tr>
							{#each g.takes as t (t.take)}
								<tr class="take-row">
									<td class="num mono"><a href={takeHref(b.id, e.id, t.system, t.take)}>{t.take}</a></td>
									<td class="nowrap"><a class="st st-{t.status}" href={takeHref(b.id, e.id, t.system, t.take)}><span class="dot"></span>{{ imported: 'Imported', generated: 'Not imported', failed: 'Failed' }[t.status]} <span class="go">→</span></a></td>
									<td class="num mono">{t.status !== 'failed' ? dur(t.duration) : ''}</td>
									<td class="num mono">{t.votes || ''}</td>
									<td class="wide">
										<div class="details">
											{#if t.status === 'failed' && t.note}
												<span class="muted small note" title={t.note}>{t.note}</span>
											{:else}
												{#if t.unlistenable}<Tip text="Judges marked this take unlistenable instead of comparing it"><span class="flagged small">⚑ Unlistenable in {t.unlistenable} of {t.votes}</span></Tip>{/if}
												{#if t.modelVersion && g.version && t.modelVersion !== g.version}<span class="version mono muted small" title={t.modelVersion}>{t.modelVersion}</span>{/if}
												{#if t.audioUrl}<audio controls preload="none" src={t.audioUrl}></audio>{/if}
											{/if}
										</div>
									</td>
								</tr>
							{/each}
						</tbody>
					{/each}
				</table>
			</div>
			{/if}
			{#if !e.listenable && imported}
				<p class="hint">Audio stays hidden until the experiment closes, so it can't bias the blind votes.</p>
			{/if}
		</section>
	{/each}
</div>

<style>
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		vertical-align: middle; /* in line with the weights tags beside it */
		margin-right: 4px;
	}
	.page {
		padding-top: 20px;
		max-width: 1000px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.78rem;
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 6px 0 20px;
	}
	.badge {
		text-transform: none;
	}
	:global(.badge-ok) {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.prompt {
		font-size: 1.05rem;
		line-height: 1.55;
		margin: 0 0 12px;
	}
	.lyrics summary {
		cursor: pointer;
		font-weight: 600;
	}
	.lyrics pre {
		font-family: var(--font-sans);
		white-space: pre-wrap;
		line-height: 1.6;
		margin: 12px 0 0;
		max-height: 520px;
		overflow: auto;
	}
	.facts {
		display: grid;
		grid-template-columns: 140px 1fr;
		gap: 6px 16px;
		margin: 20px 0;
	}
	dt {
		color: var(--muted);
		text-transform: capitalize;
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.exp {
		margin-top: 22px;
	}
	.exp-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 8px;
	}
	.exp-head h3,
	.exp-head p {
		margin: 0;
	}
	.dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		margin-right: 6px;
		border: 1px solid var(--line-strong);
	}
	a.st {
		color: inherit;
		text-decoration: none;
	}
	a.st .go {
		color: var(--muted);
		opacity: 0;
		transition: opacity 0.15s;
	}
	tr:hover a.st .go {
		opacity: 1;
	}
	.st-imported .dot {
		background: var(--ok);
		border-color: var(--ok);
	}
	.st-generated .dot {
		border-color: var(--ok);
	}
	.st-failed .dot {
		background: var(--bad);
		border-color: var(--bad);
	}
	.details {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		min-width: 0;
	}
	audio {
		height: 32px;
		max-width: 260px;
	}
	.sys-head {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		font-weight: 500;
	}
	.sys-head .who {
		flex: none;
		font-family: var(--font-sans);
		font-size: 0.95rem;
	}
	.version {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 400;
	}
	.sys-head .version {
		flex: 1 1 auto;
		text-align: right;
	}
	tr.sys-row th {
		text-transform: none;
		letter-spacing: 0;
		font-size: inherit;
		color: inherit;
		padding-top: 12px;
		padding-bottom: 6px;
		max-width: 0;
	}
	tbody + tbody tr.sys-row th {
		border-top: 1px solid var(--line-strong);
	}
	tr.take-row td {
		padding-top: 4px;
		padding-bottom: 4px;
		border-bottom-style: dashed;
	}
	tbody tr.take-row:last-child td {
		border-bottom: 0;
	}
	.nowrap {
		white-space: nowrap;
	}
	th.wide,
	td.wide {
		width: 100%;
		max-width: 0;
	}
	.note {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}
	.flagged {
		color: var(--bad);
	}
</style>
