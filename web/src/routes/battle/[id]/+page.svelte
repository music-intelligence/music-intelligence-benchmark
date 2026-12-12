<script lang="ts">
	import MusicText from '#lib/components/MusicText.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import Seo from '#lib/components/Seo.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { adminBattleHref } from '#lib/api.ts';
	import BattleArena from '#lib/components/BattleArena.svelte';
	import { loadBattleState } from '#lib/battleState.ts';
	import Player from '#lib/components/Player.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';

	let { data } = $props();
	const pb = $derived(data.pb);
	const bt = $derived(pb.battle);
	let lyricsOpen = $state(false);

	const VERDICT: Record<string, string> = { a: 'A is better', b: 'B is better', tie: 'About the same', both_bad: 'Both are bad' };
	const STATUS: Record<string, string> = {
		open: 'Not voted yet',
		skipped: 'Skipped: the judge passed on this pair',
		put_back: 'Put back: the judge asked for another battle',
		abandoned: 'Left unanswered'
	};
	const when = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const short = $derived(pb.id.slice(0, 8));
	/**
	 * The judge voted here and was looking at the reveal when they reloaded: show it again, as it
	 * was. Only when the page itself was loaded (a reload), not when opened from a list of battles.
	 */
	let onReveal = $state(false);
	afterNavigate(({ type }) => {
		const me = page.data.me;
		onReveal = type === 'enter' && pb.mine && pb.status === 'voted' && !!pb.reveal && !!me && !!loadBattleState(me.username, pb.id)?.voted;
	});
</script>

<Seo title="Battle {short}" noindex />

