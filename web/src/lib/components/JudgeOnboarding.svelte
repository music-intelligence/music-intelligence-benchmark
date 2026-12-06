<script lang="ts">
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import { Dialog } from '@ark-ui/svelte/dialog';
	import { Portal } from '@ark-ui/svelte/portal';
	// The new judge's wizard, offered once after signing up:
	//   1. the community rules: the one required step (already done by a guest
	//      who agreed before their first battle);
	//   2. the profile: avatar, a few words, links;
	//   3. five judge-profile questions (the last, languages, by search), each optional, each first answer worth
	//      25 XP (the XP bursts into the header as it is earned);
	//   4. a finish screen with what to do first.
	// Closing it after the rules ("Later", Esc) keeps what was saved and stops
	// offering it; everything can be changed in Settings.
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { api, ApiError, type JudgeAnswers, type JudgeProfile, type Me, type Rules } from '#lib/api.ts';
	import { announce } from '#lib/achievements.svelte.ts';
	import { uploadAvatar, AVATAR_TYPES } from '#lib/avatar.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import JudgeQuestionField from '#lib/components/JudgeQuestionField.svelte';
	import LinksField from '#lib/components/LinksField.svelte';
	import RulesList from '#lib/components/RulesList.svelte';

	let { onclose }: { onclose: () => void } = $props();

	const me = $derived(page.data.me as Me);

	let profile = $state<JudgeProfile | null>(null);
	let rules = $state<Rules | null>(null);
	let answers = $state<JudgeAnswers>({});
	/** Show the answers on the public profile; private unless the judge turns it on. */
	let isPublic = $state(false);
	let bio = $state('');
	let links = $state<string[]>(['']);
	let step = $state(0);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let fileInput: HTMLInputElement | undefined = $state();
	/** XP when the wizard opened, for the finish screen. */
	let startXP = $state(0);

	$effect(() => {
		api<JudgeProfile>('/me/profile')
			.then((p) => {
				profile = p;
				answers = { ...p.answers };
				isPublic = p.public;
			})
			.catch(() => onclose());
		const m = page.data.me as Me;
		bio = m.bio;
		links = m.links.length ? [...m.links] : [''];
		startXP = m.xp.total;
	});
	// An Ark UI dialog, not a native modal <dialog>: the native top layer would hide the
	// XP burst that each answer sets off. Ark traps focus and handles Escape (as Later).

	const questions = $derived(profile?.questions ?? []);
	// Steps: rules, profile, one per question, then the finish screen.
	const total = $derived(2 + questions.length);
	const kind = $derived(step === 0 ? 'rules' : step === 1 ? 'profile' : step < total ? 'question' : 'finish');
	const q = $derived(kind === 'question' ? questions[step - 2] : null);
	const answered = $derived(questions.filter((x) => answers[x.id] !== undefined).length);

	async function run(fn: () => Promise<void>) {
		busy = true;
		error = null;
		try {
			await fn();
			return true;
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That could not be saved. Try again?';
			return false;
		} finally {
			busy = false;
		}
	}

	const agree = () =>
		run(async () => {
			if (!me.rulesAccepted) {
				await api('/me/rules', { method: 'POST', json: { version: rules!.version } });
				await invalidate('app:me');
			}
			step = 1;
		});

	const saveProfile = () =>
		run(async () => {
			const kept = links.map((l) => l.trim()).filter(Boolean);
			if (bio.trim() !== me.bio || JSON.stringify(kept) !== JSON.stringify(me.links)) {
				const saved = await api<Me>('/me', { method: 'PATCH', json: { bio, links: kept } });
				links = saved.links.length ? [...saved.links] : [''];
				await invalidate('app:me');
			}
		});

	const saveAnswers = (done: boolean) =>
		run(async () => {
			const clean = Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== undefined));
			const p = await api<JudgeProfile>('/me/profile', { method: 'PUT', json: { answers: clean, done, public: isPublic } });
			announce(p.earned);
			if (p.earned?.length || done) await invalidate('app:me');
		});

	async function next() {
		if (kind === 'profile' && !(await saveProfile())) return;
		if (kind === 'question' && !(await saveAnswers(step === total - 1))) return;
		step += 1;
	}

	async function onFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		await run(async () => {
			await uploadAvatar(file);
			await invalidate('app:me');
		});
		if (fileInput) fileInput.value = '';
	}

	/** Later (or Esc), once the rules are agreed: keep what was saved, stop offering the wizard. */
	async function later() {
		if (kind === 'rules' || busy) return;
		if (kind === 'profile' && !(await saveProfile())) return;
		if (kind !== 'finish' && !(await saveAnswers(true))) return;
		onclose();
	}

	function finish(href?: string) {
		onclose();
		if (href) goto(href);
	}

	const gained = $derived(Math.max(0, me.xp.total - startXP));
