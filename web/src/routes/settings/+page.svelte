<script lang="ts">
	import ChoiceCards from '#lib/components/ui/ChoiceCards.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Seo from '#lib/components/Seo.svelte';
	import { goto, invalidate, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api, ApiError, type JudgeAnswers, type JudgeProfile, type Me, type TasteVisibility } from '#lib/api.ts';
	import { announce } from '#lib/achievements.svelte.ts';
	import { uploadAvatar, AVATAR_TYPES } from '#lib/avatar.ts';
	import LinksField from '#lib/components/LinksField.svelte';
	import JudgeQuestionField from '#lib/components/JudgeQuestionField.svelte';
	import { addPasskey, passkeyError } from '#lib/passkeys.ts';
	import Avatar from '#lib/components/Avatar.svelte';

	let { data } = $props();
	const me = $derived(data.me!);

	let bio = $state('');
	let links = $state<string[]>([]);
	let answers = $state<JudgeAnswers>({});
	let answersPublic = $state(false);
	let bioInit = false;
	$effect(() => {
		if (!bioInit && data.me) {
			bio = data.me.bio;
			links = data.me.links.length ? [...data.me.links] : [''];
			answers = { ...(data.profile?.answers ?? {}) };
			answersPublic = data.profile?.public ?? false;
			bioInit = true;
		}
	});

	// ── links ──
	let linksMsg = $state<{ ok: boolean; text: string } | null>(null);
	let savingLinks = $state(false);
	const linksChanged = $derived(JSON.stringify(links.filter((l) => l.trim())) !== JSON.stringify(me.links));
	async function saveLinks(e: SubmitEvent) {
		e.preventDefault();
		savingLinks = true;
		linksMsg = null;
		try {
			const saved = await api<Me>('/me', { method: 'PATCH', json: { links } });
			links = saved.links.length ? [...saved.links] : [''];
			await invalidate('app:me');
			linksMsg = { ok: true, text: 'Saved.' };
		} catch (err) {
			linksMsg = { ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' };
		} finally {
			savingLinks = false;
		}
	}

	// ── favourite models privacy ──
	const visibilities: { id: TasteVisibility; label: string; hint: string }[] = [
		{ id: 'full', label: 'Fully visible', hint: 'Every system, with your wins, ties and losses.' },
		{ id: 'aggregate', label: 'Only aggregated', hint: 'Totals for open-weights and closed systems, no model named.' },
		{ id: 'hidden', label: 'Hidden', hint: 'Nothing on your profile. Your votes still count in the leaderboards.' }
	];
	let visMsg = $state<string | null>(null);
	async function setVisibility(v: TasteVisibility) {
		visMsg = null;
		try {
			await api<Me>('/me', { method: 'PATCH', json: { tasteVisibility: v } });
			await invalidate('app:me');
		} catch (err) {
			visMsg = err instanceof ApiError ? err.message : 'Could not save.';
		}
	}

	// ── judge profile ──
	let profileMsg = $state<{ ok: boolean; text: string } | null>(null);
	let savingProfile = $state(false);
	const clean = (a: JudgeAnswers) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
	const profileChanged = $derived(
		JSON.stringify(clean(answers)) !== JSON.stringify(data.profile?.answers ?? {}) || answersPublic !== (data.profile?.public ?? false)
	);
	async function saveProfile(e: SubmitEvent) {
		e.preventDefault();
		savingProfile = true;
		profileMsg = null;
		try {
			const p = await api<JudgeProfile>('/me/profile', { method: 'PUT', json: { answers: clean(answers), done: true, public: answersPublic } });
			announce(p.earned);
			await Promise.all([invalidate('app:me'), invalidate('app:profile')]);
			profileMsg = { ok: true, text: p.earned?.length ? `Saved: +${p.earned.reduce((n, a) => n + a.xp, 0)} XP.` : 'Saved.' };
		} catch (err) {
			profileMsg = { ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' };
		} finally {
			savingProfile = false;
		}
	}
	const earned = (code: string) => me.achievements.some((a) => a.code === code);

	let savingBio = $state(false);
	let bioMsg = $state<{ ok: boolean; text: string } | null>(null);
	let avatarBusy = $state(false);
	let avatarMsg = $state<string | null>(null);
	let keyMsg = $state<{ ok: boolean; text: string } | null>(null);
	let fileInput: HTMLInputElement | undefined = $state();

	async function saveBio(e: SubmitEvent) {
		e.preventDefault();
		savingBio = true;
		bioMsg = null;
		try {
			await api<Me>('/me', { method: 'PATCH', json: { bio } });
			await invalidate('app:me');
			bioMsg = { ok: true, text: 'Saved.' };
		} catch (err) {
			bioMsg = { ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' };
		} finally {
			savingBio = false;
		}
	}

	async function onFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		avatarBusy = true;
		avatarMsg = null;
		try {
			await uploadAvatar(file);
			await invalidate('app:me');
		} catch (err) {
			avatarMsg = err instanceof ApiError ? err.message : 'That image could not be used.';
		} finally {
			avatarBusy = false;
			if (fileInput) fileInput.value = '';
		}
	}

	async function removeAvatar() {
		avatarBusy = true;
		try {
			await api<Me>('/me/avatar', { method: 'DELETE' });
			await invalidate('app:me');
		} finally {
			avatarBusy = false;
		}
	}

	async function newPasskey() {
		keyMsg = null;
		try {
			await addPasskey();
			await invalidate('app:passkeys');
			keyMsg = { ok: true, text: 'Passkey added.' };
		} catch (err) {
			keyMsg = { ok: false, text: passkeyError(err) };
		}
	}

	async function removePasskey(id: string) {
		keyMsg = null;
		try {
			await api(`/me/passkeys/${id}`, { method: 'DELETE' });
			await invalidate('app:passkeys');
		} catch (err) {
			keyMsg = { ok: false, text: err instanceof ApiError ? err.message : 'Could not remove the passkey.' };
		}
	}

	/** Ways to sign in: never remove the last one. */
	const signIns = $derived(data.passkeys.length + data.identities.length);
	const linkable = $derived(data.providers.filter((p) => !data.identities.some((i) => i.provider === p.id)));
	/** Back from linking an account at GitHub, Google or Spotify. */
	const LINK_MESSAGES: Record<string, { ok: boolean; text: string }> = {
		linked: { ok: true, text: 'Account linked: you can now sign in with it.' },
		taken: { ok: false, text: 'That account is already linked to another judge.' },
		one: { ok: false, text: 'You already have an account linked there. Unlink it first to link another.' },
		cancelled: { ok: false, text: 'Linking was cancelled.' }
	};
	let idMsg = $state<{ ok: boolean; text: string } | null>(null);
	$effect(() => {
		idMsg = LINK_MESSAGES[page.url.searchParams.get('social') ?? ''] ?? null;
	});
	async function unlink(provider: string) {
		idMsg = null;
		try {
			await api(`/me/identities/${provider}`, { method: 'DELETE' });
			await invalidate('app:identities');
		} catch (err) {
			idMsg = { ok: false, text: err instanceof ApiError ? err.message : 'Could not unlink the account.' };
		}
	}

	let connMsg = $state<string | null>(null);
	async function disconnect(id: string) {
		connMsg = null;
		try {
			await api(`/me/connections/${id}`, { method: 'DELETE' });
			await invalidate('app:connections');
		} catch (err) {
			connMsg = err instanceof ApiError ? err.message : 'Could not disconnect the app.';
		}
	}

	async function signOut() {
		await api('/auth/logout', { method: 'POST' });
		await invalidateAll();
		goto('/');
	}

	const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'never');
</script>

<Seo title="Settings" noindex />

<div class="wrap page">
	<p class="eyebrow">Settings</p>
	<h1>@{me.username}</h1>
	<p class="muted">Your username is permanent. Everything else here can be changed. <a href="/u/{me.username}">View public profile</a></p>

	<section class="card">
		<h3>Avatar</h3>
		<div class="avatar-row">
			<Avatar username={me.username} url={me.avatarUrl} size={88} />
			<div class="col">
				<div class="row">
					<button class="btn btn-sm" onclick={() => fileInput?.click()} disabled={avatarBusy}>
						{avatarBusy ? 'Uploading…' : me.avatarUrl ? 'Change image' : 'Upload image'}
					</button>
					{#if me.avatarUrl}<button class="btn btn-sm btn-ghost" onclick={removeAvatar} disabled={avatarBusy}>Remove</button>{/if}
				</div>
				<p class="hint">PNG, JPEG, WebP or GIF. It is cropped to a square and resized to 256 px in your browser.</p>
				{#if avatarMsg}<p class="error">{avatarMsg}</p>{/if}
			</div>
			<input bind:this={fileInput} class="visually-hidden" type="file" accept={AVATAR_TYPES} onchange={onFile} />
		</div>
	</section>

	<section class="card">
		<h3>Profile description</h3>
		<form onsubmit={saveBio}>
			<label class="visually-hidden" for="bio">Description</label>
			<textarea id="bio" rows="4" maxlength="500" bind:value={bio} placeholder="What do you listen to? What do you play?"></textarea>
			<div class="row between">
				<span class="hint">{bio.length}/500 · plain text</span>
				<button class="btn btn-sm btn-primary" disabled={savingBio || bio === me.bio}>{savingBio ? 'Saving…' : 'Save'}</button>
			</div>
			{#if bioMsg}<p class={bioMsg.ok ? 'success' : 'error'}>{bioMsg.text}</p>{/if}
		</form>
	</section>

	<section class="card">
		<h3>Links</h3>
		<p class="muted small">Your website or accounts elsewhere: X, Spotify, RateYourMusic, Bandcamp, SoundCloud… Shown on your profile.</p>
		<form onsubmit={saveLinks}>
			<LinksField bind:links />
			<div class="row between">
				<span></span>
				<button class="btn btn-sm btn-primary" disabled={savingLinks || !linksChanged}>{savingLinks ? 'Saving…' : 'Save'}</button>
			</div>
			{#if linksMsg}<p class={linksMsg.ok ? 'success' : 'error'}>{linksMsg.text}</p>{/if}
		</form>
	</section>

	<section class="card">
		<h3>Favourite models on your profile</h3>
		<p class="muted small">Who can see which systems you prefer. You always see all of it yourself.</p>
		<ChoiceCards
			label="Favourite models on your profile"
			name="vis"
			value={me.tasteVisibility}
			options={visibilities.map((v) => ({ value: v.id, label: v.label, hint: v.hint }))}
			onchange={(v) => setVisibility(v as TasteVisibility)}
		/>
		{#if visMsg}<p class="error">{visMsg}</p>{/if}
	</section>

	{#if data.profile}
		<section class="card">
			<h3>Judge profile</h3>
			<p class="muted small">
				They help compare how different listeners hear music AI, used for that only in aggregate. Each first answer earns 25 XP.
			</p>
			<form onsubmit={saveProfile} class="questions">
				{#each data.profile.questions as q (q.id)}
					<div class="q">
						<JudgeQuestionField question={q} bind:value={answers[q.id]} />
						<p class="hint">{earned(q.achievement) ? '✓ Achievement earned' : '+25 XP'}</p>
					</div>
				{/each}
				<Checkbox
					card
					bind:checked={answersPublic}
					label="Show my answers on my profile"
					hint={answersPublic ? 'Anyone can see them on your public profile.' : 'Off: only you see them.'}
				/>
				<div class="row between">
					<span></span>
					<button class="btn btn-sm btn-primary" disabled={savingProfile || !profileChanged}>{savingProfile ? 'Saving…' : 'Save answers'}</button>
				</div>
				{#if profileMsg}<p class={profileMsg.ok ? 'success' : 'error'}>{profileMsg.text}</p>{/if}
			</form>
		</section>
	{/if}

	<section class="card">
		<h3>Passkeys</h3>
		{#if page.url.searchParams.has('link')}
			<p class="notice">You signed in with a one-time link. Add a passkey for this site now: the link works only once.</p>
		{/if}
		<p class="muted small">Add a passkey on another device so you can still sign in if you lose this one.</p>
		<ul class="keys">
			{#each data.passkeys as k (k.id)}
				<li>
					<div>
						<strong>{k.name}</strong>
						<p class="hint">Added {date(k.createdAt)} · last used {date(k.lastUsedAt)}</p>
					</div>
					{#if signIns > 1}
						<button class="btn btn-sm btn-ghost" onclick={() => removePasskey(k.id)}>Remove</button>
					{/if}
				</li>
			{/each}
		</ul>
		<button class="btn btn-sm" onclick={newPasskey}>Add a passkey</button>
		{#if keyMsg}<p class={keyMsg.ok ? 'success' : 'error'}>{keyMsg.text}</p>{/if}
	</section>

	{#if me.kind === 'person' && (data.identities.length || data.providers.length)}
		<section class="card">
			<h3>Linked accounts</h3>
			<p class="muted small">Sign in with your GitHub, Google or Spotify account instead of a passkey. MIB keeps only the account's id and name, never your email.</p>
			{#if data.identities.length}
				<ul class="keys">
					{#each data.identities as i (i.provider)}
						<li>
							<div>
								<strong>{i.name}</strong>{#if i.account}<span class="muted"> · {i.account}</span>{/if}
								<p class="hint">Linked {date(i.createdAt)} · last used {date(i.lastUsedAt)}</p>
							</div>
							{#if signIns > 1}
								<button class="btn btn-sm btn-ghost" onclick={() => unlink(i.provider)}>Unlink</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if linkable.length}
				<div class="link-row">
					{#each linkable as p (p.id)}
						<a class="btn btn-sm" href="/api/auth/social/{p.id}/start?link=1" data-sveltekit-reload>Link {p.name}</a>
					{/each}
				</div>
			{/if}
			{#if idMsg}<p class={idMsg.ok ? 'success' : 'error'}>{idMsg.text}</p>{/if}
		</section>
	{/if}

	<section class="card">
		<h3>Connected apps</h3>
		<p class="muted small">
			Chat apps such as ChatGPT can judge battles through MCP once you approve them. Add <code>{page.url.origin}/api/mcp</code> as a
			custom MCP server with OAuth.
		</p>
		{#if data.connections.length}
			<ul class="keys">
				{#each data.connections as c (c.id)}
					<li>
						<div>
							<strong>{c.app}</strong> as @{c.account}{c.kind === 'service' ? ' (AI judge)' : ''}
							<p class="hint">Connected {date(c.createdAt)} · last used {date(c.lastUsedAt)}</p>
						</div>
						<button class="btn btn-sm btn-ghost" onclick={() => disconnect(c.id)}>Disconnect</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">No apps connected.</p>
		{/if}
		{#if connMsg}<p class="error">{connMsg}</p>{/if}
	</section>

	<button class="btn" onclick={signOut}>Sign out</button>
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 680px;
		display: grid;
		gap: 14px;
	}
	.page > h1,
	.page > p {
		margin: 0;
	}
	.page > button {
		justify-self: start;
		margin-top: 8px;
	}
	h3 {
		margin-top: 0;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.92rem;
	}
	.avatar-row {
		display: flex;
		gap: 18px;
		align-items: center;
	}
	.row {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.between {
		justify-content: space-between;
		margin-top: 8px;
	}
	.questions {
		display: grid;
		gap: 22px;
		margin-top: 16px;
	}
	.q .hint {
		margin: 8px 0 0;
	}
	.keys {
		list-style: none;
		padding: 0;
		margin: 0 0 12px;
	}
	.keys li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 10px 0;
		border-bottom: 1px solid var(--line);
	}
	.keys .hint {
		margin: 2px 0 0;
	}
	.link-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
