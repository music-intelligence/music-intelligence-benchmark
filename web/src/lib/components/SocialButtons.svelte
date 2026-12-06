<script lang="ts">
	// "Continue with Google / GitHub / Spotify": plain links, since signing in
	// leaves this site for the provider's own page and comes back.
	import type { SocialProvider } from '#lib/api.ts';
	import GithubIcon from '~icons/iconoir/github';
	import GoogleIcon from '~icons/iconoir/google';
	import SpotifyIcon from '~icons/iconoir/spotify';

	let { providers, next = '/', verb = 'Continue with' }: { providers: SocialProvider[]; next?: string; verb?: string } = $props();
	const ICONS = { github: GithubIcon, google: GoogleIcon, spotify: SpotifyIcon };
	const href = (id: string) => `/api/auth/social/${id}/start?next=${encodeURIComponent(next)}`;
</script>

{#if providers.length}
	<div class="social">
		{#each providers as p (p.id)}
			{@const Icon = ICONS[p.id]}
			<a class="btn social-btn" href={href(p.id)} data-sveltekit-reload><Icon aria-hidden="true" />{verb} {p.name}</a>
		{/each}
	</div>
{/if}

<style>
	.social {
		display: grid;
		gap: 8px;
	}
	.social-btn {
		justify-content: center;
		gap: 10px;
		width: 100%;
	}
	.social-btn :global(svg) {
		width: 18px;
		height: 18px;
	}
</style>