</script>

<Dialog.Root
	open
	closeOnInteractOutside={false}
	onOpenChange={(d) => {
		if (!d.open) later();
	}}
>
	<Portal>
		<Dialog.Backdrop class="onb-backdrop" />
		<Dialog.Positioner>
			<Dialog.Content class="onb-dialog" aria-labelledby="onb-title">
	{#if !profile}
		<p class="muted">Loading…</p>
	{:else if kind === 'finish'}
		<div class="finish">
			<div class="star" aria-hidden="true">✦</div>
			<p class="eyebrow">You're in</p>
			<h2 id="onb-title">Welcome to the jury, @{me.username}</h2>
			<p class="muted">
				{#if gained}You've already earned <strong class="xp">+{gained} XP</strong>: level {me.xp.level}, {me.xp.title}.{:else}Your profile is set
					up.{/if}
			</p>
			<div class="first card">
				{#if me.votes === 0}
					<p class="eyebrow">First thing to do</p>
					<p>
						<strong>Judge your first battle.</strong> Listen to two songs made from the same request and pick the one you prefer. It takes a
						couple of minutes and earns the <em>First battle</em> achievement.
					</p>
					<button class="btn btn-signal" onclick={() => finish('/battle')}>Judge your first battle →</button>
				{:else}
					<p class="eyebrow">Next</p>
					<p>
						<strong>Keep judging.</strong> Every battle adds to the public leaderboards; 10, 100 and 1,000 battles earn achievements.
					</p>
					<button class="btn btn-signal" onclick={() => finish('/battle')}>Next battle →</button>
				{/if}
			</div>
			<p class="also">
				Or look around: <a href="/benchmarks" onclick={() => finish()}>Benchmarks</a> ·
				<a href="/catalog" onclick={() => finish()}>Catalog</a> · <a href="/u/{me.username}" onclick={() => finish()}>Your profile</a>
			</p>
		</div>
	{:else}
		<div class="head">
			<p class="eyebrow">Welcome, judge · step {step + 1} of {total}</p>
			<div class="progress" aria-hidden="true">
				{#each Array(total) as _, i (i)}
					<span class:done={i < step} class:here={i === step}></span>
				{/each}
			</div>
		</div>

		<div class="body">
			{#if kind === 'rules'}
				<h2 id="onb-title">The community rules</h2>
				<p class="muted">The one step you can't skip: a fair benchmark needs fair judges.</p>
				<RulesList bind:rules />
				{#if me.rulesAccepted}<p class="success small">✓ You agreed to these before your first battle.</p>{/if}
			{:else if kind === 'profile'}
				<h2 id="onb-title">Your profile</h2>
				<p class="muted">How other judges see you. All optional.</p>
				<div class="avatar-row">
					<Avatar username={me.username} url={me.avatarUrl} size={72} />
					<button type="button" class="btn btn-sm" onclick={() => fileInput?.click()} disabled={busy}>
						{me.avatarUrl ? 'Change picture' : 'Add a picture'}
					</button>
					<input bind:this={fileInput} class="visually-hidden" type="file" accept={AVATAR_TYPES} onchange={onFile} />
				</div>
				<label for="onb-bio">A few words about you</label>
				<textarea id="onb-bio" rows="3" maxlength="500" bind:value={bio} placeholder="What do you listen to? What do you play?"></textarea>
				<p class="label">Links <span class="hint">· your website, X, Spotify, RateYourMusic…</span></p>
				<LinksField bind:links />
			{:else if q}
				<h2 id="onb-title" class="visually-hidden">Get to know your ears</h2>
				<p class="muted lead">
					<strong>Get to know your ears.</strong> Optional questions that help compare how different listeners hear music AI; for that they
					are only ever used in aggregate.
				</p>
				{#key q.id}
					<JudgeQuestionField question={q} bind:value={answers[q.id]} />
				{/key}
				<p class="reward mono">+25 XP for answering · {answered}/{questions.length} answered</p>
				<div class="public">
					<Checkbox
						card
						bind:checked={isPublic}
						label="Show my answers on my profile"
						hint="{isPublic ? 'Anyone can see them on your public profile.' : 'Off: only you see them.'} You can change this in Settings."
					/>
				</div>
			{/if}
		</div>

		{#if error}<p class="error">{error}</p>{/if}
		<div class="actions">
			{#if kind !== 'rules'}<button class="btn btn-ghost" onclick={later} disabled={busy}>Later</button>{/if}
			<span class="grow"></span>
			{#if step > 1}<button class="btn" onclick={() => (step -= 1)} disabled={busy}>Back</button>{/if}
			{#if kind === 'rules'}
				<button class="btn btn-primary" onclick={agree} disabled={busy || !rules}>{me.rulesAccepted ? 'Next' : 'I agree'}</button>
			{:else if q && answers[q.id] === undefined}
				<button class="btn btn-primary" onclick={next} disabled={busy}>Skip</button>
			{:else}
				<button class="btn btn-primary" onclick={next} disabled={busy}>{step === total - 1 ? 'Finish' : 'Next'}</button>
			{/if}
		</div>
	{/if}
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog.Root>

<style>
	:global(.onb-backdrop) {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: color-mix(in srgb, var(--bg) 60%, transparent);
		backdrop-filter: blur(3px);
	}
	:global(.onb-dialog) {
		position: fixed;
		z-index: 51;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		max-height: calc(100vh - 32px);
		overflow: auto;
		outline: none;
		width: min(580px, calc(100vw - 32px));
		padding: 30px;
		border: 1px solid var(--line);
		border-radius: 20px;
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	h2 {
		margin: 0 0 6px;
		font-size: 1.7rem;
	}
	.muted {
		color: var(--muted);
		font-size: 0.92rem;
	}
	.body > .muted {
		margin: 0 0 18px;
	}
	.lead {
		margin: 0 0 20px;
	}
	.lead strong {
		color: var(--ink);
	}
	.progress {
		display: flex;
		gap: 6px;
		margin: 10px 0 24px;
	}
	.progress span {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		transition: background 0.3s;
	}
	.progress span.done {
		background: var(--signal);
	}
	.progress span.here {
		background: color-mix(in srgb, var(--signal) 45%, transparent);
	}
	.body {
		min-height: 200px;
	}
	.avatar-row {
		display: flex;
		gap: 16px;
		align-items: center;
		margin-bottom: 18px;
	}
	label,
	.label {
		display: block;
		font-weight: 600;
		font-size: 0.92rem;
		margin: 0 0 6px;
	}
	.label {
		margin-top: 16px;
	}
	.hint {
		font-weight: 400;
	}
	.reward {
		margin: 16px 0 0;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.public {
		margin-top: 18px;
	}
	.small {
		font-size: 0.88rem;
	}
	.actions {
		display: flex;
		gap: 8px;
		align-items: center;
		margin-top: 24px;
	}
	.grow {
		flex: 1;
	}
	.finish {
		text-align: center;
	}
	.star {
		font-size: 3rem;
		line-height: 1;
		color: var(--signal);
		animation: pop 0.7s cubic-bezier(0.2, 1.4, 0.4, 1);
	}
	.finish h2 {
		font-size: 2rem;
	}
	.xp {
		color: var(--signal);
	}
	.first {
		text-align: left;
		margin: 22px 0 16px;
	}
	.first p {
		margin: 0 0 12px;
	}
	.also {
		font-size: 0.9rem;
		color: var(--muted);
		margin: 0;
	}
	@keyframes pop {
		from {
			transform: scale(0.3) rotate(-30deg);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.star {
			animation: none;
		}
	}
</style>
