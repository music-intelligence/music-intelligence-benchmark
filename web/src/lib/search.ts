// The site search (command palette): one small index of everything worth
// jumping to, served by /search.json, and the ranking that orders matches.
import Fuse, { type IFuseOptions } from 'fuse.js';

export type SearchKind = 'page' | 'admin' | 'benchmark' | 'model' | 'family' | 'maker' | 'judge' | 'spec';

export interface SearchItem {
	kind: SearchKind;
	title: string;
	/** One line under the title: maker, kind, rank and similar. */
	sub?: string;
	href: string;
	/** A logo file in /logos (models, families, makers). */
	logo?: string | null;
	/** Benchmark code (F1…) and area, for the coloured chip. */
	code?: string;
	area?: string;
	/** Other words it should be found by (maker, family, id, aliases). */
	terms?: string;
	/** A small boost for what people look for most (ranked models, live benchmarks). */
	boost?: number;
	/** Opens another site (the specification, the source code, Discord). */
	external?: boolean;
}

/** Group order and labels in the palette. */
export const KIND_LABEL: Record<SearchKind, string> = {
	page: 'Pages',
	admin: 'Admin',
	benchmark: 'Benchmarks',
	model: 'Models',
	family: 'Model families',
	maker: 'Makers',
	judge: 'Judges',
	spec: 'Specification'
};
export const KIND_ORDER: SearchKind[] = ['page', 'admin', 'benchmark', 'model', 'family', 'maker', 'judge', 'spec'];

/** Lower case, without accents, punctuation as spaces: "ACE-Step 1.5" → "ace step 1 5". */
export const fold = (s: string) =>
	s
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

type Group = { kind: SearchKind; items: SearchItem[] };

// Fuse.js does the matching, word by word. Values are folded first (case,
// accents and punctuation), so "ace step" finds "ACE-Step 1.5". Titles and
// codes match fuzzily, so typos still find them; the other words an item is
// known by (maker, what it does, description) must match almost exactly and
// count for less, so "taan" doesn't find "transcriptor" in a description.
const getFn: IFuseOptions<SearchItem>['getFn'] = (item, path) => {
	const v = Fuse.config.getFn(item, path);
	return Array.isArray(v) ? v.map(fold) : typeof v === 'string' ? fold(v) : v;
};
const common = { getFn, includeScore: true, ignoreLocation: true, ignoreFieldNorm: true } satisfies IFuseOptions<SearchItem>;
const TITLE_KEYS = [
	{ name: 'title', weight: 3 },
	{ name: 'code', weight: 2 }
];
/** Fuse's scores run from 0 (exact) to 1. */
const STRICT = { title: 0.3, other: 0.1, otherPenalty: 0.25, insideWord: 0.15, cutoff: 0.4 };
/** Used only when the strict pass finds nothing: transposed letters ("lyira"). */
const LOOSE = { title: 0.45, other: 0.1, otherPenalty: 0.25, insideWord: 0, cutoff: 0.65 };

type Indexes = { strict: [Fuse<SearchItem>, Fuse<SearchItem>]; loose: [Fuse<SearchItem>, Fuse<SearchItem>] };
const indexes = new WeakMap<SearchItem[], Indexes>();
function fuseFor(items: SearchItem[]): Indexes {
	let ix = indexes.get(items);
	if (!ix) {
		const pair = (c: typeof STRICT): [Fuse<SearchItem>, Fuse<SearchItem>] => [
			new Fuse(items, { ...common, keys: TITLE_KEYS, threshold: c.title }),
			new Fuse(items, { ...common, keys: ['terms', 'sub'], threshold: c.other })
		];
		indexes.set(items, (ix = { strict: pair(STRICT), loose: pair(LOOSE) }));
	}
	return ix;
}

/** Whether a word of the text starts with w. */
const startsWord = (text: string | undefined, w: string) => fold(text ?? '').split(' ').some((x) => x.startsWith(w));

/** Items matching every word, with their mean score (lower is better). */
function match(words: string[], [titles, others]: [Fuse<SearchItem>, Fuse<SearchItem>], c: typeof STRICT) {
	const total = new Map<SearchItem, number>();
	words.forEach((w, i) => {
		const m = new Map<SearchItem, number>();
		// A word that starts a title word ("udio" → "Udio v1.5") beats one inside a word ("Studio").
		for (const r of titles.search(w))
			m.set(r.item, (r.score ?? 1) + (startsWord(r.item.title, w) || fold(r.item.code ?? '') === w ? 0 : c.insideWord));
		// Other words count only from the start of a word: "udio" is not in "ACE Studio".
		for (const r of others.search(w))
			if (startsWord(`${r.item.terms ?? ''} ${r.item.sub ?? ''}`, w)) m.set(r.item, Math.min(m.get(r.item) ?? 1, (r.score ?? 1) + c.otherPenalty));
		if (i === 0) for (const [it, s] of m) total.set(it, s);
		else for (const [it, s] of total) m.has(it) ? total.set(it, s + m.get(it)!) : total.delete(it);
	});
	return [...total].map(([it, s]) => ({ it, s: s / words.length })).filter((x) => x.s <= c.cutoff);
}

/** Group scored items by kind, at most `limit` each; with a query the kind holding the best match leads. */
function group(scored: { it: SearchItem; s: number }[], limit: number, ranked: boolean): Group[] {
	const byKind = new Map<SearchKind, { it: SearchItem; s: number }[]>();
	for (const x of scored) byKind.set(x.it.kind, [...(byKind.get(x.it.kind) ?? []), x]);
	const groups = [...byKind.entries()].map(([kind, xs]) => {
		const top = xs.sort((a, b) => a.s - b.s).slice(0, limit);
		return { kind, items: top.map((x) => x.it), best: top[0].s };
	});
	groups.sort((a, b) => (ranked ? a.best - b.best : 0) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
	return groups.map(({ kind, items }) => ({ kind, items }));
}

/**
 * The best matches for a query, at most `limit` per kind. Every word typed must
 * match some field (in any order); a small boost lifts what people look for most
 * (ranked models, live benchmarks) among otherwise equal matches.
 */
export function search(items: SearchItem[], query: string, limit = 6): Group[] {
	const words = fold(query).split(' ').filter(Boolean);
	if (!words.length) return group(items.map((it) => ({ it, s: -(it.boost ?? 0) })), limit, false);
	const ix = fuseFor(items);
	let found = match(words, ix.strict, STRICT);
	if (!found.length) found = match(words, ix.loose, LOOSE);
	return group(
		found.map(({ it, s }) => ({ it, s: s - (it.boost ?? 0) / 400 })),
		limit,
		true
	);
}
