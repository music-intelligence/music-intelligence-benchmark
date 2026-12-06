import { api, type SocialProvider } from '#lib/api.ts';

export async function load({ fetch }) {
	const providers = await api<SocialProvider[]>('/auth/providers', {}, fetch).catch(() => [] as SocialProvider[]);
	return { providers };
}
