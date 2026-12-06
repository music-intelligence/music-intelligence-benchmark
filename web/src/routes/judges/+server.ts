// The Judges board is now part of the Community page; old links keep working.
import { redirect } from '@sveltejs/kit';

export function GET({ url }) {
	redirect(308, '/community' + url.search);
}
