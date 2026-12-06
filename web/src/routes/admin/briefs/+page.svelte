<script lang="ts">
	import { ToggleGroup } from '@ark-ui/svelte/toggle-group';
	import Select from '#lib/components/ui/Select.svelte';
	import { page } from '$app/state';
	import { goto, replaceState } from '$app/navigation';
	import { untrack } from 'svelte';
	import { LANGUAGE_LABEL, genreLabel, type BriefSummary, type BriefTask } from '#lib/api.ts';

	let { data } = $props();

	const tasks = $derived(data.tasks);
	const pools = $derived(data.pools);

	// Filters live in the address so a view can be shared.
	const param = (k: string) => page.url.searchParams.get(k) ?? '';
	let taskId = $state(param('task'));
	let language = $state(param('language'));
	let genre = $state(param('genre'));
	let takesFilter = $state(param('takes'));
	let query = $state(param('q'));
	const task = $derived(tasks.find((t) => t.id === taskId));

	const SUPPLIED: Record<string, string> = {
		prompt: 'prompt', lyrics: 'lyrics', title: 'title', language: 'language', vocals: 'vocals', genres: 'genres', duration_s: 'length'
	};

	/** A task uses exactly its brief release, or the whole pool before it is released. */
	const released = (t: BriefTask) => !!pools.find((p) => p.id === t.pool)?.releases.some((r) => r.version === t.release);
	const briefsOf = (t: BriefTask) =>
		data.briefs.filter((b) => b.pool === t.pool && (!released(t) || b.releases.includes(t.release)));
	const taskOf = (b: BriefSummary) => tasks.find((t) => t.pool === b.pool);
	const pool = $derived(task && pools.find((p) => p.id === task.pool));

	/** Takes over every experiment the brief is in (usually one). */
	const takes = (b: BriefSummary) =>
		Object.values(b.coverage).reduce(
			(t, c) => ({ expected: t.expected + c.expected, imported: t.imported + c.imported, failed: t.failed + c.failed }),
			{ expected: 0, imported: 0, failed: 0 }
		);
	const langOf = (b: BriefSummary) => (b.language ? (LANGUAGE_LABEL[b.language] ?? b.language) : b.vocals === 'none' ? 'Instrumental' : '');

	// The type chip picks the set; the other filters narrow it.
	const base = $derived(task ? briefsOf(task) : data.briefs);
	const languages = $derived([...new Set(base.map(langOf).filter(Boolean))].sort());
	const genres = $derived([...new Set(base.flatMap((b) => b.genres))].sort());

	const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const TAKES: Record<string, (t: ReturnType<typeof takes>) => boolean> = {
		missing: (t) => t.expected > 0 && t.imported + t.failed < t.expected,
		none: (t) => t.expected > 0 && t.imported === 0,
		complete: (t) => t.expected > 0 && t.imported + t.failed >= t.expected,
		failed: (t) => t.failed > 0,
		unplanned: (t) => t.expected === 0
	};

	type Key = 'id' | 'title' | 'type' | 'language' | 'takes';
	let sort = $state<Key>('id');
	let desc = $state(false);
	function sortBy(k: Key) {
		if (sort === k) desc = !desc;
		else {
			sort = k;
			desc = k === 'takes';
		}
	}
	const rank = (b: BriefSummary) => {
		const i = tasks.findIndex((t) => t.pool === b.pool);
		return i < 0 ? tasks.length : i;
	};
	const share = (b: BriefSummary) => {
		const t = takes(b);
		return t.expected ? t.imported / t.expected : -1;
	};
	const compare: Record<Key, (a: BriefSummary, b: BriefSummary) => number> = {
		id: (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id),
		title: (a, b) => a.title.localeCompare(b.title),
		type: (a, b) => rank(a) - rank(b),
		language: (a, b) => (langOf(a) || '~').localeCompare(langOf(b) || '~'),
		takes: (a, b) => share(a) - share(b)
	};

	const shown = $derived.by(() => {
		const q = fold(query.trim());
		const rows = base.filter(
			(b) =>
				(!language || langOf(b) === language) &&
				(!genre || b.genres.includes(genre)) &&
				(!takesFilter || TAKES[takesFilter]?.(takes(b))) &&
				(!q || fold(`${b.id} ${b.title} ${b.prompt} ${b.genres.join(' ')}`).includes(q))
		);
		const dir = desc ? -1 : 1;
		return [...rows].sort((a, b) => compare[sort](a, b) * dir || compare.id(a, b));
	});

	const totals = $derived(
		shown.reduce(
			(s, b) => {
				const t = takes(b);
				return { expected: s.expected + t.expected, imported: s.imported + t.imported, failed: s.failed + t.failed };
			},
			{ expected: 0, imported: 0, failed: 0 }
		)
	);
	const filtered = $derived(!!(language || genre || takesFilter || query.trim()));
	function reset() {
		language = genre = takesFilter = query = '';
	}

	$effect(() => {
		const p = new URLSearchParams();
		if (taskId) p.set('task', taskId);
		if (language) p.set('language', language);
		if (genre) p.set('genre', genre);
		if (takesFilter) p.set('takes', takesFilter);
		if (query.trim()) p.set('q', query.trim());
		const search = p.size ? `?${p}` : '';
		untrack(() => {
			if (search !== location.search) replaceState(location.pathname + search, {});
		});
	});
	// A filter value the newly chosen type has none of would hide everything.
	$effect(() => {
		const [l, g] = [languages, genres];
		untrack(() => {
			if (language && !l.includes(language)) language = '';
			if (genre && !g.includes(genre)) genre = '';
		});
	});

	const COLUMNS = $derived<{ key: Key; label: string; num?: boolean }[]>([
		{ key: 'id', label: 'ID' },
		{ key: 'title', label: 'Brief' },
		...(task ? [] : [{ key: 'type' as Key, label: 'Type' }]),
		{ key: 'language', label: 'Language' },
		{ key: 'takes', label: 'Takes', num: true }
	]);
