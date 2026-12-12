// How leaderboards list systems: every variant on its own row, one row per
// model (its best variant, the default), or one row per model family. One
// choice for every table on the page, remembered in this browser. Pages render
// with models first; the saved choice is applied once the page is running.
const KEY = 'mib.boardView';
export type BoardView = 'variants' | 'models' | 'families';

export const boardView = $state<{ value: BoardView }>({ value: 'models' });

let restored = false;
export function restoreBoardView() {
	if (restored || typeof localStorage === 'undefined') return;
	restored = true;
	const v = localStorage.getItem(KEY);
	if (v === 'families' || v === 'variants') boardView.value = v;
}

export function setBoardView(v: BoardView) {
	boardView.value = v;
	if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, v);
}
