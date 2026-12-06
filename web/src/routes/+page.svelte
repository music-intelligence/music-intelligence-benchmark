<script lang="ts">
	import Seo, { SITE_NAME, GITHUB_URL, DISCORD_URL } from '#lib/components/Seo.svelte';
	import { PUBLIC_SPEC_URL } from '$app/env/public';
	import { page } from '$app/state';
	import { AREA_LABEL, type Area } from '#lib/api.ts';
	import GithubStars from '#lib/components/GithubStars.svelte';
	import DiscordIcon from '~icons/iconoir/discord';
	import TopFamilies from '#lib/components/TopFamilies.svelte';

	let { data } = $props();
	const live = $derived(data.experiments.some((x) => x.experiment.status === 'active'));
	const judge = $derived(data.me && data.me.kind !== 'guest' ? data.me : null);
	const areas: Area[] = ['create', 'manipulate', 'understand', 'interact'];
	const AREA_NOTE: Record<Area, string> = {
		create: 'Making music and sound from a brief',
		manipulate: 'Changing audio that already exists',
		understand: 'Hearing, describing and judging music',
		interact: 'Playing along, live and in tools'
	};

	// The flagship benchmark's votes, for the hero's leading families; all votes for the numbers.
	const f1Votes = $derived(data.experiments.filter((x) => x.family?.code === 'F1').reduce((n, x) => n + x.experiment.votes, 0));
	const votes = $derived(data.experiments.reduce((n, x) => n + x.experiment.votes, 0));
	const ranked = $derived(data.catalog.filter((e) => e.benchmarked.length).length);
	const open = $derived(data.catalog.filter((e) => e.weights === 'open').length);
	const fmt = (n: number) => n.toLocaleString('en');

	// A decorative waveform for the battle illustration: fixed, so it never jumps between renders.
	const wave = (seed: number) =>
		Array.from({ length: 44 }, (_, i) => {
			const v = Math.abs(Math.sin(i * 0.55 + seed) * 0.6 + Math.sin(i * 1.7 + seed * 2) * 0.3 + Math.sin(i * 0.13) * 0.25);
			return Math.round(18 + Math.min(1, v) * 82);
		});
	const waveA = wave(1.3);
	const waveB = wave(4.1);

	const benefits = [
		{
			icon: 'taste',
			title: 'Discover your own taste',
			text: 'Your blind votes build a musical profile: the systems you really prefer, found without logos, hype or price tags. It gets sharper with every vote.'
		},
		{
			icon: 'ear',
			title: 'Hear the frontier first',
			text: 'New systems join the arena soon after release, open-weight ones often on the day the weights appear. Hear them side by side on the same brief.'
		},
		{
			icon: 'scale',
			title: 'Shape an independent reference',
			text: 'Your votes become rankings that musicians, developers and researchers rely on. Nobody can pay for a result, and every result is published.'
		},
		{
			icon: 'badge',
			title: 'Earn your standing',
			text: 'XP, levels and achievements for careful listening, and a public profile with your genres. Progress is recognition: it never changes what a vote counts.'
		}
	];

	const pillars = $derived([
		{ name: 'Catalog', href: '/catalog', text: 'Every model, app, plugin and library in music AI, released or announced, grouped into families.', stat: `${data.catalog.length} entries` },
		{ name: 'Benchmarks', href: '/benchmarks', text: 'Controlled experiments and blind listening, with honest uncertainty and a record of progress.', stat: '10 benchmarks' },
		{ name: 'Community', href: '/judges', text: 'Judges with a musical identity: their genres, their experience and their own taste.', stat: 'Founding jury open' },
		{ name: 'Lab', href: PUBLIC_SPEC_URL + '/lab', text: 'Your brief, the systems you pick, judged blind. Personal results, kept apart from the rankings.', stat: 'Coming later' }
	]);

	const audiences = [
		{ who: 'Listeners & musicians', get: 'A map of what exists, which systems suit your taste, and a musical profile that grows with every vote.' },
		{ who: 'Developers', get: 'Independent results on fixed briefs, genre-specific feedback and a public record of progress between versions.' },
		{ who: 'Researchers', get: 'Versioned experiments, open preference data with listener cohorts and a long-term record of the field.' }
	];

	const principles = [
		{ title: 'Blind', text: 'Names stay hidden until you vote. Order is random and loudness is matched.' },
		{ title: 'Open', text: 'The method and anonymised vote data are public under CC BY 4.0, and the code under MIT.' },
		{ title: 'Not for sale', text: 'Developers may fund the process, never the outcome. Every result is published.' },
		{ title: 'Honest', text: 'Ratings carry confidence intervals and appear only once they pass their gates.' }
	];

	const siteLd = [
		{
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: SITE_NAME,
			alternateName: 'MIB',
			url: page.url.origin + '/',
			description: 'An independent, open benchmark of music AI built on blind listening battles.'
		},
		{
			'@context': 'https://schema.org',
			'@type': 'Organization',
			name: SITE_NAME,
			alternateName: 'MIB',
			url: page.url.origin + '/',
			logo: page.url.origin + '/icon-512.png',
			sameAs: [GITHUB_URL, DISCORD_URL, PUBLIC_SPEC_URL.replace(/\/spec$/, '')]
		}
	];
