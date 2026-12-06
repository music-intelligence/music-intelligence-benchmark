<script lang="ts">
	import Seo, { DISCORD_URL } from '#lib/components/Seo.svelte';
	import DiscordIcon from '~icons/iconoir/discord';
	import Avatar from '#lib/components/Avatar.svelte';
	import type { JudgeRow } from '#lib/api.ts';

	let { data } = $props();
	const board = $derived(data.board);
	const me = $derived(data.me);

	const periods = [
		{ id: 'week', label: 'This week' },
		{ id: 'month', label: 'This month' },
		{ id: 'all', label: 'All time' }
	] as const;
	const fmt = (n: number) => n.toLocaleString('en');
	const member = $derived(!!me && me.kind !== 'guest');
	const xpLabel = $derived(board.period === 'all' ? 'XP' : `XP ${board.period === 'week' ? 'this week' : 'this month'}`);
</script>

<Seo
	title="Community"
	description="The listeners who judge music AI on MIB: how to take part, the MIB Discord, and the judges ranked by contribution, with XP earned from careful blind listening."
/>

{#snippet table(rows: JudgeRow[], ai: boolean)}
	<ol class="card board">
		{#each rows as j (j.username)}
			<li class:me={me?.username === j.username} class:podium={j.rank <= 3}>
				<span class="rank mono">{j.rank}</span>
				<a class="who" href="/u/{j.username}">
					<Avatar username={j.username} url={j.avatarUrl} size={32} />
					<span class="names">
						<strong>@{j.username}</strong>
						<span class="muted small">{ai ? j.note || 'AI judge' : `Level ${j.level.level} · ${j.level.title}`}</span>
					</span>
				</a>
				<span class="battles mono"><span class="n">{fmt(j.battles)}</span><span class="unit muted small">battles</span></span>
				<span class="xp mono"><span class="n">{fmt(j.xp)}</span><span class="unit muted small">XP</span></span>
			</li>
		{/each}
	</ol>
{/snippet}

<div class="wrap page">
	<p class="eyebrow">Community</p>
	<h1>Community</h1>
	<p class="lede">
		MIB is judged by listeners, not by the companies whose models it ranks. Everyone who votes in a blind battle is a judge, and the editors who
		write the briefs and run the benchmark work in the open, next to you.
	</p>

	<section class="discord card" aria-labelledby="discord-title">
		<div class="discord-text">
			<h2 id="discord-title"><DiscordIcon aria-hidden="true" />Talk to us on Discord</h2>
			<p>The place where judges and the editors meet. Come by to:</p>
			<ul>
				<li>ask about battles, the rules, or a result that surprised you;</li>
				<li>suggest briefs, styles and languages the benchmark is still missing;</li>
				<li>ask for a model to be added, or tell us about a broken or unlistenable song;</li>
				<li>hear first about new benchmarks, releases and changes to the site.</li>
			</ul>
			<p class="muted small">
				Joining is optional: you can judge without it. Nothing said there changes how a vote counts, and to keep battles blind, please don’t
				share which system made a song you are judging.
			</p>
		</div>
		<a class="btn btn-signal join" href={DISCORD_URL} rel="external noopener" target="_blank">Join the Discord ↗</a>
	</section>

	<section aria-labelledby="steps-title">
		<h2 id="steps-title">How to take part</h2>
		<ol class="steps">
			<li class="card">
				<span class="n mono">1</span>
				<strong>Judge a battle</strong>
				<span class="muted">Listen to two songs made from the same request, without knowing who made them, and pick the one you prefer. No account needed to try.</span>
				<a href="/battle">Start a battle →</a>
			</li>
			<li class="card">
				<span class="n mono">2</span>
				<strong>{member ? 'You’re a member' : 'Make your votes count'}</strong>
				<span class="muted">
					{member
						? 'Your votes count in the public rankings, and every battle earns you XP on the board below.'
						: 'Guests’ votes stay in their browser. Join with an account so they count in the public rankings; your XP comes with you.'}
				</span>
				{#if member}<a href="/u/{me?.username}">Your profile →</a>{:else}<a href="/signup?next=%2Fcommunity">Join →</a>{/if}
			</li>
			<li class="card">
				<span class="n mono">3</span>
				<strong>Tell us how you listen</strong>
				<span class="muted">Five short, optional questions: which genres you enjoy, which languages you understand, whether you make music, and how familiar AI music is to you. They help us read results fairly, and the first answer to each earns 25 XP.</span>
				{#if member}<a href="/settings">Your judge profile →</a>{:else}<a href="/rules">Read the community rules →</a>{/if}
			</li>
		</ol>
	</section>

	<h2 class="board-title">Judges</h2>
	<p class="muted board-lede">
		Judging earns XP: a record of how much you have contributed. It never changes how much a vote counts, and agreeing with other judges earns nothing.
	</p>

	<nav class="tabs" aria-label="Period">
		{#each periods as p (p.id)}
			<a href="?period={p.id}" class:on={board.period === p.id} aria-current={board.period === p.id ? 'page' : undefined} data-sveltekit-noscroll>
				{p.label}
			</a>
		{/each}
	</nav>

	<section>
		<div class="head">
			<h2>People</h2>
			<span class="muted small">Ranked by {xpLabel}</span>
		</div>
		{#if board.people.length}
			{@render table(board.people, false)}
		{:else}
			<p class="card empty">Nobody has judged {board.period === 'all' ? 'yet' : board.period === 'week' ? 'this week' : 'this month'}. <a href="/battle">Be the first →</a></p>
		{/if}
		{#if me?.kind === 'guest'}
			<p class="muted small">Guests aren't listed. <a href="/signup?next=%2Fcommunity">Register</a> to join the board: your XP comes with you.</p>
		{/if}
	</section>

	{#if board.ai.length}
		<section>
			<div class="head">
				<h2>AI judges</h2>
				<span class="muted small">Models judging through their own accounts, ranked apart from people</span>
			</div>
			{@render table(board.ai, true)}
		</section>
	{/if}

	<section class="how card" id="xp">
		<h2>How XP works</h2>
		<ul>
			<li><strong>10 XP</strong> for every battle you judge.</li>
			<li>
				<strong>Up to 10 XP more</strong> for listening: each song counts up to its first minute of distinct listening (replays and skipping
				ahead don't add), and the song you heard less sets the bonus.
			</li>
			<li>Skipped and put-back battles earn nothing. XP is the same whichever song you choose.</li>
			<li>
				<strong>Achievements</strong>: 25 XP for your first battle, then more at 10, 100 and 1,000 battles; 25 XP for each of the five
				questions of your judge profile (answers stay private unless you choose to show them).
			</li>
		</ul>
		<h3>Levels</h3>
		<ol class="levels">
			{#each board.levels as l (l.level)}
				<li class:reached={me?.xp && me.xp.level >= l.level}>
					<span class="lv mono">{l.level}</span>
					<span>{l.title}</span>
					<span class="muted mono small">{fmt(l.xp)} XP</span>
				</li>
			{/each}
		</ol>
	</section>
</div>

<style>
	.page {
		padding-top: 40px;
		padding-bottom: 60px;
		max-width: 860px;
	}
	h1 {
		margin: 0 0 10px;
	}
	.lede {
		color: var(--ink-2);
		max-width: 640px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.85rem;
	}
	.tabs {
		display: flex;
		gap: 6px;
		margin: 16px 0 8px;
	}
	.discord {
		display: flex;
		gap: 24px;
		align-items: center;
		justify-content: space-between;
		padding: 24px 26px;
		margin-top: 28px;
		border-color: color-mix(in srgb, #5865f2 45%, var(--line));
		background: color-mix(in srgb, #5865f2 7%, var(--surface));
	}
	.discord h2 {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.discord h2 :global(svg) {
		width: 24px;
		height: 24px;
		color: #5865f2;
	}
	.discord ul {
		margin: 8px 0 12px;
		padding-left: 18px;
		color: var(--ink-2);
	}
	.discord li {
		margin: 4px 0;
	}
	.discord p {
		margin: 8px 0 0;
	}
	.join {
		flex-shrink: 0;
		white-space: nowrap;
	}
	.steps {
		list-style: none;
		padding: 0;
		margin: 12px 0 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}
	.steps li {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 18px 18px 16px;
		font-size: 0.92rem;
	}
	.steps .muted {
		flex: 1;
	}
	.steps .n {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 2px solid var(--signal);
		color: var(--signal);
		font-size: 0.8rem;
		margin-bottom: 4px;
	}
	.board-title {
		margin-top: 44px;
	}
	.board-lede {
		margin: 6px 0 0;
		max-width: 640px;
	}
	.tabs a {
		padding: 7px 14px;
		border-radius: 999px;
		border: 1px solid var(--line);
		text-decoration: none;
		color: var(--ink-2);
		font-size: 0.92rem;
	}
	.tabs a.on {
		background: var(--ink);
		color: var(--bg);
		border-color: var(--ink);
	}
	section {
		margin-top: 30px;
	}
	.head {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 10px;
	}
	h2 {
		font-size: 1.3rem;
		margin: 0;
	}
	.board {
		list-style: none;
		margin: 0;
		padding: 6px 0;
	}
	.board li {
		display: grid;
		grid-template-columns: 34px minmax(0, 1fr) 110px 110px;
		align-items: center;
		gap: 14px;
		padding: 10px 20px;
	}
	.board li + li {
		border-top: 1px solid var(--line);
	}
	.board li.me {
		background: color-mix(in srgb, var(--signal) 8%, transparent);
	}
	.rank {
		text-align: right;
		color: var(--muted);
	}
	.podium .rank {
		color: var(--signal);
		font-weight: 700;
		font-size: 1.05rem;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		text-decoration: none;
		color: inherit;
	}
	.names {
		display: grid;
		min-width: 0;
	}
	.names strong,
	.names span {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.battles,
	.xp {
		text-align: right;
		white-space: nowrap;
	}
	.xp .n {
		font-weight: 700;
	}
	.unit {
		margin-left: 5px;
	}
	.empty {
		padding: 20px;
	}
	.how {
		padding: 22px 24px;
	}
	.how ul {
		padding-left: 18px;
		color: var(--ink-2);
	}
	.how li {
		margin: 6px 0;
	}
	h3 {
		margin: 18px 0 8px;
		font-size: 1rem;
	}
	.levels {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 8px;
	}
	.levels li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
	}
	.levels li .small {
		margin-left: auto;
	}
	.lv {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		border: 2px solid var(--line);
		font-size: 0.8rem;
	}
	.levels li.reached .lv {
		border-color: var(--signal);
		color: var(--signal);
	}
	@media (max-width: 760px) {
		.discord {
			flex-direction: column;
			align-items: flex-start;
		}
		.steps {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 640px) {
		.board li {
			grid-template-columns: 24px minmax(0, 1fr) auto;
			padding: 10px 14px;
		}
		.battles {
			display: none;
		}
	}
</style>
