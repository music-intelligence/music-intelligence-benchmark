<script lang="ts">
	import MusicText from '#lib/components/MusicText.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { page } from '$app/state';
	import { invalidate, replaceState } from '$app/navigation';
	import { api, ApiError, battleHref, type Battle, type Experiment, type PublicBattle, type Reveal, type TasteBoard } from '#lib/api.ts';
	import { clearBattleState, loadBattleState, saveBattleState, type BattleState } from '#lib/battleState.ts';
	import Taste from '#lib/components/Taste.svelte';
	import { announce } from '#lib/achievements.svelte.ts';
	import GuestNotice from '#lib/components/GuestNotice.svelte';
	import BattleIntro from '#lib/components/BattleIntro.svelte';
	import Player from '#lib/components/Player.svelte';
	import JudgeGuide from '#lib/components/JudgeGuide.svelte';
	import ScoreNotation from '#lib/components/ScoreNotation.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { Toggle } from '@ark-ui/svelte/toggle';
	import { ToggleGroup } from '@ark-ui/svelte/toggle-group';
	import BattlePrefsPanel from '#lib/components/BattlePrefs.svelte';
	import BattleSkeleton from '#lib/components/BattleSkeleton.svelte';
	import { DEFAULT_PREFS, isDefault, linkRequest, loadPrefs, savePrefs, toRequest, type BattleOptions, type BattlePrefs, type Category } from '#lib/battlePrefs.ts';

	/**
	 * A battle to resume (opened at /battle/<id>); without one, the battle the judge
	 * was on in this browser comes back, else the next is dealt. voted: that battle
	 * was already voted on and the judge was looking at its reveal.
	 */
	let { initial = null, voted = null }: { initial?: Battle | null; voted?: PublicBattle | null } = $props();

	// svelte-ignore state_referenced_locally
	let battle = $state<Battle | null>(initial);
	let reveal = $state<Reveal | null>(null);
	let choice = $state<string | null>(null); // a, b, tie or both_bad: picked before submitting
	let reasons = $state<string[]>([]);
	/** Why, in the judge's own words; optional, read only by editors. */
	let comment = $state('');
	let commentOpen = $state(false);
	let adherence = $state<string | null>(null); // which follows the request more closely
	let listenA = $state(0);
	let listenB = $state(0);
	/** What was played of each side and where each playhead is, so a reload carries on there. */
	let heardA = $state<[number, number][]>([]);
	let heardB = $state<[number, number][]>([]);
	/** Every stretch played of each track, in order (seeks, replays, side switches): sent with the vote. */
	let trailA = $state<[number, number, number][]>([]);
	let trailB = $state<[number, number, number][]>([]);
	let trailMix = $state<[number, number, number][]>([]);
	let timeA = $state(0);
	let timeB = $state(0);
	/** Sides marked unlistenable: the other side wins (both: both are bad), no more listening needed. */
	let flagA = $state(false);
	let flagB = $state(false);
	let loading = $state(false);
	let message = $state<string | null>(null);
	let sending = $state(false);
	let votesThisSession = $state(0);
	/** The judge's own ranking in this battle's benchmark, refreshed after each vote. */
	let taste = $state<TasteBoard[] | null>(null);
	/** Without an account, a guest is made on the first visit (votes kept, never rated). */
	let startingGuest = $state(false);
	let playerA: Player | undefined = $state();
	let playerB: Player | undefined = $state();
	let playerMix: Player | undefined = $state();
	let lyricsOpen = $state(false);
	let lastSide: 'a' | 'b' = 'a'; // the side Space and the arrows act on

	/** Which battles to deal (see #lib/battlePrefs.ts). Read in the browser before the first battle. */
	let prefs = $state<BattlePrefs>({ ...DEFAULT_PREFS });
	let prefsRead = false;
	/** The categories collecting votes (one per task with an active experiment), mixed unless the judge narrows them. */
	let categories = $state<Category[]>([]);
	let categoriesLoaded: Promise<void> | null = null;
	function loadCategories() {
		categoriesLoaded ??= api<{ experiment: Experiment }[]>('/experiments')
			.then((list) => {
				const seen = new Map<string, Category>();
				for (const { experiment: e } of list)
					if (e.status === 'active' && e.kind !== 'reference' && !seen.has(e.taskId)) seen.set(e.taskId, { id: e.taskId, title: e.task, family: e.family });
				categories = [...seen.values()];
			})
			.catch(() => {});
		return categoriesLoaded;
	}
	/** New preferences deal a new battle that follows them, like New battle: an unanswered one is put back, not skipped. */
	function setPrefs(next_: BattlePrefs) {
		if (loading || sending) return;
		prefs = next_;
		savePrefs(next_);
		leave('put-back');
	}

	/** The last battle's question and task stay up while the next one loads, so the heading doesn't flicker. */
	let shown = $state<{ question: string; task: string } | null>(null);
	$effect(() => {
		if (battle) shown = { question: battle.protocol.question, task: battle.task };
	});

	const need = $derived(battle?.protocol.rules.require_listen_seconds ?? 0);
	const flagAfter = $derived(battle?.protocol.rules.unlistenable_listen_seconds);
	const unlistenable = $derived(flagA && flagB ? 'both' : flagA ? 'a' : flagB ? 'b' : null);
	const ready = $derived(!!unlistenable || (listenA >= need && listenB >= need));
	const needsAdherence = $derived(!!battle?.protocol.secondary);
	const canSubmit = $derived(!!choice && (!needsAdherence || !!adherence) && ready && !sending && !reveal);
	// What still stands between the judge and Submit, in plain words.
	const status = $derived.by(() => {
		if (unlistenable === 'both') return 'Both marked unlistenable: counts as both are bad';
		if (unlistenable) return `${unlistenable.toUpperCase()} marked unlistenable: ${unlistenable === 'a' ? 'B' : 'A'} wins`;
		const leftA = Math.max(0, need - listenA);
		const leftB = Math.max(0, need - listenB);
		if (leftA && leftB) return `Listen to both versions for ${need}s to submit`;
		if (leftA) return `Listen to A for ${leftA.toFixed(1)}s more to submit`;
		if (leftB) return `Listen to B for ${leftB.toFixed(1)}s more to submit`;
		if (!choice) return 'Pick the version you prefer';
		if (needsAdherence && !adherence) return 'Say which follows the request more closely';
		return null;
	});

	/** Where each song is and what of it was heard: the new battle's players start from these. */
	function resetPlayback() {
		listenA = listenB = 0;
		heardA = [];
		heardB = [];
		trailA = [];
		trailB = [];
		trailMix = [];
		timeA = timeB = mixTime = 0;
	}

	async function next() {
		loading = true;
		message = null;
		reveal = null;
		choice = null;
		reasons = [];
		comment = '';
		commentOpen = false;
		adherence = null;
		flagA = flagB = false;
		lastSide = 'a';
		pauseTogether();
		playerA?.pause();
		playerB?.pause();
		playerMix?.pause();
		resetPlayback();
		active = 'a';
		lyricsOpen = false;
		notationOpen = false;
		taste = null;
		clearBattleState();
		try {
			// No experiment chosen: the server mixes every active one, by how much of each the judge hasn't heard.
			await loadCategories();
			const fresh = await api<Battle>('/battles', { method: 'POST', json: toRequest(prefs, categories) });
			// The last battle's players stay on screen while this one loads and can still
			// report a position: start the new songs from the beginning, with nothing heard.
			resetPlayback();
			battle = fresh;
			// Each battle has its own address, so it can be reloaded, shared or looked up.
			replaceState(battleHref(battle.id), {});
		} catch (e) {
			battle = null;
			message = e instanceof ApiError ? e.message : 'Could not load the next battle.';
			// The rules changed since this judge agreed: show the intro again.
			if (e instanceof ApiError && e.code === 'rules') {
				message = null;
				invalidate('app:me');
			}
		} finally {
			loading = false;
		}
	}

	async function submit() {
		if (!battle || !canSubmit || !choice) return;
		sending = true;
		message = null;
		try {
			reveal = await api<Reveal>(`/battles/${battle.id}/vote`, {
				method: 'POST',
				json: {
					choice,
					adherence,
					reasons,
					listenA,
					listenB,
					unlistenable,
					comment: comment.trim() || undefined,
					// What was actually played, for editors: what each judge listens to, and in what order.
					listening: { a: { heard: heardA, trail: trailA }, b: { heard: heardB, trail: trailB }, mix: { trail: trailMix } }
				}
			});
			votesThisSession += 1;
			announce(reveal.achievements);
			pauseTogether();
			playerA?.pause();
			playerB?.pause();
			invalidate('app:me');
			api<TasteBoard[]>(`/me/taste?family=${encodeURIComponent(battle.familySlug)}`)
				.then((t) => (taste = t))
				.catch(() => (taste = null));
		} catch (e) {
			message = e instanceof ApiError ? e.message : 'Your vote could not be saved.';
		} finally {
			sending = false;
		}
	}

	function pick(c: string) {
		if (reveal) return;
		// Picking anything else than what the marks imply takes the marks back.
		if (unlistenable && c !== choice) flagA = flagB = false;
		choice = c;
	}

	/** Mark or unmark a side unlistenable; the marks decide the vote. */
	function flag(side: 'a' | 'b') {
		if (reveal) return;
		if (side === 'a') flagA = !flagA;
		else flagB = !flagB;
		const implied = flagA && flagB ? 'both_bad' : flagA ? 'b' : flagB ? 'a' : null;
		choice = implied;
		if (side === 'a' ? flagA : flagB) {
			if (!linked) (side === 'a' ? playerA : playerB)?.pause();
			else if (active === side) pauseTogether();
		}
		if (battle?.protocol.secondary) adherence = implied === 'both_bad' ? 'tie' : implied;
	}

	/**
	 * Leave this battle unanswered and deal a new one. put-back (New battle,
	 * changed preferences): the pair may come again later. skip (Skip): the
	 * judge never gets this pair again. Neither counts as a vote.
	 */
	async function leave(how: 'put-back' | 'skip') {
		pauseTogether();
		playerA?.pause();
		playerB?.pause();
		if (battle && !reveal) {
			try {
				await api(`/battles/${battle.id}/${how}`, { method: 'POST' });
			} catch {
				/* already voted, skipped or put back: just deal the next one */
			}
		}
		battle = null;
		next();
	}

	// ── Playing the song, A and B in step ─────────────────────
	// In a separation battle the song and both sides are the same length, so all
	// three play together and only the chosen one is heard: switching while it
	// plays carries on from the same moment. Silent tracks don't count as listened.

	type Track = 'mix' | 'a' | 'b';
	const TRACKS: Track[] = ['mix', 'a', 'b'];
	/** The input played beside the two sides: the song (separation) or the score played plainly (score-to-music). */
	const source = $derived(battle?.brief.mix ?? battle?.brief.score?.reference ?? null);
	const TRACK_LABEL = $derived<Record<Track, string>>({ mix: battle?.brief.mix ? 'Song' : 'Score', a: 'A', b: 'B' });
	const linked = $derived(!!battle && !!source && Math.abs(battle.a.durationS - source.durationS) < 1 && Math.abs(battle.b.durationS - source.durationS) < 1);
	let notationOpen = $state(false);
	let active = $state<Track>('a');
	let together = $state(false); // the three are playing
	let mixTime = $state(0);
	let syncTimer: ReturnType<typeof setInterval> | undefined;
	const el = (k: Track) => ({ mix: playerMix, a: playerA, b: playerB })[k]?.element();
	const activeTime = () => el(active)?.currentTime ?? 0;
	const shownTime = $derived(active === 'a' ? timeA : active === 'b' ? timeB : mixTime);

	function playTogether() {
		const t = activeTime();
		for (const k of TRACKS) {
			const a = el(k);
			if (!a) continue;
			a.preload = 'auto';
			a.muted = k !== active; // now, not after the next render: never a moment of the wrong track
			if (k !== active && Math.abs(a.currentTime - t) > 0.05) a.currentTime = t;
			a.play().catch(() => {});
		}
		together = true;
		clearInterval(syncTimer);
		syncTimer = setInterval(keepInStep, 200);
	}
	function pauseTogether() {
		clearInterval(syncTimer);
		for (const k of TRACKS) el(k)?.pause();
		together = false;
	}
	/** While they play: the silent tracks follow the one being heard; when it stops, all stop. */
	function keepInStep() {
		const m = el(active);
		if (!m || m.ended || (m.paused && !m.seeking)) return pauseTogether();
		for (const k of TRACKS) {
			const a = el(k);
			if (!a || a === m) continue;
			if (Math.abs(a.currentTime - m.currentTime) > 0.08) a.currentTime = m.currentTime;
			if (a.paused) a.play().catch(() => {});
		}
	}
	/** Listen to another track: from the same moment, and playing. */
	function listenTo(k: Track) {
		const t = activeTime();
		active = k;
		if (k !== 'mix') lastSide = k;
		const a = el(k);
		if (a && Math.abs(a.currentTime - t) > 0.05) a.currentTime = t;
		if (!together) return playTogether();
		for (const o of TRACKS) {
			const x = el(o);
			if (x) x.muted = o !== k;
		}
	}
	/** A track's own play button: listen to it, or pause when it's the one playing. */
	function toggleTrack(k: Track) {
		if (together && k === active) pauseTogether();
		else listenTo(k);
	}
	/** The judge moved a playhead: that track is heard from there, the others follow. */
	function seekTrack(k: Track, t: number) {
		active = k;
		if (k !== 'mix') lastSide = k;
		for (const o of TRACKS) {
			const a = el(o);
			if (a && o !== k) a.currentTime = t;
		}
		if (!together) playTogether();
	}
	$effect(() => () => clearInterval(syncTimer));

	/** Space plays or pauses, 1 and 2 switch sides, arrows seek, Enter submits. */
	function onkeydown(e: KeyboardEvent) {
		if (!battle || e.metaKey || e.ctrlKey || e.altKey) return;
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, select, [contenteditable]')) return;
		const current = lastSide === 'b' ? playerB : playerA;
		// In step: Space plays all three, 0 1 2 switch which is heard, arrows move all three.
		if (linked && !e.shiftKey) {
			const k = e.key.toLowerCase();
			const arrow = (k === 'arrowleft' || k === 'arrowright') && !t.closest('[role=slider]');
			if (k === ' ') together ? pauseTogether() : playTogether();
			else if (k === '0') listenTo('mix');
			else if (k === '1' || k === 'a') listenTo('a');
			else if (k === '2' || k === 'b') listenTo('b');
			else if (arrow) seekTrack(active, Math.max(0, activeTime() + (k === 'arrowright' ? 5 : -5)));
			if (k === ' ' || k === '0' || k === '1' || k === '2' || k === 'a' || k === 'b' || arrow) return e.preventDefault();
		}
		if (e.key === ' ') {
			// Space always plays or pauses, even with a pick button focused.
			current?.toggle();
		} else if (e.key === '1' || e.key.toLowerCase() === 'a') {
			if (e.shiftKey && !reveal) pick('a');
			else playerA?.play();
		} else if (e.key === '2' || e.key.toLowerCase() === 'b') {
			if (e.shiftKey && !reveal) pick('b');
			else playerB?.play();
		} else if (e.key === 'ArrowRight' && !t.closest('[role=slider]')) current?.seekBy(5);
		else if (e.key === 'ArrowLeft' && !t.closest('[role=slider]')) current?.seekBy(-5);
		else if (e.key === 'Enter' && !t.closest('button, a')) {
			if (reveal) next();
			else submit();
		} else return;
		e.preventDefault();
	}


	// ── Carrying on after a reload ─────────────────────────────

	/** Put back what the judge had done in this battle. */
	function restore(st: BattleState | null) {
		if (!st) return;
		choice = st.choice;
		reasons = st.reasons;
		adherence = st.adherence;
		comment = st.comment;
		commentOpen = st.commentOpen;
		flagA = st.flagA;
		flagB = st.flagB;
		lyricsOpen = st.lyricsOpen;
		lastSide = st.lastSide;
		listenA = st.listenA;
		listenB = st.listenB;
		heardA = st.heardA;
		heardB = st.heardB;
		trailA = st.trailA ?? [];
		trailB = st.trailB ?? [];
		trailMix = st.trailMix ?? [];
		timeA = st.timeA;
		timeB = st.timeB;
		votesThisSession = st.votesThisSession;
	}

	/** A voted battle back on its reveal: the vote and the systems come from the server. */
	function showVoted(pb: PublicBattle) {
		battle = pb.battle;
		reveal = pb.reveal;
		choice = pb.choice;
		adherence = pb.adherence;
		reasons = pb.reasons;
		flagA = pb.unlistenable === 'a' || pb.unlistenable === 'both';
		flagB = pb.unlistenable === 'b' || pb.unlistenable === 'both';
		api<TasteBoard[]>(`/me/taste?family=${encodeURIComponent(pb.familySlug)}`)
			.then((t) => (taste = t))
			.catch(() => (taste = null));
	}

	let resumed = false;

	/**
	 * A battle link (/battle?task=…&model=…, see linkFor): its settings become this browser's
	 * preferences before the first battle, which is then a new one that follows them.
	 */
	let linkApplied: Promise<boolean> | null = null;
	function applyLink(): Promise<boolean> {
		return (linkApplied ??= (async () => {
			const want = linkRequest(page.url.searchParams);
			if (!want) return false;
			await loadCategories();
			const task = want.task && categories.some((c) => c.id === want.task) ? want.task : undefined;
			const next_: BattlePrefs = { weights: want.weights ?? 'all', tasks: task ? [task] : [], systems: [], versus: [], stems: !!want.stems };
			if (task && (want.model || want.systems.length)) {
				try {
					const o = await api<BattleOptions>('/battles/options', { method: 'POST', json: { tasks: [task], ...(want.weights ? { weights: want.weights } : {}) } });
					next_.systems = o.systems
						.filter((s) => (want.model && s.model === want.model) || want.systems.includes(s.id))
						.map((s) => ({ id: s.id, name: s.name, variant: s.variant }));
					// Opponents by system id or by model (every variant of it).
					if (next_.systems.length)
						next_.versus = o.systems
							.filter((s) => want.versus.includes(s.id) || (!!s.model && want.versus.includes(s.model)))
							.map((s) => ({ id: s.id, name: s.name, variant: s.variant }));
				} catch {
					/* counts unavailable: the category alone still applies */
				}
			}
			prefs = next_;
			savePrefs(next_);
			return true;
		})());
	}
	/** The first battle on screen: the one in the address, else an unfinished one left in this browser, else a new one. */
	async function start(user: string) {
		resumed = true;
		if (!battle && (await applyLink())) return next();
		if (battle) {
			const st = loadBattleState(user, battle.id);
			if (voted) {
				showVoted(voted);
				if (st) votesThisSession = st.votesThisSession;
			} else restore(st);
			return;
		}
		const st = loadBattleState(user);
		if (st) {
			loading = true;
			try {
				const pb = await api<PublicBattle>(`/battles/${st.id}`);
				// Only one still waiting for a vote: after voting, coming back to /battle deals a new one.
				if (pb.mine && pb.battle && pb.status === 'open') {
					battle = pb.battle;
					restore(st);
					replaceState(battleHref(pb.id), {});
					return;
				}
			} catch {
				/* gone or not reachable: deal a new one */
			} finally {
				loading = false;
			}
		}
		next();
	}

	/** Everything above, written down at most once a second while it changes, and when the page is hidden. */
	function snapshot(): Omit<BattleState, 'savedAt'> | null {
		const me = page.data.me;
		if (!battle || !me) return null;
		return {
			id: battle.id,
			user: me.username,
			voted: !!reveal,
			choice,
			reasons,
			adherence,
			comment,
			commentOpen,
			flagA,
			flagB,
			lyricsOpen,
			lastSide,
			listenA,
			listenB,
			heardA,
			heardB,
			trailA,
			trailB,
			trailMix,
			timeA,
			timeB,
			votesThisSession
		};
	}
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	function flush() {
		clearTimeout(saveTimer);
		saveTimer = undefined;
		const snap = snapshot();
		if (snap) saveBattleState(snap);
	}
	$effect(() => {
		// Read every field (snapshot does), so any change schedules a save.
		const snap = snapshot();
		if (!snap || !resumed) return;
		saveTimer ??= setTimeout(flush, 1000);
	});
	$effect(() => () => flush());

	/** The first time, a one-screen intro with the community rules; agreeing is the only way on. AI judges never see it. */
	const needIntro = $derived(!page.data.me || (page.data.me.kind !== 'service' && !page.data.me.rulesAccepted));
	let introBusy = $state(false);
	let introError = $state<string | null>(null);
	async function agree(version: number) {
		introBusy = true;
		introError = null;
		try {
			// No account yet: the agreement makes a guest (votes kept, never rated) and is kept with it.
			if (!page.data.me) await api('/guest', { method: 'POST' });
			await api('/me/rules', { method: 'POST', json: { version } });
			await invalidate('app:me');
		} catch (e) {
			introError = e instanceof ApiError ? e.message : 'Something went wrong. Try again?';
		} finally {
			introBusy = false;
		}
	}

	$effect(() => {
		if (!prefsRead) {
			prefsRead = true;
			prefs = loadPrefs();
			// The summary needs the live categories even when a battle is resumed, not dealt.
			loadCategories();
		}
		if (needIntro) return;
		if (page.data.me && !resumed) start(page.data.me.username);
		else if (page.data.me && !battle && !loading && !message) next();
		else if (!page.data.me && !startingGuest && !message) startGuest();
	});

	/** No account: try battles as a guest. The banner says plainly that its votes don't count. */
	async function startGuest() {
		startingGuest = true;
		try {
			await api('/guest', { method: 'POST' });
			await invalidate('app:me');
		} catch (e) {
			message = e instanceof ApiError ? e.message : 'Could not start a battle.';
		} finally {
			startingGuest = false;
		}
	}

	const choiceLabel: Record<string, string> = { a: 'A is better', b: 'B is better', tie: 'about the same', both_bad: 'both are bad' };
