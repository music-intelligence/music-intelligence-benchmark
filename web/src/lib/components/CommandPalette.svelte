<script lang="ts">
	// Site search as a command palette: ⌘K / Ctrl+K (or "/") anywhere opens it.
	// An Ark Dialog holding an Ark Listbox whose input filters the index from
	// /search.json; arrows move, Enter opens, ⌘/Ctrl+Enter opens in a new tab.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Dialog } from '@ark-ui/svelte/dialog';
	import { Listbox, createListCollection } from '@ark-ui/svelte/listbox';
	import { Highlight } from '@ark-ui/svelte/highlight';
	import { Portal } from '@ark-ui/svelte/portal';
	import SearchIcon from '~icons/iconoir/search';
	import ArrowIcon from '~icons/iconoir/arrow-up-right';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { KIND_LABEL, fold, search, type SearchItem, type SearchKind } from '#lib/search.ts';
	import type { Me } from '#lib/api.ts';

	let open = $state(false);
	let query = $state('');
	let index = $state<SearchItem[] | null>(null);
	let failed = $state(false);
	let highlighted = $state<string | null>(null);
	let inputEl = $state<HTMLInputElement | null>(null);
	let mac = $state(true);

	/** The index loads on first use (or on hovering the button, to be ready), and again
	 * when the palette opens after five minutes, so a tab left open finds new models. */
	const STALE_MS = 5 * 60_000;
	let loading: Promise<void> | null = null;
	let loadedAt = 0;
	function load() {
		if (loading && loadedAt && Date.now() - loadedAt > STALE_MS) loading = null; // the old index stays usable meanwhile
		loading ??= fetch('/search.json')
			.then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
			.then((d: SearchItem[]) => {
				index = d;
				failed = false;
				loadedAt = Date.now();
			})
			.catch(() => {
				failed = !index; // a failed refresh keeps the index it had
				loading = null;
			});
		return loading;
	}

	// The shared index holds public pages only; the account adds its own.
	const ADMIN: [string, string, string, string][] = [
		['Battle log', '/admin', 'Every battle and how it was voted', 'admin battles votes log'],
		['Brief explorer', '/admin/briefs', 'Every brief and how many takes are in', 'admin briefs prompts'],
		['Takes', '/admin/takes', 'Every take with its battle results', 'admin takes songs outputs samples'],
		['Planner', '/admin/planner', 'What each experiment still needs generated', 'admin generation plan todo'],
		['Users', '/admin/users', 'Accounts and judges', 'admin accounts people']
	];
	const me = $derived(page.data.me as Me | null | undefined);
	const signedIn = $derived(!!me && me.kind !== 'guest');
	const items = $derived.by((): SearchItem[] | null => {
		if (!index) return null;
		const own: SearchItem[] = [];
		if (signedIn && me) own.push({ kind: 'page', title: 'Your profile', href: `/u/${me.username}`, sub: me.username, terms: 'profile me account public' });
		if (me?.admin) for (const [title, href, sub, terms] of ADMIN) own.push({ kind: 'admin', title, href, sub, terms });
		return [...index.filter((i) => !(signedIn && (i.href === '/signin' || i.href === '/signup'))), ...own];
	});

	// Recently opened results, shown before anything is typed.
	const RECENT_KEY = 'mib.recent';
	let recent = $state<SearchItem[]>([]);
	function remember(it: SearchItem) {
		recent = [it, ...recent.filter((r) => r.href !== it.href)].slice(0, 5);
		try {
			localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
		} catch {
			/* private mode */
		}
	}

	/** Groups to show: with no query, recent picks, pages, live benchmarks and the top models. */
	const groups = $derived.by((): { kind: SearchKind | 'recent'; items: SearchItem[] }[] => {
		if (!items) return [];
		if (query.trim()) return search(items, query);
		const base = search(items, '', 4).filter((g) => ['page', 'benchmark', 'model'].includes(g.kind));
		const seen = new Set(recent.map((r) => r.href));
		return [
			...(recent.length ? [{ kind: 'recent' as const, items: recent }] : []),
			...base.map((g) => ({ ...g, items: g.items.filter((i) => !seen.has(i.href)) })).filter((g) => g.items.length)
		];
	});
	const flat = $derived(groups.flatMap((g) => g.items));
	const collection = $derived(createListCollection({ items: flat, itemToValue: (i) => i.href, itemToString: (i) => i.title }));
	const byHref = $derived(new Map(flat.map((i) => [i.href, i])));

	// The first result is ready for Enter as soon as the results change.
	$effect(() => {
		highlighted = flat[0]?.href ?? null;
	});

	function openItem(it: SearchItem, newTab = false) {
		remember(it);
		open = false;
		if (newTab || it.external) window.open(it.href, newTab ? '_blank' : '_self', 'noopener');
		else goto(it.href);
	}

	function onKey(e: KeyboardEvent) {
		const t = e.target as HTMLElement | null;
		const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
		if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey) {
			e.preventDefault();
			open = !open;
		} else if (e.key === '/' && !typing && !open && !e.metaKey && !e.ctrlKey && !e.altKey) {
			e.preventDefault();
			open = true;
		}
	}

	$effect(() => {
		mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
		try {
			recent = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
		} catch {
			recent = [];
		}
	});
	$effect(() => {
		if (open) load();
		else query = '';
	});
	// Typing goes straight to the search field, and the highlighted result shows
	// (Ark marks it only while the list has focus). After a client-side navigation
	// the dialog's own initial focus can arrive before the field exists.
	$effect(() => {
		if (!open || !inputEl) return;
		const el = inputEl;
		const t = setTimeout(() => document.activeElement !== el && el.focus());
		return () => clearTimeout(t);
	});

	const groupLabel = (k: SearchKind | 'recent') => (k === 'recent' ? 'Recent' : KIND_LABEL[k]);
	/** Highlight what was typed in the title (the words, ignoring punctuation and case). */
	const words = $derived(fold(query).split(' ').filter((w) => w.length > 0));
