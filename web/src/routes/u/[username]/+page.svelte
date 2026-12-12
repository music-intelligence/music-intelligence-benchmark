<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Taste from '#lib/components/Taste.svelte';
	import { describeLink } from '#lib/links.ts';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Ago from '#lib/components/Ago.svelte';
	import { battleHref } from '#lib/api.ts';
	import { page } from '$app/state';
	let { data } = $props();
	const u = $derived(data.user);
	const mine = $derived(data.me?.username === u.username);
	const xp = $derived(u.xp);
	const share = $derived(xp.next === null ? 1 : (xp.total - xp.from) / (xp.next - xp.from));
	const has = (code: string) => u.achievements.some((a) => a.code === code);
	/** Progressive profiling: the steps that make a judge, for the judge's own eyes. */
	const steps = $derived([
		{ code: 'profile.music', label: 'Say how you relate to music', href: '/settings' },
		{ code: 'profile.creating', label: 'Say whether you make music', href: '/settings' },
		{ code: 'profile.genres', label: 'Pick the genres you enjoy', href: '/settings' },
		{ code: 'profile.ai', label: 'Say how familiar AI music is to you', href: '/settings' },
		{ code: 'profile.languages', label: 'Say which languages you understand', href: '/settings' },
		{ code: 'votes.1', label: 'Judge your first battle', href: '/battle' }
	]);
	const doneSteps = $derived(steps.filter((s) => has(s.code)).length);
	const vis = $derived(u.tasteVisibility);
	const VERDICT: Record<string, string> = { a: 'A better', b: 'B better', tie: 'About the same', both_bad: 'Both bad' };
	const older = $derived(page.url.searchParams.has('before'));
	/** 3 h 25 min, or 42 min under an hour. */
	const listened = (secs: number) => {
		const m = Math.floor(secs / 60);
		return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
	};
</script>

<Seo
	title="@{u.username}"
	type="profile"
	description={u.bio || `@${u.username}, a judge on the Music Intelligence Benchmark: level, achievements and musical taste from blind votes.`}
	noindex={u.kind === 'guest'}
/>

