<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	// The catalog: models, apps, plugins and libraries, chosen by what they do
	// (the benchmark's families), then narrowed by kind, status and weights.
	// The choice lives in the address, so a view can be shared.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { AREA_LABEL, STATUS_LABEL, seriesHref, type Area, type CatalogEntry, type CatalogKind, type CatalogStatus, type Family } from '#lib/api.ts';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { ToggleGroup } from '@ark-ui/svelte/toggle-group';

	let { data } = $props();

	const families = $derived<Family[]>(data.families);
	const byCode = $derived(new Map(families.map((f) => [f.code, f])));

	const KINDS: Record<CatalogKind, string> = { model: 'Model', app: 'App', plugin: 'Plugin', library: 'Library' };
	const STATUS: Record<CatalogStatus, string> = STATUS_LABEL;
	/** Entries picked for the compare page, up to four. */
	let picked = $state<string[]>([]);
	const pick = (id: string) => (picked = picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < 4 ? [...picked, id] : picked);
	// What an entry does (the chosen type first): the chips that fit the column at
	// full width, measured in characters with room for the chip padding; the rest
	// are counted in a "+N" chip.
	const CAPS_ROOM = 42;
	function capsOf(e: CatalogEntry) {
		const all = e.capabilities.map((c) => byCode.get(c)).filter((f): f is Family => !!f);
		const ordered = type ? [...all.filter((f) => f.code === type.code), ...all.filter((f) => f.code !== type.code)] : all;
		let n = 0;
		let used = 0;
		for (const f of ordered) {
			const w = f.title.length + 3;
			const reserve = n + 1 < ordered.length ? 4 : 0; // the "+N" chip
			if (n > 0 && used + w + reserve > CAPS_ROOM) break;
			used += w;
			n++;
		}
		return { shown: ordered.slice(0, n), more: ordered.slice(n) };
	}
	const nameOf = (id: string) => data.entries.find((e) => e.id === id)?.name ?? id;
	const WEIGHTS = { open: 'Open weights', closed: 'Closed' } as const;

	const q = $derived(page.url.searchParams);
	const type = $derived(families.find((f) => f.slug === q.get('type')) ?? null);
	const kind = $derived(q.get('kind') as CatalogKind | null);
	const status = $derived(q.get('status') as CatalogStatus | null);
	const weights = $derived(q.get('weights') as 'open' | 'closed' | null);
	/** A model family (Suno v6, YuE2…), chosen from an entry's family tag. */
	const series = $derived(q.get('series'));

	function set(key: string, value: string | null) {
		const u = new URL(page.url.href);
		if (value === null || u.searchParams.get(key) === value) u.searchParams.delete(key);
		else u.searchParams.set(key, value);
		goto(u, { replace: true, reset: false });
	}

	const inType = $derived(
		data.entries.filter((e) => (!type || e.capabilities.includes(type.code)) && (!series || e.meta.series === series))
	);
	const passes = (e: CatalogEntry, skip?: string) =>
		(skip === 'kind' || !kind || e.kind === kind) &&
		(skip === 'status' || !status || e.status === status) &&
		(skip === 'weights' || !weights || e.weights === weights);
	const shown = $derived(inType.filter((e) => passes(e)));
	/** How many each chip would show, given the other filters. */
	const count = (key: 'kind' | 'status' | 'weights', value: string) =>
		inType.filter((e) => passes(e, key) && e[key] === value).length;
	const perType = (code: string) => data.entries.filter((e) => e.capabilities.includes(code)).length;
	const filtered = $derived(!!(kind || status || weights || series));

	const AREAS: Area[] = ['create', 'manipulate', 'understand', 'interact'];
	const makers = $derived(new Set(data.entries.map((e) => e.vendor)).size);
	const openCount = $derived(data.entries.filter((e) => e.weights === 'open').length);
	const ratedCount = $derived(data.entries.filter((e) => Object.keys(e.ratings).length).length);
	const inArea = (a: Area) => families.filter((f) => f.area === a);
	const upcoming = $derived(shown.filter((e) => e.status === 'announced'));
	const rest = $derived(shown.filter((e) => e.status !== 'announced'));
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	/** "2026-Q4" → "Q4 2026", "2027-03" → "Mar 2027", "2027" → "2027". */
	const expected = (x?: string) => {
		if (!x) return null;
		const [y, p] = x.split('-');
		if (!p) return y;
		return /^\d+$/.test(p) ? `${MONTHS[+p - 1]} ${y}` : `${p} ${y}`;
	};
	// Sorting by a column header; without one, upcoming entries come first.
	// "added" has no column: it is the order of the "Recently added" link.
	type SortKey = 'name' | 'kind' | 'weights' | 'date' | 'rating' | 'added';
	const SORTS: SortKey[] = ['name', 'kind', 'weights', 'date', 'rating', 'added'];
	/** Which way a column sorts when first clicked: names A–Z, newest and best first. */
	const FIRST: Record<SortKey, 'asc' | 'desc'> = { name: 'asc', kind: 'asc', weights: 'asc', date: 'desc', rating: 'desc', added: 'desc' };
	const sortKey = $derived(SORTS.find((k) => k === q.get('sort')) ?? null);
	const sortDir = $derived<'asc' | 'desc'>(q.get('dir') === 'asc' || q.get('dir') === 'desc' ? (q.get('dir') as 'asc' | 'desc') : sortKey ? FIRST[sortKey] : 'asc');
	function sortBy(k: SortKey) {
		const u = new URL(page.url.href);
		if (sortKey !== k) {
			u.searchParams.set('sort', k);
			u.searchParams.delete('dir');
		} else if (sortDir === FIRST[k]) u.searchParams.set('dir', FIRST[k] === 'asc' ? 'desc' : 'asc');
		else {
			u.searchParams.delete('sort');
			u.searchParams.delete('dir');
		}
		goto(u, { replace: true, reset: false });
	}
	const ariaSort = (k: SortKey) => (sortKey === k ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
	/** The rating shown: in the chosen type, else the best across benchmarks. */
	const ratingOf = (e: CatalogEntry) => {
		if (type) return e.ratings[type.code] ? { code: type.code, ...e.ratings[type.code] } : null;
		let best: { code: string; rating: number; rank: number | null; system: string } | null = null;
		for (const [code, r] of Object.entries(e.ratings)) if (!best || r.rating > best.rating) best = { code, ...r };
		return best;
	};
	const WEIGHT_ORDER: Record<string, number> = { open: 0, closed: 1, announced: 2, pending: 3 };
	/** A comparable date: the release day, or the end of the expected period. */
	const when = (e: CatalogEntry): string | null => {
		if (e.status === 'announced') {
			const x = e.meta.expected;
			if (!x) return null;
			const [y, p] = x.split('-');
			if (!p) return `${y}-12-31`;
			if (/^\d+$/.test(p)) return `${y}-${p}-28`;
			const end = { Q1: '03', Q2: '06', Q3: '09', Q4: '12', H1: '06', H2: '12' }[p] ?? '12';
			return `${y}-${end}-28`;
		}
		return e.meta.released ?? null;
	};
	const sortValue = (e: CatalogEntry, k: SortKey): string | number | null =>
		k === 'name' ? e.name.toLowerCase() : k === 'kind' ? (KINDS[e.kind] ?? e.kind) : k === 'weights' ? (WEIGHT_ORDER[e.weights] ?? 9) : k === 'date' ? when(e) : k === 'added' ? (e.meta.added ?? null) : (ratingOf(e)?.rating ?? null);
	const sorted = $derived.by(() => {
		if (!sortKey) return shown;
		const k = sortKey;
		const sign = sortDir === 'asc' ? 1 : -1;
		return [...shown].sort((a, b) => {
			const x = sortValue(a, k);
			const y = sortValue(b, k);
			if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // empty last, either way
			return (x < y ? -1 : x > y ? 1 : 0) * sign || a.name.localeCompare(b.name);
		});
	});
	const groups = $derived(
		sortKey
			? [{ label: '', rows: sorted }]
			: [
					{ label: 'Upcoming', rows: upcoming },
					{ label: upcoming.length ? 'Out now' : '', rows: rest }
				]
	);
	/** The latest additions, shown above the table while nothing is filtered or sorted. */
	const recent = $derived(
		[...data.entries]
			.filter((e) => e.meta.added)
			.sort((a, b) => b.meta.added!.localeCompare(a.meta.added!) || a.name.localeCompare(b.name))
			.slice(0, 6)
	);
	const unfiltered = $derived(![...q.keys()].length);
	const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	const year = (d?: string) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : null);