</script>

<svelte:window {onkeydown} onpagehide={flush} />
<svelte:document onvisibilitychange={() => document.visibilityState === 'hidden' && flush()} />

<svelte:head><title>Blind battle · MIB</title></svelte:head>

<div class="wrap page">
	{#if needIntro}
	<BattleIntro onagree={agree} busy={introBusy} error={introError} />
	{:else}
	<GuestNotice />
	{#if page.data.me}
		<BattlePrefsPanel {prefs} {categories} disabled={loading || sending} onsave={setPrefs} />
	{/if}

	<div class="top">
		<div>
			<p class="eyebrow">
				<span>Blind battle</span>{#if !battle && shown}<span class="sep">·</span><span>{shown.task}</span>{/if}{#if battle}<span class="sep">·</span><span>{battle.task}</span><span class="sep">·</span><a
						class="eyebrow-link"
						href="/benchmarks/{battle.familySlug}#{battle.experiment}">Leaderboard</a
					>{/if}<span class="sep">·</span><a class="eyebrow-link" href="/rules" title="How battles work and the community rules">Rules</a>
			</p>
			<h1>{battle?.protocol.question || shown?.question || 'Which do you prefer?'}</h1>
		</div>
		<div class="meta">
			{#if page.data.me}
				<button class="btn btn-sm" onclick={() => leave('put-back')} disabled={loading} title="Another random battle; this pair may come again later">↻ New battle</button>
				{#if battle && !reveal}
					<button class="btn btn-sm btn-ghost" onclick={() => leave('skip')} disabled={loading} title="Never show me this pair again">Skip pair</button>
				{/if}
			{/if}
		</div>
	</div>

	{#if !page.data.me && message}
		<div class="notice"><p>{message}</p></div>
		<div class="retry"><button class="btn" onclick={() => ((message = null), startGuest())}>Try again</button></div>
	{:else if !page.data.me}
		<BattleSkeleton />
	{:else if message && !battle}
		<div class="notice"><p>{message}</p></div>
		<div class="retry">
			<button class="btn" onclick={next}>Try again</button>
			{#if !isDefault(prefs, categories)}<button class="btn" onclick={() => setPrefs({ ...DEFAULT_PREFS })}>Reset preferences</button>{/if}
		</div>
	{:else if battle}
		<!-- Rebuilt per battle: the separated mix's player and the lyrics' scroll start fresh. -->
		{#key battle.id}
		<div class="brief card">
			<div class="ask">
				<p class="eyebrow">
					{battle.brief.mix
						? 'The song · both systems took the vocal out of it'
						: battle.brief.score
							? 'The score · both systems were given it, played here plainly by MIB'
							: 'The request · exactly what both systems were given'}
				</p>
				{#if source}
					<div class="mix">
						<Player
							bind:this={playerMix}
							bind:time={mixTime}
							bind:trail={trailMix}
							plain
							label={TRACK_LABEL.mix}
							src={source.url}
							duration={source.durationS}
							peaks={source.peaks ?? []}
							group={linked ? 'battle' : undefined}
							muted={linked && together && active !== 'mix'}
							ontoggle={linked ? () => toggleTrack('mix') : undefined}
							onseek={linked ? (t) => seekTrack('mix', t) : undefined}
						/>
					</div>
				{/if}
				{#if battle.brief.score}
					<div class="score-sheet">
						<button class="link" onclick={() => (notationOpen = !notationOpen)} aria-expanded={notationOpen}>
							{notationOpen ? 'Hide the notation' : 'Show the notation'}
						</button>
						{#if notationOpen}<ScoreNotation abc={battle.brief.score.abc} />{/if}
					</div>
				{/if}
				{#if battle.brief.prompt}<p class="prompt"><MusicText text={battle.brief.prompt} /></p>{/if}
				<div class="chips">
					{#if battle.brief.vocals}<span class="badge">Vocals: {battle.brief.vocals}</span>{/if}
					{#if battle.brief.language}<span class="badge">Language: {battle.brief.language}</span>{/if}
					{#each battle.brief.genres ?? [] as g (g)}<span class="badge">{g}</span>{/each}
				</div>
			</div>
			{#if battle.brief.lyrics}
				<div class="lyrics">
					<div class="lyrics-head">
						<p class="eyebrow">Lyrics · both systems were given these</p>
						<button class="link" onclick={() => (lyricsOpen = !lyricsOpen)} aria-expanded={lyricsOpen}>
							{lyricsOpen ? 'Collapse' : 'Show all'}
						</button>
					</div>
					<div class="lyrics-text" class:open={lyricsOpen}>{battle.brief.lyrics.trim()}</div>
				</div>
			{/if}
		</div>
		{/key}

		{#if linked}
			<div class="switch" role="group" aria-label="Listen to">
				<button class="sw-play" onclick={() => (together ? pauseTogether() : playTogether())} aria-label={together ? 'Pause' : `Play ${TRACK_LABEL[active]}`}>
					{#if together}
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
					{:else}
						<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" /></svg>
					{/if}
				</button>
				<ToggleGroup.Root class="sw" aria-label="Which one you hear" value={[active]} onValueChange={(d) => d.value[0] && listenTo(d.value[0] as Track)}>
					{#each TRACKS as k, i (k)}
						<ToggleGroup.Item class="sw-item" value={k}>{TRACK_LABEL[k]}<kbd class="sw-key">{i}</kbd></ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
				<span class="sw-time mono">{Math.floor(shownTime / 60)}:{String(Math.floor(shownTime % 60)).padStart(2, '0')}</span>
				<span class="sw-hint">Switch while it plays: it carries on from the same moment.</span>
			</div>
		{/if}

		{#key battle.id}
			<div class="duel">
				<Player
					bind:this={playerA}
					label="A"
					src={battle.a.url}
					duration={battle.a.durationS}
					peaks={battle.a.peaks}
					{need}
					bind:listened={listenA}
					bind:heard={heardA}
					bind:trail={trailA}
					bind:time={timeA}
					picked={choice === 'a'}
					flagged={flagA}
					onflag={flagAfter != null ? () => flag('a') : undefined}
					flagAfter={flagAfter ?? 0}
					locked={!!reveal}
					onpick={() => pick('a')}
					group={linked ? 'battle' : undefined}
					muted={linked && together && active !== 'a'}
					ontoggle={linked ? () => toggleTrack('a') : undefined}
					onseek={linked ? (t) => seekTrack('a', t) : undefined}
					onplay={() => {
						if (linked) return;
						lastSide = 'a';
						playerB?.pause();
						playerB?.warm(); // the judge will switch: have B ready
					}}
				>
					{#snippet footer()}
						{#if reveal}
							<div class="reveal" class:win={choice === 'a'}>
								<strong class="who"><MakerLogo logo={reveal.a.logo} name={reveal.a.name} size={22} />{reveal.a.name}</strong>
								<WeightsBadge weights={reveal.a.weights} variant={reveal.a.variant} />
							</div>
						{/if}
					{/snippet}
				</Player>
				<Player
					bind:this={playerB}
					label="B"
					src={battle.b.url}
					duration={battle.b.durationS}
					peaks={battle.b.peaks}
					{need}
					bind:listened={listenB}
					bind:heard={heardB}
					bind:trail={trailB}
					bind:time={timeB}
					picked={choice === 'b'}
					flagged={flagB}
					onflag={flagAfter != null ? () => flag('b') : undefined}
					flagAfter={flagAfter ?? 0}
					locked={!!reveal}
					onpick={() => pick('b')}
					group={linked ? 'battle' : undefined}
					muted={linked && together && active !== 'b'}
					ontoggle={linked ? () => toggleTrack('b') : undefined}
					onseek={linked ? (t) => seekTrack('b', t) : undefined}
					onplay={() => {
						if (linked) return;
						lastSide = 'b';
						playerA?.pause();
						playerA?.warm();
					}}
				>
					{#snippet footer()}
						{#if reveal}
							<div class="reveal" class:win={choice === 'b'}>
								<strong class="who"><MakerLogo logo={reveal.b.logo} name={reveal.b.name} size={22} />{reveal.b.name}</strong>
								<WeightsBadge weights={reveal.b.weights} variant={reveal.b.variant} />
							</div>
						{/if}
					{/snippet}
				</Player>
			</div>
		{/key}

		{#if !reveal}
			<div class="others">
				<Toggle.Root class="alt" pressed={choice === 'tie'} onPressedChange={(on) => on && pick('tie')}>About the same</Toggle.Root>
				<Toggle.Root class="alt" pressed={choice === 'both_bad'} onPressedChange={(on) => on && pick('both_bad')}>Both are bad</Toggle.Root>
			</div>

			{#if battle.protocol.secondary}
				<div class="reasons">
					<p class="hint">{battle.protocol.secondary.question} <span class="muted">Answer this separately from which you prefer.</span></p>
					<ToggleGroup.Root
						class="chips"
						aria-label={battle.protocol.secondary.question}
						value={adherence ? [adherence] : []}
						onValueChange={(d) => d.value[0] && (adherence = d.value[0] as typeof adherence)}
					>
						{#each [['a', 'A'], ['b', 'B'], ['tie', 'About the same']] as const as [v, label] (v)}
							<ToggleGroup.Item class="chip" value={v}>{label}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
				</div>
			{/if}

			<div class="reasons">
				<p class="hint">Optional: what made the difference?</p>
				<ToggleGroup.Root class="chips" aria-label="What made the difference" multiple value={reasons} onValueChange={(d) => (reasons = d.value)}>
					{#each battle.protocol.reasons as r (r)}
						<ToggleGroup.Item class="chip" value={r} title={battle.protocol.guide?.reasons?.[r]}>{r}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>

			<details class="comment" bind:open={commentOpen}>
				<summary>{comment.trim() ? 'Your comment' : 'Add a comment'}</summary>
				<textarea
					bind:value={comment}
					maxlength="2000"
					rows="3"
					placeholder="Why did you choose as you did? Only the benchmark's editors read this."
					aria-label="Comment"
				></textarea>
			</details>

			<div class="bar">
				<p class="state" aria-live="polite">{#if message}<span class="error">{message}</span>{:else}{status ?? 'Ready to submit'}{/if}</p>
				<div class="actions">
					<button class="btn btn-primary" onclick={submit} disabled={!canSubmit}>{sending ? 'Submitting…' : 'Submit'}</button>
				</div>
			</div>
			<p class="keys mono">
				<kbd>Space</kbd> play/pause · {#if linked}<kbd>0</kbd> <kbd>1</kbd> <kbd>2</kbd> hear {TRACK_LABEL.mix.toLowerCase()}/A/B{:else}<kbd>1</kbd> <kbd>2</kbd> play A/B{/if} · <kbd>←</kbd> <kbd>→</kbd> 5s · <kbd>⇧1</kbd> <kbd>⇧2</kbd> pick · <kbd>Enter</kbd> submit
			</p>
			{#if battle.protocol.guide}<JudgeGuide guide={battle.protocol.guide} kind={battle.task} />{/if}
		{:else}
			<div class="after card">
				<p>
					You voted <strong>{choiceLabel[choice ?? '']}</strong>{#if unlistenable}
						({unlistenable === 'both' ? 'both' : unlistenable.toUpperCase()} marked unlistenable){/if}. Thank you!
				</p>
				<p class="mono muted">{votesThisSession} vote{votesThisSession === 1 ? '' : 's'} this session</p>
				<button class="btn btn-signal" onclick={next} disabled={loading}>Next battle →</button>
			</div>
			{#if taste?.length}
				<div class="taste card">
					<div class="taste-head">
						<h2>Models you like the most so far</h2>
						<a href="/battles">All your battles →</a>
					</div>
					<p class="muted small">
						From your {taste[0].votes} vote{taste[0].votes === 1 ? '' : 's'} in {taste[0].title}: the share of each system's battles you
						gave it{page.data.me?.kind === 'guest' ? '. As a guest, these votes are only yours: they don\'t count in the leaderboards.' : '.'}
					</p>
					<Taste boards={taste} titles={false} last={reveal ? { a: reveal.a.id, b: reveal.b.id, choice: choice ?? '' } : null} />
				</div>
			{/if}
		{/if}
	{:else}
		<BattleSkeleton label="Finding the next battle…" />
	{/if}
	{/if}
</div>

<style>
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.taste {
		margin-top: 16px;
	}
	.taste-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
	}
	.taste h2 {
		font-size: 1.25rem;
		margin: 0;
	}
	.small {
		font-size: 0.88rem;
	}
	.retry {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	.page {
		padding-top: 40px;
		max-width: 940px;
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: end;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 18px;
	}
	h1 {
		font-size: clamp(2rem, 4vw, 2.8rem);
		margin: 0;
	}
	.sep {
		margin: 0 0.5em;
	}
	/* Leaderboard and Rules: quiet links in the eyebrow, so only the battle's own actions are buttons. */
	.eyebrow-link {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--line-strong);
		text-underline-offset: 3px;
	}
	.eyebrow-link:hover {
		color: var(--ink);
		text-decoration-color: currentColor;
	}
	.meta {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.brief {
		margin-bottom: 16px;
	}
	.prompt {
		font-family: var(--font-serif);
		font-size: 1.5rem;
		line-height: 1.3;
		overflow-wrap: anywhere; /* tag lists like "Pop,Rock,Country" have no spaces */
	}
	.lyrics {
		border-top: 1px solid var(--line);
		margin-top: 18px;
		padding-top: 14px;
	}
	.lyrics-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.link {
		font: inherit;
		font-size: 0.8rem;
		background: none;
		border: 0;
		padding: 0;
		color: var(--muted);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.link:hover {
		color: var(--ink);
	}
	.lyrics-text {
		white-space: pre-line;
		line-height: 1.55;
		font-size: 0.92rem;
		color: var(--ink-2);
		max-height: 200px;
		overflow: auto;
		padding-right: 8px;
		mask-image: linear-gradient(to bottom, #000 82%, transparent);
	}
	.lyrics-text.open {
		max-height: none;
		mask-image: none;
		columns: 15rem; /* full lyrics flow in columns to stay short */
		column-gap: 32px;
	}
	.reasons :global(.chips) {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.duel {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 14px;
	}
	.reveal {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding: 12px 16px;
		border-radius: 12px;
		border: 1px dashed var(--line-strong);
		animation: pop 0.25s ease-out;
	}
	.reveal.win {
		border: 1px solid var(--signal);
		background: var(--signal-soft);
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
	}
	.after {
		margin-top: 16px;
	}
	.others {
		display: flex;
		justify-content: center;
		gap: 8px;
		margin-top: 14px;
	}
	.others :global(.alt) {
		font: inherit;
		padding: 9px 18px;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: transparent;
		color: var(--ink-2);
		cursor: pointer;
	}
	.others :global(.alt:hover) {
		border-color: var(--ink);
		color: var(--ink);
	}
	.others :global(.alt[data-state='on']) {
		background: var(--ink);
		border-color: var(--ink);
		color: var(--bg);
	}
	.reasons {
		margin-top: 18px;
	}
	.comment {
		margin-top: 16px;
	}
	.comment summary {
		cursor: pointer;
		color: var(--ink-2);
		font-size: 0.9rem;
		width: fit-content;
	}
	.comment summary:hover {
		color: var(--ink);
	}
	.comment textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		margin-top: 8px;
		font: inherit;
		font-size: 0.92rem;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--ink);
		resize: vertical;
	}
	.bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		margin-top: 18px;
		padding-top: 16px;
		border-top: 1px solid var(--line);
	}
	.state {
		margin: 0;
		color: var(--muted);
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.keys {
		font-size: 0.72rem;
		color: var(--muted);
		margin-top: 10px;
	}
	/* Touch screens have no keyboard to use the shortcuts with. */
	@media (hover: none) and (pointer: coarse) {
		.keys {
			display: none;
		}
	}
	/* Phones: the submit bar stays at the bottom of the screen, so the vote can be sent
	   (and its state read) without scrolling down past the reasons and the comment. */
	@media (max-width: 640px) {
		.bar {
			position: sticky;
			bottom: 0;
			z-index: 5;
			margin-inline: -24px; /* the page's gutter, so the bar spans the screen */
			padding: 10px 24px calc(10px + env(safe-area-inset-bottom));
			background: color-mix(in srgb, var(--bg) 92%, transparent);
			backdrop-filter: blur(10px);
			flex-wrap: nowrap;
		}
		.state {
			font-size: 0.85rem;
			line-height: 1.3;
		}
		.actions {
			flex-shrink: 0;
		}
	}
	.score-sheet {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		justify-items: start;
		margin: 4px 0 10px;
	}
	.score-sheet > :global(.notation) {
		justify-self: stretch;
	}
	/* Song · A · B: one switch for the three tracks playing in step; it stays in view while scrolling. */
	.switch {
		position: sticky;
		top: 71px; /* under the site's header (62 px) */
		z-index: 4; /* below the phone's submit bar where they meet */
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 14px 0;
		padding: 7px 16px 7px 7px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		backdrop-filter: blur(10px);
	}
	.sw-play {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: 0;
		background: var(--signal);
		color: #fff;
		display: grid;
		place-items: center;
		cursor: pointer;
		flex: none;
	}
	.sw-play:hover {
		background: var(--signal-ink);
	}
	.switch :global(.sw) {
		display: inline-flex;
		padding: 3px;
		gap: 2px;
		border-radius: 999px;
		background: var(--bg);
		border: 1px solid var(--line);
	}
	.switch :global(.sw-item) {
		font: inherit;
		font-weight: 600;
		min-width: 64px;
		padding: 7px 14px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}
	.switch :global(.sw-item:hover) {
		color: var(--ink);
	}
	.switch :global(.sw-item[data-state='on']) {
		background: var(--ink);
		color: var(--bg);
	}
	.sw-key {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 400;
		padding: 0 4px;
		border-color: currentColor;
		opacity: 0.55;
	}
	.sw-time {
		font-size: 0.85rem;
		color: var(--ink-2);
	}
	.sw-hint {
		font-size: 0.82rem;
		color: var(--muted);
		flex: 1;
		min-width: 0;
	}
	@media (hover: none) and (pointer: coarse) {
		.sw-key {
			display: none;
		}
	}
	/* Small screens: the site header scrolls away, so the switch keeps to the top. */
	@media (max-width: 520px) {
		.switch {
			top: 8px;
		}
	}
	@media (max-width: 640px) {
		.switch {
			gap: 8px;
			padding-right: 12px;
		}
		.switch :global(.sw) {
			flex: 1;
		}
		.switch :global(.sw-item) {
			flex: 1;
			min-width: 0;
			padding: 9px 6px;
		}
		.sw-hint {
			display: none;
		}
	}
	kbd {
		font: inherit;
		padding: 1px 5px;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
	}
	.reasons :global(.chip) {
		font: inherit;
		font-size: 0.85rem;
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: transparent;
		color: var(--ink-2);
		cursor: pointer;
	}
	.reasons :global(.chip:hover) {
		border-color: var(--ink);
	}
	.reasons :global(.chip[data-state='on']) {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	.muted {
		color: var(--muted);
	}
	@media (max-width: 720px) {
		.duel {
			grid-template-columns: 1fr;
		}
	}
	.mix {
		margin: 10px 0 4px;
	}
</style>
