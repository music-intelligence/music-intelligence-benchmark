<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { goto, invalidateAll } from '$app/navigation';
	import { api } from '#lib/api.ts';
	import { isAuthPage, safeNext } from '#lib/passkeys.ts';
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import Logo from '#lib/components/Logo.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import XpMeter from '#lib/components/XpMeter.svelte';
	import JudgeOnboarding from '#lib/components/JudgeOnboarding.svelte';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import BattleIcon from '~icons/mib/swords';
	import { DISCORD_URL } from '#lib/components/Seo.svelte';

	let { data, children } = $props();
	let menuOpen = $state(false);
	// Where Sign in and Join return to: this page, or, on those pages, where they return to.
	const authNext = $derived(isAuthPage(page.url.pathname) ? safeNext(page.url.searchParams.get('next')) : page.url.pathname);
	let menuEl = $state<HTMLElement>();
	/** A click or tap anywhere outside the open user menu closes it, as does Escape. */
	function closeMenuOutside(e: PointerEvent) {
		if (menuOpen && menuEl && !menuEl.contains(e.target as Node)) menuOpen = false;
	}
	function closeMenuOnEscape(e: KeyboardEvent) {
		if (menuOpen && e.key === 'Escape') {
			menuOpen = false;
			menuEl?.querySelector<HTMLButtonElement>('.me')?.focus();
		}
	}

	/** Whether the page is dark now (a chosen theme, else the system's). */
	let dark = $state(false);
	const isDark = () => {
		const root = document.documentElement;
		return root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
	};
	$effect(() => {
		dark = isDark();
	});

	function toggleTheme() {
		const root = document.documentElement;
		root.dataset.theme = isDark() ? 'light' : 'dark';
		localStorage.setItem('mib-theme', root.dataset.theme);
		dark = root.dataset.theme === 'dark';
	}

	const current = (path: string) => page.url.pathname === path || page.url.pathname.startsWith(path + '/');

	async function signOut() {
		await api('/auth/logout', { method: 'POST' });
		await invalidateAll();
		goto('/');
	}

	const guest = $derived(data.me?.kind === 'guest');
	/** A guest shows as signed in once it has voted; before that it is just a visitor trying a battle. */
	const signedIn = $derived(!!data.me && (!guest || data.me.votes > 0));

	/** The judge questionnaire, offered once to registered judges. Right after
	 * signing up it opens anywhere; later it waits until no battle is open, so it
	 * never interrupts listening. Not on sign-in, sign-up or app-approval pages. */
	let onboardingClosed = $state(false);
	let mounted = $state(false);
	$effect(() => {
		mounted = true;
	});
	// Once open it stays until closed: finishing marks it done (me.onboarding turns false) before its finish screen shows.
	let onboardingOpen = $state(false);
	$effect(() => {
		if (wantOnboarding) onboardingOpen = true;
	});
	const wantOnboarding = $derived.by(() => {
		if (!mounted || !data.me?.onboarding || onboardingClosed) return false;
		const path = page.url.pathname;
		if (['/signin', '/signup', '/oauth'].some((p) => path.startsWith(p))) return false;
		const justJoined = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('mib:joined') === '1';
		return justJoined || !path.startsWith('/battle');
	});
	function closeOnboarding() {
		onboardingClosed = true;
		onboardingOpen = false;
		sessionStorage.removeItem('mib:joined');
	}

	/** Remove a guest account and everything it did, after asking. */
	async function removeGuest() {
		const n = data.me?.votes ?? 0;
		if (!confirm(`Remove this guest account and its ${n} vote${n === 1 ? '' : 's'}? This can't be undone.`)) return;
		await api('/me', { method: 'DELETE' });
		await invalidateAll();
		goto('/');
	}
</script>

<svelte:document onpointerdown={closeMenuOutside} onkeydown={closeMenuOnEscape} />


