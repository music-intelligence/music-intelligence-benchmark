<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import Player from '#lib/components/Player.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { systemHref, systemLabel } from '#lib/api.ts';

	let { data } = $props();
	const o = $derived(data.output);
	const meta = $derived((o?.meta ?? {}) as Record<string, any>);
	// mib's record of the generation: stored with the output once imported, read from disk before.
	const rec = $derived((meta.generation ?? data.record ?? null) as Record<string, any> | null);
	const used = $derived(meta.used as Record<string, any> | undefined);
	const label = $derived(systemLabel(data.system, data.systemId));

	const dur = (s?: number | null) => (s == null ? '–' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
	const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' }) : null);
	const num = (v: unknown, unit = '', digits = 1) => (typeof v === 'number' ? `${v.toFixed(digits)}${unit}` : null);
	const json = (v: unknown) => JSON.stringify(v, null, 2);

	type Row = [string, string | null | undefined, boolean?]; // label, value, monospace
	const audio = $derived<Row[]>(
		o
			? [
					['Length', dur(o.durationS)],
					['Loudness (served)', num(o.lufs, ' LUFS')],
					['Loudness (source)', num(meta.source_lufs, ' LUFS')],
					['Peak (source)', num(meta.source_peak_dbfs, ' dBFS')],
					['Gain applied', num(meta.gain_db, ' dB')],
					['Sample rate', typeof meta.sample_rate === 'number' ? `${(meta.sample_rate / 1000).toFixed(1)} kHz` : null],
					['Channels', meta.channels != null ? String(meta.channels) : null],
					['Source codec', meta.source_codec, true],
					['Source bit rate', typeof meta.source_bit_rate === 'number' ? `${Math.round(meta.source_bit_rate / 1000)} kb/s` : null],
					['Source file', meta.source_file, true],
					['Source SHA-256', o.sourceSha256, true],
					['Served file', o.audioKey, true],
					['Imported', when(o.importedAt)],
					['Votes', String(o.votes)],
					['Marked unlistenable', o.unlistenable ? `${o.unlistenable} of ${o.votes}` : null]
				]
			: []
	);
	const generation = $derived<Row[]>([
		['Model version', meta.model_version ?? rec?.model_version],
		['Generated', when(meta.generated_at ?? rec?.finished_at)],
		['Took', typeof rec?.duration_ms === 'number' ? dur(rec.duration_ms / 1000) : null],
		['Method', rec?.method, true],
		['Server', rec?.server?.info ? `${rec.server.info.title ?? rec.server.info.name} ${rec.server.info.version ?? ''}`.trim() : (rec?.server?.url ?? rec?.server?.base ?? null)],
		['Tool', rec?.mcp_tool?.name ?? (rec?.method === 'mcp' ? rec?.calls?.[0]?.tool : null) ?? (rec?.request ? `${rec.request.method} ${rec.request.path}` : null), true],
		['Seed', rec?.seed != null ? String(rec.seed) : null, true],
		['Songs in the call', rec?.songs != null ? String(rec.songs) : null],
		['mib commit', rec?.tool?.commit ? `${String(rec.tool.commit).slice(0, 12)}${rec.tool.dirty ? ' (uncommitted changes)' : ''}` : null, true],
		['Notes', meta.notes ?? rec?.note]
	]);
	// The request as sent: tool arguments (MCP), the HTTP request, or the command line.
	const request = $derived(rec?.arguments ?? rec?.request ?? rec?.command ?? meta.settings ?? null);
</script>

<svelte:head><title>{label} t{data.take} · {data.brief.title} · MIB</title></svelte:head>

<div class="wrap page">
	<p class="crumbs mono">
		<a href="/admin/briefs">Briefs</a> / <a href="/admin/briefs/{data.brief.id}">{data.brief.title}</a> / {data.experiment.id}
	</p>
	<h1>{label} <span class="muted">· take {data.take}</span></h1>
	<div class="badges">
		<span class="badge st-{data.status}">{{ imported: 'Imported', generated: 'Generated, not imported', failed: 'Failed', missing: 'Not generated' }[data.status]}</span>
		{#if data.system}<WeightsBadge weights={data.system.weights} variant={data.system.variant} full />{/if}
		<span class="badge">{data.experiment.task} · {data.experiment.status}</span>
		<a class="badge" href={systemHref(data.system, data.systemId)}>Model page</a>
		{#if o?.unlistenable}
			<Tip text="Judges marked this take unlistenable instead of comparing it"><span class="badge flagged">⚑ Unlistenable in {o.unlistenable} of {o.votes} votes</span></Tip>
		{/if}
	</div>

	{#if o}
		<Player plain label="take {data.take}" src={o.audioUrl} duration={o.durationS} peaks={meta.peaks ?? []} />
		{#if data.experiment.status !== 'closed'}
			<p class="hint">The experiment is still open: listening here can colour your own blind votes on this brief.</p>
		{/if}
	{:else if data.status === 'generated'}
		<p class="card muted">Generated on this machine but not imported yet, so there is no audio to play. Run <code>./mib import {data.experiment.id}</code>.</p>
	{/if}
	{#if data.failure}<p class="card failure">{data.failure}</p>{/if}

	<div class="grid">
		{#if audio.length}
			<section>
				<h2>Audio</h2>
				<dl class="facts card">
					{#each audio.filter((r) => r[1]) as [k, v, mono] (k)}<dt>{k}</dt><dd class:mono>{v}</dd>{/each}
				</dl>
			</section>
		{/if}
		<section>
			<h2>Generation</h2>
			{#if rec || meta.model_version}
				<dl class="facts card">
					{#each generation.filter((r) => r[1]) as [k, v, mono] (k)}<dt>{k}</dt><dd class:mono>{v}</dd>{/each}
				</dl>
			{:else}
				<p class="muted">No generation record: this take was made by hand.</p>
			{/if}
		</section>
	</div>

	{#if data.comments?.length}
		<h2>Comments <span class="muted small">{data.comments.length}</span></h2>
		<p class="muted small">Why judges chose as they did, from votes this take was in.</p>
		<ul class="comments">
			{#each data.comments as c (c.votedAt + c.user)}
				<li class="card">
					<p class="who">
						<a href="/u/{c.user}">@{c.user}</a>{#if c.userKind === 'service'}<span class="badge">AI</span>{/if}
						<span class="badge out-{c.outcome}">{{ won: 'chose this take', lost: 'chose the other', tie: 'about the same', both_bad: 'both bad', unlistenable: 'unlistenable' }[c.outcome]}</span>
						<span class="muted small">{new Date(c.votedAt).toLocaleDateString()}</span>
					</p>
					<p class="text">{c.comment}</p>
				</li>
			{/each}
		</ul>
	{/if}

	<h2>Brief</h2>
	<p class="card prompt">{data.brief.prompt}</p>

	{#if used && (used.style || used.lyrics || used.title)}
		<h2>What the service used</h2>
		<p class="muted small">The service rewrote the request. Voters never see this; they see the brief.</p>
		<div class="card used">
			{#if used.title}<p><span class="muted">Title</span> {used.title}</p>{/if}
			{#if used.style}<p><span class="muted">Style</span> {used.style}</p>{/if}
			{#if used.lyrics}<details><summary>Lyrics</summary><pre>{used.lyrics}</pre></details>{/if}
		</div>
	{/if}

	{#if request}
		<h2>Request</h2>
		<pre class="code card">{json(request)}</pre>
	{/if}

	{#if rec}
		<h2>Full record</h2>
		<details class="card">
			<summary>Generation record{rec.calls ? ` · ${rec.calls.length} calls` : ''}</summary>
			<pre class="code">{json(rec)}</pre>
		</details>
	{/if}
	{#if o}
		<details class="card">
			<summary>Stored output metadata</summary>
			<pre class="code">{json({ ...meta, generation: meta.generation ? '(the record above)' : undefined, peaks: meta.peaks ? `(${meta.peaks.length} bars)` : undefined })}</pre>
		</details>
	{/if}
</div>

<style>
	.comments {
		list-style: none;
		padding: 0;
		margin: 0 0 20px;
		display: grid;
		gap: 8px;
	}
	.comments li {
		padding: 10px 14px;
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin: 0 0 4px;
	}
	.who a {
		font-weight: 600;
		text-decoration: none;
	}
	.comments .text {
		margin: 0;
		white-space: pre-wrap;
	}
	.out-won {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.out-unlistenable,
	.out-lost {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 40%, transparent);
	}
	.page {
		padding-top: 20px;
		max-width: 1000px;
	}
	.crumbs a {
		color: inherit;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.85rem;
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
	a.badge {
		text-decoration: none;
		color: inherit;
	}
	.st-imported {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.st-failed {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 40%, transparent);
	}
	.hint {
		color: var(--muted);
		font-size: 0.88rem;
		margin: 8px 0 0;
	}
	.failure {
		color: var(--bad);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
		gap: 0 20px;
	}
	.facts {
		display: grid;
		grid-template-columns: 150px 1fr;
		gap: 8px 16px;
		margin: 0;
		font-size: 0.92rem;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	dd.mono {
		font-size: 0.82rem;
	}
	.prompt {
		line-height: 1.55;
	}
	.used p {
		margin: 0 0 8px;
	}
	pre {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		margin: 0;
	}
	.used pre {
		font-family: var(--font-sans);
		line-height: 1.6;
	}
	.code {
		font-family: var(--font-mono);
		font-size: 0.78rem;
		line-height: 1.5;
		max-height: 560px;
		overflow: auto;
	}
	details {
		margin-bottom: 12px;
	}
	details summary {
		cursor: pointer;
		font-weight: 600;
	}
	details .code {
		margin-top: 12px;
	}
	.badge.flagged {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 50%, transparent);
	}
</style>
