import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser';
import { api, ApiError } from './api.ts';

/** A readable message for errors thrown during a passkey ceremony. */
export function passkeyError(e: unknown): string {
	if (e instanceof ApiError) return e.message;
	if (e instanceof WebAuthnError || e instanceof DOMException) {
		const name = e instanceof WebAuthnError ? e.code : e.name;
		if (name === 'ERROR_CEREMONY_ABORTED' || e.name === 'NotAllowedError' || e.name === 'AbortError')
			return 'The passkey prompt was closed or timed out.';
		if (name === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || e.name === 'InvalidStateError')
			return 'This device already has a passkey for this account.';
	}
	return e instanceof Error ? e.message : 'Something went wrong with the passkey.';
}

export async function register(username: string): Promise<void> {
	const optionsJSON = await api<any>('/auth/register/begin', { method: 'POST', json: { username } });
	const response = await startRegistration({ optionsJSON });
	await api('/auth/register/finish', { method: 'POST', json: response });
}

export async function signIn(): Promise<void> {
	const optionsJSON = await api<any>('/auth/login/begin', { method: 'POST', json: {} });
	const response = await startAuthentication({ optionsJSON });
	await api('/auth/login/finish', { method: 'POST', json: response });
}

export async function addPasskey(): Promise<void> {
	const optionsJSON = await api<any>('/me/passkeys/begin', { method: 'POST', json: {} });
	const response = await startRegistration({ optionsJSON });
	await api('/me/passkeys/finish', { method: 'POST', json: response });
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: string | null): string {
	// "//host" and "/\\host" lead to another site in a browser.
	if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
	// Never back to the sign-in or join page once signed in.
	return isAuthPage(next.split(/[?#]/)[0]) ? '/' : next;
}

/** The pages for signing in and joining, which make no sense to return to. */
export const isAuthPage = (path: string) => /^\/(signin|signup)\/?$/.test(path);