<header class="site-header">
	<div class="wrap bar">
		<a class="brand" href="/">
			<Logo />
			<span>Music Intelligence <em>Benchmark</em></span>
		</a>
		<nav aria-label="Primary">
			<a class="battle" class:on={current('/battle')} href="/battle" aria-current={current('/battle') ? 'page' : undefined}>
				<BattleIcon aria-hidden="true" />Battle
			</a>
			<a href="/benchmarks" class:on={current('/benchmarks')}>Benchmarks</a>
			<a href="/models" class:on={current('/models')}>Models</a>
			<a href="/community" class:on={current('/community')}>Community</a>
			{#if data.me?.admin}<a href="/admin" class:on={current('/admin')}>Admin</a>{/if}
		</nav>
		<div class="right">
			<CommandPalette />
			{#if !(data.me && signedIn)}
				<button class="icon-btn" onclick={toggleTheme} aria-label="Toggle dark mode">◐</button>
			{/if}
			{#if data.me && signedIn}
				<XpMeter xp={data.me.xp} who={data.me.username} />
				<div class="menu" bind:this={menuEl}>
					<button class="me" onclick={() => (menuOpen = !menuOpen)} aria-expanded={menuOpen} aria-haspopup="menu">
						<Avatar username={data.me.username} url={data.me.avatarUrl} size={30} />
						<span class="who">{guest ? 'Guest' : data.me.username}</span>
					</button>
					{#if menuOpen}
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions, a11y_interactive_supports_focus -->
						<div class="dropdown" role="menu" onclick={() => (menuOpen = false)}>
							<a role="menuitem" href="/u/{data.me.username}">Profile</a>
							<a role="menuitem" href="/battles">Battles</a>
							<!-- Switching keeps the menu open, so the switch is seen to move. -->
							<button
								role="menuitemcheckbox"
								aria-checked={dark}
								class="theme"
								onclick={(e) => {
									e.stopPropagation();
									toggleTheme();
								}}
							>
								Dark mode <span class="switch" class:on={dark} aria-hidden="true"><i></i></span>
							</button>
							{#if guest}
								<a role="menuitem" href="/signup?next=%2Fbattles">Register</a>
								<button role="menuitem" class="signout" onclick={removeGuest}>Remove this account</button>
							{:else}
								<a role="menuitem" href="/settings">Settings</a>
								<button role="menuitem" class="signout" onclick={signOut}>Sign out</button>
							{/if}
						</div>
					{/if}
				</div>
			{:else}
				<a class="btn btn-sm btn-ghost" href="/signin?next={encodeURIComponent(authNext)}">Sign in</a>
				<a class="btn btn-sm btn-primary" href="/signup?next={encodeURIComponent(authNext)}">Join</a>
			{/if}
		</div>
	</div>
</header>

<main>
	{@render children()}
</main>

{#if onboardingOpen}
	<JudgeOnboarding onclose={closeOnboarding} />
{/if}

<footer class="site-footer">
	<div class="wrap foot">
		<div class="fb">
			<Logo />
			<span>Music Intelligence Benchmark · an open, independent benchmark of music AI</span>
			<a class="version mono" href={PUBLIC_SPEC_URL + '/changelog'} rel="external" title="What changed{__MIB_VERSION_DATE__ ? `, released ${__MIB_VERSION_DATE__}` : ''}"
				>{__MIB_VERSION__}</a
			>
		</div>
		<div class="links">
			<a href="/rules">Rules</a>
			<a href="/vendors">Vendors</a>
			<a href="/data">Data</a>
			<a href="/inference">Inference</a>
			<!-- Off the site (the spec, GitHub, Discord): marked with an arrow. -->
			<a href={PUBLIC_SPEC_URL + '/introduction'} rel="external">Specification<span class="arrow" aria-hidden="true">↗</span></a>
			<a href={PUBLIC_SPEC_URL + '/governance'} rel="external">Openness<span class="arrow" aria-hidden="true">↗</span></a>
			<a href={PUBLIC_SPEC_URL + '/governance#licences'} rel="external" title="Data and specification CC BY 4.0, code MIT">Licence<span class="arrow" aria-hidden="true">↗</span></a>
			<a href="https://github.com/music-intelligence/music-intelligence-benchmark" rel="external noopener">Source<span class="arrow" aria-hidden="true">↗</span></a>
			<a href={DISCORD_URL} rel="external noopener">Discord<span class="arrow" aria-hidden="true">↗</span></a>
		</div>
	</div>
</footer>

<style>
	.theme {
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		padding: 8px 10px;
		border-radius: 8px;
		cursor: pointer;
		text-align: left;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
	}
	.switch {
		position: relative;
		width: 30px;
		height: 17px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ink) 18%, transparent);
		transition: background 0.2s;
		flex-shrink: 0;
	}
	.switch i {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background: var(--bg);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.3);
		transition: transform 0.2s;
	}
	.switch.on {
		background: var(--signal);
	}
	.switch.on i {
		transform: translateX(13px);
	}
	.site-header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--line);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: 28px;
		height: 62px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		text-decoration: none;
		font-weight: 600;
		white-space: nowrap;
	}
	.brand em {
		font-family: var(--font-serif);
		font-weight: 400;
		font-size: 1.1em;
	}
	nav {
		display: flex;
		gap: 4px;
		flex: 1;
	}
	nav a {
		text-decoration: none;
		padding: 7px 12px;
		border-radius: 999px;
		color: var(--ink-2);
		font-size: 0.93rem;
	}
	nav a:hover {
		background: var(--surface-2);
	}
	nav a.on {
		color: var(--ink);
		background: var(--surface-2);
	}
	.right {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.right :global(.btn) {
		white-space: nowrap;
	}
	/* The footer's link to the specification site leaves the app: an outward arrow. */
	.arrow {
		display: inline-block;
		margin-left: 3px;
		font-size: 0.85em;
		color: var(--muted);
		transition: transform 0.15s;
	}
	a:hover .arrow {
		color: var(--ink);
		transform: translate(1px, -1px);
	}
	/* Battle is the one thing to do here, so it leads the menu in the signal colour. */
	nav a.battle {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		margin-right: 6px;
		padding: 6px 14px 6px 11px;
		font-weight: 600;
		color: var(--signal-ink);
		background: color-mix(in srgb, var(--signal) 12%, transparent);
		border: 1px solid color-mix(in srgb, var(--signal) 40%, transparent);
		transition: background 0.15s, border-color 0.15s, color 0.15s;
	}
	nav a.battle :global(svg) {
		width: 1.15em;
		height: 1.15em;
		flex-shrink: 0;
	}
	nav a.battle:hover {
		background: color-mix(in srgb, var(--signal) 20%, transparent);
		border-color: var(--signal);
	}
	nav a.battle.on {
		color: #fff;
		background: var(--signal);
		border-color: var(--signal);
	}
	.icon-btn {
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 1px solid transparent;
		background: transparent;
		color: var(--ink);
		cursor: pointer;
		font-size: 1rem;
	}
	.icon-btn:hover {
		background: var(--surface-2);
	}
	.menu {
		position: relative;
	}
	.me {
		display: flex;
		align-items: center;
		gap: 8px;
		background: transparent;
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 3px 12px 3px 3px;
		color: var(--ink);
		font: inherit;
		font-size: 0.9rem;
		cursor: pointer;
	}
	.me:hover {
		border-color: var(--line-strong);
	}
	.dropdown {
		position: absolute;
		right: 0;
		top: calc(100% + 6px);
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 12px;
		box-shadow: var(--shadow);
		padding: 6px;
		min-width: 160px;
		display: grid;
	}
	.dropdown a {
		padding: 8px 10px;
		border-radius: 8px;
		text-decoration: none;
	}
	.signout {
		font: inherit;
		text-align: left;
		background: none;
		border: 0;
		border-top: 1px solid var(--line);
		margin-top: 4px;
		padding: 10px 10px 8px;
		border-radius: 0 0 8px 8px;
		color: var(--ink-2);
		cursor: pointer;
	}
	.signout:hover,
	.theme:hover,
	.dropdown a:hover {
		background: var(--surface-2);
	}
	main {
		min-height: calc(100vh - 62px - 120px);
		padding-bottom: 96px;
	}
	.site-footer {
		border-top: 1px solid var(--line);
		padding: 28px 0 40px;
		color: var(--muted);
		font-size: 0.88rem;
	}
	.foot {
		display: flex;
		justify-content: space-between;
		gap: 20px;
		flex-wrap: wrap;
	}
	.fb {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
	}
	.version {
		font-size: 0.72rem;
		padding: 1px 8px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--muted);
		text-decoration: none;
	}
	.version:hover {
		color: var(--ink);
		border-color: var(--ink-2);
	}
	@media (max-width: 760px) {
		.brand span,
		.who {
			display: none;
		}
		.bar {
			gap: 10px;
		}
		/* The links scroll sideways; Battle, the theme switch and the account stay in view. */
		nav {
			min-width: 0;
			overflow-x: auto;
			scrollbar-width: none;
			mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
		}
		nav::-webkit-scrollbar {
			display: none;
		}
		nav a {
			white-space: nowrap;
			padding: 7px 9px;
		}
		.right {
			flex-shrink: 0;
			gap: 2px;
		}
		nav a.battle {
			margin-right: 2px;
			padding: 6px 11px 6px 9px;
		}
	}
	/* Phones: the links get a row of their own under the logo, search and account, so
	   all of them show instead of one cut off. Two pinned rows would take too much of a
	   small screen, so here the header scrolls away with the page. */
	@media (max-width: 520px) {
		.site-header {
			position: static;
		}
		.bar {
			flex-wrap: wrap;
			height: auto;
			padding-block: 8px 6px;
			row-gap: 6px;
		}
		.right {
			margin-left: auto;
		}
		nav {
			order: 3;
			flex-basis: 100%;
			margin-inline: -9px;
		}
	}
	@media (max-width: 420px) {
		/* Join stays; signing in is one tap away from it. */
		.right :global(.btn-ghost) {
			display: none;
		}
	}
</style>
