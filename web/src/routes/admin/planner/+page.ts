import { api, type PlanExperiment } from '#lib/api.ts';

export async function load({ fetch }) {
	return { experiments: await api<PlanExperiment[]>('/admin/planner', {}, fetch) };
}
