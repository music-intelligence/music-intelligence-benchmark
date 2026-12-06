<script lang="ts" module>
	export const SITE_NAME = 'Music Intelligence Benchmark';
	export const GITHUB_URL = 'https://github.com/music-intelligence/music-intelligence-benchmark';
	/** The community: questions, ideas and news. */
	export const DISCORD_URL = 'https://discord.gg/XmbGCnyQmA';
	/** Trim a text to a search-snippet length, at a word boundary. */
	export function snippet(text: string, max = 160): string {
		const t = text.replace(/\s+/g, ' ').trim();
		if (t.length <= max) return t;
		return t.slice(0, t.lastIndexOf(' ', max - 1)).replace(/[,;:.\s]+$/, '') + '…';
	}
</script>

<script lang="ts">
	// One page's head for search engines, link previews and LLM crawlers: title,
	// description, canonical address, Open Graph and Twitter cards, and optional
	// structured data (JSON-LD). Every public page uses it, once.
	import { page } from '$app/state';

	let {
		title,
		description,
		full = false,
		path,
		image = '/og.png',
		imageAlt = 'Music Intelligence Benchmark: how good is music AI, really?',
		type = 'website',
		noindex = false,
		jsonld
	}: {
		/** The page's own title; " · MIB" is added unless full. */
		title: string;
		description?: string;
		/** Use the title as it is. */
		full?: boolean;
		/** The canonical path, when it differs from the address (default: the path without its query). */
		path?: string;
		image?: string;
		imageAlt?: string;
		type?: 'website' | 'article' | 'profile';
		/** Private or personal pages: kept out of search results. */
		noindex?: boolean;
		jsonld?: Record<string, unknown> | Record<string, unknown>[];
	} = $props();

	const origin = $derived(page.url.origin);
	const fullTitle = $derived(full ? title : `${title} · MIB`);
	const url = $derived(origin + (path ?? page.url.pathname));
	const imageUrl = $derived(image.startsWith('http') ? image : origin + image);
	const desc = $derived(description ? snippet(description) : undefined);
	// JSON-LD inside a script tag: "<" is escaped so no text can close the tag.
	const ld = $derived(jsonld ? JSON.stringify(jsonld).replace(/</g, '\\u003c') : '');
</script>

<svelte:head>
	<title>{fullTitle}</title>
	{#if desc}<meta name="description" content={desc} />{/if}
	{#if noindex}
		<meta name="robots" content="noindex, nofollow" />
	{:else}
		<link rel="canonical" href={url} />
	{/if}
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:type" content={type} />
	<meta property="og:title" content={fullTitle} />
	{#if desc}<meta property="og:description" content={desc} />{/if}
	<meta property="og:url" content={url} />
	<meta property="og:image" content={imageUrl} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={imageAlt} />
	<meta property="og:locale" content="en_GB" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={fullTitle} />
	{#if desc}<meta name="twitter:description" content={desc} />{/if}
	<meta name="twitter:image" content={imageUrl} />
	{#if ld}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html `<script type="application/ld+json">${ld}</` + `script>`}
	{/if}
</svelte:head>
