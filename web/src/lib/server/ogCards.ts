// What a model's or maker's preview image says, from the catalog: the same facts
// its page leads with (what it is, open or closed, its best blind-battle result).
import { api, type CatalogEntry, type Family, type Vendor } from '#lib/api.ts';
import type { Card } from './og.ts';

type Fetch = typeof fetch;
const KIND: Record<string, string> = { model: 'Model', app: 'App', plugin: 'Plugin', library: 'Library' };

async function load(f: Fetch) {
	const [catalog, families] = await Promise.all([
		api<{ entries: CatalogEntry[] }>('/catalog', {}, f).then((c) => c.entries),
		api<Family[]>('/families', {}, f)
	]);
	return { catalog, title: new Map(families.map((x) => [x.code, x.title])) };
}

const best = (e: CatalogEntry) => Object.entries(e.ratings).sort((a, b) => (a[1].rank ?? 99) - (b[1].rank ?? 99) || b[1].rating - a[1].rating)[0];

function weightsText(e: CatalogEntry) {
	if (e.weights === 'open') return e.status === 'announced' ? 'Open weights planned' : 'Open weights';
	if (e.weights === 'closed') return 'Closed';
	return 'Not out yet';
}

export async function modelCard(f: Fetch, id: string, host: string): Promise<Card | null> {
	const { catalog, title } = await load(f);
	const e = catalog.find((x) => x.id === id);
	if (!e) return null;
	const does = e.capabilities.map((c) => title.get(c)).filter(Boolean) as string[];
	const b = best(e);
	return {
		eyebrow: `${KIND[e.kind] ?? e.kind} · ${e.vendorName}`,
		name: e.name,
		logo: e.logo,
		facts: [weightsText(e), ...does.slice(0, 2), ...(does.length > 2 ? [`+${does.length - 2} more`] : [])],
		highlight: b ? (b[1].rank ? `#${b[1].rank} in ${title.get(b[0]) ?? b[0]} · rating ${Math.round(b[1].rating)}` : `Rated in ${title.get(b[0]) ?? b[0]}`) : undefined,
		note: e.benchmarked.length ? 'Being benchmarked in blind listening battles' : e.status === 'announced' ? 'Announced, not out yet' : 'Not benchmarked yet',
		address: host
	};
}

export async function vendorCard(f: Fetch, id: string, host: string): Promise<Card | null> {
	const [{ catalog, title }, vendors] = await Promise.all([load(f), api<Vendor[]>('/vendors', {}, f)]);
	const v = vendors.find((x) => x.id === id);
	if (!v) return null;
	const mine = catalog.filter((e) => e.vendor === id);
	const open = mine.filter((e) => e.weights === 'open').length;
	const top = mine
		.map((e) => [e, best(e)] as const)
		.filter(([, b]) => b?.[1].rank)
		.sort((a, b) => a[1]![1].rank! - b[1]![1].rank!)[0];
	return {
		eyebrow: 'Maker',
		name: v.name,
		logo: v.meta?.logo ?? null,
		facts: [`${mine.length} ${mine.length === 1 ? 'entry' : 'entries'} in the catalog`, ...(open ? [`${open} open weights`] : [])],
		highlight: top ? `${top[0].name}: #${top[1]![1].rank} in ${title.get(top[1]![0]) ?? top[1]![0]}` : undefined,
		note: mine.some((e) => e.benchmarked.length) ? 'Being benchmarked in blind listening battles' : 'Not benchmarked yet',
		address: host
	};
}
