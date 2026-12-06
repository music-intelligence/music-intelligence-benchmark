import { api, type JudgesBoard } from '#lib/api.ts';

export async function load({ fetch, url }) {
	const period = url.searchParams.get('period') ?? 'week';
	return { board: await api<JudgesBoard>(`/judges?period=${encodeURIComponent(period)}`, {}, fetch) };
}
