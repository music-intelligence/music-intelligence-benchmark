import type { Handle } from '@sveltejs/kit/hooks';
import { API_ORIGIN, API_URL } from '$app/env/private';

// Everything under /api is served by the Go API. Proxying it here keeps the
// browser on one origin, which passkeys and the session cookie rely on. In
// production a reverse proxy can route /api straight to Go instead.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length'];

/** Private pages: kept out of search results even when linked from elsewhere. */
const PRIVATE = /^\/(admin|settings|oauth|xp|battles)(\/|$)/;

/**
 * Pages may not be framed by another site (the OAuth consent page must never be
 * clicked through an invisible frame), sniffed into another type or given a
 * foreign <base>, and never ask for the camera, microphone or location.
 * Scripts are not restricted here yet: a script-src policy needs nonces in app.html.
 */
const PAGE_HEADERS: Record<string, string> = {
	'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
	'X-Frame-Options': 'DENY',
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};

export const handle: Handle = async ({ event, resolve }) => {
	if (!event.url.pathname.startsWith('/api/')) {
		const res = await resolve(event);
		if (PRIVATE.test(event.url.pathname)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
		for (const [k, v] of Object.entries(PAGE_HEADERS)) if (!res.headers.has(k)) res.headers.set(k, v);
		// Only once served over HTTPS (ORIGIN is https in production, not with `pnpm dev`).
		if (event.url.protocol === 'https:') res.headers.set('Strict-Transport-Security', 'max-age=31536000');
		return res;
	}
	const target = new URL(event.url.pathname + event.url.search, API_URL);
	const headers = new Headers(event.request.headers);
	for (const h of HOP) headers.delete(h);
	// `mib web` runs this app on localhost against the production API, which only
	// accepts its own origin: requests from this app's pages are sent on as from
	// there. Foreign origins are passed on unchanged and rejected by the API.
	if (API_ORIGIN && headers.get('origin') === event.url.origin) headers.set('origin', API_ORIGIN);
	const method = event.request.method;
	const body = method === 'GET' || method === 'HEAD' ? undefined : await event.request.arrayBuffer();
	const res = await fetch(target, { method, headers, body, redirect: 'manual' });
	const out = new Headers(res.headers);
	for (const h of HOP) out.delete(h);
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
};
