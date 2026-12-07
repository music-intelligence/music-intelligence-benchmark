import { api, type CatalogEntry, type Vendor } from '#lib/api.ts';

export async function load({ fetch }) {
	const [vendors, { entries }] = await Promise.all([api<Vendor[]>('/vendors', {}, fetch), api<{ entries: CatalogEntry[] }>('/catalog', {}, fetch)]);
	return { vendors, entries };
}
