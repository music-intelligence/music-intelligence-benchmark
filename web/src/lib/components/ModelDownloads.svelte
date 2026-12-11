<script lang="ts">
	// "Weights": the open weights people can download and run themselves, grouped by
	// format (original files, GGUF, MLX), each set with its precisions, sizes and who
	// it is for in its publisher's words. Precisions an MIB system runs are marked and
	// link to that variant's results. A short guide explains formats and precisions in
	// plain words; it is general advice, never a measurement of this model.
	import { Collapsible } from '@ark-ui/svelte/collapsible';
	import { variantAnchor, type ModelDownload, type System } from '#lib/api.ts';

	let {
		downloads,
		more = [],
		variants,
		licence
	}: { downloads: ModelDownload[]; more?: { label: string; url: string }[]; variants: System[]; licence?: string } = $props();

	const GROUPS = [
		{ key: 'original', title: 'Original weights', formats: ['safetensors', 'checkpoint'], what: 'The files as published, for the maker’s own code. Usually PyTorch on an NVIDIA GPU, at full precision.' },
		{ key: 'gguf', title: 'GGUF', formats: ['gguf'], what: 'Single-file builds for small C++ engines such as audio.cpp. They run on a CPU, an NVIDIA GPU or a Mac, often in less memory.' },
		{ key: 'mlx', title: 'MLX', formats: ['mlx'], what: 'Built for Apple’s MLX, for Macs with Apple silicon.' },
		{ key: 'other', title: 'Other builds', formats: ['onnx', 'other'], what: 'Builds for one engine or one kind of hardware.' }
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

	/** Plain-language tier of a precision label, for the guide's rules of thumb. */
	function tier(p: string): string {
		const x = p.toLowerCase();
		if (/bf16|fp16|\bf16|fp32|\bf32|16-bit/.test(x)) return 'Full';
		if (/(^|[^0-9])8|int8|fp8/.test(x)) return '8-bit';
		if (/q6|q5|6-bit|5-bit/.test(x)) return '5–6-bit';
		if (/q4|int4|nf4|4-bit/.test(x)) return '4-bit';
		return '';
	}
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
</script>

<p class="muted intro">
	Open weights you can download and run yourself. Sizes are what you download; running needs more memory than that.
	{#if anyTested}<span class="tested-key">✓ MIB</span> marks what MIB runs, linked to its results.{/if}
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
				<p class="eyebrow">Official or community</p>
				<p>Official sets come from the maker. Community conversions are made by others: quality, licence and the engine they need can differ, so read their page.</p>
			</div>
			<div>
				<p class="eyebrow">Precision, as a rule of thumb</p>
				<dl>
					<dt>Full</dt><dd>BF16, F16, FP32. The reference, and the largest.</dd>
					<dt>8-bit</dt><dd>Q8_0, INT8, FP8, MLX 8-bit. About half the size of 16-bit; usually hard to tell apart from it.</dd>
					<dt>5–6-bit</dt><dd>Q6_K, Q5_K_M, MLX 6-bit. Smaller again; small differences can appear.</dd>
					<dt>4-bit</dt><dd>Q4_K_M, Q4_0, INT4, MLX 4-bit. About a quarter of 16-bit, and the most likely to lose detail.</dd>
				</dl>
				<p class="muted small">These are general rules for quantised models, not measurements of this one. Each variant MIB runs is rated on its own, so the marked ones can be compared on real results.</p>
			</div>
		</div>
	</Collapsible.Content>
</Collapsible.Root>

{#each groups as g (g.key)}
	<div class="group">
		<h3>{g.title}</h3>
		<p class="muted small what">{g.what}</p>
		{#each g.sets as d (d.id)}
			<div class="set card">
				<div class="shead">
					<span class="badge {d.by === 'maker' ? 'official' : ''}">{d.by === 'maker' ? 'Official' : 'Community'}</span>
					{#if d.publisher}<strong>{d.publisher}</strong>{/if}
					<a class="mono small" href={d.url} rel="external noopener">{host(d.url)}</a>
					{#if d.gated}<span class="badge" title="Downloading needs an account and accepting the publisher’s terms">Sign-in and terms</span>{/if}
				</div>
				{#if d.runs_with?.length}<p class="small runs"><span class="muted">Runs with</span> {d.runs_with.join(' · ')}</p>{/if}
				<div class="table-wrap">
					<table class="prec">
						<thead><tr><th>Precision</th><th class="num">Download</th><th>For</th><th></th></tr></thead>
						<tbody>
							{#each d.precisions as p (p.id)}
								{@const sys = tested.get(`${d.id}|${p.id}`)}
								<tr>
									<td><span class="mono">{p.id}</span>{#if tier(p.id) && !/\d-bit|int\d|fp8/i.test(p.id)}<span class="tier muted small">{tier(p.id)}</span>{/if}</td>
									<td class="num mono">{p.on_load ? 'made as it loads' : p.size_gb != null ? gb(p.size_gb) : '–'}</td>
									<td class="small">{#if p.for}{p.for}{/if}{#if p.for && p.note}<br />{/if}{#if p.note}<span class="muted">{p.note}</span>{/if}</td>
									<td>{#if sys}<a class="tested" href="#{variantAnchor(sys.id)}" title="MIB runs this as {sys.variant ?? sys.name}">✓ MIB</a>{/if}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if d.memory}<p class="small"><span class="muted">Memory</span> {d.memory}</p>{/if}
				{#if d.note}<p class="small muted">{d.note}</p>{/if}
				{#if d.licence && d.licence !== licence}<p class="small"><span class="muted">Licence</span> {d.licence}</p>{/if}
			</div>
		{/each}
	</div>
{/each}

{#if more.length}
	<p class="small more">
		{#each more as l, i (l.url)}{#if i}<span class="muted"> · </span>{/if}<a href={l.url} rel="external noopener">{l.label}</a>{/each}
	</p>
{/if}
<p class="muted small">Sizes and guidance as each publisher states them{downloads[0]?.as_of ? `, checked ${downloads[0].as_of}` : ''}.</p>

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
	.group {
		margin: 0 0 18px;
	}
	.group h3 {
		margin: 0;
	}
	.what {
		margin: 2px 0 8px;
	}
	.set {
		padding: 10px 14px;
		margin: 0 0 10px;
	}
	.shead {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
	}
	.shead a {
		overflow-wrap: anywhere;
	}
	.badge.official {
		font-weight: 600;
	}
	.runs {
		margin: 4px 0 6px;
	}
	.set p {
		margin: 6px 0 0;
	}
	table.prec {
		width: 100%;
	}
	table.prec td,
	table.prec th {
		padding-top: 4px;
		padding-bottom: 4px;
		vertical-align: top;
	}
	table.prec td:first-child {
		white-space: nowrap;
	}
	table.prec td:nth-child(2) {
		white-space: nowrap;
	}
	.tier {
		margin-left: 8px;
	}
	.more {
		margin: 0 0 4px;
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
		.tier {
			display: block;
			margin-left: 0;
		}
	}
</style>
