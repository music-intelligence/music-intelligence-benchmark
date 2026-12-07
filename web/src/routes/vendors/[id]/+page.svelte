<script lang="ts">
	import { page } from '$app/state';
	import { SegmentGroup } from '@ark-ui/svelte/segment-group';
	import Seo from '#lib/components/Seo.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import FamilyChip from '#lib/components/FamilyChip.svelte';
	import ProgressChart from '#lib/components/ProgressChart.svelte';
	import { STATUS_LABEL, seriesHref, systemLabel, systemName, type CatalogEntry, type Family, type Model } from '#lib/api.ts';

	let { data } = $props();
	const v = $derived(data.vendor);
	const meta = $derived(v.meta as Record<string, any>);
	const fams = $derived(new Map((data.allFamilies as Family[]).map((f) => [f.code, f])));
	const modelOf = $derived(new Map((data.models as Model[]).map((m) => [m.id, m])));
	const entries = $derived(data.entries as CatalogEntry[]);

	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** "2026-03-26" → "26 March 2026"; "2026-03" → "March 2026"; "2026-Q3" → "Q3 2026". */
	function when(d: string): string {
		const [y, p, day] = d.split('-');
		if (!p) return y;
		if (!/^\d+$/.test(p)) return `${p} ${y}`;
		return `${day ? +day + ' ' : ''}${MONTHS[+p - 1]} ${y}`;
	}
	const monthYear = (d: string) => when(d.slice(0, 7));
	const dateOf = (e: CatalogEntry) => e.meta.released ?? '';

	// ── At a glance ──────────────────────────────────────────────
	const best = $derived(
		[...data.families].filter((p) => p.row.rank != null).sort((a, b) => (a.row.rank ?? 99) - (b.row.rank ?? 99) || (b.row.rating ?? 0) - (a.row.rating ?? 0))[0]
	);
	const bestName = $derived(best ? systemLabel(data.boards.find((b) => b.family.code === best.code)?.board?.systems[best.system], best.system) : '');
	const since = $derived(
		entries
			.map(dateOf)
			.filter(Boolean)
			.sort()[0]
			?.slice(0, 4)
	);
	/** How many models (any maker's) a family has; a family of one is just its model. */
	const size = (k: string) => data.catalog.filter((c) => c.meta.series === k).length;
	const familyNames = $derived([...new Set(entries.map((e) => e.meta.series).filter((k) => k && size(k) > 1))] as string[]);
	const open = $derived(entries.filter((e) => e.weights === 'open').length);
	const facts = $derived(
		[
			{ k: 'Models and tools', v: String(entries.length) },
			familyNames.length ? { k: familyNames.length === 1 ? 'Model family' : 'Model families', v: String(familyNames.length) } : null,
			{ k: 'Open weights', v: open ? `${open} of ${entries.length}` : 'None' },
			best ? { k: `Best on ${best.code}`, v: `#${best.row.rank}`, sub: bestName } : null,
			since ? { k: 'First release', v: since } : null
		].filter((f): f is { k: string; v: string; sub?: string } => !!f)
	);

	// ── Ratings ──────────────────────────────────────────────────
	let boardCode = $state<string | null>(null);
	const board = $derived(data.boards.find((b) => b.family.code === boardCode) ?? data.boards[0]);
	const mine = $derived(new Set(data.families.map((p) => p.system)));
	const myRows = $derived((board?.board?.rows ?? []).filter((r) => mine.has(r.system)));
	const fmt = (n: number | null | undefined) => (n == null ? '–' : Math.round(n).toString());

	// ── Models by family ─────────────────────────────────────────
	type Group = { name: string | null; members: CatalogEntry[]; others: CatalogEntry[]; latest: string; first: string };
	const groups = $derived.by(() => {
		const by = new Map<string, CatalogEntry[]>();
		// A family of one is just its model: it joins the models without a family.
		for (const e of entries) {
			const k = e.meta.series && size(e.meta.series) > 1 ? e.meta.series : '';
			by.set(k, [...(by.get(k) ?? []), e]);
		}
		const out: Group[] = [];
		for (const [k, es] of by) {
			es.sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.name.localeCompare(b.name));
			const dates = es.map(dateOf).filter(Boolean).sort();
			out.push({
				name: k || null,
				members: es,
				// Family members another maker made (a fine-tune of this maker's model).
				others: k ? data.catalog.filter((c) => c.meta.series === k && c.vendor !== v.id) : [],
				first: dates[0] ?? '',
				latest: dates.at(-1) ?? ''
			});
		}
		// Newest family first; models without a family at the end.
		return out.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || b.latest.localeCompare(a.latest) || (a.name ?? '').localeCompare(b.name ?? ''));
	});
	const span = (g: Group) => {
		const a = g.first.slice(0, 4), b = g.latest.slice(0, 4);
		return !a ? '' : a === b ? a : `${a}–${b}`;
	};
	/** A model's best placement, for its card. */
	const topOf = (e: CatalogEntry) => Object.entries(e.ratings).sort((a, b) => (a[1].rank ?? 99) - (b[1].rank ?? 99))[0];

	// ── Timeline ─────────────────────────────────────────────────
	type Ev = { date: string; kind: 'released' | 'expected' | 'event'; title?: string; url?: string; id: string; model: string };
	const timeline = $derived.by(() => {
		const out: Ev[] = [];
		for (const e of entries) {
			const mm = (modelOf.get(e.id)?.meta ?? e.meta) as Record<string, any>;
			if (mm.released) out.push({ date: mm.released, kind: 'released', id: e.id, model: e.name });
			if (mm.expected && e.status === 'announced') out.push({ date: String(mm.expected), kind: 'expected', id: e.id, model: e.name });
			for (const x of (mm.events ?? []) as { date: string; title: string; url?: string }[])
				if (x.date !== mm.released || !/released/i.test(x.title)) out.push({ date: x.date, kind: 'event', title: x.title, url: x.url, id: e.id, model: e.name });
		}
		out.sort((a, b) => b.date.localeCompare(a.date));
		const years = new Map<string, Ev[]>();
		for (const e of out) years.set(e.date.slice(0, 4), [...(years.get(e.date.slice(0, 4)) ?? []), e]);
		return [...years];
	});
	let allYears = $state(false);
	const shownYears = $derived(allYears ? timeline : timeline.slice(0, 2));
