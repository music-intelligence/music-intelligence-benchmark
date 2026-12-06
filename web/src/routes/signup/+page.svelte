<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import { page } from '$app/state';
	import { goto, invalidateAll } from '$app/navigation';
	import { browserSupportsWebAuthn } from '@simplewebauthn/browser';
	import { api, ApiError, type PendingSignup } from '#lib/api.ts';
	import { passkeyError, register, safeNext } from '#lib/passkeys.ts';
	import SocialButtons from '#lib/components/SocialButtons.svelte';

	let { data } = $props();
	const next = $derived(safeNext(page.url.searchParams.get('next')));
	/** Back from GitHub, Google or Spotify as a new judge: only a username is missing. */
	const via = $derived(page.url.searchParams.get('with'));
	let pending = $state<PendingSignup | null>(null);
	let pendingGone = $state(false);
	$effect(() => {
		if (!via) return;
		api<PendingSignup>('/auth/pending')
			.then((p) => {
				pending = p;
				if (p.suggested && !username) username = p.suggested;
			})
			.catch(() => (pendingGone = true));
	});

	let username = $state('');
	let check = $state<{ username: string; available: boolean; reason?: string } | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let supported = $state(true);
	let timer: ReturnType<typeof setTimeout>;
	/** A guest registering keeps its account: history and votes come along and start counting. */
	const guest = $derived(page.data.me?.kind === 'guest' ? page.data.me : null);

	const name = $derived(username.trim().toLowerCase());
	const canSubmit = $derived(!!check && check.username === name && check.available && !busy);

	$effect(() => {
		supported = browserSupportsWebAuthn();
	});

	$effect(() => {
		const n = name;
		clearTimeout(timer);
		check = null;
		if (!n) return;
		timer = setTimeout(async () => {
			try {
				const res = await api<{ username: string; available: boolean; reason?: string }>(`/usernames/${encodeURIComponent(n)}`);
				if (res.username === name) check = res;
			} catch {
				/* ignore; the server re-checks on submit */
			}
		}, 250);
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!canSubmit) return;
		busy = true;
		error = null;
		try {
			let to = next;
			if (pending) {
				const res = await api<{ username: string; next: string }>('/auth/pending', { method: 'POST', json: { username: name } });
				to = safeNext(res.next);
			} else {
				await register(name);
			}
			// Ask the judge questionnaire next, even over a battle (see +layout.svelte).
			sessionStorage.setItem('mib:joined', '1');
			await invalidateAll();
			goto(to);
		} catch (err) {
			error = pending ? (err instanceof ApiError ? err.message : 'That did not work. Please try again.') : passkeyError(err);
		} finally {
			busy = false;
		}
	}
</script>

<Seo title="Join as a judge" description="Join the Music Intelligence Benchmark as a judge: listen to blind battles between music AI systems, shape public rankings and discover your own taste." />

<div class="auth wrap">
	<div class="card box">
		<p class="eyebrow">Become a judge</p>
		<h1>{guest ? 'Register to keep your votes' : 'Create your account'}</h1>
		{#if guest}
			<p class="keep">
				{#if guest.votes}Your {guest.votes} guest vote{guest.votes === 1 ? '' : 's'} and battle history move to the new account and
					start counting in the leaderboards.{:else}The battles you started as a guest move to the new account.{/if}
			</p>
		{/if}
		{#if via && pendingGone}
			<p class="error">That sign-in took too long. <a href="/signup{next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}">Start again</a>.</p>
		{:else if pending}
			<p class="muted">
				You're signed in with {pending.providerName}{pending.account ? ` as ${pending.account}` : ''}. Pick the username judges will see; next
				time, just continue with {pending.providerName}.
			</p>
		{:else if !via}
			<p class="muted">
				Pick a username and save a passkey on this device. No password and no email: your device's screen lock (Face ID, Touch ID,
				Windows Hello or a security key) is how you sign in.
			</p>
		{/if}
		{#if !supported && !via}
			<p class="error">This browser does not support passkeys. Try a recent version of Safari, Chrome, Edge or Firefox.</p>
		{/if}
		{#if !(via && pendingGone)}
			<form onsubmit={submit}>
				<label for="username">Username</label>
				<div class="field">
					<span class="at">@</span>
					<input
						id="username"
						type="text"
						bind:value={username}
						autocomplete="username webauthn"
						autocapitalize="none"
						spellcheck="false"
						maxlength="24"
						placeholder="your-name"
						required
					/>
				</div>
				<p class="hint" aria-live="polite">
					{#if !name}
						3–24 characters: lowercase letters, digits, - and _. Shown on your public profile; it can't be changed later.
					{:else if !check}
						Checking…
					{:else if check.available}
						<span class="success">@{check.username} is available.</span>
					{:else}
						<span class="error">{check.reason}</span>
					{/if}
				</p>
				<button class="btn btn-primary submit" disabled={!canSubmit || (via ? !pending : !supported)}>
					{#if via}{busy ? 'Joining…' : 'Join'}{:else}{busy ? 'Waiting for your passkey…' : 'Create passkey & join'}{/if}
				</button>
				{#if error}<p class="error" role="alert">{error}</p>{/if}
			</form>
		{/if}
		{#if !via && data.providers.length}
			<p class="or"><span>or</span></p>
			<SocialButtons providers={data.providers} {next} />
		{/if}
		<p class="switch">Already have an account? <a href="/signin{next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}">Sign in</a></p>
	</div>
</div>

<style>
	.keep {
		font-weight: 600;
	}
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
	form {
		margin-top: 22px;
	}
	.field {
		position: relative;
	}
	.at {
		position: absolute;
		left: 13px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--muted);
	}
	.field input {
		padding-left: 30px;
	}
	.submit {
		width: 100%;
		margin-top: 16px;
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
