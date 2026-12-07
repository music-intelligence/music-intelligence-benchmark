<script lang="ts">
	import { formatLine } from '#lib/audioFormat.ts';
	import FamilyChip from '#lib/components/FamilyChip.svelte';
	// A model family's page: its models side by side (status, ratings with
	// intervals, what each can do), how they did against each other and
	// against everyone else, their shared history, and the families they
	// compete with. Everything is derived from the members' own profiles.
	import Seo, { GITHUB_URL } from '#lib/components/Seo.svelte';
	import { page } from '$app/state';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import {
		ACCESS_LABEL,
		STATUS_LABEL,
		SUPPORT_LABEL,
		durationText,
		familyWeights,
		featureState,
		mibEvidence,
		seriesHref,
		specClaim,
		specText,
		type Access,
		type CatalogEntry,
		type LeaderboardRow,
		type Weights
	} from '#lib/api.ts';

	let { data } = $props();
	const name = $derived(data.name);
	const meta = (i: number) => data.members[i].model.meta as Record<string, any>;

	// ── Members, best first ──────────────────────────────────────
	/** A member's best rating on a benchmark (best variant). */
	const best = (fams: { code: string; row: LeaderboardRow }[], code: string) =>
		fams.filter((f) => f.code === code && f.row.rating != null).sort((a, b) => b.row.rating! - a.row.rating!)[0]?.row ?? null;
	const codes = $derived([...new Set(data.members.flatMap((m) => m.families.map((f) => f.code)))]);
	const mainCode = $derived(codes[0] ?? (data.members[0]?.entry.capabilities[0] as string | undefined));
	const members = $derived(
		[...data.members].sort((a, b) => {
			const ra = mainCode ? best(a.families, mainCode)?.rating ?? -1 : -1;
			const rb = mainCode ? best(b.families, mainCode)?.rating ?? -1 : -1;
			if (ra !== rb) return rb - ra;
			if ((a.entry.status === 'announced') !== (b.entry.status === 'announced')) return a.entry.status === 'announced' ? 1 : -1;
			return (b.entry.meta.released ?? '').localeCompare(a.entry.meta.released ?? '');
		})
	);
	const ids = $derived(members.map((m) => m.model.id));
	const makers = $derived([...new Map(members.map((m) => [m.entry.vendor, { id: m.entry.vendor, name: m.entry.vendorName, logo: m.entry.logo }])).values()]);
	const familyOf = (code: string) => data.allFamilies.find((f) => f.code === code);
	const does = $derived([...new Set(members.flatMap((m) => m.entry.capabilities))].map(familyOf).filter((f) => !!f));
	const access = $derived([...new Set(members.flatMap((m) => ((m.model.meta as any).access ?? []) as Access[]))]);
	const released = $derived(
		members
			.map((m) => m.entry.meta.released)
			.filter((d): d is string => !!d)
			.sort()
	);
	const upcoming = $derived(members.filter((m) => m.entry.status === 'announced'));
	const memberWeights = $derived(members.map((m) => m.model.weights as Weights));

	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	function when(d: string): string {
		const [y, p, day] = d.split('-');
		if (!p) return y;
		if (!/^\d+$/.test(p)) return `${p} ${y}`;
		return `${day ? +day + ' ' : ''}${MONTHS[+p - 1]} ${y}`;
	}
	const monthYear = (d: string) => when(d.slice(0, 7));

	/** The family's best on each benchmark. */
	const leaders = $derived(
		codes.map((code) => {
			const rows = members.map((m) => ({ m, row: best(m.families, code) })).filter((x) => x.row);
			rows.sort((a, b) => b.row!.rating! - a.row!.rating!);
			return { family: familyOf(code), code, top: rows[0], rows };
		})
	);

	const summary = $derived.by(() => {
		const parts = [`${name} is a family of ${members.length} music AI ${members.length === 1 ? 'model' : 'models'} by ${makers.map((v) => v.name).join(' and ')}`];
		if (released.length) parts[0] += released.length > 1 && monthYear(released[0]) !== monthYear(released.at(-1)!) ? `, released between ${monthYear(released[0])} and ${monthYear(released.at(-1)!)}` : `, released ${monthYear(released[0])}`;
		parts[0] += '.';
		const l = leaders.find((x) => x.top);
		if (l?.top) parts.push(`Its best in ${l.family?.title ?? l.code} is ${l.top.m.model.name}${l.top.row!.rank ? `, ranked #${l.top.row!.rank}` : ''} with a rating of ${Math.round(l.top.row!.rating!)} in blind listening tests.`);
		if (upcoming.length) parts.push(`${upcoming.map((m) => m.model.name).join(' and ')} ${upcoming.length === 1 ? 'is' : 'are'} announced.`);
		return parts.join(' ');
	});

	// ── Ratings chart: each member's rating and 95% interval ─────
	const scale = (rows: { row: LeaderboardRow | null }[]) => {
		const lo = Math.min(...rows.map((r) => r.row!.ci_low ?? r.row!.rating!));
		const hi = Math.max(...rows.map((r) => r.row!.ci_high ?? r.row!.rating!));
		const pad = (hi - lo) * 0.08 || 20;
		return { lo: lo - pad, hi: hi + pad };
	};
	const pos = (v: number, s: { lo: number; hi: number }) => `${((v - s.lo) / (s.hi - s.lo)) * 100}%`;

	// ── Head to head ─────────────────────────────────────────────
	const h2h = (i: number, j: number) => members[i].profile.headToHead.find((o) => o.id === ids[j]) ?? null;
	const anyInside = $derived(members.some((_, i) => members.some((_, j) => i !== j && h2h(i, j))));
	const seriesOf = $derived(new Map(data.catalog.map((e: CatalogEntry) => [e.id, e.meta.series])));
	/** The family against everyone else, by opponent family (or model, if it has none). */
	const outside = $derived.by(() => {
		const by = new Map<string, { key: string; name: string; href: string; logo: string | null; wins: number; losses: number; ties: number }>();
		for (const m of members)
			for (const o of m.profile.headToHead) {
				if (ids.includes(o.id)) continue;
				const s = o.model ? seriesOf.get(o.id) : undefined;
				const key = s ? `s:${s}` : o.id;
				const cur = by.get(key) ?? { key, name: s ?? o.name, href: s ? seriesHref(s) : o.model ? `/models/${o.id}` : `/systems/${o.id}`, logo: o.logo, wins: 0, losses: 0, ties: 0 };
				cur.wins += o.wins;
				cur.losses += o.losses;
				cur.ties += o.ties;
				by.set(key, cur);
			}
		return [...by.values()].filter((x) => x.wins + x.losses + x.ties > 0).sort((a, b) => b.wins + b.losses + b.ties - (a.wins + a.losses + a.ties));
	});
	const total = $derived(outside.reduce((a, o) => ({ w: a.w + o.wins, l: a.l + o.losses, t: a.t + o.ties }), { w: 0, l: 0, t: 0 }));
	const pct = (n: number, o: { wins: number; losses: number; ties: number }) => (100 * n) / (o.wins + o.losses + o.ties);

	// ── Capabilities and specs ───────────────────────────────────
	let onlyDiff = $state(false);
	const mib = $derived(members.map((m) => mibEvidence(m.profile)));
	const famCodes = $derived(new Set(members.flatMap((m) => m.entry.capabilities)));
	const capGroups = $derived(
		data.registry.groups
			.map((g) => ({
				...g,
				rows: data.registry.features
					.filter((f) => f.group === g.id && (!famCodes.size || f.families.some((c) => famCodes.has(c))))
					.map((f) => ({ ...f, cells: members.map((m, i) => featureState((m.model.meta as any).features, mib[i], f.id)) }))
					.filter((r) => r.cells.some((c) => c) && (!onlyDiff || new Set(r.cells.map((c) => c?.status ?? '?')).size > 1))
			}))
			.filter((g) => g.rows.length)
	);
	const specRows = $derived(
		data.registry.specs
			.map((c) => ({
				...c,
				cells: members.map((m) => {
					const s = specClaim(((m.model.meta as any).specs ?? {})[c.id]);
					return s ? specText(c, s.value) : null;
				})
			}))
			.filter((r) => r.cells.some((x) => x))
	);
	const measured = $derived(
		members.map((m) => {
			const o = m.profile.observed;
			if (!o.length) return null;
			const outputs = o.reduce((a, x) => a + x.outputs, 0);
			const lossless = o.reduce((a, x) => a + x.lossless, 0);
			const main = o.slice().sort((a, b) => b.outputs - a.outputs)[0];
			return {
				format: formatLine(outputs, lossless, o.flatMap((x) => x.lossy)),
				rate: [...new Set(o.flatMap((x) => x.sampleRates))].map((r) => `${+(r / 1000).toFixed(1)} kHz`).join(', '),
				median: durationText(main.medianS),
				range: `${durationText(Math.min(...o.map((x) => x.minS)))}–${durationText(Math.max(...o.map((x) => x.maxS)))}`
			};
		})
	);

	// ── History ──────────────────────────────────────────────────
	const history = $derived.by(() => {
		const out: { date: string; title: string; model: string; id: string; url?: string; future?: boolean }[] = [];
		for (const m of members) {
			const mm = m.model.meta as Record<string, any>;
			if (mm.released) out.push({ date: mm.released, title: 'released', model: m.model.name, id: m.model.id });
			if (mm.expected && m.entry.status === 'announced') out.push({ date: mm.expected, title: 'expected', model: m.model.name, id: m.model.id, future: true });
			for (const e of (mm.events ?? []) as { date: string; title: string; url?: string }[]) out.push({ ...e, model: m.model.name, id: m.model.id });
		}
		return out.sort((a, b) => b.date.localeCompare(a.date));
	});

	// ── Related ──────────────────────────────────────────────────
	/** Relations that leave the family (a member based on, or succeeding, something outside it). */
	const links = $derived(
		members.flatMap((m) => m.profile.relations.filter((r) => !ids.includes(r.id)).map((r) => ({ ...r, from: m.model.name })))
	);
	const REL: Record<string, string> = {
		succeeds: 'succeeds',
		'succeeded-by': 'is succeeded by',
		'based-on': 'is based on',
		'basis-for': 'is the basis for',
		uses: 'uses',
		'used-by': 'is used by',
		'alternative-to': 'is an alternative to'
	};
	/** Other families rated on the main benchmark, by their best model. */
	const rivals = $derived.by(() => {
		if (!mainCode) return [];
		const by = new Map<string, { name: string; href: string; best: CatalogEntry; rating: number; rank: number | null; n: number }>();
		for (const e of data.catalog as CatalogEntry[]) {
			const r = e.ratings[mainCode];
			if (!r || e.meta.series === name) continue;
			const key = e.meta.series ?? e.id;
			const cur = by.get(key);
			if (!cur) by.set(key, { name: e.meta.series ?? e.name, href: e.meta.series ? seriesHref(e.meta.series) : `/models/${e.id}`, best: e, rating: r.rating, rank: r.rank, n: 1 });
			else {
				cur.n++;
				if (r.rating > cur.rating) Object.assign(cur, { best: e, rating: r.rating, rank: r.rank });
			}
		}
		return [...by.values()].sort((a, b) => b.rating - a.rating).slice(0, 6);
	});

	const compareIds = $derived(members.filter((m) => m.entry.status !== 'announced').slice(0, 4).map((m) => m.model.id));

	const ld = $derived([
		{
			'@context': 'https://schema.org',
			'@type': 'CollectionPage',
			name: `${name} model family`,
			description: summary,
			url: page.url.origin + page.url.pathname,
			mainEntity: {
				'@type': 'ItemList',
				itemListElement: members.map((m, i) => ({
					'@type': 'ListItem',
					position: i + 1,
					item: { '@type': 'SoftwareApplication', name: m.model.name, applicationCategory: 'MultimediaApplication', url: `${page.url.origin}/models/${m.model.id}` }
				}))
			}
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Models', item: page.url.origin + '/models' },
				{ '@type': 'ListItem', position: 2, name: `${name} family`, item: page.url.origin + page.url.pathname }
			]
		}
	]);
