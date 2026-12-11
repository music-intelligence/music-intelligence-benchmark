<script lang="ts">
	// Battle preferences: a read-only summary above the battle; clicking it opens a
	// dialog to change them, with how many battles each choice still holds for this
	// judge. Nothing changes until Save, which deals a new battle that follows them.
	import SettingsIcon from '~icons/iconoir/settings';
	import XIcon from '~icons/iconoir/xmark';
	import { Dialog } from '@ark-ui/svelte/dialog';
	import { Portal } from '@ark-ui/svelte/portal';
	import { RadioGroup } from '@ark-ui/svelte/radio-group';
	import { Checkbox } from '@ark-ui/svelte/checkbox';
	import { Combobox, createListCollection } from '@ark-ui/svelte/combobox';
	import { Collapsible } from '@ark-ui/svelte/collapsible';
	import { SegmentGroup } from '@ark-ui/svelte/segment-group';
	import { Tooltip } from '@ark-ui/svelte/tooltip';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import { api } from '#lib/api.ts';
	import { withVariant } from '#lib/api.ts';
	import {
		DEFAULT_PREFS,
		OPT_IN_FAMILIES,
		WEIGHTS_LABEL,
		linkFor,
		toRequest,
		liveSystems,
		liveTasks,
		liveVersus,
		chipsOf,
		samePrefs,
		type BattleOptions,
		type BattlePrefs,
		type Category
	} from '#lib/battlePrefs.ts';

	let {
		prefs,
		categories = [],
		disabled = false,
		onsave
	}: { prefs: BattlePrefs; categories?: Category[]; disabled?: boolean; onsave: (next: BattlePrefs) => void } = $props();

	// The summary: only what is in effect (a category no longer live counts as All).
	const task = $derived(liveTasks(prefs, categories)[0]);
	const taskTitle = $derived(categories.find((c) => c.id === task)?.title);
	const testing = $derived(liveSystems(prefs, categories));
	const against = $derived(liveVersus(prefs, categories));

	let open = $state(false);
	let draft = $state<BattlePrefs>({ ...DEFAULT_PREFS });
	let options = $state<BattleOptions | null>(null);
	let loadError = $state(false);
	let seq = 0;

	function openDialog() {
		// Start from what is in effect, so a stale saved choice doesn't linger in the form.
		draft = { weights: prefs.weights, tasks: task ? [task] : [], systems: [...testing], versus: [...against], stems: prefs.stems };
		copied = false;
		options = null;
		open = true;
	}

	// Counts for the draft, refreshed as it changes.
	const body = $derived(toRequest(draft, categories.length ? categories : (options?.categories ?? []).filter((c) => c.open).map((c) => ({ id: c.id, title: c.title, family: c.family }))));
	$effect(() => {
		if (!open) return;
		const json = body;
		const n = ++seq;
		const t = setTimeout(() => {
			api<BattleOptions>('/battles/options', { method: 'POST', json })
				.then((o) => {
					if (n !== seq) return;
					options = o;
					loadError = false;
					// Systems hidden by the weights filter can't be tested.
					const ids = new Set(o.systems.map((s) => s.id));
					if (draft.systems.some((s) => !ids.has(s.id))) draft.systems = draft.systems.filter((s) => ids.has(s.id));
					if (draft.versus.some((s) => !ids.has(s.id))) draft.versus = draft.versus.filter((s) => ids.has(s.id));
				})
				.catch(() => n === seq && (loadError = true));
		}, 120);
		return () => clearTimeout(t);
	});

	/** Categories by benchmark: "F1 Music generation", "F5 Source separation". */
	const families = $derived.by(() => {
		const by = new Map<string, { code: string; title: string; cats: BattleOptions['categories'] }>();
		for (const c of options?.categories ?? []) {
			const f = by.get(c.family) ?? { code: c.family, title: c.familyTitle, cats: [] };
			f.cats.push(c);
			by.set(c.family, f);
		}
		return [...by.values()];
	});
	const optIn = (c: { family: string }) => OPT_IN_FAMILIES.includes(c.family);
	const allPairs = $derived((options?.categories ?? []).filter((c) => c.open && (draft.stems || !optIn(c))).reduce((n, c) => n + c.pairs, 0));
	const stemPairs = $derived((options?.categories ?? []).filter((c) => c.open && optIn(c)).reduce((n, c) => n + c.pairs, 0));

	// A link that opens battles with these settings, for anyone (a guest included).
	let copied = $state(false);
	async function copyLink() {
		const models = Object.fromEntries((options?.systems ?? []).map((s) => [s.id, s.model]));
		await navigator.clipboard.writeText(location.origin + linkFor(draft, models));
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
	const draftTask = $derived(draft.tasks[0] ?? 'all');
	const changed = $derived(!samePrefs(draft, { weights: prefs.weights, tasks: task ? [task] : [], systems: testing, versus: against, stems: prefs.stems }));

	const fmt = (n: number) => n.toLocaleString('en');
	const battles = (n: number) => `${fmt(n)} ${n === 1 ? 'battle' : 'battles'}`;

	function pickTask(id: string) {
		const tasks = id === 'all' ? [] : [id];
		if (tasks.join() !== draft.tasks.join()) {
			draft = { ...draft, tasks, systems: [], versus: [] };
			queries.systems = queries.versus = '';
		}
	}
	/** The two lists: systems to test, and (once there are some) the opponents they face. */
	type Side = 'systems' | 'versus';
	function toggleSystem(s: BattleOptions['systems'][number], on: boolean, side: Side = 'systems') {
		// One system out of a group: the rest of it is shown one by one from now on.
		const g = draft[side].find((x) => x.id === s.id)?.group;
		const rest = draft[side].filter((x) => x.id !== s.id).map((x) => (g && x.group === g ? { ...x, group: null } : x));
		dropList(side, on ? [...rest, { id: s.id, name: s.name, variant: s.variant }] : rest);
	}
	/** A whole chip out: a group's every system, or the one system. */
	function removeChip(ids: string[], side: Side) {
		dropList(side, draft[side].filter((x) => !ids.includes(x.id)));
	}
	function dropList(side: Side, list: BattlePrefs['systems']) {
		// Nothing left to test: no opponents either.
		draft = side === 'systems' && !list.length ? { ...draft, systems: [], versus: [] } : { ...draft, [side]: list };
	}
	// Find a system: a search over the category's systems not yet in that list.
	type Sys = BattleOptions['systems'][number];
	const queries = $state<Record<Side, string>>({ systems: '', versus: '' });
	const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	/**
	 * Several systems at once: a whole family (a series with more than one model in
	 * the category, such as Suno v6 or YuE2) and every variant of one model (YuE2-3B
	 * BF16 and Q8_0). Picking one adds its systems, each removable on its own.
	 */
	interface Group {
		id: string;
		name: string;
		tag: string;
		members: Sys[];
	}
	const groups = $derived.by(() => {
		const all = options?.systems ?? [];
		const by = (key: (s: Sys) => string | null) => {
			const m = new Map<string, Sys[]>();
			for (const s of all) {
				const k = key(s);
				if (k) m.set(k, [...(m.get(k) ?? []), s]);
			}
			return m;
		};
		const out: Group[] = [];
		for (const [series, members] of by((s) => s.series))
			if (new Set(members.map((s) => s.model ?? s.id)).size > 1) out.push({ id: `series:${series}`, name: series, tag: 'whole family', members });
		for (const [model, members] of by((s) => s.model))
			if (members.length > 1) out.push({ id: `model:${model}`, name: members[0].name, tag: 'all variants', members });
		return out.sort((a, b) => a.name.localeCompare(b.name));
	});
	type Entry = { kind: 'group'; g: Group } | { kind: 'system'; s: Sys };
	const entryId = (e: Entry) => (e.kind === 'group' ? `group:${e.g.id}` : e.s.id);
	const matchesFor = (side: Side): Entry[] => {
		const q = fold(queries[side].trim());
		const free = (s: Sys) => !draft[side].some((x) => x.id === s.id);
		const hit = (t: string) => !q || fold(t).includes(q);
		return [
			// A group while some of it is left to add; found by its name or any member's.
			...groups
				.filter((g) => g.members.some(free) && (hit(g.name) || g.members.some((s) => hit(withVariant(s.name, s.variant)))))
				.map((g): Entry => ({ kind: 'group', g })),
			...(options?.systems ?? []).filter((s) => free(s) && hit(withVariant(s.name, s.variant))).map((s): Entry => ({ kind: 'system', s }))
		];
	};
	const collectionFor = (items: Entry[]) =>
		createListCollection<Entry>({ items, itemToValue: entryId, itemToString: (e) => (e.kind === 'group' ? `${e.g.name} (${e.g.tag})` : withVariant(e.s.name, e.s.variant)) });
	function pickEntry(id: string, side: Side) {
		const g = id.startsWith('group:') ? groups.find((x) => `group:${x.id}` === id) : undefined;
		const add = g ? g.members : [sysById.get(id)].filter((s): s is Sys => !!s);
		const label = g ? `${g.name} · ${g.tag}` : null;
		const ids = new Set(add.map((s) => s.id));
		// Members already picked join the group too (a family takes over its variants' group).
		const kept = draft[side].filter((x) => !ids.has(x.id));
		const old = draft[side].filter((x) => ids.has(x.id));
		const added = add.map((s) => ({ id: s.id, name: s.name, variant: s.variant, group: label ?? old.find((x) => x.id === s.id)?.group ?? null }));
		draft = { ...draft, [side]: [...kept, ...added] };
	}
	/** What a system holds in that list: battles with it on a side, or against the systems under test. */
	const countFor = (s: Sys, side: Side) => (side === 'versus' ? s.versus : s.pairs);
	/** The same for a group, each battle once (one between two members is still one battle). */
	function groupCount(g: Group | { members: { id: string }[] }, side: Side) {
		const inGroup = new Set(g.members.map((s) => s.id));
		const tested = new Set(draft.systems.map((s) => s.id));
		let n = 0;
		for (const p of options?.byPair ?? [])
			if (side === 'versus' ? (inGroup.has(p.a) && tested.has(p.b)) || (inGroup.has(p.b) && tested.has(p.a)) : inGroup.has(p.a) || inGroup.has(p.b)) n += p.pairs;
		return n;
	}
	const sysById = $derived(new Map((options?.systems ?? []).map((s) => [s.id, s])));
	let listOpen = $state(false);

	function save() {
		open = false;
		onsave({ ...draft, systems: [...draft.systems], versus: [...draft.versus] });
	}
</script>

{#snippet picker(side: 'systems' | 'versus')}
	{@const picked = draft[side]}
	{@const matches = matchesFor(side)}
	{#if picked.length}
		<ul class="bp-picked" aria-label={side === 'versus' ? 'Opponents' : 'Systems under test'}>
			{#each chipsOf(picked) as c (c.group ?? c.members[0].id)}
				{@const first = sysById.get(c.members[0].id)}
				{@const n = c.group ? groupCount(c, side) : first ? countFor(first, side) : null}
				<li>
					<Tooltip.Root openDelay={250} closeDelay={80} positioning={{ placement: 'top' }} disabled={!c.group}>
						<Tooltip.Trigger>
							{#snippet asChild(props)}
								<button {...props()} type="button" class="bp-chip" onclick={() => removeChip(c.members.map((m) => m.id), side)} aria-label="Remove {c.label}">
									{#if first}<MakerLogo logo={first.logo} name={first.name} size={16} />{/if}
									{c.label}
									{#if n != null}<span class="bp-count">{fmt(n)}</span>{/if}
									<XIcon aria-hidden="true" />
								</button>
							{/snippet}
						</Tooltip.Trigger>
						<Portal>
							<Tooltip.Positioner>
								<Tooltip.Content>
									{#each c.members as m (m.id)}<div>{withVariant(m.name, m.variant)}</div>{/each}
								</Tooltip.Content>
							</Tooltip.Positioner>
						</Portal>
					</Tooltip.Root>
				</li>
			{/each}
		</ul>
	{/if}
	<Combobox.Root
		collection={collectionFor(matches)}
		bind:inputValue={queries[side]}
		value={[]}
		openOnClick
		inputBehavior="autohighlight"
		selectionBehavior="clear"
		positioning={{ sameWidth: true }}
		onValueChange={(d) => d.value[0] && pickEntry(d.value[0], side)}
	>
		<Combobox.Label class="visually-hidden">{side === 'versus' ? 'Find an opponent' : 'Find a system to test'}</Combobox.Label>
		<Combobox.Control>
			<Combobox.Input
				class="bp-find"
				placeholder={picked.length ? 'Add another system…' : side === 'versus' ? 'Find an opponent…' : 'Find a system to test…'}
			/>
		</Combobox.Control>
		<Portal>
			<Combobox.Positioner>
				<Combobox.Content class="bp-options">
					{#each matches as e (entryId(e))}
						<Combobox.Item item={e}>
							{#if e.kind === 'group'}
								<MakerLogo logo={e.g.members[0].logo} name={e.g.name} size={18} />
								<Combobox.ItemText class="bp-opt-name">{e.g.name}</Combobox.ItemText>
								<span class="badge bp-group">{e.g.tag}</span>
								<span class="bp-count" title={e.g.members.map((s) => withVariant(s.name, s.variant)).join(', ')}>{battles(groupCount(e.g, side))} · {e.g.members.length} systems</span>
							{:else}
								{@const s = e.s}
								<MakerLogo logo={s.logo} name={s.name} size={18} />
								<Combobox.ItemText class="bp-opt-name">{s.name}</Combobox.ItemText>
								<WeightsBadge weights={s.weights === 'open' ? 'open' : 'closed'} variant={s.variant} />
								<span class="bp-count">{battles(countFor(s, side))}</span>
							{/if}
						</Combobox.Item>
					{:else}
						<Combobox.Empty>{options ? (queries[side] ? `Nothing matches “${queries[side]}”.` : 'Every system is picked.') : 'Loading…'}</Combobox.Empty>
					{/each}
				</Combobox.Content>
			</Combobox.Positioner>
		</Portal>
	</Combobox.Root>
{/snippet}

<Dialog.Root {open} onOpenChange={(d) => (d.open ? openDialog() : (open = false))} lazyMount unmountOnExit>
	<Dialog.Trigger class="prefs-bar" {disabled} aria-label="Battle preferences: change which battles you get">
		<SettingsIcon class="gear" aria-hidden="true" />
		<span class="item"><span class="k">Category</span><span class="v">{taskTitle ?? (prefs.stems ? 'All, mixed' : 'All but stems, mixed')}</span></span>
		<span class="item"><span class="k">Systems</span><span class="v">{WEIGHTS_LABEL[prefs.weights]}</span></span>
		{#if testing.length}
			<span class="item testing">
				<span class="k">Testing</span>
				<span class="v" title={testing.map((s) => withVariant(s.name, s.variant)).join(', ')}>{chipsOf(testing).map((c) => c.label).join(', ')}</span>
			</span>
		{/if}
		{#if against.length}
			<span class="item testing">
				<span class="k">Versus</span>
				<span class="v" title={against.map((s) => withVariant(s.name, s.variant)).join(', ')}>{chipsOf(against).map((c) => c.label).join(', ')}</span>
			</span>
		{/if}
		<span class="edit">Change</span>
	</Dialog.Trigger>
	<Portal>
		<Dialog.Backdrop class="bp-backdrop" />
		<Dialog.Positioner>
			<Dialog.Content class="bp-dialog">
				<div class="bp-head">
					<Dialog.Title class="bp-title">Battle preferences</Dialog.Title>
					<Dialog.CloseTrigger class="bp-close" aria-label="Close"><XIcon aria-hidden="true" /></Dialog.CloseTrigger>
				</div>
				<Dialog.Description class="bp-desc">Choose which battles you get. Counts are the battles still waiting for you. Kept in this browser.</Dialog.Description>

				<div class="bp-body">
					<section>
						<h3 id="bp-cat">Category</h3>
						<RadioGroup.Root class="bp-cats" value={draftTask} aria-labelledby="bp-cat" onValueChange={(d) => d.value && pickTask(d.value)}>
							<RadioGroup.Item class="bp-row" value="all">
								<RadioGroup.ItemControl />
								<RadioGroup.ItemText class="bp-name">All categories, mixed</RadioGroup.ItemText>
								<span class="bp-count">{options ? battles(allPairs) : '…'}</span>
								<RadioGroup.ItemHiddenInput />
							</RadioGroup.Item>
							{#if draftTask === 'all' && stemPairs}
								<Checkbox.Root class="bp-row bp-sub" checked={draft.stems} onCheckedChange={(d) => (draft = { ...draft, stems: d.checked === true })}>
									<Checkbox.Control>
										<Checkbox.Indicator>
											<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
										</Checkbox.Indicator>
									</Checkbox.Control>
									<Checkbox.Label class="bp-name">Include stem separation <span class="bp-note">judging isolated vocals, off unless you turn it on</span></Checkbox.Label>
									<span class="bp-count">{battles(stemPairs)}</span>
									<Checkbox.HiddenInput />
								</Checkbox.Root>
							{/if}
							{#each families as f (f.code)}
								<p class="bp-family"><span class="code">{f.code}</span>{f.title}</p>
								{#each f.cats as c (c.id)}
									<RadioGroup.Item class="bp-row" value={c.id} disabled={!c.open}>
										<RadioGroup.ItemControl />
										<RadioGroup.ItemText class="bp-name">{c.title}</RadioGroup.ItemText>
										<span class="bp-count">{c.open ? battles(c.pairs) : 'Not open yet'}</span>
										<RadioGroup.ItemHiddenInput />
									</RadioGroup.Item>
								{/each}
							{/each}
						</RadioGroup.Root>
					</section>

					<section>
						<h3 id="bp-weights">Systems</h3>
						<SegmentGroup.Root
							class="bp-seg"
							orientation="horizontal"
							value={draft.weights}
							aria-labelledby="bp-weights"
							onValueChange={(d) => (d.value === 'all' || d.value === 'open') && (draft = { ...draft, weights: d.value })}
						>
							<SegmentGroup.Item value="all" title="Battles between any systems in the benchmark">
								<SegmentGroup.ItemText>All</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput />
							</SegmentGroup.Item>
							<SegmentGroup.Item value="open" title="Only battles where both systems have open weights">
								<SegmentGroup.ItemText>Open weights only</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput />
							</SegmentGroup.Item>
						</SegmentGroup.Root>
					</section>

					<section>
						<h3>Test specific systems</h3>
						{#if !draft.tasks.length}
							<p class="bp-hint">Pick one category to test specific systems in it.</p>
						{:else}
							<p class="bp-hint">Each battle puts one of the systems you pick against any other in the pool. Pick none for no focus.</p>
							{@render picker('systems')}

							<!-- The whole list, to browse instead of search: closed unless asked for. -->
							<Collapsible.Root open={listOpen} onOpenChange={(d) => (listOpen = d.open)}>
								<Collapsible.Trigger class="bp-more">{listOpen ? 'Hide the list' : `Browse all ${options?.systems.length ?? ''} systems`}</Collapsible.Trigger>
								<Collapsible.Content>
									<ul class="bp-systems">
										{#each options?.systems ?? [] as s (s.id)}
											<li>
												<Checkbox.Root class="bp-row" checked={draft.systems.some((x) => x.id === s.id)} onCheckedChange={(d) => toggleSystem(s, d.checked === true)}>
													<Checkbox.Control>
														<Checkbox.Indicator>
															<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
														</Checkbox.Indicator>
													</Checkbox.Control>
													<Checkbox.Label class="bp-name bp-sys"><MakerLogo logo={s.logo} name={s.name} size={18} />{s.name}<WeightsBadge weights={s.weights === 'open' ? 'open' : 'closed'} variant={s.variant} /></Checkbox.Label>
													<span class="bp-count">{battles(s.pairs)}</span>
													<Checkbox.HiddenInput />
												</Checkbox.Root>
											</li>
										{/each}
									</ul>
								</Collapsible.Content>
							</Collapsible.Root>
						{/if}
					</section>

					{#if draft.tasks.length && draft.systems.length}
						<section>
							<h3>Versus</h3>
							<p class="bp-hint">Pick who they face: each battle puts a system you test against one of these. Pick none to face anyone in the pool.</p>
							{@render picker('versus')}
						</section>
					{/if}
				</div>

				<div class="bp-foot">
					<span class="bp-total" aria-live="polite">
						{#if loadError}Couldn't count the battles.{:else if options}{battles(options.pairs)} match{:else}Counting…{/if}
					</span>
					{#if draft.weights !== 'all' || draft.tasks.length || draft.stems}
						<button class="bp-reset" onclick={() => (draft = { ...DEFAULT_PREFS })}>Reset</button>
					{/if}
					<button class="bp-reset" onclick={copyLink} title="A link that opens battles with these settings, for anyone">{copied ? 'Link copied' : 'Copy link'}</button>
					<Dialog.CloseTrigger class="btn">Cancel</Dialog.CloseTrigger>
					<button class="btn btn-signal" disabled={!changed || options?.pairs === 0} onclick={save}>Save and start a battle</button>
				</div>
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog.Root>

<style>
	:global(.bp-sub) {
		margin-left: 26px;
	}
	:global(.bp-note) {
		display: block;
		font-size: 0.78rem;
		color: var(--muted);
	}
	/* The read-only summary: one row, the whole of it opens the dialog. */
	:global(.prefs-bar) {
		display: flex;
		align-items: center;
		gap: 6px 18px;
		/* One line: the systems shorten (full list on hover), Change stays on the right. */
		flex-wrap: nowrap;
		width: 100%;
		padding: 8px 10px 8px 14px;
		margin: 0 0 40px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 0.82rem;
		text-align: left;
		cursor: pointer;
	}
	:global(.prefs-bar:hover:not(:disabled)) {
		border-color: var(--line-strong);
	}
	:global(.prefs-bar:hover:not(:disabled) .edit) {
		background: var(--surface-2);
		color: var(--ink);
	}
	:global(.prefs-bar:focus-visible) {
		outline: 2px solid var(--signal);
		outline-offset: 2px;
	}
	:global(.prefs-bar:disabled) {
		cursor: default;
		opacity: 0.7;
	}
	:global(.prefs-bar .gear) {
		width: 16px;
		height: 16px;
		color: var(--muted);
		flex: none;
	}
	.item {
		display: inline-flex;
		gap: 6px;
		min-width: 0;
		flex: none;
		white-space: nowrap;
	}
	.item.testing {
		flex: 0 1 auto;
	}
	.k {
		color: var(--muted);
	}
	.v {
		font-weight: 500;
	}
	.testing .v {
		color: var(--signal);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.edit {
		flex: none;
		margin-left: auto;
		padding: 3px 12px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--ink-2);
	}
	@media (max-width: 560px) {
		:global(.prefs-bar) {
			border-radius: 14px;
			gap: 4px 12px;
			flex-wrap: wrap;
			margin-bottom: 28px;
		}
		.k {
			display: none;
		}
	}

	:global(.bp-backdrop) {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: color-mix(in srgb, var(--bg) 60%, transparent);
		backdrop-filter: blur(3px);
	}
	:global(.bp-dialog) {
		position: fixed;
		z-index: 51;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		width: min(560px, calc(100vw - 24px));
		max-height: calc(100dvh - 24px);
		display: flex;
		flex-direction: column;
		padding: 20px 22px 16px;
		border: 1px solid var(--line-strong);
		border-radius: 18px;
		background: var(--surface);
		box-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.5);
		outline: none;
	}
	:global(.bp-dialog .bp-head) {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	:global(.bp-dialog .bp-title) {
		margin: 0;
		font-size: 1.15rem;
	}
	:global(.bp-dialog .bp-close) {
		display: inline-grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	:global(.bp-dialog .bp-close:hover) {
		background: var(--surface-2);
		color: var(--ink);
	}
	:global(.bp-dialog .bp-desc) {
		margin: 4px 0 10px;
		color: var(--muted);
		font-size: 0.86rem;
	}
	.bp-body {
		overflow: auto;
		margin: 0 -22px;
		padding: 0 22px;
	}
	section {
		padding: 12px 0;
		border-top: 1px solid var(--line);
	}
	h3 {
		margin: 0 0 8px;
		font-size: 0.78rem;
		font-family: var(--mono);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.bp-family {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 10px 0 2px;
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	/* One row per choice: control, name, count on the right. */
	:global(.bp-dialog .bp-row) {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 6px 8px;
		margin-inline: -8px;
		border-radius: 8px;
		cursor: pointer;
		font-size: 0.9rem;
	}
	:global(.bp-dialog .bp-row[data-hover]:not([data-disabled])) {
		background: var(--surface-2);
	}
	:global(.bp-dialog .bp-row[data-disabled]) {
		cursor: default;
		opacity: 0.5;
	}
	:global(.bp-dialog .bp-name) {
		flex: 1;
		min-width: 0;
	}
	:global(.bp-dialog .bp-sys) {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.bp-count {
		font-family: var(--mono);
		font-size: 0.75rem;
		color: var(--muted);
		white-space: nowrap;
	}
	/* Radio dots, in the site's checkbox style. */
	:global(.bp-dialog [data-scope='radio-group'][data-part='item-control']) {
		flex: none;
		width: 16px;
		height: 16px;
		border: 1.5px solid var(--line-strong);
		border-radius: 999px;
	}
	:global(.bp-dialog [data-scope='radio-group'][data-part='item-control'][data-state='checked']) {
		border: 5px solid var(--signal);
	}
	:global(.bp-dialog [data-scope='radio-group'][data-part='item'][data-focus-visible] [data-part='item-control']) {
		outline: 2px solid var(--signal);
		outline-offset: 2px;
	}
	.bp-systems {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
	}
	.bp-picked {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		list-style: none;
		margin: 10px 0 0;
		padding: 0;
	}
	.bp-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px 4px 6px;
		border: 1px solid var(--signal);
		border-radius: 999px;
		background: color-mix(in srgb, var(--signal) 14%, var(--surface));
		color: var(--ink);
		font: inherit;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.bp-chip :global(svg) {
		width: 14px;
		height: 14px;
		color: var(--muted);
	}
	.bp-chip:hover :global(svg) {
		color: var(--ink);
	}
	:global(.bp-dialog [data-scope='combobox'][data-part='root']) {
		margin-top: 10px;
	}
	:global(.bp-dialog .bp-find) {
		padding: 8px 12px;
		font-size: 0.9rem;
	}
	/* Above the dialog (51): the list is portalled to the page. */
	:global(.bp-options) {
		z-index: 60 !important;
		max-height: 300px;
	}
	:global(.bp-options [data-part='item']) {
		font-size: 0.88rem;
	}
	:global(.bp-options .bp-opt-name) {
		flex: 0 1 auto;
	}
	:global(.bp-options .bp-count) {
		margin-left: auto;
		font-family: var(--mono);
		font-size: 0.75rem;
		color: var(--muted);
		white-space: nowrap;
	}
	:global(.bp-dialog .bp-more) {
		margin-top: 8px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.84rem;
		text-decoration: underline;
		cursor: pointer;
	}
	:global(.bp-dialog .bp-more:hover) {
		color: var(--ink);
	}
	.bp-hint {
		margin: 0;
		font-size: 0.84rem;
		color: var(--muted);
	}
	:global(.bp-dialog .bp-seg) {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--bg);
	}
	:global(.bp-dialog .bp-seg [data-part='item']) {
		color: var(--ink-2);
		font-size: 0.84rem;
		padding: 3px 12px;
		border-radius: 999px;
		cursor: pointer;
	}
	:global(.bp-dialog .bp-seg [data-part='item'][data-state='checked']) {
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
	}
	.bp-foot {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
		padding-top: 14px;
		border-top: 1px solid var(--line);
	}
	.bp-total {
		margin-right: auto;
		font-family: var(--mono);
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	.bp-reset {
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.84rem;
		text-decoration: underline;
		cursor: pointer;
	}
	.bp-reset:hover {
		color: var(--ink);
	}
</style>
