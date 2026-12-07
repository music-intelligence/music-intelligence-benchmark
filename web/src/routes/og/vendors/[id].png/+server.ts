// A maker's link preview image (its page's og:image).
import { error } from '@sveltejs/kit';
import { pngResponse, render } from '#lib/server/og.ts';
import { vendorCard } from '#lib/server/ogCards.ts';

export async function GET({ fetch, params, url }) {
	const card = await vendorCard(fetch, params.id, url.host);
	if (!card) error(404, 'No such maker');
	return pngResponse(await render(card));
}
