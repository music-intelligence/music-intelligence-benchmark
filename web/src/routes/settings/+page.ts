import { redirect } from '@sveltejs/kit';
import { api, type Connection, type Identity, type JudgeProfile, type Passkey, type SocialProvider } from '#lib/api.ts';

export async function load({ fetch, parent, depends }) {
	depends('app:passkeys');
	depends('app:connections');
	depends('app:profile');
	depends('app:identities');
	const { me } = await parent();
	if (!me) redirect(303, '/signin?next=/settings');
	const [passkeys, connections, profile, identities, providers] = await Promise.all([
		api<Passkey[]>('/me/passkeys', {}, fetch),
		api<Connection[]>('/me/connections', {}, fetch),
		me.kind === 'person' ? api<JudgeProfile>('/me/profile', {}, fetch) : null,
		api<Identity[]>('/me/identities', {}, fetch),
		api<SocialProvider[]>('/auth/providers', {}, fetch).catch(() => [] as SocialProvider[])
	]);
	return { passkeys, connections, profile, identities, providers };
}
