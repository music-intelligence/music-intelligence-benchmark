<script lang="ts">
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import { CHECKS, rateText } from '#lib/checks.ts';
	// Compare up to four catalog entries side by side: their ratings on shared
	// benchmarks, their blind battles against each other, what each can do (with
	// where each claim comes from), their specs as declared and as MIB measured
	// them, and how to get them. The choice lives in the address (?m=a,b), so a
	// comparison can be shared.
	import { formatLine } from '#lib/audioFormat.ts';
	import Seo from '#lib/components/Seo.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { Combobox, createListCollection } from '@ark-ui/svelte/combobox';
	import { Portal } from '@ark-ui/svelte/portal';
	import {
		ACCESS_LABEL,
		STATUS_LABEL,
		SUPPORT_LABEL,
		TERM_LABEL,
		type TermAnswer,
		type ModelTerms,
		durationText,
		featureState,
		mibEvidence,
		specClaim,
		specText,
		type Access,
		type CatalogEntry,
		type CatalogStatus
	} from '#lib/api.ts';

	let { data } = $props();
	const picked = $derived(data.picked);
	const ids = $derived(picked.map((p) => p.model.id));
	const entry = (id: string) => data.catalog.find((e: CatalogEntry) => e.id === id);
	const metaOf = (i: number) => picked[i].model.meta as Record<string, any>;
	const n = $derived(picked.length);

	// What each licence allows, use by use. Closed models have no weights licence, but
	// their terms still say whether outputs may be used commercially (rights).
	const RIGHTS_ANSWER: Record<string, TermAnswer> = { yes: 'yes', 'paid-plans': 'conditions', no: 'no', unknown: 'unclear' };
	const termRows = $derived.by(() => {
		const terms = picked.map((_, i) => metaOf(i).terms as ModelTerms | undefined);
		const first = terms.find(Boolean);
		if (!first && !picked.some((_, i) => metaOf(i).rights?.commercial)) return [];
		const uses = first?.uses ?? [{ id: 'outputs-commercial', label: 'Use what it makes commercially', definition: '' }];
		return uses.map((u) => ({
			id: u.id,
			label: u.label,
			definition: u.definition,
			cells: picked.map((_, i) => {
				const t = terms[i]?.uses.find((x) => x.id === u.id);
				if (t) return { answer: t.answer, note: t.note ?? '' };
				const r = metaOf(i).rights;
				if (u.id === 'outputs-commercial' && r?.commercial) return { answer: RIGHTS_ANSWER[r.commercial] ?? 'unclear', note: r.note ?? (r.commercial === 'paid-plans' ? 'On paid plans.' : '') };
				return null;
			})
		}));
	});

	function go(next: string[]) {
		// Ids are [a-z0-9./-], so the address stays readable: ?m=suno/v6,m-a-p/yue2.
		goto(next.length ? `/compare?m=${next.join(',')}` : '/compare', { replace: true, reset: false });
	}
	const remove = (id: string) => go(ids.filter((x) => x !== id));

	// ── Picker ───────────────────────────────────────────────────
	let query = $state('');
	const options = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const pool = data.catalog.filter((e: CatalogEntry) => !ids.includes(e.id));
		// Without a query: the most relevant first, those sharing a benchmark with the picked ones and rated.
		const fams = new Set(picked.flatMap((p) => ((p.model.meta as any).capabilities ?? []) as string[]));
		const score = (e: CatalogEntry) =>
			(e.capabilities.some((c) => fams.has(c)) ? 2 : 0) + (Object.keys(e.ratings).length ? 1 : 0);
		return (q
			? pool.filter((e: CatalogEntry) => `${e.name} ${e.vendorName} ${e.meta.series ?? ''}`.toLowerCase().includes(q))
			: [...pool].sort((a: CatalogEntry, b: CatalogEntry) => score(b) - score(a))
		).slice(0, 12);
	});
	const collection = $derived(
		createListCollection({ items: options, itemToValue: (e: CatalogEntry) => e.id, itemToString: (e: CatalogEntry) => e.name })
	);
	function add(id: string) {
		query = '';
		go([...ids, id]);
	}
	/** Quick starts: the top-rated pairs. */
	const suggestions = $derived.by(() => {
		const out: { label: string; ids: string[] }[] = [];
		for (const f of data.allFamilies) {
			const rated = data.catalog
				.filter((e: CatalogEntry) => e.ratings[f.code])
				.sort((a: CatalogEntry, b: CatalogEntry) => b.ratings[f.code].rating - a.ratings[f.code].rating);
			if (rated.length >= 2) out.push({ label: `Top 3 in ${f.title}`, ids: rated.slice(0, 3).map((e: CatalogEntry) => e.id) });
			const open = rated.filter((e: CatalogEntry) => e.weights === 'open');
			const closed = rated.filter((e: CatalogEntry) => e.weights !== 'open');
			if (open.length && closed.length) out.push({ label: `Best open vs best closed in ${f.title}`, ids: [open[0].id, closed[0].id] });
		}
		return out.slice(0, 4);
	});
	const names = (xs: string[]) => xs.map((id) => entry(id)?.name ?? id).join(' vs ');

	// ── Ratings ──────────────────────────────────────────────────
	/** Benchmarks any of them is rated on, best variant each. */
	const ratingRows = $derived.by(() => {
		const codes = new Map<string, { code: string; title: string; slug: string }>();
		for (const p of picked) for (const f of p.families) codes.set(f.code, { code: f.code, title: f.title, slug: f.slug });
		return [...codes.values()].map((f) => {
			const cells = picked.map((p) => {
				const rows = p.families.filter((x) => x.code === f.code && x.row.rating != null);
				return rows.sort((a, b) => b.row.rating! - a.row.rating!)[0]?.row ?? null;
			});
			const best = Math.max(...cells.map((c) => c?.rating ?? -Infinity));
			return { ...f, cells, best };
		});
	});
	const r0 = (v: number | null | undefined) => (v == null ? '–' : Math.round(v));
	/** Whether two intervals overlap: then the order between them is not settled. */
	const overlap = (rows: (typeof ratingRows)[number]) => {
		const c = rows.cells.filter((x) => x && x.ci_low != null);
		if (c.length < 2) return false;
		const top = c.reduce((a, b) => (b!.rating! > a!.rating! ? b : a))!;
		return c.some((x) => x !== top && x!.ci_high! >= top.ci_low!);
	};

	// ── Head to head ─────────────────────────────────────────────
	const h2h = (i: number, j: number) => picked[i].profile.headToHead.find((o) => o.id === ids[j]) ?? null;
	const anyH2h = $derived(picked.some((_, i) => picked.some((_, j) => i !== j && h2h(i, j))));

	// ── Capabilities ─────────────────────────────────────────────
	let onlyDiff = $state(false);
	let showUnknown = $state(false);
	const mib = $derived(picked.map((p) => mibEvidence(p.profile)));
	const famUnion = $derived(new Set(picked.flatMap((p) => ((p.model.meta as any).capabilities ?? []) as string[])));
	const capGroups = $derived.by(() =>
		data.registry.groups
			.map((g) => {
				const rows = data.registry.features
					.filter((f) => f.group === g.id && (famUnion.size === 0 || f.families.some((c) => famUnion.has(c))))
					.map((f) => ({ ...f, cells: picked.map((p, i) => featureState((p.model.meta as any).features, mib[i], f.id)) }))
					.filter((r) => {
						const known = r.cells.filter((c) => c);
						if (!showUnknown && known.length === 0) return false;
						if (onlyDiff) return new Set(r.cells.map((c) => c?.status ?? '?')).size > 1;
						return true;
					});
				return { ...g, rows };
			})
			.filter((g) => g.rows.length)
	);
	const hiddenUnknown = $derived(
		data.registry.features.filter(
			(f) => (famUnion.size === 0 || f.families.some((c) => famUnion.has(c))) && picked.every((p, i) => !featureState((p.model.meta as any).features, mib[i], f.id))
		).length
	);

	// ── Specs ────────────────────────────────────────────────────
	const specRows = $derived(
		data.registry.specs
			.map((c) => ({
				...c,
				cells: picked.map((p) => {
					const s = specClaim(((p.model.meta as any).specs ?? {})[c.id]);
					return s ? specText(c, s.value) : null;
				})
			}))
			.filter((r) => r.cells.some((x) => x))
	);
	const hz = (r: number) => `${+(r / 1000).toFixed(1)} kHz`;
	/** What MIB measured, across all of a model's variants. */
	const measured = $derived(
		picked.map((p) => {
			const o = p.profile.observed;
			if (!o.length) return null;
			const outputs = o.reduce((a, x) => a + x.outputs, 0);
			const lossless = o.reduce((a, x) => a + x.lossless, 0);
			const median = o.slice().sort((a, b) => b.outputs - a.outputs)[0];
			return {
				outputs,
				format: formatLine(outputs, lossless, o.flatMap((x) => x.lossy)),
				rate: [...new Set(o.flatMap((x) => x.sampleRates))].map(hz).join(', '),
				channels: [...new Set(o.flatMap((x) => x.channels))].map((c) => (c === 1 ? 'mono' : c === 2 ? 'stereo' : `${c} ch`)).join(', '),
				length: `${durationText(Math.min(...o.map((x) => x.minS)))}–${durationText(Math.max(...o.map((x) => x.maxS)))}`,
				median: durationText(median.medianS),
				requested: o.every((x) => x.requested),
				lufs: median.lufs,
				// Technical checks, over all its checked variants.
				checked: o.reduce((a, x) => a + (x.checked ?? 0), 0),
				flags: CHECKS.map((c) => ({ ...c, n: o.reduce((a, x) => a + (x.flags?.[c.id] ?? 0), 0) })).filter((c) => c.n > 0)
			};
		})
	);

	/** How fast each ran: its variant with the most takes, from the same records as the Inference page. */
	const speedOf = $derived(
		picked.map((p) =>
			data.speed.filter((r) => r.model === p.model.id).sort((a, b) => b.takes - a.takes)[0] ?? null
		)
	);
	const fmtTime = (s: number) => (s >= 90 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s` : `${Math.round(s)} s`);
	const fmtX = (x: number) => (x >= 10 ? `${Math.round(x)}×` : `${x.toFixed(x >= 1 ? 1 : 2)}×`);
	const ranOn = (r: NonNullable<(typeof speedOf)[number]>) =>
		r.where === 'hosted' ? 'its service, with queueing' : r.where === 'remote-gpu' ? (r.gpu?.replace(/^NVIDIA /, '') ?? 'a rented GPU') : (r.machine ?? 'a Mac mini M4');

	const statusOf = (i: number): CatalogStatus =>
		(metaOf(i).status as CatalogStatus | undefined) ?? (picked[i].model.weights === 'announced' ? 'announced' : 'available');
	const accessOf = (i: number) => ((metaOf(i).access ?? []) as Access[]).map((a) => ACCESS_LABEL[a] ?? a);

	const title = $derived(n >= 2 ? `${names(ids)}: compared` : 'Compare music AI models');
</script>

<Seo
	{title}
	description={n >= 2
		? `${names(ids)} side by side: blind benchmark ratings, head-to-head battles, capabilities, specs and how to use each.`
		: 'Compare music AI models side by side: blind benchmark ratings, head-to-head battles, capabilities, specs and how to use each.'}
	path={n >= 2 ? `/compare?m=${ids.join(',')}` : '/compare'}
	noindex={n === 1}
/>

<div class="wrap page" style:--n={Math.max(n, 1)}>
	<p class="eyebrow"><a href="/models">Models</a> · Compare</p>
	<h1>{n >= 2 ? 'Side by side' : 'Compare models'}</h1>
	<p class="lede">
		Up to {data.max} models: how they rank in blind listening tests, how they did against each other, and what each can do. Claims come from the makers unless
		MIB saw them in its own experiments.
	</p>

	{#if n < data.max}
		<div class="picker">
			<Combobox.Root
				{collection}
				bind:inputValue={query}
				value={[]}
				openOnClick
				inputBehavior="autohighlight"
				selectionBehavior="clear"
				positioning={{ sameWidth: true }}
				onValueChange={(d) => d.value[0] && add(d.value[0])}
			>
				<Combobox.Label class="visually-hidden">Add a model to compare</Combobox.Label>
				<Combobox.Control>
					<Combobox.Input placeholder={n ? 'Add another model…' : 'Search models, apps, makers…'} />
				</Combobox.Control>
				<Portal>
					<Combobox.Positioner>
						<Combobox.Content>
							{#each options as e (e.id)}
								<Combobox.Item item={e}>
									<MakerLogo logo={e.logo} name={e.vendorName} size={20} />
									<Combobox.ItemText>{e.name}</Combobox.ItemText>
									<span class="muted small">{e.vendorName}{e.ratings[[...famUnion][0] ?? 'F1'] ? ` · ${Math.round(e.ratings[[...famUnion][0] ?? 'F1'].rating)}` : ''}</span>
								</Combobox.Item>
							{:else}
								<Combobox.Empty>Nothing matches “{query}”.</Combobox.Empty>
							{/each}
						</Combobox.Content>
					</Combobox.Positioner>
				</Portal>
			</Combobox.Root>
		</div>
	{/if}

	{#if n < 2}
		<div class="starts">
			<p class="muted small">{n ? 'Pick at least one more, or start from:' : 'Or start from:'}</p>
			<ul>
				{#each suggestions as s (s.label)}
					<li><a href="/compare?m={s.ids.join(',')}">{s.label}</a> <span class="muted small">{names(s.ids)}</span></li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if n}
		<div class="table-wrap cmp">
			<table>
				<colgroup><col class="lab" />{#each picked as p (p.model.id)}<col />{/each}</colgroup>
				<thead>
					<tr>
						<th></th>
						{#each picked as p, i (p.model.id)}
							{@const e = entry(p.model.id)}
							<th class="head">
								<div class="hd">
									<MakerLogo logo={e?.logo ?? metaOf(i).logo} name={e?.vendorName ?? p.model.vendor} size={34} />
									<button class="x" onclick={() => remove(p.model.id)} aria-label="Remove {p.model.name}" title="Remove">×</button>
								</div>
								<a class="nm" href="/models/{p.model.id}">{p.model.name}</a>
								<span class="muted small">{e?.vendorName ?? p.model.vendor}</span>
							</th>
						{/each}
					</tr>
				</thead>

				<tbody>
					<tr class="band"><th colspan={n + 1} scope="colgroup">Overview</th></tr>
					<tr>
						<th scope="row">Weights</th>
						{#each picked as p (p.model.id)}<td>{#if p.model.weights === 'closed'}<span class="muted">Closed</span>{:else}<WeightsBadge weights={p.model.weights} full />{/if}</td>{/each}
					</tr>
					<tr>
						<th scope="row">Status</th>
						{#each picked as p, i (p.model.id)}
							<td>{STATUS_LABEL[statusOf(i)]}{#if metaOf(i).released && statusOf(i) !== 'announced'}<span class="muted small block">{metaOf(i).released}</span>{/if}{#if metaOf(i).expected && statusOf(i) === 'announced'}<span class="muted small block">expected {metaOf(i).expected}</span>{/if}</td>
						{/each}
					</tr>
					<tr>
						<th scope="row">Ways to use it</th>
						{#each picked as p, i (p.model.id)}<td>{accessOf(i).join(', ') || '–'}</td>{/each}
					</tr>
					<tr>
						<th scope="row">Licence</th>
						{#each picked as p, i (p.model.id)}<td class="small">{metaOf(i).licence ?? '–'}</td>{/each}
					</tr>
				</tbody>

				{#if termRows.length}
					<tbody>
						<tr class="band"><th colspan={n + 1} scope="colgroup">What the licence allows <span class="muted">a summary of each licence, not legal advice</span></th></tr>
						{#each termRows as r (r.id)}
							<tr>
								<th scope="row">{#if r.definition}<Tip text={r.definition}>{r.label}</Tip>{:else}{r.label}{/if}</th>
								{#each r.cells as c, i (ids[i])}
									<td>
										{#if c}<Tip text={c.note}><span class="term a-{c.answer}"><span aria-hidden="true">{TERM_LABEL[c.answer].mark}</span> {TERM_LABEL[c.answer].text}</span></Tip>
										{:else}<span class="muted">–</span>{/if}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				{/if}

				<tbody>
					<tr class="band"><th colspan={n + 1} scope="colgroup">Ratings <span class="muted">best variant · 95% interval</span></th></tr>
					{#each ratingRows as r (r.code)}
						<tr>
							<th scope="row"><a href="/benchmarks/{r.slug}#leaderboard">{r.title}</a>{#if overlap(r)}<span class="muted small block">intervals overlap: order not settled</span>{/if}</th>
							{#each r.cells as c, i (ids[i])}
								<td class:best={c && c.rating === r.best && n > 1}>
									{#if c}
										<span class="mono rt">{r0(c.rating)}</span>{#if c.rank}<span class="mono muted small rk">#{c.rank}</span>{/if}
										{#if c.ci_low != null}<span class="mono muted small block">{r0(c.ci_low)}–{r0(c.ci_high)}</span>{/if}
									{:else}<span class="muted">–</span>{/if}
								</td>
							{/each}
						</tr>
					{:else}
						<tr><td colspan={n + 1} class="muted small">None of these is rated yet.</td></tr>
					{/each}
				</tbody>

				{#if n >= 2}
					<tbody>
						<tr class="band"><th colspan={n + 1} scope="colgroup">Head to head <span class="muted">row’s wins–losses–ties against the column</span></th></tr>
						{#if anyH2h}
							{#each picked as p, i (p.model.id)}
								<tr>
									<th scope="row">{p.model.name}</th>
									{#each picked as q, j (q.model.id)}
										{@const o = i !== j ? h2h(i, j) : null}
										<td class="mono" class:won={o && o.wins > o.losses} class:lost={o && o.wins < o.losses}>
											{#if i === j}<span class="muted">·</span>{:else if o}{o.wins}–{o.losses}–{o.ties}{:else}<span class="muted">–</span>{/if}
										</td>
									{/each}
								</tr>
							{/each}
						{:else}
							<tr><td colspan={n + 1} class="muted small">No counted battles between these yet.</td></tr>
						{/if}
					</tbody>
				{/if}

				<tbody>
					<tr class="band">
						<th colspan={n + 1} scope="colgroup">
							<span>Capabilities</span>
							<span class="toggles">
								<Switch bind:checked={onlyDiff} label="Only differences" />
								<Switch bind:checked={showUnknown} label="Unknown for all{hiddenUnknown && !showUnknown ? ` (${hiddenUnknown})` : ''}" />
							</span>
						</th>
					</tr>
					{#each capGroups as g (g.id)}
						<tr class="sub"><th colspan={n + 1} scope="colgroup">{g.label}</th></tr>
						{#each g.rows as r (r.id)}
							<tr>
								<th scope="row" title={r.definition}>{r.label}</th>
								{#each r.cells as c, i (ids[i])}
									<td title={c ? [c.note, c.mib ? `Verified by MIB: ${c.mib.join(', ')}` : ''].filter(Boolean).join(' · ') : 'Unknown'}>
										{#if c}
											<span class="st st-{c.status}">{SUPPORT_LABEL[c.status]}</span>{#if c.evidence === 'mib'}<span class="mib" aria-label="verified by MIB"></span>{/if}
										{:else}<span class="muted small">unknown</span>{/if}
									</td>
								{/each}
							</tr>
						{/each}
					{:else}
						<tr><td colspan={n + 1} class="muted small">{onlyDiff ? 'No differences among what is known.' : 'Nothing known yet.'}</td></tr>
					{/each}
				</tbody>

				{#if specRows.length || measured.some((x) => x)}
					<tbody>
						<tr class="band"><th colspan={n + 1} scope="colgroup">Specifications</th></tr>
						{#each specRows as s (s.id)}
							<tr>
								<th scope="row" title={s.definition}>{s.label}</th>
								{#each s.cells as c, i (ids[i])}<td class:small={s.type === 'text'}>{c ?? '–'}</td>{/each}
							</tr>
						{/each}
						{#if measured.some((x) => x) || speedOf.some((x) => x)}
							<tr class="sub"><th colspan={n + 1} scope="colgroup">Measured by MIB <span class="muted">in the audio it received</span></th></tr>
							<tr>
								<th scope="row">Format</th>
								{#each measured as x, i (ids[i])}<td>{x?.format ?? '–'}</td>{/each}
							</tr>
							<tr>
								<th scope="row">Sample rate</th>
								{#each measured as x, i (ids[i])}<td class="mono">{x?.rate ?? '–'}</td>{/each}
							</tr>
							<tr>
								<th scope="row">Channels</th>
								{#each measured as x, i (ids[i])}<td>{x?.channels ?? '–'}</td>{/each}
							</tr>
							<tr>
								<th scope="row">Song length</th>
								{#each measured as x, i (ids[i])}
									<td>{#if x}<span class="mono">{x.length}</span><span class="muted small block">median {x.median}{x.requested ? ', requested' : ''}</span>{:else}–{/if}</td>
								{/each}
							</tr>
							<tr>
								<th scope="row">Loudness as delivered</th>
								{#each measured as x, i (ids[i])}<td class="mono">{x?.lufs != null ? `${x.lufs.toFixed(1)} LUFS` : '–'}</td>{/each}
							</tr>
							{#if measured.some((x) => x?.checked)}
								<tr>
									<th scope="row"
										>Technical flags <a class="muted small" href="{PUBLIC_SPEC_URL}/music-generation#technical-checks">experimental</a></th
									>
									{#each measured as x, i (ids[i])}
										<td
											>{#if x?.checked}{#if x.flags.length}{#each x.flags as f (f.id)}<span class="block" title={f.what}
															>{f.label} <span class="mono muted">{rateText(f.n, x.checked)}</span></span
														>{/each}{:else}<span class="muted">None</span>{/if}<span class="muted small block">{x.checked} takes checked</span
												>{:else}–{/if}</td
										>
									{/each}
								</tr>
							{/if}
							{#if speedOf.some((x) => x)}
								<tr>
									<th scope="row">Time per song <a class="muted small" href="/inference">how measured</a></th>
									{#each speedOf as r, i (ids[i])}
										<td
											>{#if r}<span class="mono">{fmtTime(r.secondsPerSong)}</span><span class="muted small block"
													>{fmtX(r.realtime)} realtime on {ranOn(r)}, {r.takes} take{r.takes === 1 ? '' : 's'}</span
												>{:else}–{/if}</td
										>
									{/each}
								</tr>
							{/if}
						{/if}
					</tbody>
				{/if}

				<tbody>
					<tr class="band"><th colspan={n + 1} scope="colgroup">Community <span class="muted">counts of judges, never part of a rating</span></th></tr>
					<tr>
						<th scope="row">Use it</th>
						{#each picked as p (p.model.id)}<td class="mono">{p.profile.community.using}</td>{/each}
					</tr>
					<tr>
						<th scope="row">Tried it</th>
						{#each picked as p (p.model.id)}<td class="mono">{p.profile.community.tried}</td>{/each}
					</tr>
					<tr>
						<th scope="row">Want to try it</th>
						{#each picked as p (p.model.id)}<td class="mono">{p.profile.community.want}</td>{/each}
					</tr>
				</tbody>
			</table>
		</div>
		<p class="muted small foot">
			<span class="st st-yes">Yes</span> <span class="mib" aria-hidden="true"></span> verified in MIB’s experiments ·
			unknown means nobody has documented it yet, not that it is missing.
		</p>
	{/if}
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 1080px;
	}
	.eyebrow a {
		color: inherit;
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
	.picker {
		position: relative;
		margin: 22px 0 10px;
		max-width: 560px;
	}
	.starts ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
	.starts li {
		margin: 4px 0;
	}
	.cmp {
		margin-top: 26px;
	}
	.cmp table {
		table-layout: fixed;
		width: 100%;
		min-width: calc(180px + var(--n) * 150px);
	}
	col.lab {
		width: 200px;
	}
	/* The row labels stay in view when the table scrolls sideways on a phone. */
	.cmp th[scope='row'],
	.cmp thead th:first-child {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--surface);
	}
	.cmp th[scope='row'],
	.head,
	.sub th {
		font-family: var(--font-sans);
		text-transform: none;
		letter-spacing: 0;
	}
	.cmp th[scope='row'] {
		font-size: 0.92rem;
		font-weight: 500;
		color: var(--ink-2);
		text-align: left;
	}
	.cmp td {
		vertical-align: top;
	}
	.head {
		text-align: left;
		vertical-align: bottom;
		text-transform: none;
		letter-spacing: 0;
		font-size: 1rem;
	}
	.hd {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		margin-bottom: 6px;
	}
	.x {
		font: inherit;
		font-size: 1.1rem;
		line-height: 1;
		border: 0;
		background: none;
		color: var(--muted);
		cursor: pointer;
		padding: 2px 4px;
	}
	.x:hover {
		color: var(--signal-ink);
	}
	.nm {
		display: block;
		font-weight: 600;
		color: var(--ink);
	}
	.band th {
		text-align: left;
		padding-top: 22px;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink);
	}
	.band th .muted {
		text-transform: none;
		letter-spacing: 0;
		font-weight: 400;
		margin-left: 6px;
	}
	.band th {
		position: relative;
	}
	.toggles {
		float: right;
		display: inline-flex;
		gap: 14px;
		text-transform: none;
		letter-spacing: 0;
		font-weight: 400;
		font-size: 0.86rem;
		color: var(--ink-2);
	}
	.sub th {
		text-align: left;
		font-size: 0.82rem;
		color: var(--muted);
		font-weight: 500;
		padding-top: 12px;
	}
	.rk {
		margin-left: 6px;
	}
	.rt {
		font-size: 1.05rem;
	}
	td.best .rt {
		font-weight: 700;
		color: var(--signal-ink);
	}
	td.won {
		color: var(--ok);
		font-weight: 600;
	}
	td.lost {
		color: var(--bad);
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
		border-color: color-mix(in srgb, var(--ok) 45%, transparent);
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
	.foot {
		margin-top: 12px;
	}
	@media (max-width: 640px) {
		col.lab {
			width: 130px;
		}
		.cmp table {
			min-width: calc(130px + var(--n) * 130px);
		}
		.toggles {
			float: none;
			display: flex;
			margin-top: 8px;
		}
	}
	.term {
		white-space: nowrap;
		color: var(--muted);
	}
	.term.a-yes,
	.term.a-conditions {
		color: var(--ok);
	}
	.term.a-no,
	.term.a-ask {
		color: var(--bad);
	}
</style>
