import {
	api,
	type CapabilityRegistry,
	type CatalogEntry,
	type FamilyPlacement,
	type Model,
	type ModelProfile
} from '#lib/api.ts';
import type { SpeedRow } from '../inference/+page.ts';

export interface Compared {
	model: Model;
	families: FamilyPlacement[];
	profile: ModelProfile;
}

const MAX = 4;

export async function load({ fetch, url, parent }) {
	const { families } = await parent();
	const ids = [...new Set((url.searchParams.get('m') ?? '').split(',').map((s) => s.trim()).filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s)))].slice(0, MAX);
	const [catalog, registry, picked, speed] = await Promise.all([
		api<{ entries: CatalogEntry[] }>('/catalog', {}, fetch).then((c) => c.entries),
		api<CapabilityRegistry>('/capabilities', {}, fetch).catch(() => ({ groups: [], features: [], specs: [] }) as CapabilityRegistry),
		Promise.all(ids.map((id) => api<Compared>(`/models/${id}`, {}, fetch).catch(() => null))),
		// How fast each ran, as the Inference page measures it; only with something to compare.
		ids.length ? api<SpeedRow[]>('/speed', {}, fetch).catch(() => [] as SpeedRow[]) : Promise.resolve([] as SpeedRow[])
	]);
	return { catalog, registry, picked: picked.filter((x): x is Compared => !!x), speed, allFamilies: families, max: MAX };
}
