<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import OpenIcon from '~icons/iconoir/download';
	import { STATUS_LABEL, type CatalogEntry } from '#lib/api.ts';
	let { data } = $props();

	/** How many models a row lists before "+N more" (one more is shown rather than "+1 more"). */
	const SHOWN = 8;
	const best = (e: CatalogEntry) => Math.max(-Infinity, ...Object.values(e.ratings).map((r) => r.rating));
	const order = (e: CatalogEntry) => ({ available: 0, preview: 1, research: 2, announced: 3, discontinued: 4 })[e.status] ?? 5;
	// Each vendor's models: rated ones first (best rating first), then the rest by status and newest release.
	const byVendor = $derived.by(() => {
		const m = new Map<string, CatalogEntry[]>();
		for (const e of data.entries) m.set(e.vendor, [...(m.get(e.vendor) ?? []), e]);
		for (const list of m.values())
			list.sort((a, b) => best(b) - best(a) || order(a) - order(b) || (b.meta.released ?? '').localeCompare(a.meta.released ?? '') || a.name.localeCompare(b.name));
		return m;
	});
	const host = (url?: string) => {
		try {
			return url ? new URL(url).hostname.replace(/^www\./, '') : '';
		} catch {
			return '';
		}
	};
	const ratingTip = (e: CatalogEntry) =>
		Object.entries(e.ratings)
			.map(([f, r]) => `${f} rating ${Math.round(r.rating)}${r.rank ? `, #${r.rank}` : ''}`)
			.join(' · ');
</script>

<Seo title="Music AI makers" description="The companies, labs and research groups behind music AI models, apps and tools, with their models and benchmark results." />

<div class="wrap page">
	<p class="eyebrow">Vendors</p>
	<h1>Who makes the models</h1>
	<p class="lede">The companies, labs and communities behind the models and tools on the <a href="/models">Models</a> page, including those MIB rates. Each has a page with what it makes.</p>

	<ul class="vendors">
		{#each data.vendors as v (v.id)}
			{@const models = byVendor.get(v.id) ?? []}
			{@const open = models.filter((e) => e.weights === 'open').length}
			{@const rated = models.filter((e) => Object.keys(e.ratings).length).length}
			<li class="vendor">
				<div class="id">
					<a class="name" href="/vendors/{v.id}"><MakerLogo logo={v.meta.logo} name={v.name} size={36} /><span>{v.name}</span></a>
					<p class="stats">
						<span class="mono">{[`${models.length} ${models.length === 1 ? 'model' : 'models'}`, open && `${open} open`, rated && `${rated} rated`].filter(Boolean).join(' · ')}</span
						>{#if host(v.meta.url)}<a class="site" href={v.meta.url} rel="noopener" target="_blank">{host(v.meta.url)}</a>{/if}
					</p>
				</div>
				<div class="body">
					{#if v.meta.description}<p class="desc">{v.meta.description}</p>{/if}
					{#if models.length}
						<ul class="models">
							{#each models.length > SHOWN + 1 ? models.slice(0, SHOWN) : models as e (e.id)}
								<li>
									<a class="model" class:dim={e.status === 'discontinued' || e.status === 'announced'} href="/models/{e.id}"
										>{e.name}{#if e.weights === 'open'}<OpenIcon class="open" aria-label="Open weights" />{/if}{#if e.status !== 'available'}<span
												class="st">{STATUS_LABEL[e.status]}</span
											>{/if}{#if best(e) > -Infinity}<span class="rating mono" title={ratingTip(e)}>{Math.round(best(e))}</span>{/if}</a
									>
								</li>
							{/each}
							{#if models.length > SHOWN + 1}<li><a class="more" href="/vendors/{v.id}">+{models.length - SHOWN} more</a></li>{/if}
						</ul>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
</div>

<style>
	.page {
		padding-top: 40px;
	}
	.vendors {
		list-style: none;
		padding: 0;
		margin: 28px 0 0;
		border-top: 1px solid var(--line);
	}
	.vendor {
		display: grid;
		grid-template-columns: minmax(220px, 300px) minmax(0, 1fr);
		gap: 8px 32px;
		padding: 18px 0;
		border-bottom: 1px solid var(--line);
	}
	.name {
		display: inline-flex;
		align-items: center;
		gap: 12px;
		color: inherit;
		text-decoration: none;
		font-size: 1.15rem;
		font-weight: 500;
	}
	.name:hover span {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		margin: 8px 0 0;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.site {
		color: var(--muted);
		font-size: 0.85rem;
	}
	.desc {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.95rem;
		max-width: 72ch;
	}
	.models {
		list-style: none;
		padding: 0;
		margin: 12px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.model,
	.more {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 10px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		font-size: 0.85rem;
		color: var(--ink);
		text-decoration: none;
		white-space: nowrap;
	}
	.model:hover,
	.more:hover {
		border-color: var(--ink-2);
	}
	.more {
		color: var(--muted);
		border-style: dashed;
	}
	.dim {
		color: var(--muted);
	}
	.model :global(.open) {
		color: var(--ok);
		width: 1em;
		height: 1em;
	}
	.st {
		font-size: 0.72rem;
		color: var(--muted);
	}
	.rating {
		font-size: 0.75rem;
		color: var(--signal-ink);
	}
	@media (max-width: 720px) {
		.vendor {
			grid-template-columns: 1fr;
			padding: 14px 0;
		}
		.stats {
			margin-top: 4px;
		}
	}
</style>