<div class="wrap page">
	<div class="head">
		<Avatar username={u.username} url={u.avatarUrl} size={112} />
		<div>
			<p class="eyebrow">{u.kind === 'service' ? 'AI judge' : u.kind === 'guest' ? 'Guest judge' : 'Judge'}</p>
			<h1>@{u.username}</h1>
			<p class="mono muted">
				Joined {new Date(u.createdAt).toLocaleDateString(undefined, { dateStyle: 'long' })} · {u.votes} vote{u.votes === 1 ? '' : 's'}{#if u.listenedS >= 60}<span title="Time spent listening in the battles {mine ? 'you' : 'they'} voted on">{` · ${listened(u.listenedS)} listening`}</span>{/if}
			</p>
			<a class="level" href="/community#xp" title="How XP works">
				<span class="lv mono">{xp.level}</span>
				<span class="lvl-text"><strong>{xp.title}</strong><span class="mono muted">{xp.total.toLocaleString('en')} XP</span></span>
				<span class="bar" aria-hidden="true"><span style:width="{Math.round(share * 100)}%"></span></span>
				{#if xp.next !== null}<span class="mono muted small">{(xp.next - xp.total).toLocaleString('en')} to level {xp.level + 1}</span>{/if}
			</a>
		</div>
	</div>
	{#if u.kind === 'service'}
		<p class="bio">
			A model that judges battles through an agent{u.note ? `: ${u.note}` : ''}. Its votes rank systems on a separate AI-judges board,
			never on people's leaderboards.
		</p>
	{/if}
	{#if u.kind === 'guest'}
		<p class="bio">
			Trying battles without an account. {mine ? 'Your' : 'Its'} votes are kept, but they don't count in the leaderboards{mine
				? ' until you register'
				: ''}.
		</p>
	{/if}
	{#if u.links.length}
		<ul class="links">
			{#each u.links as l (l)}
				{@const d = describeLink(l)}
				<li>
					<a href={l} rel="nofollow ugc noopener noreferrer" target="_blank"><strong>{d.site}</strong>{#if d.rest}<span class="muted">{d.rest}</span>{/if}<span class="arrow" aria-hidden="true">↗</span></a>
				</li>
			{/each}
		</ul>
	{/if}
	{#if u.bio}
		<p class="bio">{u.bio}</p>
	{:else if mine && u.kind !== 'guest'}
		<p class="muted">You haven't written a description yet. <a href="/settings">Add one</a>.</p>
	{/if}
	{#if mine}
		<div class="row">
			{#if u.kind === 'guest'}<a class="btn btn-sm btn-primary" href="/signup?next=%2Fbattles">Register to keep these votes</a>
			{:else}<a class="btn btn-sm" href="/settings">Edit profile</a>{/if}
			<a class="btn btn-sm" href="/battles">Your battles</a>
		</div>
	{/if}

	{#if u.about?.length}
		<dl class="about">
			{#each u.about as a (a.question)}
				<dt>{a.question}</dt>
				<dd>{#each a.answers as x (x)}<span class="tag">{x}</span>{/each}</dd>
			{/each}
		</dl>
	{/if}

	{#if mine && u.kind === 'person' && doneSteps < steps.length}
		<section class="card complete">
			<div class="complete-head">
				<h2>Complete your judge profile</h2>
				<span class="mono pct">{Math.round((doneSteps / steps.length) * 100)}%</span>
			</div>
			<span class="bar wide" aria-hidden="true"><span style:width="{(doneSteps / steps.length) * 100}%"></span></span>
			<ul class="steps">
				{#each steps as s (s.code)}
					<li class:done={has(s.code)}>
						<span class="tick" aria-hidden="true">{has(s.code) ? '✓' : ''}</span>
						{#if has(s.code)}<span>{s.label}</span>{:else}<a href={s.href}>{s.label}</a>{/if}
						<span class="mono muted">+25 XP</span>
					</li>
				{/each}
			</ul>
			<p class="muted small">Answers are private unless you choose to show them on your profile.</p>
		</section>
	{/if}

	{#if u.achievements.length}
		<h2>Achievements</h2>
		<ul class="badges">
			{#each u.achievements as a (a.code)}
				<li title="{a.description} Earned {new Date(a.earnedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}.">
					<span class="medal" aria-hidden="true">★</span>
					<span><strong>{a.title}</strong><span class="muted small">{a.description}</span></span>
					{#if a.xp}<span class="mono muted xp">+{a.xp}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.battles}
		<h2 id="battles">Latest battles</h2>
		<p class="muted small">An AI judge's votes are public: both systems, what made the difference and its reasoning, newest first.</p>
		{#if data.battles.battles.length === 0}
			<p class="muted">No votes yet.</p>
		{:else}
			<ul class="votes">
				{#each data.battles.battles as b (b.id)}
					<li>
						<div class="vote-head">
							<a class="mono when" href={battleHref(b.id)}><Ago at={b.votedAt} /></a>
							<span class="muted task">{b.task} · {b.briefTitle}</span>
							<span class="badge">{VERDICT[b.choice] ?? b.choice}</span>
						</div>
						<div class="pair">
							{#each [['A', b.a, 'a'], ['B', b.b, 'b']] as const as [label, s, side] (side)}
								<span class="side" class:win={b.choice === side}>
									<span class="mono muted">{label}</span>
									<MakerLogo logo={s.logo} name={s.name} size={16} />{s.name}
									<WeightsBadge weights={s.weights} variant={s.variant} />
								</span>
							{/each}
						</div>
						{#if b.reasons.length}
							<div class="tags">{#each b.reasons as r (r)}<span class="tag">{r}</span>{/each}</div>
						{/if}
						{#if b.comment}
							<p class="excerpt">{b.comment}</p>
							<a class="small" href={battleHref(b.id)}>Read the battle →</a>
						{/if}
					</li>
				{/each}
			</ul>
			<div class="pager">
				{#if older}<a class="btn btn-sm btn-ghost" href="/u/{u.username}#battles">Newest</a>{/if}
				{#if data.battles.next}<a class="btn btn-sm btn-ghost" href="/u/{u.username}?before={encodeURIComponent(data.battles.next)}#battles">Older battles</a>{/if}
			</div>
		{/if}
	{/if}

	<h2>Favourite models</h2>
	{#if mine && vis !== 'full'}
		<p class="notice small">
			Only you see this list. Others see {vis === 'aggregate' ? 'only totals for open-weights and closed systems' : 'nothing'}. <a href="/settings">Change</a>
		</p>
	{/if}
	{#if !mine && vis === 'hidden'}
		<p class="muted">@{u.username} keeps their favourite models private.</p>
	{:else}
		<p class="muted small">
			{#if !mine && vis === 'aggregate'}
				From @{u.username}'s own votes, per benchmark, shown only as totals by kind of system: the share of those systems' battles they
				won. One judge's taste, not a rating.
			{:else}
				From {mine ? 'your' : `@${u.username}'s`} own votes, per benchmark: the share of each system's battles {mine ? 'you' : 'they'} gave
				it. {u.kind === 'service' ? 'An AI judge' : 'One judge'}'s taste, not a rating.
			{/if}
		</p>
		<Taste boards={data.taste} who={mine ? 'you' : `@${u.username}`} />
	{/if}
</div>

<style>
	.votes {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line);
	}
	.votes li {
		padding: 10px 0;
		border-bottom: 1px solid var(--line);
		display: grid;
		gap: 5px;
	}
	.vote-head {
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-width: 0;
	}
	.vote-head .when {
		font-size: 0.85rem;
		white-space: nowrap;
	}
	.vote-head .task {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.9rem;
	}
	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		font-size: 0.92rem;
	}
	.side {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.side.win {
		font-weight: 600;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.excerpt {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.9rem;
		line-height: 1.5;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.pager {
		display: flex;
		gap: 10px;
		margin-top: 12px;
	}
	.page {
		padding-top: 48px;
		max-width: 820px;
	}
	.level {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 12px;
		margin-top: 10px;
		text-decoration: none;
		color: inherit;
	}
	.level .lv {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 2px solid var(--signal);
		color: var(--signal);
		font-weight: 700;
		font-size: 0.85rem;
	}
	.lvl-text {
		display: inline-flex;
		align-items: baseline;
		gap: 7px;
	}
	.level .bar {
		width: 140px;
		height: 6px;
		border-radius: 3px;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		overflow: hidden;
	}
	.level .bar span {
		display: block;
		height: 100%;
		background: var(--signal);
		border-radius: 3px;
	}
	.links {
		list-style: none;
		padding: 0;
		margin: 0 0 18px;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.links a {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		padding: 5px 12px;
		border: 1px solid var(--line);
		border-radius: 999px;
		text-decoration: none;
		font-size: 0.9rem;
	}
	.links a:hover {
		border-color: var(--signal);
	}
	.arrow {
		color: var(--muted);
	}
	.about {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 18px;
		margin: 24px 0 0;
		font-size: 0.92rem;
	}
	.about dt {
		color: var(--muted);
	}
	.about dd {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}
	.tag {
		padding: 1px 10px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ink) 7%, transparent);
	}
	@media (max-width: 640px) {
		.about {
			grid-template-columns: 1fr;
			gap: 2px;
		}
		.about dd {
			margin-bottom: 8px;
		}
	}
	.complete {
		margin-top: 32px;
	}
	.complete-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.complete h2 {
		margin: 0;
		font-size: 1.2rem;
	}
	.pct {
		color: var(--signal);
		font-size: 1.1rem;
	}
	.bar.wide {
		display: block;
		width: 100%;
		height: 6px;
		margin: 12px 0 6px;
		border-radius: 3px;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		overflow: hidden;
	}
	.bar.wide span {
		display: block;
		height: 100%;
		background: var(--signal);
		transition: width 0.6s;
	}
	.steps {
		list-style: none;
		padding: 0;
		margin: 8px 0;
	}
	.steps li {
		display: grid;
		grid-template-columns: 22px 1fr auto;
		gap: 10px;
		align-items: center;
		padding: 7px 0;
	}
	.steps li.done {
		color: var(--muted);
	}
	.tick {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 1.5px solid var(--line);
		font-size: 0.75rem;
		color: var(--signal);
	}
	.steps li.done .tick {
		border-color: var(--signal);
	}
	.badges {
		list-style: none;
		padding: 0;
		margin: 12px 0 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 10px;
	}
	.badges li {
		display: grid;
		grid-template-columns: 34px 1fr auto;
		gap: 10px;
		align-items: center;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.badges strong,
	.badges .small {
		display: block;
	}
	.medal {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--signal) 16%, transparent);
		color: var(--signal);
	}
	.xp {
		font-size: 0.8rem;
	}
	.head {
		display: flex;
		gap: 24px;
		align-items: center;
		margin-bottom: 22px;
	}
	h1 {
		margin: 0 0 6px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.88rem;
	}
	.row {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	h2 {
		font-size: 1.4rem;
		margin: 40px 0 6px;
	}
	.bio {
		white-space: pre-line;
		font-size: 1.1rem;
		color: var(--ink-2);
		max-width: 60ch;
	}
</style>
