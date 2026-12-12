<script lang="ts">
	import { CHOICE_LABEL, battleHref, takeHref } from '#lib/api.ts';
	import ListeningTrail from '#lib/components/ListeningTrail.svelte';

	let { data } = $props();
	const b = $derived(data.battle);
	const won = (side: 'a' | 'b') => b.choice === side;
	const when = (t: string) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const secs = (s: number | null) => (s == null ? '–' : `${Math.round(s)}s`);
	const STATUS: Record<string, string> = {
		voted: 'Voted',
		open: 'Open: waiting for its judge',
		skipped: 'Skipped: this pair never comes back to them',
		put_back: 'Put back: the pair may come again',
		abandoned: 'Abandoned: unanswered for over an hour'
	};
</script>

<svelte:head><title>Battle {b.id.slice(0, 8)} · Admin · MIB</title></svelte:head>

<div class="wrap page">
	<p class="crumbs mono"><a href="/admin">Battle log</a> / {b.id.replaceAll('-', '')}</p>
	<div class="title">
		<h1>{b.choice ? CHOICE_LABEL[b.choice] : STATUS[b.status]}</h1>
		<a class="btn btn-sm" href={battleHref(b.id)}>Battle page →</a>
	</div>
	<div class="badges">
		<a class="badge" href="/u/{b.user}">@{b.user}</a>
		{#if b.userKind === 'service'}<span class="badge">AI judge</span>{/if}{#if b.userKind === 'guest'}<span class="badge">Guest · not rated</span>{/if}
		<span class="badge">{b.experiment}</span>
		<a class="badge" href="/admin/briefs/{b.brief}">{b.brief} · {b.briefTitle}</a>
	</div>

	<dl class="facts card">
		<dt>Dealt</dt><dd>{when(b.createdAt)}</dd>
		{#if b.votedAt}<dt>Voted</dt><dd>{when(b.votedAt)}</dd>{/if}
		<dt>Listened</dt><dd class="mono">A {secs(b.listenA)} · B {secs(b.listenB)}</dd>
		{#if b.unlistenable}<dt>Unlistenable</dt><dd>{b.unlistenable === 'both' ? 'both songs' : `song ${b.unlistenable.toUpperCase()}`}</dd>{/if}
		{#if b.adherence}<dt>Follows the request</dt><dd>{b.adherence === 'tie' ? 'about the same' : b.adherence.toUpperCase()}</dd>{/if}
		{#if b.reasons.length}<dt>Reasons</dt><dd>{b.reasons.join(', ')}</dd>{/if}
	</dl>

	{#if b.comment}
		<blockquote class="comment"><span class="mono muted">@{b.user} wrote · {b.userKind === 'service' ? 'public on the battle page' : 'editors only'}</span>{b.comment}</blockquote>
	{/if}

	{#if b.listening}
		<section class="listening card">
			<h3>What they played</h3>
			<p class="muted small">From the web player: the stretches heard, then every stretch in play order (time since the first play, track, from–to).</p>
			<ListeningTrail listening={b.listening} durations={{ a: b.a.durationS, b: b.b.durationS }} />
		</section>
	{/if}

	<div class="cols">
			<section>
				<h3>What voters saw</h3>
				<p class="label mono muted">Prompt</p>
				<p class="text">{b.prompt}</p>
				{#if b.lyrics}
					<p class="label mono muted">Lyrics</p>
					<pre>{b.lyrics}</pre>
				{/if}
			</section>
			{#each [['A', b.a], ['B', b.b]] as const as [label, s] (label)}
				<section class:win={won(label === 'A' ? 'a' : 'b')}>
					<h3>{label}: {s.name} <a class="mono muted" href={takeHref(b.brief, b.experiment, s.system, s.take)}>take {s.take} →</a></h3>
					<p class="mono muted small">{s.model || s.system} · {Math.round(s.durationS)}s</p>
					<audio controls preload="none" src={s.audioUrl}></audio>
					{#if s.used}
						{#if s.used.title}<p class="label mono muted">Title</p><p class="text">{s.used.title}</p>{/if}
						{#if s.used.style}
							<p class="label mono muted">
								Style it used {#if s.used.style_changed}<span class="badge badge-signal">rewritten</span>{:else}<span class="badge">as given</span>{/if}
							</p>
							<p class="text">{s.used.style}</p>
						{/if}
						{#if s.used.lyrics}
							<p class="label mono muted">
								Lyrics it used
								{#if s.used.lyrics_changed === 'written'}<span class="badge">written by the system</span>
								{:else if s.used.lyrics_changed}<span class="badge badge-signal">changed</span>
								{:else}<span class="badge">as given</span>{/if}
							</p>
							<pre>{s.used.lyrics}</pre>
						{/if}
					{:else}
						<p class="muted small">The service reported nothing about what it used.</p>
					{/if}
				</section>
			{/each}
		</div>
	
</div>

<style>
	.page {
		padding-top: 20px;
		max-width: 1160px;
	}
	.crumbs a {
		color: inherit;
	}
	h1 {
		margin: 4px 0 8px;
	}
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.listening {
		padding: 12px 16px;
		margin: 0 0 16px;
	}
	.listening h3 {
		margin: 0 0 4px;
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: 16px;
	}
	.badge {
		text-transform: none;
	}
	a.badge {
		text-decoration: none;
		color: inherit;
	}
	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 16px;
		padding: 12px 16px;
		margin: 0 0 16px;
	}
	.facts dt {
		color: var(--muted);
	}
	.facts dd {
		margin: 0;
	}
	.comment {
		margin: 0 0 16px;
		padding: 10px 14px;
		border-left: 3px solid var(--line-strong);
		background: var(--surface-2);
		border-radius: 0 8px 8px 0;
		white-space: pre-wrap;
		max-width: 80ch;
	}
	.comment span {
		display: block;
		font-size: 0.75rem;
		margin-bottom: 4px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.85rem;
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		gap: 16px;
	}
	section {
		border: 1px solid var(--line);
		border-radius: 10px;
		padding: 12px 14px;
		background: var(--surface);
		min-width: 0;
	}
	section.win {
		border-color: var(--ok);
	}
	h3 {
		font-size: 1rem;
		margin: 0 0 4px;
	}
	h3 a {
		font-size: 0.78rem;
		font-weight: 400;
		margin-left: 6px;
	}
	.label {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		margin: 12px 0 4px;
	}
	.text {
		margin: 0;
		font-size: 0.9rem;
	}
	pre {
		white-space: pre-wrap;
		font-family: var(--font-sans);
		font-size: 0.85rem;
		margin: 0;
		max-height: 260px;
		overflow: auto;
	}
	audio {
		width: 100%;
		margin-top: 6px;
	}
</style>
