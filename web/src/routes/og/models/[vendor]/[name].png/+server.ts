// A model's link preview image (its page's og:image).
import { error } from '@sveltejs/kit';
import { pngResponse, render } from '#lib/server/og.ts';
import { modelCard } from '#lib/server/ogCards.ts';

export async function GET({ fetch, params, url }) {
	const card = await modelCard(fetch, `${params.vendor}/${params.name}`, url.host);
	if (!card) error(404, 'No such model');
	return pngResponse(await render(card));
}