{#if pb.mine && pb.status === 'open' && bt}
	<!-- The judge's own open battle: carry on voting. -->
	<BattleArena initial={bt} />
{:else if onReveal && bt}
	<BattleArena initial={bt} voted={pb} />
{:else}
	<div class="wrap page">
		<div class="top">
			<div>
				<p class="eyebrow">Battle <span class="mono">{short}</span>{#if pb.task} · {pb.task}{/if}</p>
				<h1>{pb.choice ? VERDICT[pb.choice] : STATUS[pb.status]}</h1>
				<p class="mono muted">
					{#if pb.mine}Your vote{:else}Judged by <a href="/u/{pb.user}">@{pb.user}</a>{/if}{#if pb.userKind === 'service'}
						<Tip text="A model judging through an agent; its votes rank systems on a separate board"><span class="badge">AI judge</span></Tip>{/if}{#if pb.userKind === 'guest'}
						<Tip text="A guest without an account: the vote is kept but doesn't count in the leaderboards"><span class="badge">Guest · not counted</span></Tip>{/if}
					· {when(pb.votedAt ?? pb.createdAt)}
				</p>
			</div>
			<div class="meta">
				{#if page.data.me?.admin}<a class="btn btn-sm" href={adminBattleHref(pb.id)}>Editor view</a>{/if}
				<a class="btn btn-sm" href="/benchmarks/{pb.familySlug}#{pb.experiment}">Leaderboard</a>
			</div>
		</div>

		{#if bt}
			<div class="brief card">
				<p class="eyebrow">{bt.brief.mix ? 'The song · both systems took the vocal out of it' : 'The request · exactly what both systems were given'}</p>
				{#if bt.brief.mix}
					<div class="mix">
						<Player plain label="Song" src={bt.brief.mix.url} duration={bt.brief.mix.durationS} peaks={bt.brief.mix.peaks ?? []} />
					</div>
				{/if}
				{#if bt.brief.prompt}<p class="prompt"><MusicText text={bt.brief.prompt} /></p>{/if}
				<div class="chips">
					{#if bt.brief.vocals}<span class="badge">Vocals: {bt.brief.vocals}</span>{/if}
					{#if bt.brief.language}<span class="badge">Language: {bt.brief.language}</span>{/if}
					{#each bt.brief.genres ?? [] as g (g)}<span class="badge">{g}</span>{/each}
				</div>
				{#if bt.brief.lyrics}
					<div class="lyrics">
						<div class="lyrics-head">
							<p class="eyebrow">Lyrics</p>
							<button class="link" onclick={() => (lyricsOpen = !lyricsOpen)} aria-expanded={lyricsOpen}>{lyricsOpen ? 'Collapse' : 'Show all'}</button>
						</div>
						<div class="lyrics-text" class:open={lyricsOpen}>{bt.brief.lyrics.trim()}</div>
					</div>
				{/if}
			</div>

			<div class="duel">
				{#each [['a', 'A'], ['b', 'B']] as const as [side, label] (side)}
					{@const t = bt[side]}
					<Player
						{label}
						src={t.url}
						duration={t.durationS}
						peaks={t.peaks}
						locked
						picked={pb.choice === side}
						flagged={pb.unlistenable === side || pb.unlistenable === 'both'}
					>
						{#snippet footer()}
							{#if pb.reveal}
								<div class="reveal" class:win={pb.choice === side}>
									<strong class="who"><MakerLogo logo={pb.reveal[side].logo} name={pb.reveal[side].name} size={22} />{pb.reveal[side].name}</strong>
									<WeightsBadge weights={pb.reveal[side].weights} variant={pb.reveal[side].variant} />
								</div>
							{/if}
						{/snippet}
					</Player>
				{/each}
			</div>

			<dl class="facts">
				{#if pb.unlistenable}
					<dt>Unlistenable</dt>
					<dd>{pb.unlistenable === 'both' ? 'Both songs' : `Song ${pb.unlistenable.toUpperCase()}`}</dd>
				{/if}
				{#if pb.adherence}
					<dt>Follows the request more closely</dt>
					<dd>{pb.adherence === 'tie' ? 'About the same' : pb.adherence.toUpperCase()}</dd>
				{/if}
				{#if pb.reasons.length}
					<dt>What made the difference</dt>
					<dd>{pb.reasons.join(', ')}</dd>
				{/if}
			</dl>

			{#if pb.comment}
				<section class="reasoning card">
					<p class="eyebrow">Why @{pb.user} chose this · its own words</p>
					<p class="reasoning-text">{pb.comment}</p>
				</section>
			{/if}
		{:else}
			<p class="notice">This battle has no vote, so there is nothing to show.</p>
		{/if}
	</div>
{/if}

<style>
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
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
	.top p {
		margin: 6px 0 0;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.muted {
		color: var(--muted);
	}
	.brief {
		margin-bottom: 16px;
	}
	.prompt {
		font-family: var(--font-serif);
		font-size: 1.5rem;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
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
	}
	.link {
		font: inherit;
		font-size: 0.8rem;
		background: none;
		border: 0;
		padding: 0;
		color: var(--muted);
		text-decoration: underline;
		cursor: pointer;
	}
	.lyrics-text {
		white-space: pre-line;
		line-height: 1.55;
		font-size: 0.92rem;
		color: var(--ink-2);
		max-height: 200px;
		overflow: auto;
		mask-image: linear-gradient(to bottom, #000 82%, transparent);
	}
	.lyrics-text.open {
		max-height: none;
		mask-image: none;
		columns: 15rem;
		column-gap: 32px;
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
	}
	.reveal.win {
		border: 1px solid var(--signal);
		background: var(--signal-soft);
	}
	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 16px;
		margin: 18px 0 0;
	}
	.facts dt {
		color: var(--muted);
	}
	.facts dd {
		margin: 0;
	}
	@media (max-width: 720px) {
		.duel {
			grid-template-columns: 1fr;
		}
	}
	.mix {
		margin: 10px 0 4px;
	}
	.reasoning {
		margin-top: 20px;
	}
	.reasoning-text {
		white-space: pre-line;
		line-height: 1.6;
		color: var(--ink-2);
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