</script>

<svelte:head><title>Briefs · MIB</title></svelte:head>

<div class="wrap page">
	<h1>Briefs</h1>
	<p class="lede">Every prompt the systems are asked to answer, and how many of its takes are in. Click a row to open the brief.</p>

	<ToggleGroup.Root class="chips" aria-label="Type of brief" value={[taskId || 'all']} onValueChange={(d) => d.value[0] && (taskId = d.value[0] === 'all' ? '' : d.value[0])}>
		<ToggleGroup.Item value="all">All <span class="n">{data.briefs.length}</span></ToggleGroup.Item>
		{#each tasks as t (t.id)}
			<ToggleGroup.Item value={t.id}>{t.title} <span class="n">{briefsOf(t).length}</span></ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>

	{#if task}
		<p class="details">
			<span class="mono">{task.pool}@{task.release}</span>{#if !released(task)}<span class="draft"> draft, not released yet</span>{/if}
			· systems get {task.supplied.map((f) => SUPPLIED[f] ?? f).join(' + ')}
			{#if pool?.description}<span class="muted"> · {pool.description}</span>{/if}
		</p>
	{/if}

	<div class="filters">
		<Select
			label="Language"
			value={language}
			options={[{ value: '', label: 'Any' }, ...languages.map((l) => ({ value: l, label: l }))]}
			onchange={(v) => (language = v)}
		/>
		<Select label="Genre" value={genre} options={[{ value: '', label: 'Any' }, ...genres.map((g) => ({ value: g, label: genreLabel(g) }))]} onchange={(v) => (genre = v)} />
		<Select
			label="Takes"
			value={takesFilter}
			options={[
				{ value: '', label: 'Any' },
				{ value: 'missing', label: 'Still missing takes' },
				{ value: 'none', label: 'None imported' },
				{ value: 'complete', label: 'All in' },
				{ value: 'failed', label: 'With failures' },
				{ value: 'unplanned', label: 'In no experiment' }
			]}
			onchange={(v) => (takesFilter = v)}
		/>
		<label class="search">
			<span>Find</span>
			<input type="text" bind:value={query} placeholder="Title, prompt, id…" />
		</label>
		{#if filtered}<button type="button" class="reset" onclick={reset}>Clear filters</button>{/if}
	</div>

	<p class="summary mono muted">
		{shown.length} of {base.length} briefs · {totals.imported} of {totals.expected} takes in{#if totals.failed} · <span class="bad">{totals.failed} failed</span>{/if}
	</p>

	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					{#each COLUMNS as c (c.key)}
						<th class:num={c.num} aria-sort={sort === c.key ? (desc ? 'descending' : 'ascending') : undefined}>
							<button type="button" class="sort" onclick={() => sortBy(c.key)}>
								{c.label}{#if sort === c.key}<span aria-hidden="true">{desc ? ' ↓' : ' ↑'}</span>{/if}
							</button>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each shown as b (b.id)}
					{@const t = takes(b)}
					{@const href = `/admin/briefs/${b.id}`}
					<tr class="row" onclick={() => goto(href)}>
						<td class="mono id"><a {href}>{b.id}</a></td>
						<td class="brief" title={b.prompt}>
							<strong>{b.title}</strong>
							<span class="muted prompt">{b.genres.map(genreLabel).join(', ')}{b.genres.length ? ' — ' : ''}{b.prompt}</span>
						</td>
						{#if !task}<td class="nowrap">{taskOf(b)?.title ?? b.pool}</td>{/if}
						<td class="nowrap">{langOf(b) || '–'}</td>
						<td class="num takes">
							{#if t.expected}
								<span class="bar" title="{t.imported} imported, {t.failed} failed, {t.expected - t.imported - t.failed} to go">
									<span class="in" style:width="{(100 * t.imported) / t.expected}%"></span>
									<span class="fail" style:width="{(100 * t.failed) / t.expected}%"></span>
								</span>
								<span class="mono count" class:muted={!t.imported}>{t.imported}/{t.expected}</span>
							{:else}
								<span class="muted small">no experiment</span>
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan={COLUMNS.length} class="muted">No briefs match these filters.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.page {
		padding-top: 20px;
		max-width: 1200px;
	}
	.muted {
		color: var(--muted);
	}
	.wrap :global(.chips) {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 22px 0 10px;
	}
	.wrap :global(.chips [data-part='item']) {
		font: inherit;
		font-size: 0.9rem;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--ink);
		border-radius: 999px;
		padding: 6px 12px;
		cursor: pointer;
	}
	.wrap :global(.chips [data-part='item']:hover) {
		border-color: var(--line-strong);
	}
	.wrap :global(.chips [data-part='item'][data-state='on']) {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--bg);
	}
	.n {
		font-family: var(--font-mono);
		font-size: 0.75rem;
		opacity: 0.7;
		margin-left: 4px;
	}
	.details {
		margin: 0 0 10px;
		font-size: 0.85rem;
	}
	.details .mono {
		font-size: 0.8rem;
	}
	.draft {
		color: var(--bad);
	}
	.filters {
		display: flex;
		gap: 16px;
		align-items: end;
		flex-wrap: wrap;
		margin: 16px 0 10px;
	}
	.search {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
	}
	.search span {
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--muted);
	}
	.search input {
		width: 220px;
		padding: 7px 11px;
	}
	.reset {
		all: unset;
		cursor: pointer;
		font-size: 0.85rem;
		color: var(--muted);
		text-decoration: underline;
		padding-bottom: 8px;
	}
	.reset:hover {
		color: var(--ink);
	}
	.summary {
		font-size: 0.78rem;
		margin: 0 0 8px;
	}
	.bad {
		color: var(--bad);
	}
	table {
		font-size: 0.88rem;
	}
	th,
	td {
		padding: 6px 10px;
	}
	th {
		white-space: nowrap;
	}
	.sort {
		all: unset;
		cursor: pointer;
	}
	.sort:focus-visible {
		outline: 2px solid var(--signal);
		outline-offset: 2px;
	}
	.row {
		cursor: pointer;
	}
	.row:hover {
		background: color-mix(in srgb, var(--ink) 4%, transparent);
	}
	.id {
		font-size: 0.78rem;
		white-space: nowrap;
	}
	.id a {
		text-decoration: none;
	}
	/* Takes the remaining width; the prompt is cut to one line, whole on hover. */
	.brief {
		width: 100%;
		max-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.brief strong {
		font-weight: 600;
		margin-right: 8px;
	}
	.prompt {
		font-size: 0.82rem;
	}
	.nowrap {
		white-space: nowrap;
	}
	.takes {
		white-space: nowrap;
	}
	.bar {
		display: inline-flex;
		width: 64px;
		height: 6px;
		border-radius: 3px;
		background: var(--surface-2, var(--line));
		overflow: hidden;
		vertical-align: middle;
		margin-right: 8px;
	}
	.bar .in {
		background: var(--ok);
	}
	.bar .fail {
		background: var(--bad);
	}
	.count {
		display: inline-block;
		min-width: 4ch;
		text-align: right;
		font-size: 0.8rem;
	}
	.small {
		font-size: 0.78rem;
	}
</style>