</script>

<svelte:window onkeydown={onKey} />

<Dialog.Root bind:open initialFocusEl={() => inputEl} lazyMount unmountOnExit>
	<Dialog.Trigger class="search-trigger" aria-label="Search" onpointerenter={load} onfocus={load}>
		<SearchIcon aria-hidden="true" /><span class="label">Search</span><kbd class="mono">{mac ? '⌘' : 'Ctrl '}K</kbd>
	</Dialog.Trigger>
	<Portal>
		<Dialog.Backdrop class="cmd-backdrop" />
		<Dialog.Positioner class="cmd-positioner">
			<Dialog.Content class="cmd" aria-label="Search the site">
				<Listbox.Root
					{collection}
					value={[]}
					highlightedValue={highlighted}
					onHighlightChange={(d) => (highlighted = d.highlightedValue)}
					onSelect={(d) => {
						const it = byHref.get(d.value);
						if (it) openItem(it);
					}}
					loopFocus
					class="cmd-list"
				>
					<div class="cmd-field">
						<SearchIcon aria-hidden="true" />
						<Listbox.Input
							bind:ref={inputEl}
							autoHighlight
							placeholder="Search models, benchmarks, makers, judges…"
							value={query}
							oninput={(e: Event) => (query = (e.currentTarget as HTMLInputElement).value)}
							onkeydown={(e: KeyboardEvent) => {
								if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && highlighted) {
									e.preventDefault();
									const it = byHref.get(highlighted);
									if (it) openItem(it, true);
								}
							}}
						/>
						<Dialog.CloseTrigger class="cmd-esc mono" aria-label="Close">esc</Dialog.CloseTrigger>
					</div>
					<Listbox.Content class="cmd-results">
						{#if !index}
							<p class="cmd-note">{failed ? 'Search is unavailable right now.' : 'Loading…'}</p>
						{:else if !flat.length}
							<p class="cmd-note">Nothing matches “{query.trim()}”.</p>
						{/if}
						{#each groups as g (g.kind)}
							<Listbox.ItemGroup class="cmd-group">
								<Listbox.ItemGroupLabel class="cmd-group-label mono">{groupLabel(g.kind)}</Listbox.ItemGroupLabel>
								{#each g.items as it (it.href)}
									<Listbox.Item item={it} class="cmd-item">
										<span class="cmd-icon">
											{#if it.code}<span class="code tone-{it.area}">{it.code}</span>
											{:else if it.kind === 'model' || it.kind === 'family' || it.kind === 'maker'}<MakerLogo logo={it.logo} name={it.title} size={22} />
											{:else}<span class="cmd-dot k-{it.kind}" aria-hidden="true"></span>{/if}
										</span>
										<span class="cmd-text">
											<Listbox.ItemText class="cmd-title"
												>{#if words.length}<Highlight text={it.title} query={words} ignoreCase matchAll />{:else}{it.title}{/if}</Listbox.ItemText
											>
											{#if it.sub}<span class="cmd-sub">{it.sub}</span>{/if}
										</span>
										{#if it.external}<ArrowIcon class="cmd-ext" aria-label="Opens another site" />{/if}
									</Listbox.Item>
								{/each}
							</Listbox.ItemGroup>
						{/each}
					</Listbox.Content>
				</Listbox.Root>
				<div class="cmd-foot mono" aria-hidden="true">
					<span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>{mac ? '⌘' : 'Ctrl'}</kbd><kbd>↵</kbd> new tab</span><span><kbd>esc</kbd> close</span>
				</div>
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog.Root>

<style>
	/* Ark parts get their classes as props, so their styles are global (scoped by the cmd- prefix). */
	:global(.search-trigger) {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 34px;
		padding: 0 6px 0 11px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
	}
	:global(.search-trigger:hover) {
		border-color: var(--line-strong);
		color: var(--ink-2);
	}
	:global(.search-trigger svg) {
		width: 15px;
		height: 15px;
		flex-shrink: 0;
	}
	:global(.search-trigger .label) {
		min-width: 64px;
		text-align: left;
	}
	:global(.search-trigger kbd) {
		font-size: 0.7rem;
		padding: 2px 6px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
	}
	/* Narrower headers keep just the icon; the shortcut still works. */
	@media (max-width: 1180px) {
		:global(.search-trigger) {
			width: 36px;
			height: 36px;
			padding: 0;
			justify-content: center;
			border-color: transparent;
			background: transparent;
			color: var(--ink);
		}
		:global(.search-trigger .label),
		:global(.search-trigger kbd) {
			display: none;
		}
	}

	:global(.cmd-backdrop) {
		position: fixed;
		inset: 0;
		z-index: 90;
		background: color-mix(in srgb, #000 45%, transparent);
		backdrop-filter: blur(2px);
	}
	:global(.cmd-positioner) {
		position: fixed;
		inset: 0;
		z-index: 91;
		display: flex;
		justify-content: center;
		align-items: flex-start;
		padding: min(12vh, 120px) 16px 16px;
	}
	:global(.cmd) {
		width: min(640px, 100%);
		max-height: min(560px, calc(100dvh - 2 * min(12vh, 120px)));
		display: flex;
		flex-direction: column;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 16px;
		box-shadow: 0 24px 60px -12px rgb(0 0 0 / 0.45);
		overflow: hidden;
	}
	:global(.cmd-list) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1;
	}
	.cmd-field {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 14px;
		border-bottom: 1px solid var(--line);
	}
	.cmd-field :global(svg) {
		width: 18px;
		height: 18px;
		color: var(--muted);
		flex-shrink: 0;
	}
	.cmd-field :global(input) {
		flex: 1;
		min-width: 0;
		height: 54px;
		border: 0;
		outline: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: 1.02rem;
	}
	.cmd-field :global(input::placeholder) {
		color: var(--muted);
	}
	:global(.cmd-esc) {
		font-size: 0.7rem;
		padding: 3px 7px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: none;
		color: var(--muted);
		cursor: pointer;
	}
	:global(.cmd-results) {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 6px;
		outline: none;
		flex: 1;
	}
	.cmd-note {
		margin: 0;
		padding: 22px 12px;
		text-align: center;
		color: var(--muted);
	}
	:global(.cmd-group + .cmd-group) {
		margin-top: 6px;
	}
	:global(.cmd-group-label) {
		padding: 8px 10px 4px;
		font-size: 0.68rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	:global(.cmd-item) {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 7px 10px;
		border-radius: 10px;
		cursor: pointer;
	}
	:global(.cmd-item[data-highlighted]) {
		background: var(--surface-2);
	}
	.cmd-icon {
		width: 30px;
		display: flex;
		justify-content: center;
		flex-shrink: 0;
	}
	.cmd-icon .code {
		font-size: 0.68rem;
	}
	.cmd-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.cmd-dot.k-spec {
		border-radius: 2px;
	}
	.cmd-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	:global(.cmd-title) {
		color: var(--ink);
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	:global(.cmd-title mark) {
		background: none;
		color: var(--signal-ink, var(--signal));
		font-weight: 650;
	}
	.cmd-sub {
		font-size: 0.8rem;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	:global(.cmd-ext) {
		width: 14px;
		height: 14px;
		color: var(--muted);
		flex-shrink: 0;
	}
	.cmd-foot {
		display: flex;
		gap: 16px;
		padding: 9px 14px;
		border-top: 1px solid var(--line);
		font-size: 0.7rem;
		color: var(--muted);
	}
	.cmd-foot kbd {
		display: inline-block;
		min-width: 16px;
		margin-right: 3px;
		padding: 0 4px;
		border: 1px solid var(--line);
		border-radius: 4px;
		text-align: center;
		font-family: inherit;
	}
	@media (max-width: 640px) {
		:global(.cmd-positioner) {
			padding: 10px;
		}
		:global(.cmd) {
			max-height: calc(100dvh - 20px);
		}
		.cmd-foot {
			display: none;
		}
	}
</style>
