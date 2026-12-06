<script lang="ts">
	import Select from '#lib/components/ui/Select.svelte';
	import Checkbox from '#lib/components/ui/Checkbox.svelte';
	import Tip from '#lib/components/ui/Tip.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { takeHref, type PlanStatus, type PlanSystem, type PlanTake } from '#lib/api.ts';

	let { data } = $props();
	const exps = $derived(data.experiments);
	const chosen = $derived(page.url.searchParams.get('experiment') ?? '');
	const exp = $derived(exps.find((e) => e.id === chosen) ?? exps.find((e) => e.status === 'active') ?? exps[0]);

	let onlyLeft = $state(false);
	let copied = $state('');

	function choose(id: string) {
		const q = new URLSearchParams(page.url.search);
		q.set('experiment', id);
		goto(`/admin/planner?${q}`, { replaceState: true });
	}

	const LABEL: Record<PlanStatus, string> = { imported: 'imported', generated: 'generated, not imported', failed: 'failed', todo: 'to do' };
	const left = (s: PlanSystem) => s.generated + s.failed + s.todo;
	const total = (s: PlanSystem) => s.imported + left(s);
	const sum = (k: 'imported' | 'generated' | 'failed' | 'todo') => (exp ? exp.systems.reduce((n, s) => n + s[k], 0) : 0);
	const all = $derived(sum('imported') + sum('generated') + sum('failed') + sum('todo'));
	const share = (n: number) => (all ? `${(n / all) * 100}%` : '0');

	const systems = $derived(exp ? (onlyLeft ? exp.systems.filter((s) => left(s) > 0) : exp.systems) : []);
	const briefs = $derived(
		exp ? (onlyLeft ? exp.briefs.filter((b) => systems.some((s) => exp.grid[b.id]?.[s.id]?.some((t) => t.status !== 'imported'))) : exp.briefs) : []
	);
	const todoBriefs = (s: PlanSystem) => (exp ? exp.briefs.filter((b) => exp.grid[b.id]?.[s.id]?.some((t) => t.status === 'todo' || t.status === 'failed')) : []);

	/** What to run next for a system: generate what is missing, or import what is made. */
	function next(s: PlanSystem): string {
		if (!exp) return '';
		if (s.todo + s.failed > 0) return `./mib brief generate --all --model ${s.id} --experiment ${exp.id}`;
		if (s.generated > 0) return `./mib remote import ${exp.id}`;
		return '';
	}
	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = text;
		setTimeout(() => copied === text && (copied = ''), 1500);
	}
	const tip = (s: PlanSystem, b: string, t: PlanTake) => `${s.name} · ${b} · take ${t.take}: ${LABEL[t.status]}${t.note ? ` (${t.note})` : ''}`;
	const ROUTE = { task: 'its generator is set up for this task', default: 'has a generator, not set up for this task', none: 'no generator yet' };
</script>

<svelte:head><title>Admin · Planner · MIB</title></svelte:head>

