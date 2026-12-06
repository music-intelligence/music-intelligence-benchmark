import { api, type AdminTakeRow } from '#lib/api.ts';

export async function load({ fetch }) {
	return { takes: await api<AdminTakeRow[]>('/admin/takes', {}, fetch) };
}
