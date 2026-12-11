<script lang="ts">
	import Tip from '#lib/components/ui/Tip.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { systemHref, systemLabel, systemName } from '#lib/api.ts';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import type { SpeedRow } from './+page.ts';

	let { data } = $props();
	const open = $derived(data.rows.filter((r) => r.where !== 'hosted').sort((a, b) => b.realtime - a.realtime));
	const hosted = $derived(data.rows.filter((r) => r.where === 'hosted').sort((a, b) => a.secondsPerSong - b.secondsPerSong));

	/**
	 * One section per kind of work (the benchmark family of the system's takes), so
	 * like is compared with like: making a song and taking the vocal out of one are
	 * different jobs, with speeds orders of magnitude apart. Each has its own scale.
	 */
	const groups = $derived.by(() => {
		const by = new Map<string, { code: string; title: string; sort: number; rows: SpeedRow[] }>();
		for (const r of open) {
			const g = by.get(r.family) ?? { code: r.family, title: r.familyTitle, sort: r.familySort, rows: [] };
			g.rows.push(r);
			by.set(r.family, g);
		}
		return [...by.values()].sort((a, b) => a.sort - b.sort);
	});
	/** What one take does, per family, for the sentences and the chart's caption. */
	const JOB: Record<string, { noun: string; caption: string; doing: string }> = {
		F1: { noun: 'song', doing: 'made', caption: 'Seconds of music made per second of generation. Past the line, a song is ready before it would finish playing.' },
		F5: {
			noun: 'song',
			doing: 'separated',
			caption: 'Seconds of song separated per second of work. Past the line, the vocal is out before the song would finish playing.'
		}
	};
	const job = (code: string) => JOB[code] ?? { noun: 'take', doing: 'processed', caption: 'Seconds of audio per second of work. Past the line, it runs faster than the audio plays.' };

	const takes = $derived(open.reduce((n, r) => n + r.takes, 0));
	// The headline is song generation's, and needs a few takes behind it; one take could be a fluke.
	const gen = $derived(groups.find((g) => g.code === 'F1')?.rows ?? groups[0]?.rows ?? []);
	const fastest = $derived(gen.find((r) => r.takes >= 3) ?? gen[0]);
	const gpus = $derived([...new Set(open.map((r) => r.gpu).filter(Boolean))]);

	// Bars: seconds of audio per second of work, on one linear scale from 0 within
	// each section, with a marked line at 1× (as fast as the song plays).
	const scaleOf = (rows: SpeedRow[]) => Math.max(1.25, ...rows.map((r) => r.realtime)) * 1.08;
	const pct = (x: number, max: number) => `${(x / max) * 100}%`;

	const fmtTime = (s: number) => (s >= 90 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s` : `${Math.round(s)} s`);
	const fmtSong = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
	const fmtX = (x: number) => (x >= 10 ? `${Math.round(x)}×` : `${x.toFixed(x >= 1 ? 1 : 2)}×`);
	const fmtGB = (b?: number) => (b ? `${(b / 1e9).toFixed(1)} GB` : '–');
	const fmtMem = (m?: number) => (m ? `${(m / 1024).toFixed(1)} GB` : '–');
	/** Takes made before records named the machine were all made on this Mac. */
	const LOCAL_MAC = 'Mac mini M4 · 16 GB';
	const gpuName = (r: SpeedRow) => r.gpu?.replace(/^NVIDIA /, '') ?? 'rented GPU';
	const gb = (mib: number) => `${Math.round(mib / 1024)} GB`;
	/** Short, for the table and the sentences: the machine and its memory. */
	const machine = (r: SpeedRow) =>
		r.where === 'remote-gpu' ? `${gpuName(r)}${r.gpuMemoryMib ? ` · ${gb(r.gpuMemoryMib)}` : ''}` : (r.machine ?? LOCAL_MAC);
	const macs = $derived([...new Set(open.filter((r) => r.where === 'local').map(machine))]);
	const sentence = (r: SpeedRow) =>
		`${systemLabel(r, r.id)}: ${fmtX(r.realtime)} realtime — a typical ${fmtSong(r.songSeconds)} song ${job(r.family).doing} in ${fmtTime(r.secondsPerSong)} on ${machine(r)}` +
		`${r.songsPerRun > 1 ? `, ${r.songsPerRun} songs per run` : ''}; median of ${r.takes} take${r.takes === 1 ? '' : 's'}`;
</script>

<svelte:head>
	<title>Inference · MIB</title>
	<meta name="description" content="How the open-weights music models in MIB run, by job (generation, separation): time per song, speed against realtime, hardware, precision, GPU memory and download size, measured on every take." />
</svelte:head>

<div class="wrap page">
	<p class="eyebrow mono">Inference · open weights</p>
	<h1>Running the open models</h1>
	<p class="lede">
		How long the open-weights models in the benchmark take to do their job (make a song, or take the vocal out of one), grouped by that job, on what hardware, at what precision, and how much
		memory and download they need. Nothing here is a vendor's claim: every number is measured on the takes we generated for the
		benchmark, from the record kept with each one.
	</p>

	{#if open.length}
		<div class="stats">
			<div class="card stat"><span class="n">{open.length}</span><span class="mono muted">open-weights systems measured</span></div>
			<div class="card stat"><span class="n">{takes.toLocaleString('en')}</span><span class="mono muted">takes timed</span></div>
			{#if fastest}<div class="card stat"><span class="n">{fmtX(fastest.realtime)}</span><span class="mono muted">fastest{groups.length > 1 ? ` ${fastest.familyTitle.toLowerCase()}` : ''}: {systemLabel(fastest, fastest.id)}</span></div>{/if}
			<div class="card stat"><span class="n">{gpus.length + macs.length}</span><span class="mono muted">machines: {[...macs.map((m) => m.split(' · ')[0]), ...gpus.map((g) => g?.replace(/^NVIDIA /, ''))].join(', ')}</span></div>
		</div>

		{#each groups as g (g.code)}
			{@const max = scaleOf(g.rows)}
			<section class="group" aria-labelledby="group-{g.code}">
				{#if groups.length > 1}<h2 id="group-{g.code}"><span class="code">{g.code}</span> {g.title}</h2>{/if}
				<section class="card chart" aria-labelledby="speed-{g.code}">
					<div class="chart-head">
						<h3 id="speed-{g.code}">Speed</h3>
						<p class="muted small">{job(g.code).caption}</p>
					</div>
					<div class="bars" role="list">
						{#each g.rows as r (r.id)}
							<div class="bar-row" role="listitem">
								<span class="who"><MakerLogo logo={r.logo} name={r.provider} size={16} /><a href={systemHref(r, r.id)}>{systemName(r, r.id)}</a><WeightsBadge weights={r.weights} variant={r.variant} /></span>
								<Tip text={sentence(r)}>
									<span class="track" aria-label={sentence(r)}>
										<span class="one" style:left={pct(1, max)}></span>
										<span class="fill" class:gpu={r.where === 'remote-gpu'} style:width={pct(r.realtime, max)}></span>
										<span class="value mono" style:left={pct(r.realtime, max)}>{fmtX(r.realtime)}</span>
									</span>
								</Tip>
							</div>
						{/each}
						<span></span>
						<div class="axis" aria-hidden="true">
							<span class="realtime mono" style:left={pct(1, max)}>1× realtime</span>
						</div>
					</div>
					<p class="legend small muted">
						{#if g.rows.some((r) => r.where === 'remote-gpu')}<span class="key gpu"></span>rented NVIDIA GPU{/if}
						{#if g.rows.some((r) => r.where === 'local')}<span class="key mac"></span>{[...new Set(g.rows.filter((r) => r.where === 'local').map(machine))].join(', ')}{/if}
					</p>
				</section>

				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>System</th>
								<th>Runs on</th>
								<th class="num">Per {job(g.code).noun}</th>
								<th class="num">Speed</th>
								<th class="num"><Tip text="The most memory any take used: GPU memory on a rented card, unified memory (CPU and GPU together) on a Mac">Peak memory</Tip></th>
								<th class="num"><Tip text="The weights it loads: measured by the engine, or the published size from its Weights section">Download</Tip></th>
								<th class="num">Takes</th>
							</tr>
						</thead>
						<tbody>
							{#each g.rows as r (r.id)}
								<tr>
									<td>
										<span class="who"><MakerLogo logo={r.logo} name={r.provider} size={16} /><a href={systemHref(r, r.id)}>{r.modelName ?? r.name}</a></span>
										<WeightsBadge weights={r.weights} variant={r.variant} />
									</td>
									<td class="small runs">
										<Tip>
											{#snippet content()}
												{#if r.where === 'remote-gpu'}
													<strong>{r.gpu ?? 'A rented NVIDIA GPU'}</strong>{#if r.gpuMemoryMib}, {gb(r.gpuMemoryMib)} of GPU memory{/if}.<br />
													Rented by the hour, one take on it at a time.<br />
													Timed on the GPU alone{r.gpuTimed < r.takes ? ` (${r.gpuTimed} of ${r.takes} takes; the rest whole runs)` : ''}.
												{:else}
													<strong>{machine(r).split(' · ')[0]}</strong>, {machine(r).split(' · ')[1] ?? ''} of memory shared by CPU and GPU.<br />
													MIB's own machine, one song at a time.<br />
													Timed as the whole run, loading the model included.
												{/if}
												{#if r.engine}<br />Engine: {r.engine}{/if}
												{#if r.variant}<br />Precision: {r.variant}{/if}
											{/snippet}
											{machine(r)}
										</Tip>
									</td>
									<td class="num mono">
										{fmtTime(r.secondsPerSong)}
										{#if r.songsPerRun > 1}<Tip text={`One run makes ${r.songsPerRun} songs at once in ${fmtTime(r.secondsPerRun)}`}><span class="muted small"> ({r.songsPerRun}/run)</span></Tip>{/if}
									</td>
									<td class="num mono">{fmtX(r.realtime)}</td>
									<td class="num mono"
										>{#if r.peakGpuMib && r.peakUnified}<Tip text="Unified memory: the most the model's processes held at once, CPU and GPU together (macOS footprint, sampled every 2 s)">{fmtMem(r.peakGpuMib)}</Tip
											>{:else}{fmtMem(r.peakGpuMib)}{/if}</td
									>
									<td class="num mono"
										>{#if r.weightsListed}<Tip text="The published size of the files it runs, from its Weights section">{fmtGB(r.weightsBytes)}</Tip
											>{:else}{fmtGB(r.weightsBytes)}{/if}</td
									>
									<td class="num mono">{r.takes}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/each}
	{:else}
		<p class="muted">No open-weights takes are timed yet.</p>
	{/if}

	{#if hosted.length}
		<h2>Hosted services, for reference</h2>
		<p class="muted narrow">
			A hosted service shows nothing of its hardware, so this is only how long we waited: from the request to finished songs,
			including its queue. Several of them return two songs per request; the time per song splits that wait between them.
		</p>
		<div class="table-wrap">
			<table>
				<thead>
					<tr><th>Service</th><th class="num">Wait per request</th><th class="num">Songs per request</th><th class="num">Per song</th><th class="num">Takes</th></tr>
				</thead>
				<tbody>
					{#each hosted as r (r.id)}
						<tr>
							<td><span class="who"><MakerLogo logo={r.logo} name={r.provider} size={16} /><a href={systemHref(r, r.id)}>{systemName(r, r.id)}</a></span> <WeightsBadge weights={r.weights} variant={r.variant} /></td>
							<td class="num mono">{fmtTime(r.secondsPerRun)}</td>
							<td class="num mono">{r.songsPerRun}</td>
							<td class="num mono">{fmtTime(r.secondsPerSong)}</td>
							<td class="num mono">{r.takes}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}

	<h2>How it is measured</h2>
	<ul class="notes">
		<li><strong>Per song</strong> is the median over a system's takes of the run's time divided by the songs it made. Some engines make two songs in one run (YuE2-RS-FTW): each counts half the run.</li>
		<li><strong>Speed</strong> is the song's length divided by that time, again the median. Each job has its own section and scale: a separator works on a song that exists and is far faster than a model making one, so the two are never ranked together. Songs differ in length, and longer ones take longer, so speed compares systems better than time does.</li>
		<li><strong>On a rented GPU</strong> the time is the GPU's alone: waiting for another take to finish, downloading weights and copying songs back are left out. One take uses the GPU at a time, so takes never slow each other down.</li>
		<li><strong>On the Mac</strong> (a Mac mini with an M4 and 16 GB of memory shared by CPU and GPU) it is the whole run, loading the model included, one song at a time.</li>
		<li>Behind every number is the take's full record, kept with the song: engine build, GPU and driver, the weights with a checksum for every file, and the time of each stage.</li>
	</ul>
</div>

<style>
	.page {
		padding-top: 20px;
		max-width: 1000px;
	}
	.group h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 40px 0 14px;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 10px;
		margin: 22px 0;
	}
	.stat {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 14px 16px;
	}
	.stat .n {
		font-family: var(--font-serif);
		font-size: 2rem;
		line-height: 1;
	}
	.stat .mono {
		font-size: 0.72rem;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.8rem;
	}
	.narrow {
		max-width: 680px;
	}
	.chart {
		padding: 18px 20px 14px;
		margin-bottom: 18px;
	}
	.chart-head h3 {
		margin: 0 0 2px;
	}
	.chart-head p {
		margin: 0 0 14px;
	}
	.bars {
		display: grid;
		grid-template-columns: minmax(150px, max-content) 1fr;
		row-gap: 6px;
		column-gap: 14px;
		position: relative;
	}
	.bar-row {
		display: contents;
	}
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		vertical-align: middle; /* in line with the weights tags beside it */
		margin-right: 4px;
		white-space: nowrap;
	}
	.bars .who {
		font-size: 0.88rem;
	}
	/* Runs on: one line, dotted like other terms with more behind them. */
	.runs {
		white-space: nowrap;
	}
	.runs :global(.tip-trigger) {
		text-decoration: underline dotted var(--muted);
		text-underline-offset: 4px;
	}
	.bar-row > :global(.tip-trigger) {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: default;
	}
	.track {
		position: relative;
		display: block;
		height: 26px;
	}
	/* Thin bars from the baseline, a rounded data end, square at the baseline. */
	.fill {
		position: absolute;
		left: 0;
		top: 6px;
		height: 14px;
		border-radius: 0 4px 4px 0;
		background: var(--understand);
		transition: filter 0.15s;
	}
	.fill.gpu {
		background: var(--manipulate);
	}
	.track:hover .fill {
		filter: brightness(1.12);
	}
	.value {
		position: absolute;
		top: 4px;
		margin-left: 8px;
		font-size: 0.78rem;
		white-space: nowrap;
	}
	.axis {
		position: relative;
		height: 16px;
	}
	/* The 1× mark: a dashed segment in every row, lining up into one line. */
	.one {
		position: absolute;
		top: -3px;
		bottom: -3px;
		border-left: 1px dashed var(--line-strong);
	}
	.realtime {
		position: absolute;
		top: 0;
		transform: translateX(-50%);
		font-size: 0.7rem;
		color: var(--muted);
		white-space: nowrap;
	}
	.legend {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 0 0;
	}
	.key {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 2px;
		margin-left: 6px;
	}
	.key.gpu {
		background: var(--manipulate);
	}
	.key:first-child {
		margin-left: 0;
	}
	.key.mac {
		background: var(--understand);
	}
	td .badge {
		margin-left: 6px;
		text-transform: none;
	}
	td,
	th {
		padding-top: 6px;
		padding-bottom: 6px;
	}
	td.num {
		white-space: nowrap;
	}
	/* Narrow screens: each name above its bar, so the bars keep their width. */
	@media (max-width: 640px) {
		.bars {
			grid-template-columns: 1fr;
			row-gap: 2px;
		}
		.bars .who {
			margin-top: 6px;
		}
		.bars > span:empty {
			display: none;
		}
		.axis {
			grid-column: 1;
		}
	}
	.notes {
		line-height: 1.6;
		max-width: 760px;
		padding-left: 18px;
	}
	.notes li {
		margin-bottom: 6px;
	}
</style>
