<script lang="ts">
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import { CHECKS, rateText } from '#lib/checks.ts';
	import { formatLine } from '#lib/audioFormat.ts';
	import FamilyChip from '#lib/components/FamilyChip.svelte';
	import ModelDownloads from '#lib/components/ModelDownloads.svelte';
	import LicenceTerms from '#lib/components/LicenceTerms.svelte';
	// A model's profile: what it is and how to get it (facts), what it can do
	// (capabilities, with where each claim comes from), what it is (specs, and
	// what MIB measured in the audio it received), how it did (ratings and
	// head-to-head), how MIB runs it (variants), what judges say about using it
	// (counts, kept apart from the results), its history, its neighbours and its
	// resources. Unknown stays unknown: nothing left out is shown as missing.
	import Seo, { GITHUB_URL } from '#lib/components/Seo.svelte';
	import { page } from '$app/state';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { ToggleGroup } from '@ark-ui/svelte/toggle-group';
	import { Toggle } from '@ark-ui/svelte/toggle';
	import {
		ACCESS_LABEL,
		ApiError,
		FIXED_LENGTH,
		STATUS_LABEL,
		SUPPORT_LABEL,
		api,
		durationText,
		featureState,
		seriesHref,
		mibEvidence,
		specClaim,
		specText,
		variantAnchor,
		type Access,
		type CatalogEntry,
		type CatalogStatus,
		type Community,
		type InterestStatus,
		type Support,
		type System
	} from '#lib/api.ts';

	let { data } = $props();
	const m = $derived(data.model);
	const meta = $derived(m.meta as Record<string, any>);
	const prof = $derived(data.profile);
	const many = $derived(m.variants.length > 1);
	const label = (s: System) => s.variant ?? 'Default';
	const byId = $derived(Object.fromEntries(m.variants.map((s) => [s.id, s])));
	const sm = (s: System) => s.meta as Record<string, any>;
	const fixedLength = $derived(m.variants.length > 0 && m.variants.every((s) => sm(s).duration === 'requested'));
	const rating = (v: number | null | undefined) => (v != null ? Math.round(v) : '–');
	const KIND: Record<string, string> = { model: 'Model', app: 'App', plugin: 'Plugin', library: 'Library' };
	/** What it does: the families it covers, linked to the catalog. */
	const familyCodes = $derived((meta.capabilities ?? []) as string[]);
	const does = $derived(familyCodes.map((c) => data.allFamilies.find((f) => f.code === c)).filter((f) => !!f));
	const status = $derived<CatalogStatus>((meta.status as CatalogStatus | undefined) ?? (m.weights === 'announced' ? 'announced' : 'available'));
	const access = $derived((meta.access ?? []) as Access[]);
	const yamlPath = $derived(`benchmark/models/${m.id}.yaml`);

	// ── Capabilities ─────────────────────────────────────────────
	/** The registry's features that apply to what it does (all, if it declares no family). */
	const relevant = (fams: string[]) => !familyCodes.length || fams.some((f) => familyCodes.includes(f));
	const verifiedBy = $derived(mibEvidence(prof));
	type Row = { id: string; label: string; definition: string; status: Support; evidence: string; note?: string; source?: string; tip: string };
	const capGroups = $derived.by(() => {
		const features = (meta.features ?? {}) as Record<string, any>;
		return data.registry.groups
			.map((g) => {
				const rows: Row[] = [];
				const unknown: { id: string; label: string; definition: string }[] = [];
				for (const f of data.registry.features) {
					if (f.group !== g.id || !(relevant(f.families) || features[f.id] != null)) continue;
					const st = featureState(features, verifiedBy, f.id);
					if (!st) {
						unknown.push(f);
						continue;
					}
					const tip = [f.definition, st.note, st.mib ? `Verified by MIB: ${st.mib.join(', ')}.` : ''].filter(Boolean).join(' ');
					rows.push({ ...f, ...st, tip });
				}
				return { ...g, rows, unknown };
			})
			.filter((g) => g.rows.length || g.unknown.length);
	});
	const capCounts = $derived.by(() => {
		let known = 0,
			total = 0,
			mib = 0;
		for (const g of capGroups) {
			known += g.rows.length;
			total += g.rows.length + g.unknown.length;
			mib += g.rows.filter((r) => r.evidence === 'mib').length;
		}
		return { known, total, mib };
	});
	const EVIDENCE: Record<string, string> = { mib: 'Verified by MIB', maker: 'Maker', community: 'Community' };

	// ── Specs ────────────────────────────────────────────────────
	const specRows = $derived.by(() => {
		const specs = (meta.specs ?? {}) as Record<string, any>;
		return data.registry.specs
			.filter((c) => specs[c.id] != null)
			.map((c) => {
				const s = specClaim(specs[c.id])!;
				return { ...c, text: specText(c, s.value), note: s.note, source: s.source, long: c.type === 'text' && String(s.value).length > 60 };
			});
	});
	const hz = (r: number) => `${+(r / 1000).toFixed(1)} kHz`;
	const channels = (c: number[]) => c.map((n) => (n === 1 ? 'mono' : n === 2 ? 'stereo' : `${n} channels`)).join(', ');

	// ── Benchmarks ───────────────────────────────────────────────
	const rated = $derived(data.families.some((p) => p.row.rating != null));
	const evaluation = $derived(
		m.variants.length === 0
			? { key: 'none', text: 'Not benchmarked yet' }
			: rated
				? { key: 'rated', text: `Rated in ${new Set(data.families.map((p) => p.code)).size} benchmark${new Set(data.families.map((p) => p.code)).size === 1 ? '' : 's'}` }
				: { key: 'progress', text: 'Being benchmarked: no ratings yet' }
	);
	const h2h = $derived(prof.headToHead.filter((o) => o.wins + o.losses + o.ties > 0));
	const h2hTotal = $derived(h2h.reduce((a, o) => ({ w: a.w + o.wins, l: a.l + o.losses, t: a.t + o.ties }), { w: 0, l: 0, t: 0 }));
	const pct = (n: number, o: { wins: number; losses: number; ties: number }) => (100 * n) / (o.wins + o.losses + o.ties);

	// ── Community ────────────────────────────────────────────────
	let community = $state<Community | null>(null);
	const comm = $derived(community ?? prof.community);
	const person = $derived(page.data.me?.kind === 'person');
	let saving = $state(false);
	let commError = $state('');
	async function setInterest(next: { status?: InterestStatus | null; request?: boolean }) {
		const cur = comm.mine ?? { status: null, request: false };
		saving = true;
		commError = '';
		try {
			community = await api<Community>(`/models/${m.id}/interest`, {
				method: 'PUT',
				json: { status: next.status !== undefined ? next.status : cur.status, request: next.request ?? cur.request }
			});
		} catch (e) {
			commError = e instanceof ApiError ? e.message : 'Could not save.';
		} finally {
			saving = false;
		}
	}
	const INTEREST: { id: InterestStatus; label: string; count: (c: Community) => number }[] = [
		{ id: 'using', label: 'I use it', count: (c) => c.using },
		{ id: 'tried', label: 'I’ve tried it', count: (c) => c.tried },
		{ id: 'want', label: 'I want to try it', count: (c) => c.want }
	];

	// ── History ──────────────────────────────────────────────────
	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** "2026-09-04" → "4 September 2026", "2026-09" → "September 2026", "2026-Q4" → "Q4 2026". */
	function when(d: string): string {
		const [y, p, day] = d.split('-');
		if (!p) return y;
		if (!/^\d+$/.test(p)) return `${p} ${y}`;
		return `${day ? +day + ' ' : ''}${MONTHS[+p - 1]} ${y}`;
	}
	const history = $derived.by(() => {
		const out: { date: string; title: string; url?: string; future?: boolean }[] = [];
		if (meta.released) out.push({ date: meta.released, title: 'Released' });
		if (meta.expected && status === 'announced') out.push({ date: meta.expected, title: 'Expected release', future: true });
		for (const e of (meta.events ?? []) as { date: string; title: string; url?: string }[]) out.push(e);
		return out.sort((a, b) => b.date.localeCompare(a.date));
	});

	// ── Related ──────────────────────────────────────────────────
	const REL: Record<string, string> = {
		succeeds: 'Succeeds',
		'succeeded-by': 'Succeeded by',
		'based-on': 'Based on',
		'basis-for': 'Basis for',
		uses: 'Uses',
		'used-by': 'Used by',
		'alternative-to': 'Alternative to'
	};
	/** The best-rated other entries on its main benchmark. */
	const alternatives = $derived.by(() => {
		const code = familyCodes[0];
		if (!code) return [];
		const skip = new Set([m.id, ...data.siblings.map((e) => e.id), ...prof.relations.map((r) => r.id)]);
		return data.catalog
			.filter((e: CatalogEntry) => !skip.has(e.id) && e.ratings[code])
			.sort((a: CatalogEntry, b: CatalogEntry) => b.ratings[code].rating - a.ratings[code].rating)
			.slice(0, 4);
	});
	const altFamily = $derived(data.allFamilies.find((f) => f.code === familyCodes[0]));

	// ── Resources ────────────────────────────────────────────────
	const LINK_TYPE: Record<string, string> = {
		docs: 'Documentation',
		paper: 'Paper',
		repo: 'Code',
		weights: 'Weights',
		'model-card': 'Model card',
		demo: 'Demo',
		terms: 'Terms',
		pricing: 'Pricing',
		community: 'Community',
		other: 'Link'
	};
	// The website first, then the declared links, each address once: a declared
	// link that repeats the website keeps its own, more telling label.
	const links = $derived.by(() => {
		const declared = (meta.links ?? []) as { url: string; label?: string; type?: string }[];
		const all = [...(meta.url && !declared.some((l) => l.url === meta.url) ? [{ url: meta.url as string, label: 'Website', type: '' }] : []), ...declared];
		return all
			.filter((l, i) => all.findIndex((o) => o.url === l.url) === i)
			.map((l) => ({ ...l, host: (() => { try { return new URL(l.url).hostname.replace(/^www\./, ''); } catch { return l.url; } })() }));
	});

	const sections = $derived(
		[
			['capabilities', 'Capabilities', capGroups.length > 0],
			['specs', 'Specifications', specRows.length > 0 || prof.observed.length > 0],
			['benchmarks', 'Benchmarks', true],
			['variants', many ? 'Variants' : 'How MIB runs it', m.variants.length > 0],
			['weights', 'Weights', (meta.downloads ?? []).length > 0],
			['licence', 'Licence', !!meta.terms],
			['community', 'Community', true],
			['history', 'History', history.length > 0],
			['related', 'Related', prof.relations.length + data.siblings.length + alternatives.length > 0],
			['resources', 'Resources', links.length > 0]
		].filter((s) => s[2]) as [string, string, boolean][]
	);

	const ld = $derived([
		{
			'@context': 'https://schema.org',
			'@type': 'SoftwareApplication',
			name: m.name,
			applicationCategory: 'MultimediaApplication',
			...(meta.description ? { description: meta.description } : {}),
			url: page.url.origin + page.url.pathname,
			...(meta.url ? { sameAs: meta.url } : {}),
			...(meta.released ? { datePublished: meta.released } : {}),
			...(meta.licence ? { license: meta.licence } : {}),
			...((meta.logo ?? data.vendor.meta.logo) ? { image: `${page.url.origin}/logos/${meta.logo ?? data.vendor.meta.logo}` } : {}),
			...(meta.updated ? { dateModified: String(meta.updated).slice(0, 10) } : {}),
			...(capGroups.length
				? { featureList: capGroups.flatMap((g) => g.rows.filter((r) => r.status === 'yes').map((r) => r.label)).join(', ') }
				: {}),
			author: { '@type': 'Organization', name: data.vendor.name, url: page.url.origin + `/vendors/${data.vendor.id}` }
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Models', item: page.url.origin + '/models' },
				{ '@type': 'ListItem', position: 2, name: data.vendor.name, item: page.url.origin + `/vendors/${data.vendor.id}` },
				{ '@type': 'ListItem', position: 3, name: m.name, item: page.url.origin + page.url.pathname }
			]
		}
	]);