</script>

<Seo
	title="{v.name}: music AI models"
	description={meta.description ?? `${v.name}'s music AI models and tools, with their blind benchmark results.`}
	image="/og/vendors/{v.id}.png"
	imageAlt="{v.name}, a music AI maker, on the Music Intelligence Benchmark"
	jsonld={{
		'@context': 'https://schema.org',
		'@type': 'Organization',
		name: v.name,
		url: page.url.origin + page.url.pathname,
		...(meta.description ? { description: meta.description } : {}),
		...(meta.url ? { sameAs: meta.url } : {}),
		...(meta.logo ? { logo: `${page.url.origin}/logos/${meta.logo}` } : {})
	}}
/>

<div class="wrap page">
	<p class="eyebrow"><a href="/vendors">Makers</a></p>
	<header class="head">
		<MakerLogo logo={meta.logo} name={v.name} size={64} />
		<div>
			<h1>{v.name}</h1>
			{#if meta.url}<a class="site" href={meta.url} rel="external noopener">{meta.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} ↗</a>{/if}
		</div>
	</header>
	{#if meta.description}<p class="lede">{meta.description}</p>{/if}

	{#if facts.length}
		<dl class="facts">
			{#each facts as f (f.k)}
				<div class="fact">
					<dt>{f.k}</dt>
					<dd><span class="big">{f.v}</span>{#if f.sub}<span class="fsub">{f.sub}</span>{/if}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	<nav class="toc" aria-label="On this page">
		{#if board}<a href="#ratings">Ratings</a>{/if}
		<a href="#models">Models</a>
		{#if timeline.length}<a href="#timeline">Timeline</a>{/if}
	</nav>

	<!-- ── Ratings ── -->
	{#if board?.board}
		<section id="ratings">
			<div class="shead">
				<h2>Ratings</h2>
				{#if data.boards.length > 1}
					<SegmentGroup.Root class="seg" orientation="horizontal" value={board.family.code} aria-label="Benchmark" onValueChange={(d) => d.value && (boardCode = d.value)}>
						{#each data.boards as b (b.family.code)}
							<SegmentGroup.Item value={b.family.code}><SegmentGroup.ItemText>{b.family.code}</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
						{/each}
					</SegmentGroup.Root>
				{/if}
			</div>
			<p class="muted intro">
				<FamilyChip family={board.family} href="/benchmarks/{board.family.slug}" />
				{v.name}'s models against every other rated model, by release date. Ratings come from blind votes on the latest leaderboard.
			</p>
			<ProgressChart rows={board.board.rows} systems={board.board.systems} focus={[...mine]} focusLabel={v.name} />
			{#if myRows.length}
				<div class="table-wrap">
					<table class="rated">
						<thead>
							<tr><th class="num">Rank</th><th>Model</th><th class="num">Rating</th><th class="num hide-s">95% interval</th><th class="num">Battles</th></tr>
						</thead>
						<tbody>
							{#each myRows as r (r.system)}
								{@const s = board.board.systems[r.system]}
								<tr>
									<td class="num mono">{r.rank ?? '–'}</td>
									<td><a class="who" href={s?.model ? `/models/${s.model}` : undefined}><MakerLogo logo={s?.logo} name={systemLabel(s, r.system)} size={18} />{systemName(s, r.system)}</a>{#if s}<WeightsBadge weights={s.weights} variant={s.variant} />{/if}</td>
									<td class="num mono">{fmt(r.rating)}</td>
									<td class="num mono hide-s">{r.ci_low != null ? `${fmt(r.ci_low)}–${fmt(r.ci_high)}` : '–'}</td>
									<td class="num mono">{r.battles}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			<p class="more"><a href="/benchmarks/{board.family.slug}">Full {board.family.title} leaderboard →</a></p>
		</section>
	{/if}

	<!-- ── Models by family ── -->
	<section id="models">
		<h2>Models</h2>
		{#if entries.length === 0}
			<p class="muted">No models yet.</p>
		{/if}
		{#each groups as g (g.name ?? '')}
			<div class="group">
				<div class="ghead">
					{#if g.name}
						<h3><a href={seriesHref(g.name)}>{g.name}</a> <span class="fam-word">family</span></h3>
					{:else}
						<h3>{groups.length > 1 ? 'Other models and tools' : 'Models and tools'}</h3>
					{/if}
					<span class="muted gmeta">
						{g.members.length} {g.members.length === 1 ? 'model' : 'models'}{#if span(g)} · {span(g)}{/if}
						{#if g.others.length}· also {#each g.others as o, i (o.id)}{i ? ', ' : ''}<a href="/models/{o.id}">{o.name}</a> by {o.vendorName}{/each}{/if}
					</span>
				</div>
				<div class="cards">
					{#each g.members as e (e.id)}
						{@const top = topOf(e)}
						{@const m = modelOf.get(e.id)}
						<a class="model card" class:dim={e.status === 'discontinued'} href="/models/{e.id}">
							<div class="mhead">
								<span class="mname"><MakerLogo logo={e.logo ?? meta.logo} name={e.name} size={22} />{e.name}</span>
								<WeightsBadge weights={e.weights} />
							</div>
							<p class="mline muted">
								{#if e.meta.released}<span>{monthYear(e.meta.released)}</span>{:else if e.meta.expected}<span>Expected {when(String(e.meta.expected))}</span>{/if}
								{#if e.status !== 'available'}<span class="st st-{e.status}">{STATUS_LABEL[e.status]}</span>{/if}
								{#if m && m.variants.length > 1}<span>{m.variants.length} variants</span>{/if}
							</p>
							{#if e.meta.description}<p class="desc">{e.meta.description}</p>{/if}
							{#if e.capabilities.length || top}
								<div class="mfoot">
									<span class="chips">
										{#each e.capabilities.slice(0, 3) as c (c)}
											{@const f = fams.get(c)}
											{#if f}<FamilyChip family={f} href={null} />{/if}
										{/each}
										{#if e.capabilities.length > 3}<span class="more-caps muted">+{e.capabilities.length - 3}</span>{/if}
									</span>
									{#if top}
										<span class="rank mono" title="{fams.get(top[0])?.title ?? top[0]}: rank {top[1].rank}, rating {fmt(top[1].rating)}">{top[0]} #{top[1].rank} · {fmt(top[1].rating)}</span>
									{/if}
								</div>
							{/if}
						</a>
					{/each}
				</div>
			</div>
		{/each}
	</section>

	<!-- ── Timeline ── -->
	{#if timeline.length}
		<section id="timeline">
			<h2>Timeline</h2>
			{#each shownYears as [year, evs] (year)}
				<div class="year">
					<h3 class="yr mono">{year}</h3>
					<ol class="timeline">
						{#each evs as e, i (e.date + e.id + e.kind + i)}
							<li class="k-{e.kind}">
								<span class="when mono">{when(e.date).replace(` ${year}`, '')}</span>
								<span class="what">
									<a href="/models/{e.id}">{e.model}</a>
									{#if e.kind === 'released'}released{:else if e.kind === 'expected'}expected{:else}·
										{#if e.url}<a href={e.url} rel="external noopener">{e.title}</a>{:else}{e.title}{/if}{/if}
								</span>
							</li>
						{/each}
					</ol>
				</div>
			{/each}
			{#if timeline.length > 2}
				<button class="btn btn-ghost small" onclick={() => (allYears = !allYears)}>{allYears ? 'Show fewer years' : `Show all ${timeline.length} years`}</button>
			{/if}
		</section>
	{/if}
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 960px;
	}
	.eyebrow a {
		color: inherit;
	}
	.muted {
		color: var(--muted);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 18px;
	}
	.head h1 {
		margin: 0;
	}
	.site {
		font-size: 0.9rem;
		color: var(--muted);
	}
	.lede {
		max-width: 68ch;
	}

	/* at a glance */
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 1px;
		margin: 24px 0 8px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--line);
		overflow: hidden;
	}
	.fact {
		background: var(--surface);
		padding: 12px 16px;
		min-width: 0;
	}
	.fact dt {
		font-size: 0.78rem;
		color: var(--muted);
	}
	.fact dd {
		margin: 2px 0 0;
		display: flex;
		flex-direction: column;
	}
	.big {
		font-size: 1.5rem;
		font-weight: 700;
		letter-spacing: -0.01em;
		line-height: 1.2;
	}
	.fsub {
		font-size: 0.8rem;
		color: var(--ink-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.toc {
		display: flex;
		gap: 16px;
		margin: 16px 0 0;
		font-size: 0.9rem;
	}
	section {
		margin-top: 44px;
		scroll-margin-top: 80px;
	}

	/* ratings */
	.shead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.shead h2 {
		margin: 0;
	}
	.intro {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		margin: 10px 0 14px;
		font-size: 0.92rem;
	}
	.shead :global(.seg) {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--bg);
	}
	.shead :global(.seg [data-part='item']) {
		font-size: 0.8rem;
		padding: 3px 11px;
		border-radius: 999px;
		color: var(--ink-2);
		cursor: pointer;
	}
	.shead :global(.seg [data-part='item'][data-state='checked']) {
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
	}
	.shead :global(.seg [data-part='item'][data-focus-visible]) {
		outline: 2px solid var(--signal);
		outline-offset: 1px;
	}
	.table-wrap {
		margin-top: 14px;
		overflow-x: auto;
	}
	.rated {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	.rated th,
	.rated td {
		padding: 6px 10px;
		border-bottom: 1px solid var(--line);
		text-align: left;
	}
	.rated th {
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--muted);
	}
	.rated .num {
		text-align: right;
		white-space: nowrap;
	}
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		vertical-align: middle; /* in line with the weights tags beside it */
		margin-right: 4px;
		color: inherit;
		white-space: nowrap;
	}
	.more {
		margin: 10px 0 0;
		font-size: 0.9rem;
	}

	/* models */
	.group {
		margin-top: 22px;
	}
	.ghead {
		display: flex;
		align-items: baseline;
		gap: 4px 12px;
		flex-wrap: wrap;
		padding-bottom: 8px;
		margin-bottom: 12px;
		border-bottom: 1px solid var(--line);
	}
	.ghead h3 {
		margin: 0;
		font-size: 1.05rem;
	}
	.ghead h3 a {
		color: inherit;
	}
	.fam-word {
		font-weight: 400;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.gmeta {
		font-size: 0.85rem;
	}
	.gmeta a {
		color: inherit;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: 12px;
	}
	.model {
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: inherit;
		text-decoration: none;
		min-width: 0;
	}
	.model:hover {
		border-color: var(--line-strong);
	}
	.model.dim {
		opacity: 0.7;
	}
	.mhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.mname {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
		min-width: 0;
	}
	.mhead :global(.badge) {
		font-size: 0.62rem;
		padding: 1px 7px;
		white-space: nowrap;
	}
	.mline {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		margin: 0;
		font-size: 0.8rem;
	}
	.st-announced,
	.st-preview {
		color: var(--signal-ink);
		font-weight: 600;
	}
	.desc {
		color: var(--ink-2);
		margin: 0;
		font-size: 0.88rem;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.mfoot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: auto;
		padding-top: 4px;
	}
	.chips {
		display: flex;
		gap: 4px;
		min-width: 0;
		overflow: hidden;
		align-items: center;
	}
	.chips > :global(*) {
		flex-shrink: 0;
	}
	.more-caps {
		font-size: 0.75rem;
	}
	.rank {
		font-size: 0.78rem;
		white-space: nowrap;
		color: var(--ink-2);
	}

	/* timeline */
	.year {
		display: grid;
		grid-template-columns: 64px 1fr;
		gap: 12px;
		margin-top: 14px;
	}
	.yr {
		margin: 4px 0 0;
		font-size: 1rem;
		color: var(--muted);
	}
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0 0 0 18px;
		border-left: 2px solid var(--line);
	}
	.timeline li {
		position: relative;
		display: flex;
		gap: 4px 16px;
		flex-wrap: wrap;
		padding: 5px 0;
	}
	.timeline li::before {
		content: '';
		position: absolute;
		left: -24px;
		top: 12px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--surface);
		border: 2px solid var(--line-strong);
	}
	.timeline li.k-released::before {
		background: var(--signal);
		border-color: var(--signal);
	}
	.timeline li.k-expected::before {
		border-color: var(--signal);
		border-style: dashed;
	}
	.when {
		color: var(--muted);
		min-width: 110px;
		font-size: 0.85rem;
	}
	.btn.small {
		margin-top: 12px;
	}

	@media (max-width: 640px) {
		.page {
			padding-top: 24px;
		}
		.big {
			font-size: 1.25rem;
		}
		.hide-s {
			display: none;
		}
		.fact:last-child:nth-child(odd) {
			grid-column: 1 / -1;
		}
		.year {
			grid-template-columns: 1fr;
			gap: 4px;
		}
	}
</style>