</script>

<Seo
	title={type ? `${type.title} · Music AI models` : 'Music AI models'}
	description="Every model, app, plugin and library in music AI, released or announced: {data.entries?.length ?? ''} entries grouped into families, with open-weight status and blind benchmark ratings."
	path={type ? `/models?type=${type.slug}` : '/models'}
/>

<div class="wrap page">
	<p class="eyebrow">Models</p>
	<h1>The music AI catalog</h1>
	<p class="lede">
		Every model, app and tool for making, editing and understanding music, released or announced. Filter by what it does; open ones show how fast they run on
		<a href="/inference">Inference</a>, makers are on <a href="/vendors">Vendors</a>.
	</p>
	<p class="stats mono">
		<span><b>{data.entries.length}</b> entries</span><span><b>{makers}</b> makers</span><span><b>{openCount}</b> open weights</span><span
			><b>{ratedCount}</b> rated in blind battles</span
		>
	</p>

	{#if unfiltered && recent.length}
		<section class="recent" aria-labelledby="recent-head">
			<div class="recent-head">
				<h2 id="recent-head">Recently added</h2>
				<a href="/models?sort=added">All, newest first →</a>
			</div>
			<ul>
				{#each recent as e (e.id)}
					<li>
						<MakerLogo logo={e.logo} name={e.vendorName} size={28} />
						<span class="r-text">
							<a class="r-name" href="/models/{e.id}">{e.name}</a>
							<span class="r-sub">{e.vendorName} · <time datetime={e.meta.added}>{day(e.meta.added!)}</time></span>
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<nav class="types" aria-label="What it does">
		<ToggleGroup.Root
			class="types-root"
			value={[type?.slug ?? 'all']}
			onValueChange={(d) => d.value[0] && set('type', d.value[0] === 'all' ? null : d.value[0])}
		>
			<div class="area">
				<span class="area-name mono" aria-hidden="true">All</span>
				<ToggleGroup.Item class="all" value="all">
					<span class="t">Everything</span><span class="n mono">{data.entries.length}</span>
				</ToggleGroup.Item>
			</div>
			{#each AREAS as a (a)}
				<div class="area tone-{a}" role="group" aria-label={AREA_LABEL[a]}>
					<span class="area-name mono" aria-hidden="true">{AREA_LABEL[a]}</span>
					<div class="chips">
						{#each inArea(a) as f (f.code)}
							{@const n = perType(f.code)}
							<ToggleGroup.Item class={n ? 'type' : 'type empty'} value={f.slug}>
								<span class="code mono">{f.code}</span><span class="t">{f.title}</span><span class="n mono">{n}</span>
							</ToggleGroup.Item>
						{/each}
					</div>
				</div>
			{/each}
		</ToggleGroup.Root>
	</nav>

	{#if type}
		<p class="summary">{type.summary}</p>
	{/if}

	<div class="filters" aria-label="Filters">
		{#if series}
			<button class="chip on fam" onclick={() => set('series', null)} aria-label="Stop showing only the {series} family">{series} family <span aria-hidden="true">×</span></button>
			<a class="link" href={seriesHref(series)}>About the {series} family →</a>
		{/if}
		<ToggleGroup.Root class="group" aria-label="Kind" deselectable value={kind ? [kind] : []} onValueChange={(d) => set('kind', d.value[0] ?? null)}>
			{#each Object.entries(KINDS) as [k, label] (k)}
				{@const n = count('kind', k)}
				<ToggleGroup.Item class="chip" value={k} disabled={!n && kind !== k}>{label} <span class="mono">{n}</span></ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		<ToggleGroup.Root class="group" aria-label="Status" deselectable value={status ? [status] : []} onValueChange={(d) => set('status', d.value[0] ?? null)}>
			{#each Object.entries(STATUS) as [k, label] (k)}
				{@const n = count('status', k)}
				<ToggleGroup.Item class="chip" value={k} disabled={!n && status !== k}>{label} <span class="mono">{n}</span></ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		<ToggleGroup.Root class="group" aria-label="Weights" deselectable value={weights ? [weights] : []} onValueChange={(d) => set('weights', d.value[0] ?? null)}>
			{#each Object.entries(WEIGHTS) as [k, label] (k)}
				{@const n = count('weights', k)}
				<ToggleGroup.Item class="chip" value={k} disabled={!n && weights !== k}>{label} <span class="mono">{n}</span></ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		{#if filtered}
			<button
				class="link"
				onclick={() => {
					const u = new URL(page.url.href);
					for (const k of ['kind', 'status', 'weights', 'series']) u.searchParams.delete(k);
					goto(u, { replace: true, reset: false });
				}}>Clear filters</button
			>
		{/if}
	</div>

	{#if shown.length}
		<div class="table-wrap">
			<table class="entries">
				<thead>
					<tr>
						{#snippet head(k: SortKey, label: string, cls = '')}
							<th class={cls} aria-sort={ariaSort(k)}>
								<button class="sort" class:on={sortKey === k} onclick={() => sortBy(k)}
									>{label}<span class="arrow" aria-hidden="true">{sortKey === k ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}</span></button
								>
							</th>
						{/snippet}
						<th class="pick"><span class="visually-hidden">Compare</span></th>
						{@render head('name', 'Name')}
						<th class="c-caps">What it does</th>
						{@render head('kind', 'Kind', 'c-kind')}
						{@render head('weights', 'Weights')}
						{@render head('date', 'Date')}
						{@render head('rating', 'Rating', 'num')}
					</tr>
				</thead>
				{#each groups as g (g.label)}
					{#if g.rows.length}
						<tbody>
							{#if g.label}<tr class="band"><th colspan="7" scope="colgroup">{g.label} <span class="mono">{g.rows.length}</span></th></tr>{/if}
							{#each g.rows as e (e.id)}
								<tr class:dim={e.status === 'discontinued'} class:picked={picked.includes(e.id)}>
									<td class="pick">
										<Checkbox
											checked={picked.includes(e.id)}
											disabled={!picked.includes(e.id) && picked.length >= 4}
											label="Compare {e.name}"
											hideLabel
											title={picked.includes(e.id) ? 'Remove from comparison' : picked.length >= 4 ? 'Up to 4 can be compared' : 'Add to comparison'}
											onchange={() => pick(e.id)}
										/>
									</td>
									<td class="name">
										<span class="mark"><MakerLogo logo={e.logo} name={e.vendorName} size={28} /></span>
										<a class="nm" href="/models/{e.id}" title={e.name.length > 30 ? e.name : undefined}>{e.name}</a>
										<span class="sub">
											<span class="by">by <a href="/vendors/{e.vendor}">{e.vendorName}</a></span>
											{#if e.meta.series}<button class="series" class:here={series === e.meta.series} onclick={() => set('series', e.meta.series!)} title="Show the {e.meta.series} family">{e.meta.series} family</button>{/if}
										</span>
									</td>
									<td class="c-caps">
										<span class="caps">
											{#each capsOf(e).shown as f (f.code)}
												<button class="cap tone-{f.area}" class:here={type?.code === f.code} title={f.title} onclick={() => set('type', f.slug)}>{f.title}</button>
											{/each}
											{#if capsOf(e).more.length}
												{@const more = capsOf(e).more}
												<Tip text="Also: {more.map((f) => f.title).join(', ')}"><span class="cap more">+{more.length}</span></Tip>
											{/if}
										</span>
									</td>
									<td class="c-kind muted">{KINDS[e.kind] ?? e.kind}</td>
									<td>
										{#if e.weights === 'announced'}<span class="muted">Not out yet</span>{:else}<WeightsBadge weights={e.weights} planned={e.status === 'announced'} />{/if}
									</td>
									<td class="date mono">
										{#if e.status === 'announced'}
											<span class="exp">{expected(e.meta.expected) ?? 'TBA'}</span><span class="note">expected</span>
										{:else}
											{year(e.meta.released) ?? '–'}
											{#if e.status !== 'available'}<span class="note st-{e.status}">{STATUS[e.status] ?? e.status}</span>{/if}
										{/if}
									</td>
									<td class="num rating">
										{#if ratingOf(e)}
											{@const r = ratingOf(e)!}
											{@const f = byCode.get(r.code)}
											<a class="mono" href="/benchmarks/{f?.slug}" title="{f?.title} leaderboard{r.rank ? `, rank ${r.rank}` : ''}">{Math.round(r.rating)}</a>
											{#if r.rank}<span class="rk mono">#{r.rank}{!type && Object.keys(e.ratings).length > 1 ? ` ${r.code}` : ''}</span>{/if}
										{:else}
											<span class="muted">–</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					{/if}
				{/each}
			</table>
		</div>
	{:else}
		<div class="card none">
			<p>
				{#if filtered}Nothing matches these filters{type ? ` in ${type.title}` : ''}.{:else}Nothing listed in {type?.title ?? 'the catalog'}
					yet.{/if}
			</p>
			<p class="muted small">
				Know something that belongs here? <a href="https://github.com/music-intelligence/music-intelligence-benchmark/issues/new" rel="external">Suggest it on GitHub</a>.
			</p>
		</div>
	{/if}
	{#if picked.length}
		<div class="comparebar" role="region" aria-label="Comparison">
			<span class="cmp-names">{#each picked as id, i (id)}{i ? ' · ' : ''}<button class="link" onclick={() => pick(id)} title="Remove {nameOf(id)}">{nameOf(id)} ×</button>{/each}</span>
			<span class="cmp-actions">
				<button class="link" onclick={() => (picked = [])}>Clear</button>
				<a class="btn btn-sm btn-primary" href="/compare?m={picked.join(',')}" aria-disabled={picked.length < 2}
					>{picked.length < 2 ? 'Pick one more' : `Compare ${picked.length}`}</a
				>
			</span>
		</div>
	{/if}
</div>

<style>
	.recent {
		margin: 22px 0 6px;
	}
	.recent-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}
	.recent-head h2 {
		font-size: 1rem;
		margin: 0;
	}
	.recent-head a {
		font-size: 0.88rem;
	}
	.recent ul {
		list-style: none;
		padding: 0;
		margin: 10px 0 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
		gap: 8px;
	}
	.recent li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		padding: 8px 10px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
	}
	.r-text {
		display: grid;
		min-width: 0;
	}
	.r-name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-decoration: none;
	}
	.r-sub {
		font-size: 0.8rem;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pick {
		width: 30px;
		padding-right: 0 !important;
	}
	td.pick :global([data-scope='checkbox'][data-part='root']) {
		opacity: 0.35;
		transition: opacity 0.12s;
	}
	tr:hover td.pick :global([data-scope='checkbox'][data-part='root']),
	tr.picked td.pick :global([data-scope='checkbox'][data-part='root']),
	td.pick :global([data-focus-visible]) {
		opacity: 1;
	}
	@media (hover: none) {
		td.pick :global([data-scope='checkbox'][data-part='root']) {
			opacity: 1;
		}
	}
	.comparebar {
		position: sticky;
		bottom: 16px;
		z-index: 5;
		margin-top: 16px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		padding: 10px 14px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.comparebar a[aria-disabled='true'] {
		pointer-events: none;
		opacity: 0.6;
	}
	.cmp-actions {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.page {
		padding-top: 40px;
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 22px;
		margin: 14px 0 0;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.stats b {
		color: var(--ink);
		font-weight: 500;
	}
	.types {
		margin-top: 28px;
		padding: 14px 0;
		border-block: 1px solid var(--line);
	}
	/* One row per area: its name, then its families as chips. */
	.types :global(.types-root) {
		display: grid;
		gap: 8px;
	}
	.area {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.area-name {
		flex: 0 0 104px;
		font-size: 0.66rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--c, var(--muted));
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
		flex: 1;
	}
	/* Narrow screens: the area's name above, its chips in one row that scrolls sideways. */
	@media (max-width: 640px) {
		.area-name {
			flex-basis: 100%;
			margin-top: 4px;
		}
		.chips {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
			margin-inline: -24px;
			padding-inline: 24px;
		}
	}
	.types :global(.all),
	.types :global(.type) {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 5px 12px 5px 6px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		font: inherit;
		font-size: 0.88rem;
		background: none;
		color: var(--ink);
		cursor: pointer;
		white-space: nowrap;
		transition:
			background 0.15s,
			border-color 0.15s;
	}
	.types :global(.all) {
		padding-left: 12px;
		font-weight: 500;
	}
	.types :global(.all[data-state='on']) {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--bg);
	}
	.types :global(.all[data-state='on'] .n) {
		color: inherit;
		opacity: 0.7;
	}
	.types :global(.type:hover) {
		border-color: var(--c);
	}
	.types :global(.type[data-state='on']) {
		border-color: var(--c);
		background: color-mix(in srgb, var(--c) 16%, transparent);
	}
	.types :global(.type .code) {
		padding: 1px 6px;
		border-radius: 999px;
		font-size: 0.68rem;
		color: var(--c);
		background: color-mix(in srgb, var(--c) 14%, transparent);
	}
	.types :global(.type[data-state='on'] .code) {
		background: var(--c);
		color: #fff;
	}
	.types :global(.type.empty:not([data-state='on'])) {
		border-style: dashed;
	}
	.types :global(.type.empty:not([data-state='on']) .t) {
		color: var(--muted);
	}
	.n {
		color: var(--muted);
		font-size: 0.78rem;
	}
	.summary {
		margin: 18px 0 0;
		color: var(--ink-2);
		max-width: 75ch;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 18px;
		align-items: center;
		margin: 22px 0 18px;
		padding-top: 18px;
		border-top: 1px solid var(--line);
	}
	.filters :global(.group) {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.filters :global(.chip) {
		font: inherit;
		font-size: 0.85rem;
		padding: 5px 11px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.filters :global(.chip .mono) {
		color: var(--muted);
		font-size: 0.75rem;
		margin-left: 3px;
	}
	.filters :global(.chip[data-state='on']),
	.filters .chip.on {
		border-color: var(--signal);
		background: color-mix(in srgb, var(--signal) 14%, transparent);
	}
	.filters :global(.chip[data-disabled]) {
		opacity: 0.4;
		cursor: default;
	}
	.link {
		font: inherit;
		font-size: 0.85rem;
		background: none;
		border: 0;
		padding: 0;
		color: var(--ink-2);
		text-decoration: underline;
		cursor: pointer;
	}
	.table-wrap {
		overflow-x: auto;
	}
	.entries {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.92rem;
	}
	thead th {
		text-align: left;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		padding: 14px 12px 12px;
		border-bottom: 1px solid var(--line);
		white-space: nowrap;
	}
	thead th.num {
		text-align: right;
	}
	.sort {
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		color: inherit;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
		display: inline-flex;
		gap: 5px;
		align-items: center;
	}
	.sort:hover,
	.sort.on {
		color: var(--ink);
	}
	.arrow {
		opacity: 0.4;
	}
	.sort.on .arrow {
		opacity: 1;
		color: var(--signal);
	}
	.rating {
		white-space: nowrap;
		text-align: right;
	}
	.rating a {
		font-weight: 600;
		color: var(--ink);
		text-decoration: none;
	}
	.rating a:hover {
		color: var(--signal);
	}
	.rk {
		display: block;
		color: var(--muted);
		font-size: 0.7rem;
		margin-top: 2px;
	}
	.band th {
		display: table-cell;
		text-align: left;
		padding: 10px 12px;
		font-size: 0.95rem;
		font-weight: 600;
		border-bottom: 1px solid var(--line);
		background: color-mix(in srgb, var(--ink) 4%, transparent);
	}
	.band .mono {
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 400;
		margin-left: 4px;
	}
	td {
		padding: 12px;
		border-bottom: 1px solid var(--line);
		vertical-align: middle;
	}
	tbody tr:not(.band):hover td {
		background: color-mix(in srgb, var(--ink) 3%, transparent);
	}
	tr.dim td {
		opacity: 0.6;
	}
	.name {
		min-width: 260px;
		max-width: 480px;
		position: relative;
		padding-left: 52px;
	}
	.mark {
		position: absolute;
		left: 12px;
		top: 50%;
		translate: 0 -50%;
		display: flex;
	}
	.nm {
		font-weight: 600;
		color: var(--ink);
		text-decoration: none;
	}
	.nm:hover {
		text-decoration: underline;
	}
	/* Every row two lines tall: the name, then its maker and family. */
	.nm,
	.sub {
		display: block;
		max-width: 270px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 3px;
		height: 20px;
	}
	.by {
		color: var(--muted);
		font-size: 0.82rem;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	tbody tr:not(.band) td {
		height: 64px;
		box-sizing: border-box;
	}
	.by a {
		color: inherit;
	}
	.series {
		flex-shrink: 0;
		line-height: 16px;
		font: inherit;
		font-size: 0.72rem;
		padding: 0 7px;
		border: 1px dashed color-mix(in srgb, var(--ink) 30%, transparent);
		border-radius: 999px;
		background: none;
		color: var(--ink-2);
		cursor: pointer;
		vertical-align: 1px;
	}
	.series:hover,
	.series.here {
		border-style: solid;
		border-color: var(--signal);
	}
	td :global(.badge) {
		font-size: 0.62rem;
		padding: 1px 7px;
		white-space: nowrap;
	}
	.date {
		white-space: nowrap;
		font-size: 0.82rem;
	}
	.date .note {
		display: block;
		color: var(--muted);
		font-size: 0.7rem;
		margin-top: 2px;
	}
	.exp {
		color: var(--signal);
		font-weight: 600;
	}
	.st-research,
	.st-discontinued {
		color: var(--muted);
	}
	.caps {
		display: flex;
		flex-wrap: nowrap;
		overflow: hidden;
		gap: 4px;
		max-width: 270px;
	}
	.caps > :global(*) {
		flex-shrink: 0;
	}
	.caps > .cap {
		flex-shrink: 1;
		min-width: 3.5em;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.cap {
		font: inherit;
		font-size: 0.76rem;
		padding: 2px 9px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
		background: color-mix(in srgb, var(--c) 10%, transparent);
		color: var(--ink-2);
		cursor: pointer;
		white-space: nowrap;
	}
	.cap.here {
		border-color: var(--c);
		color: var(--ink);
	}
	.cap.more {
		display: inline-block;
		border-color: var(--line-strong);
		background: none;
		color: var(--muted);
		cursor: help;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	.none p {
		margin: 0;
	}
	.none p + p {
		margin-top: 6px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.9rem;
	}
	/* Narrower screens drop the columns the filters above already cover. */
	@media (max-width: 1100px) {
		.c-kind {
			display: none;
		}
	}
	@media (max-width: 960px) {
		.c-caps {
			display: none;
		}
	}
	@media (max-width: 640px) {
		.c-caps,
		.c-kind {
			display: none;
		}
		.name {
			min-width: 200px;
		}
	}
</style>