</script>

<Seo title="{name} model family" description={summary} jsonld={ld} />

<div class="wrap page">
	<p class="eyebrow">
		<a href="/models">Models</a> · Model family · {#each makers as v, i (v.id)}{i ? ' & ' : ''}<a href="/vendors/{v.id}">{v.name}</a>{/each}
	</p>
	<div class="titled">
		<MakerLogo logo={makers[0]?.logo} name={makers[0]?.name ?? name} size={52} />
		<h1>{name}</h1>
	</div>
	<div class="badges">
		<span class="badge">{members.length} model{members.length === 1 ? '' : 's'}</span>
		<WeightsBadge weights={familyWeights(memberWeights)} members={memberWeights} full />
		{#if upcoming.length}<span class="badge st-announced">{upcoming.length} announced</span>{/if}
	</div>
	<p class="lede">{summary}</p>
	<div class="actions">
		{#if compareIds.length >= 2}<a class="btn btn-sm" href="/compare?m={compareIds.join(',')}">{compareIds.length === 2 && members.length === 2 ? 'Compare both side by side' : `Compare ${compareIds.length === members.length ? 'all' : 'the top'} ${compareIds.length} side by side`}</a>{/if}
		<a class="btn btn-sm btn-ghost" href="/models?series={encodeURIComponent(name)}">Show in the model list</a>
	</div>

	<dl class="facts card">
		<dt>{makers.length > 1 ? 'Makers' : 'Maker'}</dt>
		<dd>{#each makers as v, i (v.id)}{i ? ', ' : ''}<a href="/vendors/{v.id}">{v.name}</a>{/each}</dd>
		{#if does.length}
			<dt>What it does</dt>
			<dd class="chips">{#each does as f (f!.code)}<FamilyChip family={f!} />{/each}</dd>
		{/if}
		{#if released.length}
			<dt>Released</dt>
			<dd>{released[0] !== released.at(-1) ? `${when(released[0])} – ${when(released.at(-1)!)}` : when(released[0])}{released.length > 1 && released[0] === released.at(-1) ? ', all on the same day' : ''}</dd>
		{/if}
		{#if access.length}
			<dt>Ways to use it</dt>
			<dd class="chips">{#each access as a (a)}<span class="pill">{ACCESS_LABEL[a] ?? a}</span>{/each}</dd>
		{/if}
		{#each leaders.filter((l) => l.top) as l (l.code)}
			<dt>Best in {l.family?.title ?? l.code}</dt>
			<dd>
				<a href="/models/{l.top!.m.model.id}">{l.top!.m.model.name}</a>
				<span class="mono">{' '}{Math.round(l.top!.row!.rating!)}</span>{#if l.top!.row!.rank}<span class="muted mono">{' · '}#{l.top!.row!.rank}</span>{/if}
			</dd>
		{/each}
	</dl>

	<nav class="toc" aria-label="On this page">
		<a href="#models">Models</a>
		{#if leaders.some((l) => l.rows.length)}<a href="#ratings">Ratings</a>{/if}
		{#if anyInside || outside.length}<a href="#battles">Battles</a>{/if}
		{#if capGroups.length || specRows.length}<a href="#capabilities">Capabilities</a>{/if}
		{#if history.length}<a href="#history">History</a>{/if}
		{#if rivals.length || links.length}<a href="#related">Related</a>{/if}
	</nav>

	<!-- ── Models ── -->
	<section id="models">
		<h2>Models</h2>
		<div class="members">
			{#each members as m (m.model.id)}
				{@const r = mainCode ? best(m.families, mainCode) : null}
				<a class="member card" href="/models/{m.model.id}">
					<span class="mh">
						<MakerLogo logo={m.entry.logo} name={m.entry.vendorName} size={30} />
						<span class="mn">{m.model.name}</span>
						{#if r}<span class="mr mono">{Math.round(r.rating!)}{#if r.rank}<span class="muted rk">#{r.rank}</span>{/if}</span>{/if}
					</span>
					<span class="mb">
						{#if m.entry.weights !== 'announced'}<WeightsBadge weights={m.entry.weights} planned={m.entry.status === 'announced'} />{/if}
						<span class="muted small">
							{STATUS_LABEL[m.entry.status]}{m.entry.status === 'announced'
								? m.entry.meta.expected
									? ` · expected ${when(m.entry.meta.expected)}`
									: ''
								: m.entry.meta.released
									? ` · ${when(m.entry.meta.released)}`
									: ''}
						</span>
					</span>
					{#if m.entry.meta.description}<span class="md">{m.entry.meta.description}</span>{/if}
					{#if ((meta(data.members.indexOf(m)).access ?? []) as string[]).length}
						<span class="muted small">{((meta(data.members.indexOf(m)).access ?? []) as Access[]).map((a) => ACCESS_LABEL[a] ?? a).join(' · ')}</span>
					{/if}
				</a>
			{/each}
		</div>
	</section>

	<!-- ── Ratings ── -->
	{#if leaders.some((l) => l.rows.length)}
		<section id="ratings">
			<h2>Ratings</h2>
			<p class="muted intro">Each model’s rating with its 95% interval, from blind listening battles. Overlapping intervals mean the order between them is not settled yet.</p>
			{#each leaders.filter((l) => l.rows.length) as l (l.code)}
				{@const s = scale(l.rows)}
				<h3><a href="/benchmarks/{l.family?.slug}#leaderboard">{l.family?.title ?? l.code}</a></h3>
				<ul class="forest" role="list">
					{#each l.rows as x (x.m.model.id)}
						{@const row = x.row!}
						<li>
							<a class="fn" href="/models/{x.m.model.id}">{x.m.model.name}</a>
							<span class="track">
								<Tip text="{x.m.model.name}: {Math.round(row.rating!)}{row.ci_low != null ? `, 95% interval ${Math.round(row.ci_low)}–${Math.round(row.ci_high!)}` : ''}{row.rank ? `, rank ${row.rank}` : ''}, {row.battles} battles">
									<span class="plot">
										{#if row.ci_low != null}<span class="ci" style:left={pos(row.ci_low, s)} style:width="calc({pos(row.ci_high!, s)} - {pos(row.ci_low, s)})"></span>{/if}
										<span class="pt" style:left={pos(row.rating!, s)}></span>
									</span>
								</Tip>
							</span>
							<span class="fv mono">{Math.round(row.rating!)}</span>
							<span class="fr mono muted">{row.rank ? `#${row.rank}` : ''}</span>
						</li>
					{/each}
				</ul>
				<p class="axis mono muted"><span>{Math.round(s.lo)}</span><span>{Math.round(s.hi)}</span></p>
			{/each}
		</section>
	{/if}

	<!-- ── Battles ── -->
	{#if anyInside || outside.length}
		<section id="battles">
			<h2>Battles</h2>
			{#if anyInside}
				<h3>Within the family</h3>
				<p class="muted intro">Row’s wins–losses–ties against the column, in counted blind battles.</p>
				<div class="table-wrap">
					<table class="matrix">
						<thead>
							<tr><th></th>{#each members as m (m.model.id)}<th class="name">{m.model.name}</th>{/each}</tr>
						</thead>
						<tbody>
							{#each members as m, i (m.model.id)}
								<tr>
									<th scope="row" class="name">{m.model.name}</th>
									{#each members as n, j (n.model.id)}
										{@const o = i !== j ? h2h(i, j) : null}
										<td class="mono" class:won={o && o.wins > o.losses} class:lost={o && o.wins < o.losses}>
											{#if i === j}<span class="muted">·</span>{:else if o}{o.wins}–{o.losses}–{o.ties}{:else}<span class="muted">–</span>{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			{#if outside.length}
				<h3>Against other families</h3>
				<p class="muted intro">
					All its models together: <span class="mono">{total.w}</span> won, <span class="mono">{total.l}</span> lost, <span class="mono">{total.t}</span> tied.
				</p>
				<ul class="h2h">
					{#each outside as o (o.key)}
						<li>
							<a class="opp" href={o.href}><MakerLogo logo={o.logo} name={o.name} size={22} /><span>{o.name}</span></a>
							<Tip text="{o.wins} won, {o.ties} tied, {o.losses} lost">
								<span class="bar">
									<span class="w" style:width="{pct(o.wins, o)}%"></span><span class="t" style:width="{pct(o.ties, o)}%"></span><span class="l" style:width="{pct(o.losses, o)}%"></span>
								</span>
							</Tip>
							<span class="wlt mono">{o.wins}–{o.losses}{o.ties ? `–${o.ties}` : ''}</span>
						</li>
					{/each}
				</ul>
				<p class="legend muted small"><span class="k w"></span> won <span class="k t"></span> tied <span class="k l"></span> lost</p>
			{/if}
		</section>
	{/if}

	<!-- ── Capabilities and specs ── -->
	{#if capGroups.length || specRows.length || measured.some((x) => x)}
		<section id="capabilities">
			<div class="caphead">
				<h2>Capabilities and specs</h2>
				{#if members.length > 1}<Switch bind:checked={onlyDiff} label="Only differences" />{/if}
			</div>
			<p class="muted intro">What each model can do, as its maker documents it; <span class="mib" aria-hidden="true"></span> marks what MIB saw in its own experiments.</p>
			<div class="table-wrap">
				<table class="matrix caps" style:--n={members.length}>
					<thead>
						<tr><th></th>{#each members as m (m.model.id)}<th class="name"><a href="/models/{m.model.id}">{m.model.name}</a></th>{/each}</tr>
					</thead>
					{#each capGroups as g (g.id)}
						<tbody>
							<tr class="sub"><th colspan={members.length + 1} scope="colgroup">{g.label}</th></tr>
							{#each g.rows as r (r.id)}
								<tr>
									<th scope="row"><Tip text={r.definition}>{r.label}</Tip></th>
									{#each r.cells as c, i (ids[i])}
										<td>
											{#if c}<span class="st st-{c.status}">{SUPPORT_LABEL[c.status]}</span>{#if c.evidence === 'mib'}<span class="mib" aria-label="verified by MIB"></span>{/if}{:else}<span class="muted small">unknown</span>{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					{/each}
					{#if specRows.length || measured.some((x) => x)}
						<tbody>
							<tr class="sub"><th colspan={members.length + 1} scope="colgroup">Specifications</th></tr>
							{#each specRows as s (s.id)}
								<tr>
									<th scope="row"><Tip text={s.definition}>{s.label}</Tip></th>
									{#each s.cells as c, i (ids[i])}<td class:small={s.type === 'text'}>{c ?? '–'}</td>{/each}
								</tr>
							{/each}
							{#if measured.some((x) => x)}
								<tr>
									<th scope="row"><Tip text="Measured by MIB in the audio each model delivered for its experiments">Delivered format</Tip></th>
									{#each measured as x, i (ids[i])}<td>{x?.format ?? '–'}{#if x}<span class="muted small block">{x.rate}</span>{/if}</td>{/each}
								</tr>
								<tr>
									<th scope="row"><Tip text="Measured by MIB: shortest to longest, and the median">Song length</Tip></th>
									{#each measured as x, i (ids[i])}<td>{#if x}<span class="mono">{x.range}</span><span class="muted small block">median {x.median}</span>{:else}–{/if}</td>{/each}
								</tr>
							{/if}
						</tbody>
					{/if}
				</table>
			</div>
		</section>
	{/if}

	<!-- ── History ── -->
	{#if history.length}
		<section id="history">
			<h2>History</h2>
			<ol class="timeline">
				{#each history as e, i (e.date + e.id + i)}
					<li class:future={e.future}>
						<span class="when mono">{when(e.date)}</span>
						<span>
							<a href="/models/{e.id}">{e.model}</a>
							{#if e.title === 'released' || e.title === 'expected'}{e.title === 'released' ? 'released' : 'expected'}{:else}·
								{#if e.url}<a href={e.url} rel="external noopener">{e.title}</a>{:else}{e.title}{/if}{/if}
						</span>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	<!-- ── Related ── -->
	{#if rivals.length || links.length}
		<section id="related">
			<h2>Related</h2>
			{#if links.length}
				<ul class="rels">
					{#each links as r, i (r.id + i)}
						<li>{r.from} {REL[r.type] ?? r.type} <a href="/models/{r.id}">{r.name}</a>{#if r.note}<span class="muted"> · {r.note}</span>{/if}</li>
					{/each}
				</ul>
			{/if}
			{#if rivals.length}
				<h3>Other families in {familyOf(mainCode!)?.title ?? mainCode}</h3>
				<div class="rivals">
					{#each rivals as v (v.href)}
						<a class="rival card" href={v.href}>
							<span class="rn"><MakerLogo logo={v.best.logo} name={v.best.vendorName} size={24} /> {v.name}</span>
							<span class="muted small"
								>best {v.best.name !== v.name ? v.best.name : ''} <span class="mono">{Math.round(v.rating)}{v.rank ? ` · #${v.rank}` : ''}</span>{v.n > 1 ? ` · ${v.n} models` : ''}</span
							>
						</a>
					{/each}
				</div>
			{/if}
		</section>
	{/if}

	<p class="muted small correct">
		A model family groups the catalog entries that share a <span class="mono">series</span> in their declarations. Something wrong or missing? Edit
		{#each members as m, i (m.model.id)}{i ? ', ' : ''}<a href="{GITHUB_URL}/edit/main/benchmark/models/{m.model.id}.yaml" rel="external noopener" class="mono">{m.model.id}</a>{/each}
		on GitHub.
	</p>
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 960px;
	}
	.eyebrow a {
		color: inherit;
	}
	.titled {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.titled h1 {
		margin: 0;
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 14px 0;
	}
	.badge.st-announced {
		color: var(--signal-ink);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 18px 0 4px;
	}
	.facts {
		display: grid;
		grid-template-columns: 170px 1fr;
		gap: 9px 16px;
		margin: 18px 0;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.pill {
		font-size: 0.85rem;
		padding: 1px 9px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--surface-2);
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.86rem;
	}
	.block {
		display: block;
	}
	.intro {
		margin-top: -6px;
	}
	section[id] {
		scroll-margin-top: 90px;
	}
	section[id] > h2,
	.caphead h2 {
		margin-top: 44px;
	}
	h3 {
		margin-top: 26px;
	}
	.toc {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
		margin: 26px 0 0;
		font-size: 0.92rem;
	}
	.toc a {
		color: var(--ink-2);
		text-decoration: none;
	}
	.toc a:hover {
		color: var(--signal-ink);
	}

	/* members */
	.members {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: 12px;
	}
	.member {
		display: flex;
		flex-direction: column;
		gap: 8px;
		color: var(--ink);
		text-decoration: none;
	}
	.member:hover {
		border-color: var(--line-strong);
	}
	.mh {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.mn {
		flex: 1;
		font-weight: 600;
		font-size: 1.05rem;
	}
	.mr {
		font-size: 1.05rem;
	}
	.mr .rk {
		margin-left: 5px;
	}
	.mb {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.md {
		color: var(--ink-2);
		font-size: 0.9rem;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	/* ratings forest plot */
	.forest {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	.forest li {
		display: grid;
		grid-template-columns: minmax(0, 200px) 1fr 48px 34px;
		align-items: center;
		gap: 12px;
		padding: 6px 0;
		border-bottom: 1px solid var(--line);
	}
	.fn {
		color: var(--ink);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.track :global(.tip-trigger) {
		display: block;
		width: 100%;
	}
	.plot {
		position: relative;
		display: block;
		height: 16px;
	}
	.plot::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		border-top: 1px dashed var(--line);
	}
	.ci {
		position: absolute;
		top: 50%;
		height: 2px;
		margin-top: -1px;
		background: var(--signal);
		opacity: 0.55;
		border-radius: 2px;
	}
	.pt {
		position: absolute;
		top: 50%;
		width: 10px;
		height: 10px;
		margin: -5px 0 0 -5px;
		border-radius: 50%;
		background: var(--signal);
		box-shadow: 0 0 0 2px var(--bg);
	}
	.fv {
		text-align: right;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		margin: 4px 0 0;
		padding-left: calc(min(200px, 30%) + 12px);
		padding-right: calc(48px + 34px + 24px);
		font-size: 0.72rem;
	}

	/* battles */
	.matrix th.name {
		text-align: left;
		font-family: var(--font-sans);
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.9rem;
		font-weight: 500;
		color: var(--ink-2);
	}
	.matrix th[scope='row'] {
		font-family: var(--font-sans);
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.9rem;
		font-weight: 500;
		color: var(--ink-2);
		text-align: left;
	}
	td.won {
		color: var(--ok);
		font-weight: 600;
	}
	td.lost {
		color: var(--bad);
	}
	.h2h {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
	}
	.h2h li {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(80px, 1fr) 64px;
		align-items: center;
		gap: 14px;
		padding: 7px 0;
		border-bottom: 1px solid var(--line);
	}
	.h2h :global(.tip-trigger) {
		display: block;
	}
	.opp {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		color: var(--ink);
		text-decoration: none;
	}
	.opp span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.opp:hover span {
		text-decoration: underline;
	}
	.bar {
		display: flex;
		height: 10px;
		gap: 2px;
	}
	.bar > span {
		height: 100%;
		border-radius: 3px;
	}
	.bar > span[style*='width: 0%'] {
		display: none;
	}
	.w,
	.k.w {
		background: var(--ok);
	}
	.t,
	.k.t {
		background: var(--line-strong);
	}
	.l,
	.k.l {
		background: var(--bad);
		opacity: 0.75;
	}
	.wlt {
		text-align: right;
		font-size: 0.9rem;
	}
	.legend {
		margin-top: 8px;
	}
	.k {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 3px;
		margin: 0 4px 0 10px;
		vertical-align: -1px;
	}
	.k:first-child {
		margin-left: 0;
	}

	/* capabilities */
	.caphead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.caps {
		table-layout: fixed;
		min-width: calc(180px + var(--n) * 130px);
	}
	.caps thead th:first-child {
		width: 190px;
	}
	.caps td {
		vertical-align: top;
	}
	.sub th {
		text-align: left;
		font-family: var(--font-sans);
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.82rem;
		color: var(--muted);
		font-weight: 500;
		padding-top: 14px;
	}
	.st {
		display: inline-block;
		min-width: 54px;
		font-size: 0.76rem;
		font-weight: 600;
		text-align: center;
		padding: 1px 6px;
		border-radius: 6px;
		border: 1px solid var(--line);
	}
	.st-yes {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 45%, transparent);
		background: color-mix(in srgb, var(--ok) 9%, transparent);
	}
	.st-partial {
		color: var(--ink-2);
		border-style: dashed;
	}
	.st-no {
		color: var(--muted);
	}
	.st-planned {
		color: var(--signal-ink);
		border-style: dashed;
	}
	.mib {
		display: inline-block;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--signal);
		margin-left: 6px;
		vertical-align: 1px;
	}

	/* history */
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0 0 0 18px;
		border-left: 2px solid var(--line);
	}
	.timeline li {
		position: relative;
		display: flex;
		gap: 16px;
		flex-wrap: wrap;
		padding: 6px 0;
	}
	.timeline li::before {
		content: '';
		position: absolute;
		left: -24px;
		top: 13px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--surface);
		border: 2px solid var(--line-strong);
	}
	.timeline li.future::before {
		border-color: var(--signal);
		border-style: dashed;
	}
	.when {
		color: var(--muted);
		min-width: 150px;
		font-size: 0.88rem;
	}

	/* related */
	.rels {
		margin: 0;
		padding-left: 18px;
	}
	.rels li {
		margin: 4px 0;
	}
	.rivals {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
		gap: 12px;
	}
	.rival {
		display: flex;
		flex-direction: column;
		gap: 6px;
		text-decoration: none;
		color: var(--ink);
	}
	.rival:hover {
		border-color: var(--line-strong);
	}
	.rn {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}
	.correct {
		margin-top: 40px;
	}

	@media (max-width: 640px) {
		.facts {
			grid-template-columns: 1fr;
			gap: 2px;
		}
		.facts dd {
			margin-bottom: 8px;
		}
		.forest li {
			grid-template-columns: minmax(0, 110px) 1fr 40px;
		}
		.fr {
			display: none;
		}
		.axis {
			padding-left: calc(110px + 12px);
			padding-right: calc(40px + 12px);
		}
		.h2h li {
			grid-template-columns: minmax(0, 1fr) 70px 52px;
		}
	}
	dd.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
