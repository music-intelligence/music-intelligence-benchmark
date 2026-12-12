import type { LeaderboardRow, System } from '#lib/api.ts';

/**
 * Rows of a leaderboard grouped by model (its variants: BF16, Q8_0, MLX 8-bit…)
 * or by family (Suno v6, v6 mini, v6 wild), each group shown by its best-rated
 * member. Ratings are never pooled: a group's rating, interval and battles are
 * that member's own. Groups come best first, with places counted over rated ones.
 */
export type Group = { key: string; best: LeaderboardRow; members: LeaderboardRow[]; place: number | null };

const byRating = (a: LeaderboardRow, b: LeaderboardRow) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity);

export function keyOf(by: 'model' | 'family', id: string, systems: Record<string, System>): string {
	const s = systems[id];
	return (by === 'model' ? s?.model : s?.series) ?? id;
}

export function groupRows(rows: LeaderboardRow[], systems: Record<string, System>, by: 'model' | 'family'): Group[] {
	const map = new Map<string, LeaderboardRow[]>();
	for (const r of rows) {
		const k = keyOf(by, r.system, systems);
		map.set(k, [...(map.get(k) ?? []), r]);
	}
	const out = [...map.entries()].map(([key, rs]) => {
		const members = [...rs].sort(byRating);
		return { key, best: members[0], members, place: null as number | null };
	});
	out.sort((a, b) => byRating(a.best, b.best));
	let place = 0;
	for (const g of out) g.place = g.best.rating != null ? ++place : null;
	return out;
}

/** Whether grouping changes anything: some group has more than one row. */
export const hasGroups = (rows: LeaderboardRow[], systems: Record<string, System>, by: 'model' | 'family') =>
	groupRows(rows, systems, by).some((g) => g.members.length > 1);
