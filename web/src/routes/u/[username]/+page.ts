import { error } from '@sveltejs/kit';
import { api, ApiError, type HistoryItem, type Me, type TasteBoard } from '#lib/api.ts';

export async function load({ fetch, params, url }) {
	const name = encodeURIComponent(params.username);
	try {
		const [user, taste] = await Promise.all([api<Me>(`/users/${name}`, {}, fetch), api<TasteBoard[]>(`/users/${name}/taste`, {}, fetch)]);
		// An AI judge's battles are public, with its reasoning: its latest, a page at a time.
		let battles: { battles: HistoryItem[]; next: string | null } | null = null;
		if (user.kind === 'service') {
			const before = url.searchParams.get('before');
			battles = await api(`/users/${name}/battles?limit=10${before ? `&before=${encodeURIComponent(before)}` : ''}`, {}, fetch);
		}
		return { user, taste, battles };
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) error(404, 'No such judge');
		throw e;
	}
}
