<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	// Your XP: level and progress, standing, achievements earned and still to
	// earn, and every recent reward. Opened from the XP meter in the header.
	import { battleHref } from '#lib/api.ts';

	let { data } = $props();
	const m = $derived(data.mine);
	const xp = $derived(m.xp);
	const share = $derived(xp.next === null ? 1 : (xp.total - xp.from) / (xp.next - xp.from));
	const earned = $derived(m.achievements.filter((a) => a.earnedAt));
	const toEarn = $derived(m.achievements.filter((a) => !a.earnedAt));
	const fmt = (n: number) => n.toLocaleString('en');
	const day = (s: string) => new Date(s).toLocaleDateString(undefined, { dateStyle: 'medium' });
	const when = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const R = 52;
	const C = 2 * Math.PI * R;
	/** Where an achievement not yet earned is earned. */
	const how = (code: string) => (!code.startsWith('profile.') ? '/battle' : m.kind === 'guest' ? '/signup?next=%2Fxp' : '/settings');
</script>

<Seo title="Your XP" noindex />

<div class="wrap page">
	<p class="eyebrow">Your progress</p>
	<div class="hero">
		<svg class="ring" viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">
			<circle cx="60" cy="60" r={R} class="track" />
			<circle cx="60" cy="60" r={R} class="arc" stroke-dasharray={C} stroke-dashoffset={C * (1 - share)} />
		</svg>
		<div class="lv-in-ring mono" aria-hidden="true">{xp.level}</div>
		<div>
			<h1>{xp.title}</h1>
			<p class="total"><span class="mono big">{fmt(xp.total)}</span><span class="unit">XP</span><span class="muted">level {xp.level} of {m.levels.length}</span></p>
			{#if xp.next !== null}
				<div class="bar" aria-hidden="true"><span style:width="{Math.round(share * 100)}%"></span></div>
				<p class="muted small">{fmt(xp.next - xp.total)} XP to level {xp.level + 1}, {m.levels[xp.level]?.title}</p>
			{:else}
				<p class="muted small">The top level. Legendary.</p>
			{/if}
		</div>
	</div>

	<div class="tiles">
		<div class="tile card"><span class="n mono">{fmt(m.votes)}</span><span class="l">battles judged</span></div>
		<div class="tile card"><span class="n mono">+{fmt(m.week)}</span><span class="l">XP in the last 7 days</span></div>
		<a class="tile card" href="/community?period=all">
			<span class="n mono">{m.rank ? `#${fmt(m.rank)}` : '–'}</span><span class="l">{m.rank ? 'on the Judges board, all time' : 'guests are not ranked'}</span>
		</a>
		<div class="tile card"><span class="n mono">{earned.length}/{m.achievements.length}</span><span class="l">achievements</span></div>
	</div>

	<h2>Achievements</h2>
	<ul class="badges">
		{#each earned as a (a.code)}
			<li class="got" title="Earned {day(a.earnedAt!)}">
				<span class="medal" aria-hidden="true">★</span>
				<span><strong>{a.title}</strong><span class="muted small">{a.description}</span><span class="muted tiny">Earned {day(a.earnedAt!)}</span></span>
				{#if a.xp}<span class="mono xp">+{a.xp}</span>{/if}
			</li>
		{/each}
		{#each toEarn as a (a.code)}
			<li class="locked">
				<span class="medal" aria-hidden="true">☆</span>
				<span>
					<strong><a href={how(a.code)}>{a.title}</a></strong><span class="muted small">{a.description}</span>
					{#if a.need}
						<span class="prog" aria-label="{a.have} of {a.need}"><span style:width="{Math.min(100, ((a.have ?? 0) / a.need) * 100)}%"></span></span>
						<span class="muted tiny mono">{fmt(a.have ?? 0)} / {fmt(a.need)}</span>
					{/if}
				</span>
				{#if a.xp}<span class="mono xp">+{a.xp}</span>{/if}
			</li>
		{/each}
	</ul>

	<div class="cols">
		<section>
			<h2>Recent XP</h2>
			{#if m.entries.length}
				<ol class="log">
					{#each m.entries as e (e.kind + (e.battle ?? '') + e.at)}
						<li>
							<span class="what">
								{#if e.kind === 'battle'}
									<a href={battleHref(e.battle!)}>Judged a battle</a>
									{#if e.bonus}<span class="muted small">{`+${e.bonus} for listening`}</span>{/if}
								{:else}
									<span>Achievement: <strong>{e.title ?? e.kind}</strong></span>
								{/if}
								<span class="muted tiny">{when(e.at)}</span>
							</span>
							<span class="mono amt">+{e.base + e.bonus}</span>
						</li>
					{/each}
				</ol>
			{:else}
				<p class="muted">No XP yet. <a href="/battle">Judge your first battle</a>.</p>
			{/if}
		</section>
		<section>
			<h2>Levels</h2>
			<ol class="levels">
				{#each m.levels as l (l.level)}
					<li class:reached={xp.level >= l.level} class:here={xp.level === l.level}>
						<span class="lv mono">{l.level}</span><span>{l.title}</span><span class="mono muted">{fmt(l.xp)}</span>
					</li>
				{/each}
			</ol>
			<p class="muted small">
				10 XP per battle, up to 10 more for listening, and achievements. XP never changes how much a vote counts. <a href="/community">The Judges board →</a>
			</p>
		</section>
	</div>
</div>

<style>
	.page {
		padding-top: 40px;
		max-width: 960px;
	}
	.hero {
		position: relative;
		display: flex;
		gap: 28px;
		align-items: center;
		margin: 8px 0 28px;
	}
	.ring {
		flex-shrink: 0;
		transform: rotate(-90deg);
	}
	.track {
		fill: color-mix(in srgb, var(--signal) 8%, transparent);
		stroke: color-mix(in srgb, var(--ink) 12%, transparent);
		stroke-width: 8;
	}
	.arc {
		fill: none;
		stroke: var(--signal);
		stroke-width: 8;
		stroke-linecap: round;
		transition: stroke-dashoffset 1s ease-out;
	}
	.lv-in-ring {
		position: absolute;
		left: 0;
		top: 50%;
		width: 132px;
		translate: 0 -50%;
		text-align: center;
		font-size: 2.6rem;
		font-weight: 700;
		color: var(--signal);
	}
	h1 {
		margin: 0;
	}
	.total {
		display: flex;
		align-items: baseline;
		gap: 8px;
		margin: 6px 0 12px;
	}
	.big {
		font-size: 1.8rem;
	}
	.unit {
		color: var(--muted);
	}
	.total .muted {
		margin-left: 8px;
	}
	.bar {
		width: min(420px, 100%);
		height: 8px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--signal);
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.88rem;
	}
	.tiny {
		font-size: 0.78rem;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: 4px;
		text-decoration: none;
		color: inherit;
	}
	a.tile:hover {
		border-color: var(--signal);
	}
	.tile .n {
		font-size: 1.6rem;
		font-weight: 600;
	}
	.tile .l {
		color: var(--muted);
		font-size: 0.85rem;
	}
	h2 {
		font-size: 1.35rem;
		margin: 40px 0 14px;
	}
	.badges {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 10px;
	}
	.badges li {
		display: grid;
		grid-template-columns: 38px 1fr auto;
		gap: 12px;
		align-items: center;
		padding: 12px 14px;
		border: 1px solid var(--line);
		border-radius: 14px;
	}
	.badges strong,
	.badges .small,
	.badges .tiny {
		display: block;
	}
	.badges strong a {
		color: inherit;
	}
	.medal {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--signal) 18%, transparent);
		color: var(--signal);
		font-size: 1.1rem;
	}
	.locked {
		border-style: dashed !important;
	}
	.locked .medal {
		background: color-mix(in srgb, var(--ink) 6%, transparent);
		color: var(--muted);
	}
	.locked .xp {
		color: var(--muted);
	}
	.xp {
		color: var(--signal);
		font-size: 0.85rem;
	}
	.prog {
		display: block;
		height: 4px;
		margin: 8px 0 3px;
		border-radius: 2px;
		background: color-mix(in srgb, var(--ink) 12%, transparent);
		overflow: hidden;
	}
	.prog span {
		display: block;
		height: 100%;
		background: var(--signal);
	}
	.cols {
		display: grid;
		grid-template-columns: 1.4fr 1fr;
		gap: 36px;
	}
	.log,
	.levels {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	.log li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		align-items: center;
		padding: 9px 0;
		border-bottom: 1px solid var(--line);
	}
	.what {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: baseline;
	}
	.what .tiny {
		flex-basis: 100%;
	}
	.amt {
		color: var(--signal);
		font-weight: 600;
	}
	.levels li {
		display: grid;
		grid-template-columns: 30px 1fr auto;
		gap: 10px;
		align-items: center;
		padding: 7px 0;
		color: var(--muted);
	}
	.levels li.reached {
		color: var(--ink);
	}
	.levels li.here {
		font-weight: 600;
	}
	.levels .lv {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 1.5px solid var(--line);
		font-size: 0.8rem;
	}
	.levels li.reached .lv {
		border-color: var(--signal);
		color: var(--signal);
	}
	.levels li.here .lv {
		background: var(--signal);
		color: var(--bg);
	}
	.levels + .small {
		margin-top: 14px;
	}
	@media (max-width: 760px) {
		.tiles {
			grid-template-columns: 1fr 1fr;
		}
		.cols {
			grid-template-columns: 1fr;
			gap: 0;
		}
		.hero {
			gap: 18px;
		}
	}
</style>
