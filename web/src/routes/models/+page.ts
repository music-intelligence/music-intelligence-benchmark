import { api, type CatalogEntry } from '#lib/api.ts';

export async function load({ fetch }) {
	const { entries } = await api<{ entries: CatalogEntry[] }>('/catalog', {}, fetch);
	return { entries };
}