</script>

<Seo
	title="{m.name} by {data.vendor.name}"
	description={meta.description ??
		`${m.name}, a music AI ${(KIND[meta.kind ?? 'model'] ?? 'model').toLowerCase()} by ${data.vendor.name}: what it can do, its versions and its blind benchmark ratings.`}
	image="/og/models/{m.id}.png"
	imageAlt="{m.name} by {data.vendor.name} on the Music Intelligence Benchmark"
	jsonld={ld}
/>

<div class="wrap page">
	<p class="eyebrow">{KIND[meta.kind ?? 'model'] ?? 'Model'} · <a href="/vendors/{data.vendor.id}">{data.vendor.name}</a></p>
	<div class="titled">
		<MakerLogo logo={meta.logo ?? data.vendor.meta.logo} name={data.vendor.name} size={52} />
		<h1>{m.name}</h1>
	</div>
	<div class="badges">
		<WeightsBadge weights={m.weights} full planned={status === 'announced'} />
		{#if status !== 'available'}<span class="badge st-{status}">{STATUS_LABEL[status] ?? status}</span>{/if}
		{#if fixedLength}<Tip text={FIXED_LENGTH}><span class="badge">Fixed length</span></Tip>{/if}
		<span class="badge ev-{evaluation.key}">{evaluation.text}</span>
	</div>
	{#if meta.description}<p class="lede">{meta.description}</p>{/if}

	<div class="actions">
		<a class="btn btn-sm" href="/compare?m={m.id}">Compare with others</a>
		{#if m.variants.length}<a class="btn btn-sm btn-ghost" href="#benchmarks">Ratings</a>{/if}
		<a class="btn btn-sm btn-ghost" href="#community">{comm.mine?.status ? 'Your status: ' + INTEREST.find((i) => i.id === comm.mine?.status)?.label : 'Used it?'}</a>
	</div>

	<dl class="facts card">
		<dt>Maker</dt><dd><a href="/vendors/{data.vendor.id}">{data.vendor.name}</a></dd>
		{#if does.length}
			<dt>What it does</dt>
			<dd class="chips">{#each does as f (f!.code)}<FamilyChip family={f!} />{/each}</dd>
		{/if}
		{#if meta.series}
			<dt>Model family</dt>
			<dd>
				<a href={seriesHref(meta.series)}>{meta.series}</a>{#if data.siblings.length}<span class="muted"
						>{' · also '}{#each data.siblings as e, i (e.id)}{i ? ', ' : ''}<a href="/models/{e.id}">{e.name}</a>{/each}</span
					>{/if}
			</dd>
		{/if}
		<dt>Status</dt>
		<dd>
			{STATUS_LABEL[status] ?? status}{#if meta.released && status !== 'announced'}<span class="muted"> · released {when(meta.released)}</span>{/if}{#if meta.expected && status === 'announced'}<span class="muted"> · expected {when(meta.expected)}</span>{/if}
		</dd>
		{#if access.length}
			<dt>Ways to use it</dt>
			<dd class="chips">{#each access as a (a)}<span class="pill">{ACCESS_LABEL[a] ?? a}</span>{/each}</dd>
		{/if}
		{#if meta.licence}<dt>Licence</dt><dd>{meta.licence}{#if meta.terms}<span class="muted"> · </span><a href="#licence">what it allows</a>{/if}</dd>{/if}
		{#if meta.rights}
			<dt>Commercial use</dt>
			<dd>
				{({ yes: 'Allowed', 'paid-plans': 'On paid plans', no: 'Not allowed', unknown: 'Unclear' } as Record<string, string>)[meta.rights.commercial] ?? '–'}
				{#if meta.rights.note}<span class="muted"> · {meta.rights.note}</span>{/if}
				{#if meta.rights.source}<a class="src" href={meta.rights.source} rel="external noopener">source</a>{/if}
			</dd>
		{/if}
		{#if meta.pricing}
			<dt>Pricing</dt>
			<dd>
				{meta.pricing.summary ?? (meta.pricing.free ? 'Free' : 'Paid')}
				<span class="muted"> · as of {when(meta.pricing.as_of)}</span>
				{#if meta.pricing.source}<a class="src" href={meta.pricing.source} rel="external noopener">source</a>{/if}
			</dd>
		{/if}
		{#if meta.url}<dt>Website</dt><dd><a href={meta.url} rel="external noopener">{meta.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></dd>{/if}
	</dl>

	{#if sections.length > 2}
		<nav class="toc" aria-label="On this page">
			{#each sections as [id, title] (id)}<a href="#{id}">{title}</a>{/each}
		</nav>
	{/if}

	<!-- ── Capabilities ── -->
	{#if capGroups.length}
		<section id="capabilities">
			<h2>Capabilities</h2>
			<p class="muted intro">
				{capCounts.known} of {capCounts.total} known{#if capCounts.mib}{' · '}<span class="mib-dot" aria-hidden="true"></span>{capCounts.mib} verified in MIB’s
					experiments{/if}. Claims come from the maker unless marked; anything not listed is unknown, not missing.
			</p>
			<div class="capgrid">
				{#each capGroups as g (g.id)}
					<div class="capgroup">
						<h3>{g.label}</h3>
						<ul class="caps">
							{#each g.rows as r (r.id)}
								<li>
									<span class="st st-{r.status}">{SUPPORT_LABEL[r.status]}</span>
									<span class="cl"><Tip text={r.tip}>{r.label}</Tip>{#if r.note}<span class="cnote">{r.note}</span>{/if}</span>
									{#if r.evidence !== 'maker'}<span class="ev ev-{r.evidence}">{EVIDENCE[r.evidence] ?? r.evidence}</span>{/if}
								</li>
							{/each}
						</ul>
						{#if g.unknown.length}
							<p class="unknown"><span>Unknown:</span> {#each g.unknown as u, i (u.id)}{i ? ', ' : ''}<Tip text={u.definition}>{u.label.toLowerCase()}</Tip>{/each}</p>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<!-- ── Specifications ── -->
	{#if specRows.length || prof.observed.length}
		<section id="specs">
			<h2>Specifications</h2>
			{#if specRows.length}
				<dl class="facts specs">
					{#each specRows as s (s.id)}
						<dt><Tip text={s.definition}>{s.label}</Tip></dt>
						<dd class:long={s.long}>
							{s.text}{#if s.note}<span class="muted"> · {s.note}</span>{/if}
							{#if s.source}<a class="src" href={s.source} rel="external noopener">source</a>{/if}
						</dd>
					{/each}
				</dl>
			{/if}
			{#if prof.observed.length}
				<h3>Measured by MIB</h3>
				<p class="muted intro">From the audio each variant delivered for MIB’s experiments, before loudness matching.</p>
				<div class="table-wrap">
					<table class="measured">
						<thead>
							<tr>
								{#if many}<th>Variant</th>{/if}
								<th class="num">Outputs</th><th>Format</th><th>Sample rate</th><th>Channels</th><th>Length</th><th class="num">Loudness</th>
							</tr>
						</thead>
						<tbody>
							{#each prof.observed as o (o.system)}
								<tr>
									{#if many}<td><a href="#{variantAnchor(o.system)}">{byId[o.system] ? label(byId[o.system]) : o.system}</a></td>{/if}
									<td class="num mono">{o.outputs}</td>
									<td>{formatLine(o.outputs, o.lossless, o.lossy, `Lossless (${o.lossless})`)}</td>
									<td class="mono">{o.sampleRates.map(hz).join(', ')}</td>
									<td>{channels(o.channels)}</td>
									<td>
										<span class="mono">{durationText(o.minS)}–{durationText(o.maxS)}</span>
										<span class="muted small">median {durationText(o.medianS)}{o.requested ? ', requested' : ''}</span>
									</td>
									<td class="num mono">{o.lufs != null ? `${o.lufs.toFixed(1)} LUFS` : '–'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{@const checked = prof.observed.filter((o) => o.checked > 0)}
				{#if checked.length}
					<h3 id="technical-checks">Technical checks <span class="badge">Experimental</span></h3>
					<p class="muted intro">
						Share of takes each check flagged, with a 95% interval. A flag means “listen to this”, not “wrong”: some music clips or cuts off on
						purpose. Flags never change a rating.
						<a href="{PUBLIC_SPEC_URL}/music-generation#technical-checks">How the checks work</a>
					</p>
					<div class="table-wrap">
						<table class="measured checks">
							<thead>
								<tr>
									<th>Check</th>
									{#each checked as o (o.system)}<th class="num"
											>{#if many}{byId[o.system] ? label(byId[o.system]) : o.system}<br />{/if}<span class="muted small">{o.checked} takes</span></th
										>{/each}
								</tr>
							</thead>
							<tbody>
								{#each CHECKS as c (c.id)}
									<tr>
										<th scope="row"><Tip text={c.what}>{c.label}</Tip></th>
										{#each checked as o (o.system)}
											<td class="num mono" class:flagged={(o.flags[c.id] ?? 0) > 0}>{rateText(o.flags[c.id] ?? 0, o.checked)}</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			{/if}
		</section>
	{/if}

	<!-- ── Benchmarks ── -->
	<section id="benchmarks">
		<h2>Benchmarks</h2>
		{#if m.variants.length === 0}
			<div class="card empty">
				<p>MIB has not benchmarked {m.name} yet.</p>
				<p class="muted small">
					{#if comm.requests}{comm.requests} judge{comm.requests === 1 ? ' has' : 's have'} asked for it. {/if}<a href="#community">Ask for it</a> — requests help decide what MIB runs next.
				</p>
			</div>
		{:else if data.families.length === 0 && data.placements.length === 0}
			<p class="muted">In MIB’s experiments, but no ratings yet: they appear after its first counted battles.</p>
		{:else}
			{#if data.families.length}
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Benchmark</th>{#if many}<th>Variant</th>{/if}<th class="num">Rank</th><th class="num">Rating</th><th class="num c-ci">95% interval</th><th class="num">Battles</th>
							</tr>
						</thead>
						<tbody>
							{#each data.families as p (p.code + p.system)}
								<tr>
									<td><a href="/benchmarks/{p.slug}#leaderboard"><span class="mono">{p.code}</span> {p.title}</a></td>
									{#if many}<td><a href="#{variantAnchor(p.system)}">{label(byId[p.system])}</a></td>{/if}
									<td class="num mono">{p.row.rank ?? '–'}</td>
									<td class="num mono strong">{rating(p.row.rating)}</td>
									<td class="num mono muted c-ci">{p.row.ci_low != null ? `${rating(p.row.ci_low)}–${rating(p.row.ci_high)}` : '–'}</td>
									<td class="num mono">{p.row.battles}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			{#if data.placements.length}
				<h3>By task</h3>
				<div class="table-wrap">
					<table>
						<thead>
							<tr><th>Task</th>{#if many}<th>Variant</th>{/if}<th class="num">Rank</th><th class="num">Rating</th><th class="num c-ci">95% interval</th><th class="num">Battles</th></tr>
						</thead>
						<tbody>
							{#each data.placements as p (p.experiment + p.system)}
								<tr>
									<td><a href="/benchmarks/{p.familySlug}#{p.experiment}">{p.task}</a></td>
									{#if many}<td><a href="#{variantAnchor(p.system)}">{label(byId[p.system])}</a></td>{/if}
									<td class="num mono">{p.row.rank ?? '–'}</td>
									<td class="num mono">{rating(p.row.rating)}</td>
									<td class="num mono muted c-ci">{p.row.ci_low != null ? `${rating(p.row.ci_low)}–${rating(p.row.ci_high)}` : '–'}</td>
									<td class="num mono">{p.row.battles}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{/if}

		{#if h2h.length}
			<h3>Head to head</h3>
			<p class="muted intro">
				Its counted blind battles against each model: <span class="mono">{h2hTotal.w}</span> won, <span class="mono">{h2hTotal.l}</span> lost,
				<span class="mono">{h2hTotal.t}</span> tied. Few battles say little; the ratings above weigh them all together.
			</p>
			<ul class="h2h">
				{#each h2h as o (o.id)}
					<li>
						<a class="opp" href={o.model ? `/models/${o.id}` : `/systems/${o.id}`}>
							<MakerLogo logo={o.logo} name={o.name} size={22} />
							<span>{o.name}</span>
						</a>
						<span
							class="bar"
							role="img"
							aria-label="{o.wins} won, {o.ties} tied, {o.losses} lost"
							title="{o.wins} won, {o.ties} tied, {o.losses} lost"
						>
							<span class="w" style:width="{pct(o.wins, o)}%"></span><span class="t" style:width="{pct(o.ties, o)}%"></span><span
								class="l"
								style:width="{pct(o.losses, o)}%"
							></span>
						</span>
						<span class="wlt mono">{o.wins}–{o.losses}{o.ties ? `–${o.ties}` : ''}</span>
						{#if o.model}<a class="vs" href="/compare?m={m.id},{o.id}" title="Compare {m.name} with {o.name}">Compare</a>{/if}
					</li>
				{/each}
			</ul>
			<p class="legend muted small"><span class="k w"></span> won <span class="k t"></span> tied <span class="k l"></span> lost</p>
		{/if}
	</section>

	<!-- ── Variants ── -->
	{#if m.variants.length}
		<section id="variants">
			<h2>{many ? `Variants (${m.variants.length})` : 'How MIB runs it'}</h2>
			{#if many}<p class="muted intro">Each variant is rated on its own: a different precision or setup can change the music.</p>{/if}
			<div class="variants">
				{#each m.variants as s (s.id)}
					<section class="variant card" id={variantAnchor(s.id)}>
						<div class="vhead">
							{#if many}<h3>{label(s)}</h3>{/if}
							<div class="badges">
								{#if s.weights !== m.weights}<WeightsBadge weights={s.weights} />{/if}
								{#if sm(s).verified === false}<span class="badge">Not yet verified</span>{/if}
								{#if sm(s).duration === 'requested' && !fixedLength}<Tip text={FIXED_LENGTH}><span class="badge">Fixed length</span></Tip>{/if}
							</div>
						</div>
						{#if sm(s).description}<p class="how">{sm(s).description}</p>{/if}
						<dl class="facts small">
							{#if sm(s).access}<dt>Access</dt><dd>{sm(s).access}</dd>{/if}
							{#if sm(s).url && sm(s).url !== meta.url}<dt>Link</dt><dd><a href={sm(s).url} rel="external noopener">{sm(s).url}</a></dd>{/if}
							<dt>Song length</dt>
							<dd>{sm(s).duration === 'requested' ? 'Told each task’s requested length and trimmed to it' : 'Chooses its own length and ending'}</dd>
							{#if sm(s).licence && sm(s).licence !== meta.licence}<dt>Licence</dt><dd>{sm(s).licence}</dd>{/if}
							<dt>Registry id</dt><dd class="mono">{s.id}</dd>
						</dl>
					</section>
				{/each}
			</div>
		</section>
	{/if}

	<!-- ── Weights ── -->
	{#if meta.downloads?.length}
		<section id="weights">
			<h2>Weights</h2>
			<ModelDownloads downloads={meta.downloads} more={meta.more_downloads ?? []} variants={m.variants} licence={meta.licence} />
		</section>
	{/if}

	<!-- ── Licence ── -->
	{#if meta.terms}
		<section id="licence">
			<h2>Licence</h2>
			<LicenceTerms terms={meta.terms} />
		</section>
	{/if}

	<!-- ── Community ── -->
	<section id="community">
		<h2>Community</h2>
		<p class="muted intro">What judges say about using it. These are counts of people, never part of a rating.</p>
		<div class="card comm">
			<div class="counts">
				{#each INTEREST as i (i.id)}
					<div><span class="n mono">{i.count(comm)}</span><span class="muted">{i.id === 'using' ? 'use it' : i.id === 'tried' ? 'tried it' : 'want to try it'}</span></div>
				{/each}
				<div><span class="n mono">{comm.requests}</span><span class="muted">asked for {m.variants.length ? 'more benchmarks' : 'a benchmark'}</span></div>
			</div>
			{#if person}
				<div class="mine">
					<ToggleGroup.Root
						value={comm.mine?.status ? [comm.mine.status] : []}
						deselectable
						disabled={saving}
						aria-label="Your experience with {m.name}"
						onValueChange={(d) => setInterest({ status: (d.value[0] as InterestStatus | undefined) ?? null })}
					>
						{#each INTEREST as i (i.id)}<ToggleGroup.Item value={i.id}>{i.label}</ToggleGroup.Item>{/each}
					</ToggleGroup.Root>
					<Toggle.Root class="req" pressed={!!comm.mine?.request} disabled={saving} onPressedChange={(p) => setInterest({ request: p })}
						>{comm.mine?.request ? '✓ Benchmark requested' : m.variants.length ? 'Ask for more benchmarks' : 'Ask MIB to benchmark it'}</Toggle.Root
					>
				</div>
				{#if commError}<p class="error small">{commError}</p>{/if}
			{:else if page.data.me}
				<p class="muted small">Only registered judges can add to these counts.</p>
			{:else}
				<p class="muted small"><a href="/signin?next={encodeURIComponent(page.url.pathname)}">Sign in</a> to say you use it or to ask MIB to benchmark it.</p>
			{/if}
		</div>
		<p class="muted small correct">
			Something wrong or missing here? Every fact on this page comes from <a href="{GITHUB_URL}/blob/main/{yamlPath}" rel="external noopener" class="mono">{yamlPath}</a>:
			<a href="{GITHUB_URL}/edit/main/{yamlPath}" rel="external noopener">edit it on GitHub</a> or
			<a href="{GITHUB_URL}/issues/new?title={encodeURIComponent(`Correction: ${m.name}`)}&body={encodeURIComponent(`Model: ${m.id}\nPage: ${page.url.origin}${page.url.pathname}\n\nWhat is wrong or missing:\n\nSource:\n`)}" rel="external noopener">suggest a correction</a>.
		</p>
	</section>

	<!-- ── History ── -->
	{#if history.length}
		<section id="history">
			<h2>History</h2>
			<ol class="timeline">
				{#each history as e (e.date + e.title)}
					<li class:future={e.future}>
						<span class="when mono">{when(e.date)}</span>
						<span>{#if e.url}<a href={e.url} rel="external noopener">{e.title}</a>{:else}{e.title}{/if}</span>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	<!-- ── Related ── -->
	{#if prof.relations.length || data.siblings.length || alternatives.length}
		<section id="related">
			<h2>Related</h2>
			<div class="related">
				{#each prof.relations as r (r.type + r.id)}
					<a class="rel card" href="/models/{r.id}">
						<span class="rk">{REL[r.type] ?? r.type}</span>
						<span class="rn"><MakerLogo logo={r.logo} name={r.vendorName} size={24} /> {r.name}</span>
						{#if r.note}<span class="muted small">{r.note}</span>{/if}
					</a>
				{/each}
				{#each data.siblings as e (e.id)}
					<a class="rel card" href="/models/{e.id}">
						<span class="rk">Same family · {meta.series}</span>
						<span class="rn"><MakerLogo logo={e.logo} name={e.vendorName} size={24} /> {e.name}</span>
						<span class="muted small">{STATUS_LABEL[e.status]}{e.meta.released ? ` · ${when(e.meta.released)}` : ''}</span>
					</a>
				{/each}
				{#each alternatives as e (e.id)}
					<a class="rel card" href="/models/{e.id}">
						<span class="rk">Rated in {altFamily?.title ?? familyCodes[0]}</span>
						<span class="rn"><MakerLogo logo={e.logo} name={e.vendorName} size={24} /> {e.name}</span>
						<span class="muted small mono">{Math.round(e.ratings[familyCodes[0]].rating)}{e.ratings[familyCodes[0]].rank ? ` · #${e.ratings[familyCodes[0]].rank}` : ''}</span>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	<!-- ── Resources ── -->
	{#if links.length}
		<section id="resources">
			<h2>Resources</h2>
			<ul class="links">
				{#each links as l (l.url)}
					<li>
						<a href={l.url} rel="external noopener">{l.label ?? LINK_TYPE[l.type ?? 'other']}</a>
						<span class="muted small">{l.type && l.label ? `${LINK_TYPE[l.type] ?? l.type} · ` : ''}{l.host}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.checks tbody th {
		font: inherit;
		font-weight: 400;
		text-transform: none;
		letter-spacing: normal;
		color: var(--ink);
		text-align: left;
	}
	.checks td.flagged {
		color: var(--ink);
		font-weight: 600;
	}
	.checks td:not(.flagged) {
		color: var(--muted);
	}
	h3 .badge {
		vertical-align: 2px;
		margin-left: 6px;
	}
	.page {
		padding-top: 40px;
		max-width: 880px;
	}
	.titled {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.titled h1 {
		margin: 0;
	}
	.eyebrow a {
		color: inherit;
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 14px 0;
	}
	.badge.ev-rated {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.badge.ev-progress {
		color: var(--signal-ink);
	}
	.badge.st-preview,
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
		grid-template-columns: 150px 1fr;
		gap: 9px 16px;
		margin: 18px 0;
	}
	.facts.small {
		margin: 12px 0 0;
		font-size: 0.92rem;
	}
	.facts.specs {
		margin: 8px 0 0;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	dd.long {
		color: var(--ink-2);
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
	.src {
		font-size: 0.8rem;
		margin-left: 6px;
		color: var(--muted);
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.88rem;
	}
	.strong {
		font-weight: 600;
	}
	.intro {
		margin-top: -6px;
	}
	section[id] {
		scroll-margin-top: 90px;
	}
	section[id] > h2 {
		margin-top: 44px;
	}
	h3 {
		margin-top: 28px;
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

	/* capabilities */
	.capgrid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 8px 32px;
	}
	.capgroup h3 {
		margin: 18px 0 8px;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		font-family: var(--font-sans);
	}
	.caps {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.caps li {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 6px 0;
		border-bottom: 1px solid var(--line);
	}
	.st {
		flex: none;
		width: 62px;
		font-size: 0.78rem;
		font-weight: 600;
		text-align: center;
		padding: 1px 0;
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
		border-color: color-mix(in srgb, var(--ok) 45%, transparent);
	}
	.st-no {
		color: var(--muted);
	}
	.st-planned {
		color: var(--signal-ink);
		border-style: dashed;
	}
	.cl {
		flex: 1;
		min-width: 0;
	}
	.cnote {
		display: block;
		font-size: 0.82rem;
		color: var(--muted);
	}
	.ev {
		flex: none;
		font-size: 0.74rem;
		color: var(--muted);
	}
	.ev-mib {
		color: var(--signal-ink);
		font-weight: 600;
	}
	.ev-mib::before,
	.mib-dot {
		content: '';
		display: inline-block;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--signal);
		margin-right: 5px;
		vertical-align: 1px;
	}
	.unknown {
		font-size: 0.84rem;
		color: var(--muted);
		margin: 8px 0 0;
	}
	.unknown > span:first-child {
		font-weight: 600;
	}

	/* specs */
	.measured td {
		white-space: nowrap;
	}
	.measured .small {
		display: block;
	}

	/* benchmarks */
	.empty p {
		margin: 0;
	}
	.empty p + p {
		margin-top: 6px;
	}
	.h2h {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
	}
	.h2h li {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(80px, 1fr) 64px auto;
		align-items: center;
		gap: 14px;
		padding: 7px 0;
		border-bottom: 1px solid var(--line);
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
	.vs {
		font-size: 0.82rem;
		color: var(--muted);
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

	/* variants */
	.variants {
		display: grid;
		gap: 14px;
		margin-top: 14px;
	}
	.variant {
		scroll-margin-top: 90px;
	}
	.variant:target {
		border-color: var(--signal);
	}
	.vhead {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
	}
	.vhead h3 {
		margin: 0;
	}
	.vhead .badges {
		margin: 0;
	}
	.how {
		color: var(--ink-2);
		margin: 10px 0 0;
	}

	/* community */
	.comm {
		display: grid;
		gap: 16px;
	}
	.counts {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
	}
	.counts div {
		display: flex;
		flex-direction: column;
		font-size: 0.86rem;
	}
	.counts .n {
		font-size: 1.5rem;
		color: var(--ink);
	}
	.mine {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.mine :global(.req) {
		margin-left: auto;
	}
	.comm p {
		margin: 0;
	}
	.correct {
		margin-top: 14px;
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
	.related {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
		gap: 12px;
	}
	.rel {
		display: flex;
		flex-direction: column;
		gap: 6px;
		text-decoration: none;
		color: var(--ink);
	}
	.rel:hover {
		border-color: var(--line-strong);
	}
	.rk {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	.rn {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}

	/* resources */
	.links {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
		gap: 6px 24px;
	}
	.links li {
		display: flex;
		flex-direction: column;
		padding: 6px 0;
		border-bottom: 1px solid var(--line);
	}

	@media (max-width: 640px) {
		.facts {
			grid-template-columns: 1fr;
			gap: 2px;
		}
		.facts dd {
			margin-bottom: 8px;
		}
		.counts {
			grid-template-columns: repeat(2, 1fr);
		}
		.mine :global(.req) {
			margin-left: 0;
		}
		.c-ci {
			display: none;
		}
		.h2h li {
			grid-template-columns: minmax(0, 1fr) 70px 52px;
		}
		.vs {
			display: none;
		}
	}
	dd.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