<div class="wrap page">
	<h1>Planner</h1>
	<p class="lede">
		What each experiment still needs: every brief of its collection, for every system in it, the takes it asks for. A take is
		<b>imported</b> (dealt in battles), <b>generated</b> (made, waiting for <span class="mono">mib remote import</span>),
		<b>failed</b>, or still <b>to do</b>. Generated takes appear here once <span class="mono">mib remote import</span> has uploaded the generation manifest.
	</p>

	{#if !exp}
		<div class="notice"><p>No experiments yet.</p></div>
	{:else}
		<div class="filters">
			<Select
				label="Experiment"
				value={exp.id}
				options={exps.map((e) => ({ value: e.id, label: `${e.task} · ${e.id}${e.status === 'active' ? '' : ` (${e.status})`}` }))}
				onchange={choose}
			/>
			<Checkbox bind:checked={onlyLeft} label="Only what's left" />
		</div>

		<div class="card summary">
			<div class="facts">
				<span><span class="k">Briefs</span> <span class="mono">{exp.pool}@{exp.release}</span>{#if !exp.released}<Tip text="This release isn't frozen yet: every brief now in the collection is planned"><span class="badge">unreleased</span></Tip>{/if} · {exp.briefs.length} briefs</span>
				<span><span class="k">Systems</span> {exp.systems.length}</span>
				<span><span class="k">Takes per brief</span> {exp.outputsPerBrief}</span>
				<span><span class="k">Status</span> {exp.status}</span>
			</div>
			<div class="progress" role="img" aria-label="{sum('imported')} imported, {sum('generated')} generated, {sum('failed')} failed, {sum('todo')} to do, of {all} takes">
				<span class="s-imported" style:width={share(sum('imported'))}></span>
				<span class="s-generated" style:width={share(sum('generated'))}></span>
				<span class="s-failed" style:width={share(sum('failed'))}></span>
			</div>
			<div class="legend">
				<span><i class="cell s-imported"></i>{sum('imported')} imported</span>
				<span><i class="cell s-generated"></i>{sum('generated')} generated</span>
				<span><i class="cell s-failed"></i>{sum('failed')} failed</span>
				<span><i class="cell s-todo"></i>{sum('todo')} to do</span>
				<span class="muted">of {all} takes</span>
			</div>
		</div>

		<h2>By system</h2>
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						<th>System</th>
						<th class="num">Imported</th>
						<th class="num">Generated</th>
						<th class="num">Failed</th>
						<th class="num">To do</th>
						<th>Next</th>
					</tr>
				</thead>
				<tbody>
					{#each systems as s (s.id)}
						{@const cmd = next(s)}
						{@const missing = todoBriefs(s)}
						<tr>
							<td>
								{s.name}
								{#if !s.verified}<Tip text="Terms and version not checked yet (verified: false in its system file)"><span class="badge">unverified</span></Tip>{/if}
								{#if s.takes !== exp.outputsPerBrief}<span class="mono muted small"> {s.takes}/brief</span>{/if}
							</td>
							<td class="num">{s.imported}<span class="muted small"> / {total(s)}</span></td>
							<td class="num">{s.generated || '–'}</td>
							<td class="num" class:bad={s.failed > 0}>{s.failed || '–'}</td>
							<td class="num">{s.todo || '–'}</td>
							<td class="next">
								{#if cmd}
									<button type="button" class="cmd mono" onclick={() => copy(cmd)} title="Copy">{copied === cmd ? 'Copied' : cmd}</button>
									{#if missing.length && missing.length < exp.briefs.length}<Tip text={missing.map((b) => b.id).join(', ')}><span class="muted small">{missing.length} brief{missing.length === 1 ? '' : 's'}</span></Tip>{/if}
								{:else}
									<span class="done">✓ complete</span>
								{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="6" class="muted">Every system has all its takes imported.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>

		<h2>Briefs × systems</h2>
		{#if briefs.length === 0}
			<div class="notice"><p>Nothing left: every take is imported.</p></div>
		{:else}
			<div class="table-wrap">
				<table class="grid">
					<thead>
						<tr>
							<th>Brief</th>
							{#each systems as s (s.id)}<th class="sys"><Tip text={s.id}><span>{s.name}</span></Tip></th>{/each}
						</tr>
					</thead>
					<tbody>
						{#each briefs as b (b.id)}
							<tr>
								<td class="brief"><a href="/admin/briefs/{b.id}" class="mono">{b.id}</a> <span class="muted">{b.title}</span></td>
								{#each systems as s (s.id)}
									<td class="cells">
										{#each exp.grid[b.id]?.[s.id] ?? [] as t (t.take)}
											{#if t.status === 'todo'}
												<span class="cell s-todo" title={tip(s, b.id, t)}></span>
											{:else}
												<a class="cell s-{t.status}" href={takeHref(b.id, exp.id, s.id, t.take)} title={tip(s, b.id, t)} aria-label={tip(s, b.id, t)}></a>
											{/if}
										{/each}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if exp.candidates.length}
			<h2>Not in this experiment</h2>
			<p class="muted small">Systems MIB knows that this experiment doesn't include. Add one to the experiment file's <span class="mono">systems</span> to plan it.</p>
			<ul class="candidates">
				{#each exp.candidates as c (c.id)}
					<li class:ready={c.route === 'task'}>
						<Tip text="{c.id}: {ROUTE[c.route]}{c.verified ? '' : ', unverified'}"><span>{c.name}</span></Tip>
						{#if c.route === 'task'}<span class="badge badge-signal">ready</span>{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	.page {
		padding-top: 20px;
		max-width: 1300px;
	}
	h2 {
		margin: 30px 0 12px;
		font-size: 1.15rem;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.78rem;
	}
	.filters {
		display: flex;
		gap: 20px;
		align-items: end;
		flex-wrap: wrap;
		margin: 18px 0 14px;
	}
	.summary {
		padding: 14px 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 24px;
		font-size: 0.9rem;
	}
	.k {
		color: var(--muted);
		font-family: var(--font-mono);
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		margin-right: 4px;
	}
	.progress {
		display: flex;
		gap: 2px;
		height: 10px;
		border-radius: 4px;
		overflow: hidden;
		background: var(--surface-2);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		font-size: 0.85rem;
		align-items: center;
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	table {
		font-size: 0.86rem;
	}
	th,
	td {
		padding: 6px 10px;
	}
	.bad {
		color: var(--bad);
		font-weight: 600;
	}
	.done {
		color: var(--ok);
		font-size: 0.85rem;
	}
	.next {
		white-space: nowrap;
	}
	.cmd {
		all: unset;
		cursor: copy;
		font-size: 0.75rem;
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--surface-2);
		margin-right: 8px;
	}
	.cmd:hover {
		background: color-mix(in srgb, var(--ink) 10%, var(--surface-2));
	}
	.cmd:focus-visible {
		outline: 2px solid var(--signal);
	}
	.grid th.sys {
		font-size: 0.62rem;
		text-align: center;
		vertical-align: bottom;
		max-width: 84px;
		white-space: normal;
		line-height: 1.25;
	}
	.grid td.brief {
		white-space: nowrap;
		max-width: 320px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.grid td.cells {
		text-align: center;
		white-space: nowrap;
		padding: 4px 6px;
	}
	.cell {
		display: inline-block;
		width: 12px;
		height: 12px;
		border-radius: 3px;
		margin: 0 1px;
		vertical-align: middle;
		box-sizing: border-box;
	}
	a.cell:hover {
		outline: 2px solid var(--ink);
		outline-offset: 1px;
	}
	.s-imported {
		background: var(--ok);
	}
	.s-generated {
		background: var(--manipulate);
	}
	.s-failed {
		background: var(--bad);
		background-image: linear-gradient(45deg, transparent 42%, var(--surface) 42% 58%, transparent 58%);
	}
	.progress .s-failed {
		background-image: none;
	}
	.s-todo {
		border: 1.5px solid var(--line-strong);
		background: transparent;
	}
	.candidates {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.candidates li {
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 4px 12px;
		font-size: 0.85rem;
		color: var(--ink-2);
		display: inline-flex;
		gap: 6px;
		align-items: center;
	}
	.candidates li.ready {
		border-color: var(--signal);
	}
</style>
