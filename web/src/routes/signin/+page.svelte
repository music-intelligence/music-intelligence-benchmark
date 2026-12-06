<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import { page } from '$app/state';
	import { goto, invalidateAll } from '$app/navigation';
	import { passkeyError, safeNext, signIn } from '#lib/passkeys.ts';
	import SocialButtons from '#lib/components/SocialButtons.svelte';

	let { data } = $props();
	const next = $derived(safeNext(page.url.searchParams.get('next')));
	/** Back from GitHub, Google or Spotify without signing in. */
	const SOCIAL_ERRORS: Record<string, string> = {
		cancelled: 'Signing in was cancelled. Try again, or use another way below.',
		expired: 'That sign-in took too long or was opened in another browser. Please try again.',
		provider: 'That sign-in did not work. Please try again, or use another way.'
	};
	const socialError = $derived(SOCIAL_ERRORS[page.url.searchParams.get('error') ?? ''] ?? null);

	let busy = $state(false);
	let error = $state<string | null>(null);

	async function go() {
		busy = true;
		error = null;
		try {
			await signIn();
			await invalidateAll();
			goto(next);
		} catch (e) {
			error = passkeyError(e);
		} finally {
			busy = false;
		}
	}
</script>

<Seo title="Sign in" noindex />

<div class="auth wrap">
	<div class="card box">
		<p class="eyebrow">Welcome back</p>
		<h1>Sign in</h1>
		{#if page.url.searchParams.get('link') === 'expired'}
			<p class="error">That sign-in link has expired or was already used. Ask an editor for a new one.</p>
		{/if}
		{#if socialError}<p class="error" role="alert">{socialError}</p>{/if}
		<p class="muted">Use the passkey you saved when you joined, or the account you joined with.</p>
		<button class="btn btn-primary submit" onclick={go} disabled={busy}>
			{busy ? 'Waiting for your passkey…' : 'Sign in with passkey'}
		</button>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if data.providers.length}
			<p class="or"><span>or</span></p>
			<SocialButtons providers={data.providers} {next} />
		{/if}
		<p class="switch">New here? <a href="/signup{page.url.search}">Create an account</a></p>
	</div>
</div>

<style>
	.auth {
		display: grid;
		place-items: center;
		padding-top: 64px;
	}
	.box {
		width: min(460px, 100%);
		padding: 32px;
	}
	h1 {
		font-size: 2.4rem;
	}
	.muted {
		color: var(--ink-2);
	}
	.submit {
		width: 100%;
		margin-top: 14px;
	}
	.or {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 20px 0 14px;
		color: var(--muted);
		font-size: 0.85rem;
	}
	.or::before,
	.or::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--line);
	}
	.switch {
		margin: 20px 0 0;
		font-size: 0.92rem;
		color: var(--muted);
	}
</style>
