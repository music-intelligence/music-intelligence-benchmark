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
}

export const DEFAULT_PREFS: BattlePrefs = { weights: 'all', tasks: [], systems: [] };

/** A category a judge can pick: a task with an experiment collecting votes. */
export interface Category {
	id: string;
	title: string;
}

/** What POST /api/battles/options answers: the choices, and the battles each still holds for this judge. */
export interface BattleOptions {
	categories: { id: string; title: string; family: string; familyTitle: string; open: boolean; pairs: number }[];
	systems: { id: string; name: string; variant: string | null; weights: string; logo: string | null; pairs: number }[];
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
	prefs.weights === DEFAULT_PREFS.weights && liveTasks(prefs, categories).length === 0;

export const samePrefs = (a: BattlePrefs, b: BattlePrefs) =>
	a.weights === b.weights &&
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
	const tasks = liveTasks(prefs, categories);
	const systems = liveSystems(prefs, categories).map((s) => s.id);
	return { ...(prefs.weights === 'open' ? { weights: 'open' } : {}), ...(tasks.length ? { tasks } : {}), ...(systems.length ? { systems } : {}) };
}
