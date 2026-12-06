import { api, type DataReport } from '#lib/api.ts';

export async function load({ fetch }) {
	return { report: await api<DataReport>('/data', {}, fetch) };
}