</script>

<Seo
	full
	title="Music Intelligence Benchmark: how good is music AI, really?"
	description="An independent, open benchmark of music AI. Judge blind listening battles between AI music generators and see public rankings with honest uncertainty, for open-weight and proprietary systems alike."
	jsonld={siteLd}
/>

<section class="hero">
	<div class="wrap split">
		<div class="intro">
			<p class="eyebrow">Open benchmark for music AI · Phase 1</p>
			<h1>How good is music AI, <em>really?</em></h1>
			<p class="lede">
				MIB is an independent benchmark built by listeners. Hear two tracks made from the same brief, without knowing who made them, and pick the one you
				prefer. Every vote sharpens a public ranking and teaches you something about your own taste.
			</p>
			<div class="cta">
				{#if live}
					<a class="btn btn-signal" href="/battle">{judge ? 'Continue judging' : 'Start judging'} →</a>
				{/if}
				<a class="btn" href="/benchmarks">See the rankings</a>
				<GithubStars large url={data.github?.url ?? 'https://github.com/music-intelligence/music-intelligence-benchmark'} stars={data.github?.stars ?? null} />
				<a class="btn discord" href={DISCORD_URL} rel="external noopener" target="_blank"><DiscordIcon aria-hidden="true" />Discord</a>
			</div>
			<p class="trust">
				<span>Free</span><span>Try it without an account</span><span>Open source (MIT) &amp; open data (CC BY 4.0)</span>
			</p>
		</div>
		<TopFamilies entries={data.catalog} code="F1" slug="music-generation" title="Music generation" votes={f1Votes} />
	</div>
</section>

<section class="numbers" aria-label="MIB in numbers">
	<div class="wrap">
		<dl>
			<div><dt>Blind votes counted</dt><dd>{fmt(votes)}</dd></div>
			<div><dt>Models &amp; tools catalogued</dt><dd>{fmt(data.catalog.length)}</dd></div>
			<div><dt>Models ranked blind</dt><dd>{fmt(ranked)}</dd></div>
			<div><dt>With open weights</dt><dd>{fmt(open)}</dd></div>
		</dl>
	</div>
</section>

<section class="wrap block">
	<p class="eyebrow">Why judge</p>
	<h2>Your ears are the benchmark</h2>
	<p class="lede">
		Automatic metrics can't tell whether a song works. Listeners can. Lend MIB yours for a few minutes, and here is what you get back.
	</p>
	<div class="benefits">
		{#each benefits as b, i (b.title)}
			<article class="benefit">
				<span class="ico" aria-hidden="true">
					{#if b.icon === 'taste'}
						<svg viewBox="0 0 24 24"><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z" /></svg>
					{:else if b.icon === 'ear'}
						<svg viewBox="0 0 24 24"><path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10" /></svg>
					{:else if b.icon === 'scale'}
						<svg viewBox="0 0 24 24"><path d="M12 4v16M6 20h12M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0L5 8zM19 8l-2.5 6a3 3 0 0 0 5 0L19 8z" /></svg>
					{:else}
						<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="5" /><path d="M8.5 13 7 21l5-3 5 3-1.5-8" /></svg>
					{/if}
				</span>
				<span class="num mono">0{i + 1}</span>
				<h3>{b.title}</h3>
				<p>{b.text}</p>
			</article>
		{/each}
	</div>
</section>

<section class="how">
	<div class="wrap split how-split">
		<div>
			<p class="eyebrow">How a vote works</p>
			<h2>Two tracks, one brief, no names</h2>
			<ol class="steps">
				<li>
					<span class="n mono">1</span>
					<div><strong>Same brief.</strong> Both tracks answer the same prompt, generated under the same rules, with no hand-picking.</div>
				</li>
				<li>
					<span class="n mono">2</span>
					<div><strong>Listen blind.</strong> Order is random and loudness is matched. You choose by ear alone.</div>
				</li>
				<li>
					<span class="n mono">3</span>
					<div><strong>See the reveal.</strong> After your vote, the names appear, the rankings update and your taste profile moves.</div>
				</li>
			</ol>
			<p class="muted">The full method is in the <a href={PUBLIC_SPEC_URL + '/arena'}>specification</a>.</p>
		</div>
		<div class="mock" aria-hidden="true">
			<p class="brief"><span class="eyebrow">Brief</span>Melancholic synth-pop, airy female vocal, 100 BPM, about a city at night</p>
			{#each [['A', waveA, 0.62], ['B', waveB, 0.34]] as [side, bars, played] (side)}
				<div class="track">
					<span class="side mono">{side}</span>
					<span class="wave">
						{#each bars as number[] as h, i (i)}
							<i style:height="{h}%" class:on={i / (bars as number[]).length < (played as number)}></i>
						{/each}
					</span>
				</div>
			{/each}
			<div class="choose">
				<span>A is better</span><span>About the same</span><span>B is better</span>
			</div>
		</div>
	</div>
</section>

<section class="wrap block">
	<p class="eyebrow">What MIB is</p>
	<h2>One place to understand music AI</h2>
	<p class="lede">What exists, how well it works, and which systems suit you. Only the benchmarks publish rankings; everything else helps you find your way.</p>
	<div class="pillars">
		{#each pillars as p (p.name)}
			<a class="pillar" href={p.href} rel={p.href.startsWith('http') ? 'external' : undefined}>
				<h3>{p.name}</h3>
				<p>{p.text}</p>
				<span class="stat mono">{p.stat} →</span>
			</a>
		{/each}
	</div>
</section>

<section class="wrap block" id="benchmarks">
	<p class="eyebrow">The suite</p>
	<h2>Ten benchmarks, four areas</h2>
	<p class="lede">
		Music generation is where we start. Each benchmark covers one family of abilities with its own tasks and leaderboard, and a system that does several things gets a
		separate result in each, never one combined score.
	</p>
	<div class="areas">
		{#each areas as area (area)}
			{@const fams = data.families.filter((f) => f.area === area)}
			<div class="area tone-{area}">
				<h3>{AREA_LABEL[area]}</h3>
				<p class="note">{AREA_NOTE[area]}</p>
				<ul>
					{#each fams as f (f.code)}
						<li class:live={f.status === 'active'}>
							<a href="/benchmarks/{f.slug}">
								<span class="code mono">{f.code}</span>
								<span class="t">{f.title}</span>
								{#if f.status === 'active'}<span class="badge badge-signal dot">Live</span>{/if}
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>
	<p class="more"><a href="/benchmarks">All benchmarks and their rankings →</a></p>
</section>

<section class="wrap block">
	<p class="eyebrow">Who it's for</p>
	<h2>Built for the people who care how music AI sounds</h2>
	<div class="audiences">
		{#each audiences as a (a.who)}
			<div class="aud">
				<h3>{a.who}</h3>
				<p>{a.get}</p>
			</div>
		{/each}
	</div>
</section>

<section class="principles">
	<div class="wrap">
		<p class="eyebrow">Independent by design</p>
		<h2>Growth serves the evidence</h2>
		<div class="plist">
			{#each principles as p (p.title)}
				<div>
					<h3>{p.title}</h3>
					<p>{p.text}</p>
				</div>
			{/each}
		</div>
		<p class="muted">How MIB works with developers, and what it will never do: <a href={PUBLIC_SPEC_URL + '/vision'}>Vision &amp; growth</a>.</p>
	</div>
</section>

<section class="wrap final">
	<div class="band">
		{#if judge}
			<div>
				<p class="eyebrow">Thanks for judging</p>
				<h2>Every vote moves the rankings</h2>
				<p>
					You have cast {fmt(judge.votes)} vote{judge.votes === 1 ? '' : 's'}. The rankings need many careful listeners in every genre before they can be published, so
					a few more today helps them get there.
				</p>
			</div>
			<div class="cta">
				{#if live}<a class="btn btn-signal" href="/battle">Continue judging →</a>{/if}
				<a class="btn" href="/u/{judge.username}">Your profile</a>
			</div>
		{:else}
			<div>
				<p class="eyebrow">Early days</p>
				<h2>Join the founding jury</h2>
				<p>
					MIB is just starting. The first judges shape the rules, the briefs and the genres we cover, and are recognised as founding judges. All it takes is a pair of
					ears and a few minutes.
				</p>
			</div>
			<div class="cta">
				<a class="btn btn-signal" href="/signup?next=%2Fbattle">Join as a judge →</a>
				{#if live}<a class="btn" href="/battle">Try a battle first</a>{/if}
			</div>
		{/if}
	</div>
</section>

<style>
	/* Hero */
	.hero {
		padding: 72px 0 64px;
		border-bottom: 1px solid var(--line);
		background:
			radial-gradient(1200px 340px at 80% -10%, color-mix(in srgb, var(--signal) 11%, transparent), transparent),
			var(--bg);
	}
	.hero h1 em {
		color: var(--signal-ink);
	}
	.split {
		display: grid;
		grid-template-columns: minmax(0, 1.35fr) minmax(320px, 1fr);
		gap: 56px;
		align-items: center;
	}
	@media (max-width: 960px) {
		.split {
			grid-template-columns: 1fr;
			gap: 32px;
		}
	}
	.cta {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		align-items: center;
	}
	.cta .discord :global(svg) {
		width: 18px;
		height: 18px;
	}
	.intro .cta {
		margin: 28px 0 18px;
	}
	.trust {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.trust span::before {
		content: '✓';
		color: var(--ok);
		margin-right: 6px;
	}
	.muted {
		color: var(--muted);
	}
	.block {
		padding: 88px 0 0;
	}
	.block h2,
	.how h2,
	.principles h2 {
		margin-top: 0;
		font-size: clamp(2rem, 4vw, 2.8rem);
	}

	/* Numbers */
	.numbers {
		border-bottom: 1px solid var(--line);
		background: var(--surface);
	}
	.numbers dl {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		margin: 0;
	}
	.numbers dl > div {
		padding: 26px 24px;
		border-left: 1px solid var(--line);
	}
	.numbers dl > div:first-child {
		border-left: 0;
		padding-left: 0;
	}
	.numbers dd {
		margin: 0;
		font-family: var(--font-serif);
		font-size: clamp(2.2rem, 4vw, 3rem);
		line-height: 1;
		color: var(--ink);
	}
	.numbers dt {
		order: 2;
		font-family: var(--font-mono);
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--muted);
		margin-top: 10px;
	}
	.numbers dl > div {
		display: flex;
		flex-direction: column-reverse;
		justify-content: flex-end;
	}
	@media (max-width: 720px) {
		.numbers dl {
			grid-template-columns: 1fr 1fr;
		}
		.numbers dl > div {
			padding: 20px 16px;
		}
		.numbers dl > div:nth-child(odd) {
			border-left: 0;
			padding-left: 0;
		}
		.numbers dl > div:nth-child(n + 3) {
			border-top: 1px solid var(--line);
		}
	}

	/* Benefits */
	.benefits {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 14px;
		margin-top: 32px;
	}
	@media (max-width: 720px) {
		.benefits {
			grid-template-columns: 1fr;
		}
	}
	.benefit {
		position: relative;
		padding: 28px 28px 26px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--surface);
		overflow: hidden;
	}
	.benefit::after {
		content: '';
		position: absolute;
		inset: auto -40px -60px auto;
		width: 180px;
		height: 180px;
		border-radius: 50%;
		background: radial-gradient(closest-side, color-mix(in srgb, var(--signal) 12%, transparent), transparent);
		pointer-events: none;
	}
	.ico {
		display: inline-grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background: var(--signal-soft);
		color: var(--signal-ink);
	}
	.ico svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.benefit .num {
		position: absolute;
		top: 28px;
		right: 28px;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.benefit h3 {
		margin: 18px 0 8px;
		font-size: 1.6rem;
	}
	.benefit p {
		margin: 0;
		color: var(--ink-2);
		max-width: 46ch;
	}

	/* How a vote works */
	.how {
		margin-top: 88px;
		padding: 80px 0;
		border-block: 1px solid var(--line);
		background:
			radial-gradient(900px 300px at 100% 100%, color-mix(in srgb, var(--signal) 8%, transparent), transparent),
			var(--surface);
	}
	.how-split {
		align-items: center;
	}
	.steps {
		list-style: none;
		padding: 0;
		margin: 24px 0 18px;
		display: grid;
		gap: 18px;
	}
	.steps li {
		display: grid;
		grid-template-columns: 36px 1fr;
		gap: 14px;
		color: var(--ink-2);
	}
	.steps strong {
		color: var(--ink);
	}
	.steps .n {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
		color: var(--signal-ink);
		font-size: 0.85rem;
	}
	.mock {
		padding: 22px;
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--bg);
		box-shadow: var(--shadow);
		display: grid;
		gap: 12px;
	}
	.brief {
		margin: 0 0 4px;
		font-family: var(--font-serif);
		font-size: 1.25rem;
		line-height: 1.3;
	}
	.brief .eyebrow {
		display: block;
		margin-bottom: 6px;
	}
	.track {
		display: grid;
		grid-template-columns: 34px 1fr;
		gap: 12px;
		align-items: center;
		padding: 12px 14px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
	}
	.side {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
	}
	.wave {
		display: flex;
		align-items: center;
		gap: 2px;
		height: 38px;
	}
	.wave i {
		flex: 1;
		border-radius: 2px;
		background: var(--line-strong);
	}
	.wave i.on {
		background: var(--signal);
	}
	.choose {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 8px;
		margin-top: 4px;
	}
	.choose span {
		text-align: center;
		padding: 10px 14px;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		font-size: 0.85rem;
		font-weight: 500;
	}
	@media (max-width: 520px) {
		.mock {
			padding: 16px;
		}
		.choose {
			grid-template-columns: auto 1fr auto;
			gap: 6px;
		}
		.choose span {
			padding: 9px 10px;
			font-size: 0.76rem;
			white-space: nowrap;
		}
	}
	.choose span:first-child {
		background: var(--signal);
		border-color: var(--signal);
		color: #fff;
	}

	/* Pillars */
	.pillars {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		margin-top: 32px;
	}
	@media (max-width: 960px) {
		.pillars {
			grid-template-columns: repeat(2, 1fr);
		}
	}
	@media (max-width: 560px) {
		.pillars {
			grid-template-columns: 1fr;
		}
	}
	.pillar {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 22px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--surface);
		text-decoration: none;
		color: inherit;
		transition:
			border-color 0.15s,
			transform 0.15s;
	}
	.pillar:hover {
		border-color: var(--signal);
		transform: translateY(-2px);
	}
	.pillar h3 {
		margin: 0;
		font-size: 1.7rem;
	}
	.pillar p {
		margin: 0;
		flex: 1;
		color: var(--ink-2);
		font-size: 0.93rem;
	}
	.pillar .stat {
		margin-top: 10px;
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--signal-ink);
	}

	/* Suite */
	#benchmarks {
		scroll-margin-top: 80px;
	}
	.areas {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		margin-top: 32px;
	}
	@media (max-width: 960px) {
		.areas {
			grid-template-columns: repeat(2, 1fr);
		}
	}
	@media (max-width: 560px) {
		.areas {
			grid-template-columns: 1fr;
		}
	}
	.area {
		padding: 20px 18px 14px;
		border: 1px solid var(--line);
		border-top: 3px solid var(--c);
		border-radius: 14px;
		background: linear-gradient(180deg, color-mix(in srgb, var(--c) 7%, var(--surface)), var(--surface) 55%);
	}
	.area h3 {
		margin: 0;
		color: var(--c);
		font-size: 1.6rem;
	}
	.area .note {
		margin: 2px 0 12px;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.area ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.area li a {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
		text-decoration: none;
		color: var(--ink-2);
	}
	.area li a:hover .t {
		color: var(--ink);
		text-decoration: underline;
	}
	.area li.live .t {
		color: var(--ink);
		font-weight: 600;
	}
	.area .code {
		font-size: 0.72rem;
		color: var(--c);
		min-width: 24px;
	}
	.area .t {
		flex: 1;
		font-size: 0.93rem;
	}

	.more {
		margin: 18px 0 0;
	}
	.more a {
		color: var(--ink-2);
		text-decoration: none;
	}
	.more a:hover {
		color: var(--signal-ink);
	}

	/* Audiences */
	.audiences {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0;
		margin-top: 28px;
		border-top: 1px solid var(--line);
	}
	@media (max-width: 760px) {
		.audiences {
			grid-template-columns: 1fr;
		}
	}
	.aud {
		padding: 24px 24px 0 0;
	}
	.aud h3 {
		margin: 0 0 8px;
		font-size: 1.5rem;
	}
	.aud p {
		margin: 0;
		color: var(--ink-2);
	}

	/* Principles */
	.principles {
		margin-top: 88px;
		padding: 80px 0;
		background:
			radial-gradient(700px 260px at 0% 0%, rgba(255, 106, 61, 0.16), transparent),
			radial-gradient(600px 240px at 100% 100%, rgba(255, 106, 61, 0.08), transparent),
			#111014;
		border-block: 1px solid #2b2b30;
		color: #edebe5;
		--ink: #edebe5;
		--ink-2: #c9c6be;
		--muted: #96938a;
		--line: #2b2b30;
	}
	.principles h2 {
		color: var(--ink);
	}
	.principles a {
		color: #ff8a64;
	}
	.plist {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 28px;
		margin: 32px 0 28px;
	}
	@media (max-width: 860px) {
		.plist {
			grid-template-columns: 1fr 1fr;
		}
	}
	.plist div {
		padding-top: 16px;
		border-top: 2px solid #ff6a3d;
	}
	.plist h3 {
		margin: 0 0 6px;
		font-size: 1.6rem;
		color: var(--ink);
	}
	.plist p {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.95rem;
	}

	/* Final call */
	.final {
		padding: 88px 0 24px;
	}
	.band {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 32px;
		align-items: center;
		padding: 44px;
		border-radius: 22px;
		border: 1px solid color-mix(in srgb, var(--signal) 30%, var(--line));
		background:
			radial-gradient(80% 140% at 0% 0%, color-mix(in srgb, var(--signal) 16%, transparent), transparent 70%),
			var(--surface);
	}
	.band h2 {
		margin: 0 0 10px;
		font-size: clamp(2rem, 4vw, 2.8rem);
	}
	.band p:not(.eyebrow) {
		margin: 0;
		color: var(--ink-2);
		max-width: 56ch;
	}
	@media (max-width: 760px) {
		.band {
			grid-template-columns: 1fr;
			padding: 28px 22px;
		}
	}
</style>
