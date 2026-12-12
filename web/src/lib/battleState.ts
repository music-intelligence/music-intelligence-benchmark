/**
 * The judge's current battle as they left it, kept in this browser so a reload
 * (or coming back to /battle) carries on exactly there: what they picked, what
 * they heard of each side and where each track was. One battle at a time; the
 * vote itself is only ever kept by the server.
 */

export interface BattleState {
	/** Battle id. */
	id: string;
	/** Who was judging, so another account in this browser never picks it up. */
	user: string;
	savedAt: number;
	/** The vote was sent; the reveal was on screen. */
	voted: boolean;
	choice: string | null;
	reasons: string[];
	adherence: string | null;
	comment: string;
	commentOpen: boolean;
	flagA: boolean;
	flagB: boolean;
	lyricsOpen: boolean;
	lastSide: 'a' | 'b';
	listenA: number;
	listenB: number;
	heardA: [number, number][];
	heardB: [number, number][];
	/** Every stretch played, in order (see Player's trail); older saved states have none. */
	trailA?: [number, number, number][];
	trailB?: [number, number, number][];
	trailMix?: [number, number, number][];
	timeA: number;
	timeB: number;
	votesThisSession: number;
}

const KEY = 'mib-battle-state';
/** Older than this, a battle is not resumed: the server has likely let it go. */
const MAX_AGE = 12 * 60 * 60 * 1000;

export function loadBattleState(user: string, id?: string): BattleState | null {
	try {
		const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as BattleState | null;
		if (!s || s.user !== user || Date.now() - s.savedAt > MAX_AGE || (id && s.id !== id)) return null;
		return s;
	} catch {
		return null;
	}
}

export function saveBattleState(s: Omit<BattleState, 'savedAt'>) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ ...s, savedAt: Date.now() }));
	} catch {
		/* private window: a reload starts over */
	}
}

export function clearBattleState() {
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* nothing kept */
	}
}
