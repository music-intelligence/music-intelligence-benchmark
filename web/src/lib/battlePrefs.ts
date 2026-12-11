/**
 * Judge preferences for which battles are dealt. Kept in this browser only.
 *
 * The battle page shows them read-only; they are changed in the preferences
 * dialog and take effect on Save, which deals a new battle that follows them.
 * Each choice must be understood by POST /api/battles (see toRequest), and
 * POST /api/battles/options counts the battles each choice still holds.
 */

/** A system chosen to test: one of these is on one side of every battle. Its name is kept for the summary. */
export interface FocusSystem {
	id: string;
	name: string;
	variant?: string | null;
}

export interface BattlePrefs {
	/** Every system, or only battles between two open-weight systems. */
	weights: 'all' | 'open';
	/** The one task (category) to deal from; empty is every category, mixed together. */
	tasks: string[];
	/** Systems to test, each against any other in the pool; only with one category chosen. Empty: no focus. */
	systems: FocusSystem[];
	/** With every category mixed: include stem separation too. Off unless the judge turns it on. */
	stems: boolean;
}

export const DEFAULT_PREFS: BattlePrefs = { weights: 'all', tasks: [], systems: [], stems: false };

/** Benchmarks left out of the mixed battles unless the judge asks for them (or picks one of their categories). */
export const OPT_IN_FAMILIES = ['F5'];

/** A category a judge can pick: a task with an experiment collecting votes. */
export interface Category {
	id: string;
	title: string;
	/** Its benchmark's code: F1, F5… */
	family?: string;
}

/** What POST /api/battles/options answers: the choices, and the battles each still holds for this judge. */
export interface BattleOptions {
	categories: { id: string; title: string; family: string; familyTitle: string; open: boolean; pairs: number }[];
	systems: { id: string; name: string; variant: string | null; weights: string; logo: string | null; model: string | null; pairs: number }[];
	/** Battles the whole choice holds. */
	pairs: number;
}

export const WEIGHTS_LABEL: Record<BattlePrefs['weights'], string> = { all: 'All systems', open: 'Open weights only' };

const KEY = 'mib-battle-prefs';

/** Saved preferences, each checked; anything unknown falls back to the default. */
export function loadPrefs(): BattlePrefs {
	const prefs: BattlePrefs = { ...DEFAULT_PREFS };
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
		if (saved.weights === 'all' || saved.weights === 'open') prefs.weights = saved.weights;
		if (saved.stems === true) prefs.stems = true;
		if (Array.isArray(saved.tasks)) prefs.tasks = saved.tasks.filter((t): t is string => typeof t === 'string');
		if (Array.isArray(saved.systems))
			prefs.systems = saved.systems
				.filter((s): s is FocusSystem => !!s && typeof s.id === 'string' && typeof s.name === 'string')
				.map((s) => ({ id: s.id, name: s.name, variant: typeof s.variant === 'string' ? s.variant : null }));
	} catch {
		/* private window or bad JSON: defaults */
	}
	return prefs;
}

export function savePrefs(prefs: BattlePrefs) {
	try {
		localStorage.setItem(KEY, JSON.stringify(prefs));
	} catch {
		/* private window: it just isn't remembered */
	}
}

/** The chosen category if it is still live, else none: every category. Older saves with several fall back to all. */
export function liveTasks(prefs: BattlePrefs, categories: Category[]): string[] {
	const live = prefs.tasks.filter((t) => categories.some((c) => c.id === t));
	return live.length === 1 ? live : [];
}

/** The systems under test: only while their one category is live. */
export const liveSystems = (prefs: BattlePrefs, categories: Category[]) => (liveTasks(prefs, categories).length ? prefs.systems : []);

export const isDefault = (prefs: BattlePrefs, categories: Category[] = []) =>
	prefs.weights === DEFAULT_PREFS.weights && liveTasks(prefs, categories).length === 0 && !prefs.stems;

export const samePrefs = (a: BattlePrefs, b: BattlePrefs) =>
	a.weights === b.weights &&
	a.stems === b.stems &&
	a.tasks.join() === b.tasks.join() &&
	a.systems
		.map((s) => s.id)
		.sort()
		.join() ===
		b.systems
			.map((s) => s.id)
			.sort()
			.join();

/** The part of the POST /api/battles body that the preferences decide (also the body of /api/battles/options). */
export function toRequest(prefs: BattlePrefs, categories: Category[] = []): Record<string, unknown> {
	let tasks = liveTasks(prefs, categories);
	// Every category mixed, but without the opt-in ones (stem separation) unless asked for.
	if (!tasks.length && !prefs.stems) {
		const kept = categories.filter((c) => !OPT_IN_FAMILIES.includes(c.family ?? ''));
		if (kept.length && kept.length < categories.length) tasks = kept.map((c) => c.id);
	}
	const systems = liveSystems(prefs, categories).map((s) => s.id);
	return { ...(prefs.weights === 'open' ? { weights: 'open' } : {}), ...(tasks.length ? { tasks } : {}), ...(systems.length ? { systems } : {}) };
}

/**
 * A link to battles with these settings, for sharing: /battle?task=…&model=…
 * Opening it applies them (and keeps them in that browser) before the first battle.
 *   task     one category (task id)
 *   model    test every variant of this model (vendor/name) in that category
 *   systems  or test these systems (ids, comma-separated)
 *   weights  open: only battles between open-weight systems
 *   stems    1: include stem separation when every category is mixed
 */
export function linkFor(prefs: BattlePrefs, models: Record<string, string | null> = {}): string {
	const q = new URLSearchParams();
	const task = prefs.tasks.length === 1 ? prefs.tasks[0] : '';
	if (task) q.set('task', task);
	if (task && prefs.systems.length) {
		// All the variants of one model, and nothing else: name the model, which also covers variants added later.
		const ms = new Set(prefs.systems.map((s) => models[s.id] ?? ''));
		const [m] = ms;
		const all = m ? Object.entries(models).filter(([, x]) => x === m).map(([id]) => id) : [];
		if (ms.size === 1 && m && all.every((id) => prefs.systems.some((s) => s.id === id))) q.set('model', m);
		else q.set('systems', prefs.systems.map((s) => s.id).join(','));
	}
	if (prefs.weights === 'open') q.set('weights', 'open');
	if (!task && prefs.stems) q.set('stems', '1');
	const qs = q.toString().replace(/%2F/g, '/').replace(/%2C/g, ',');
	return '/battle' + (qs ? '?' + qs : '');
}

/** What a battle link asks for, or null when the address has none of its settings. */
export function linkRequest(params: { get(k: string): string | null; has(k: string): boolean }): { task?: string; model?: string; systems: string[]; weights?: 'open'; stems?: boolean } | null {
	const keys = ['task', 'model', 'systems', 'weights', 'stems'];
	if (!keys.some((k) => params.has(k))) return null;
	return {
		task: params.get('task') || undefined,
		model: params.get('model') || undefined,
		systems: (params.get('systems') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
		weights: params.get('weights') === 'open' ? 'open' : undefined,
		stems: params.get('stems') === '1' || undefined
	};
}
