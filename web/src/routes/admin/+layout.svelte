<script lang="ts">
	import { page } from '$app/state';

	let { children } = $props();
	const tabs = [
		{ href: '/admin', label: 'Battle log' },
		{ href: '/admin/briefs', label: 'Briefs' },
		{ href: '/admin/takes', label: 'Takes' },
		{ href: '/admin/planner', label: 'Planner' },
		{ href: '/admin/users', label: 'Users' }
	];
	const on = (href: string) =>
		href === '/admin' ? page.url.pathname === '/admin' : page.url.pathname === href || page.url.pathname.startsWith(href + '/');
</script>

<div class="wrap admin-bar">
	<span class="mono label">Admin</span>
	<nav aria-label="Admin">
		{#each tabs as t (t.href)}
			<a href={t.href} class:on={on(t.href)} aria-current={on(t.href) ? 'page' : undefined}>{t.label}</a>
		{/each}
	</nav>
</div>

{@render children()}

<style>
	.admin-bar {
		display: flex;
		align-items: center;
		gap: 14px;
		padding-top: 22px;
		flex-wrap: wrap;
	}
	.label {
		color: var(--muted);
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	nav {
		display: flex;
		gap: 4px;
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 3px;
		background: var(--surface);
	}
	nav a {
		text-decoration: none;
		padding: 5px 14px;
		border-radius: 999px;
		color: var(--ink-2);
		font-size: 0.9rem;
	}
	nav a:hover {
		background: var(--surface-2);
	}
	nav a.on {
		color: var(--ink);
		background: var(--surface-2);
		font-weight: 600;
	}
</style>
