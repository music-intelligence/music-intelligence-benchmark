import { getCollection, type CollectionEntry } from 'astro:content';

export type Doc = CollectionEntry<'docs'>;

export const PARTS = [
  { id: 'overview', label: 'Overview', num: 'I' },
  { id: 'method', label: 'Shared methodology', num: 'II' },
  { id: 'families', label: 'Benchmark families', num: 'III' },
  { id: 'human', label: 'Human evaluation', num: 'IV' },
  { id: 'delivery', label: 'Results & delivery', num: 'V' },
  { id: 'appendix', label: 'Appendix', num: 'A' },
] as const;

/** Capability area of each family code, used for colour coding. */
export const AREA: Record<string, 'create' | 'manipulate' | 'understand' | 'interact'> = {
  F1: 'create',
  F2: 'create',
  F3: 'create',
  F4: 'create',
  F5: 'manipulate',
  F6: 'manipulate',
  F7: 'manipulate',
  F8: 'understand',
  F9: 'interact',
  F10: 'interact',
};

/** Current specification version. Bump the patch number and add a changelog entry with every change. */
export const VERSION = 'v0.104';
export const VERSION_DATE = '11 December 2026';
export const REPO = 'https://github.com/music-intelligence/music-intelligence-benchmark';
/** The community on Discord. */
export const DISCORD = 'https://discord.gg/XmbGCnyQmA';
/** The benchmark app: listening battles and leaderboards. */
export const APP = 'https://musicintelligence.xyz';

/** Site base path without trailing slash, e.g. '/music-intelligence-benchmark'. */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Prefix an absolute site path with the base path. */
export const url = (path: string) => BASE + path;

export const href = (doc: Doc) => url(`/spec/${doc.id}`);

export async function getDocs() {
  const docs = await getCollection('docs');
  return docs.sort((a, b) => a.data.order - b.data.order);
}

export async function getNav() {
  const docs = await getDocs();
  return PARTS.map((p) => ({ ...p, docs: docs.filter((d) => d.data.part === p.id) })).filter(
    (p) => p.docs.length,
  );
}
