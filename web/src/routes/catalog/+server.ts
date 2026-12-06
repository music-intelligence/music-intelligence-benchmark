// The catalog page is now /models; old links, filters included, keep working.
import { redirect } from '@sveltejs/kit';

export function GET({ url }) {
	redirect(308, '/models' + url.search);
}
