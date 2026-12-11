<script lang="ts">
	// "Weights": the open weights people can download and run themselves, grouped by
	// format (original files, GGUF, MLX), each set with its precisions, sizes and who
	// it is for in its publisher's words. Precisions an MIB system runs are marked and
	// link to that variant's results. A short guide explains formats and precisions in
	// plain words; it is general advice, never a measurement of this model.
	import { Collapsible } from '@ark-ui/svelte/collapsible';
	import { variantAnchor, type ModelDownload, type System } from '#lib/api.ts';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { Tabs } from '@ark-ui/svelte/tabs';

	let {
		downloads,
		more = [],
		variants,
		licence
	}: { downloads: ModelDownload[]; more?: { label: string; url: string }[]; variants: System[]; licence?: string } = $props();

	const GROUPS = [
		{ key: 'original', title: 'Original', formats: ['safetensors', 'checkpoint'] },
		{ key: 'gguf', title: 'GGUF', formats: ['gguf'] },
		{ key: 'mlx', title: 'MLX', formats: ['mlx'] },
		{ key: 'other', title: 'Other builds', formats: ['onnx', 'other'] }
	] as const;

	const groups = $derived(GROUPS.map((g) => ({ ...g, sets: downloads.filter((d) => (g.formats as readonly string[]).includes(d.format)) })).filter((g) => g.sets.length));

	/** The variant that runs a given set and precision, if any. */
	const tested = $derived(
		new Map(
			variants
				.map((s) => [(s.meta as Record<string, any>).download, s] as const)
				.filter(([d]) => d?.id)
				.map(([d, s]) => [`${d.id}|${d.precision}`, s])
		)
	);

	const gb = (n: number) => (n >= 10 ? n.toFixed(1) : n.toFixed(2).replace(/0$/, '')) + ' GB';
	const host = (u: string) => {
		try {
			const url = new URL(u);
			return url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '');
		} catch {
			return u;
		}
	};
	const anyTested = $derived(tested.size > 0);
	/** The tab to open on: the format MIB runs, else the first. */
	const firstTab = $derived(groups.find((g) => g.sets.some((d) => d.precisions.some((p) => tested.has(`${d.id}|${p.id}`))))?.key ?? groups[0]?.key);
	let tab = $state<string | undefined>(undefined);
	const current = $derived(tab ?? firstTab);
	/** The precision an on-load conversion starts from: the set's first downloadable one. */
	const base = (d: ModelDownload) => d.precisions.find((p) => !p.on_load && p.size_gb != null)?.id ?? 'full-precision';
	const date = (x: string) => new Date(x + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
</script>

<p class="muted intro">
	Files you can download and run yourself.{#if anyTested} <span class="tested-key">✓ MIB</span> marks what MIB runs.{/if}
</p>

<Collapsible.Root class="choose">
	<Collapsible.Trigger class="choose-trigger">
		<svg class="chev" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
		How to choose
	</Collapsible.Trigger>
	<Collapsible.Content class="choose-body">
		<div class="cols">
			<div>
				<p class="eyebrow">Your computer</p>
				<ul>
					<li><strong>Mac with Apple silicon:</strong> MLX, or GGUF if its engine supports Metal.</li>
					<li><strong>NVIDIA GPU:</strong> the original weights with the maker’s code, or GGUF.</li>
					<li><strong>Little memory, or no GPU:</strong> a smaller GGUF.</li>
				</ul>
				<p class="eyebrow">Formats</p>
				<ul>
					<li><strong>Original:</strong> the files as published, for the maker’s own code.</li>
					<li><strong>GGUF:</strong> single files for small C++ engines such as audio.cpp.</li>
					<li><strong>MLX:</strong> for Apple’s MLX on Macs.</li>
				</ul>
				<p class="eyebrow">Official or community</p>
				<p>Community conversions are made by others: quality, licence and the engine they need can differ.</p>
			</div>
			<div>
				<p class="eyebrow">Precision, as a rule of thumb</p>
				<dl>
					<dt>Full</dt><dd>BF16, F16, FP32. The reference, and the largest.</dd>
					<dt>8-bit</dt><dd>Q8_0, INT8, FP8. About half the size; usually hard to tell from full.</dd>
					<dt>5–6-bit</dt><dd>Q6_K, Q5_K_M. Smaller again; small differences can appear.</dd>
					<dt>4-bit</dt><dd>Q4_K_M, Q4_0, INT4. About a quarter of full, and the most likely to lose detail.</dd>
				</dl>
				<p class="muted small">General rules, not measurements of this model. Running needs more memory than the download.</p>
			</div>
		</div>
	</Collapsible.Content>
</Collapsible.Root>

{#snippet sets(g: (typeof groups)[number])}
		{#each g.sets as d (d.id)}
			<div class="set">
				<div class="shead">
					<span class="badge">{d.by === 'maker' ? 'Official' : 'Community'}</span>
					<a href={d.url} rel="external noopener"><strong>{d.publisher ?? host(d.url).replace(/^huggingface\.co\//, '')}</strong></a>
					{#if d.runs_with?.length}<span class="muted small">runs in {d.runs_with.join(', ')}</span>{/if}
					{#if d.gated}<Tip text="Downloading needs a Hugging Face account and accepting the publisher’s terms."><span class="badge">Sign-in</span></Tip>{/if}
					{#if d.note || (d.licence && d.licence !== licence)}<Tip text={[d.note, d.licence && d.licence !== licence ? `Licence: ${d.licence}` : ''].filter(Boolean).join(' ')}><span class="info" aria-label="More">i</span></Tip>{/if}
				</div>
				<table class="prec">
					<colgroup><col class="c-id" /><col class="c-size" /><col /><col class="c-mark" /></colgroup>
					<tbody>
						{#each d.precisions as p (p.id)}
							{@const sys = tested.get(`${d.id}|${p.id}`)}
							<tr>
								<td class="pid"><span class="mono">{p.id}</span>{#if p.note}<Tip text={p.note}><span class="info" aria-label="More">i</span></Tip>{/if}</td>
								<td class="size mono">{#if p.on_load}<Tip text={`No separate download: it uses the ${base(d)} files and converts them as it loads.`}><span class="muted">uses {base(d)}</span></Tip>{:else if p.size_gb != null}{gb(p.size_gb)}{:else}<span class="muted">–</span>{/if}</td>
								<td class="for muted">{p.for ?? ''}</td>
								<td class="mark">{#if sys}<a class="tested" href="#{variantAnchor(sys.id)}" title="MIB runs this as {sys.variant ?? sys.name}">✓ MIB</a>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if d.memory}<p class="small mem"><span class="muted">Memory</span> {d.memory}</p>{/if}
			</div>
		{/each}
{/snippet}

{#if groups.length > 1}
	<Tabs.Root class="wtabs" value={current} onValueChange={(d) => (tab = d.value)}>
		<Tabs.List class="wtab-list" aria-label="Formats">
			{#each groups as g (g.key)}<Tabs.Trigger class="wtab" value={g.key}>{g.title} <span class="n">{g.sets.length}</span></Tabs.Trigger>{/each}
			<Tabs.Indicator class="wtab-ind" />
		</Tabs.List>
		{#each groups as g (g.key)}<Tabs.Content value={g.key}>{@render sets(g)}</Tabs.Content>{/each}
	</Tabs.Root>
{:else if groups.length}
	{@render sets(groups[0])}
{/if}

<p class="muted small foot">
	{#each more as l (l.url)}<a href={l.url} rel="external noopener">{l.label}</a>{' '}·{' '}{/each}Sizes as published{downloads[0]?.as_of ? `, checked ${date(downloads[0].as_of)}` : ''}.
</p>

<style>
	.intro {
		margin: 0 0 12px;
	}
	.tested-key,
	.tested {
		display: inline-block;
		padding: 1px 7px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent, #4caf50) 16%, transparent);
		color: var(--ink);
		font-size: 0.78rem;
		font-weight: 600;
		white-space: nowrap;
		text-decoration: none;
	}
	:global(.choose) {
		border: 1px solid var(--line);
		border-radius: 12px;
		margin: 0 0 18px;
		background: var(--surface);
	}
	:global(.choose-trigger) {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 9px 14px;
		border: 0;
		background: transparent;
		color: var(--ink);
		font: inherit;
		font-weight: 600;
		font-size: 0.92rem;
		cursor: pointer;
		text-align: left;
	}
	.chev {
		transition: transform 0.15s;
		color: var(--muted);
	}
	:global(.choose-trigger[data-state='open']) .chev {
		transform: rotate(90deg);
	}
	:global(.choose-body) {
		padding: 0 14px 12px 34px;
		font-size: 0.9rem;
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 8px 28px;
	}
	.cols ul {
		margin: 0 0 10px;
		padding-left: 18px;
		display: grid;
		gap: 3px;
	}
	.cols p {
		margin: 0 0 8px;
	}
	.cols dl {
		margin: 0 0 8px;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 3px 12px;
	}
	.cols dt {
		font-weight: 600;
		white-space: nowrap;
	}
	.cols dd {
		margin: 0;
	}
	.eyebrow {
		margin: 0 0 4px;
	}
	:global(.wtab-list) {
		position: relative;
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--line);
		margin: 0 0 4px;
	}
	:global(.wtab) {
		border: 0;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 0.92rem;
		padding: 8px 12px 10px;
		cursor: pointer;
	}
	:global(.wtab[data-selected]) {
		color: var(--ink);
		font-weight: 600;
	}
	:global(.wtab .n) {
		font-size: 0.75rem;
		color: var(--muted);
		font-weight: 400;
		margin-left: 2px;
	}
	:global(.wtab-ind) {
		bottom: -1px;
		height: 2px;
		width: var(--width);
		background: var(--ink);
	}
	.set {
		padding: 12px 0;
		border-top: 1px solid var(--line);
	}
	.set:first-child {
		border-top: 0;
	}
	.shead {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
		margin-bottom: 4px;
	}
	.shead a {
		color: var(--ink);
	}
	.info {
		display: inline-grid;
		place-items: center;
		width: 15px;
		height: 15px;
		margin-left: 5px;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		color: var(--muted);
		font: 600 0.62rem/1 var(--font-sans);
		font-style: italic;
		vertical-align: 1px;
	}
	table.prec {
		border-collapse: collapse;
		table-layout: fixed;
		width: 100%;
		max-width: 680px;
	}
	.c-id {
		width: 9.5em;
	}
	.c-size {
		width: 7.5em;
	}
	.c-mark {
		width: 4.5em;
	}
	table.prec td {
		padding: 3px 18px 3px 0;
		border: 0;
		vertical-align: baseline;
		white-space: nowrap;
	}
	td.size {
		text-align: right;
	}
	table.prec td.for {
		white-space: normal;
		font-size: 0.9rem;
	}
	td.mark {
		padding-right: 0;
	}
	.mem {
		margin: 4px 0 0;
	}
	.foot {
		margin: 4px 0 0;
	}
	@media (max-width: 520px) {
		:global(.choose-body) {
			padding-left: 14px;
		}
		.cols dl {
			grid-template-columns: 1fr;
			gap: 0;
		}
		.cols dd {
			margin-bottom: 6px;
		}
		table.prec td {
			padding-right: 8px;
		}
		.c-id {
			width: 7.2em;
		}
		.c-size {
			width: 5.6em;
		}
		.c-mark {
			width: 4em;
		}
		table.prec td.for {
			font-size: 0.82rem;
		}
	}
</style>
