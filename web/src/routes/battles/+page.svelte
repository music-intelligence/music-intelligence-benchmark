<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	import { page } from '$app/state';
	import { battleHref } from '#lib/api.ts';
	import Taste from '#lib/components/Taste.svelte';
	import WeightsBadge from '#lib/components/WeightsBadge.svelte';
	import Ago from '#lib/components/Ago.svelte';
	import GuestNotice from '#lib/components/GuestNotice.svelte';

	let { data } = $props();
	const guest = $derived(data.me?.kind === 'guest');
	const older = $derived(page.url.searchParams.has('before'));
	const VERDICT: Record<string, string> = { a: 'A better', b: 'B better', tie: 'About the same', both_bad: 'Both bad' };
</script>

<Seo title="Your battles" noindex />

<div class="wrap page">
	<GuestNotice />
	<p class="eyebrow">Your battles</p>
	<h1>What you voted for</h1>

	{#if !data.history}
		<div class="notice"><p>No battles yet. <a href="/battle">Start judging</a>: you can try it without an account.</p></div>
	{:else}
		<p class="lede">
			Every battle you voted in, newest first, with the systems named, and the systems you have preferred in each benchmark.
		</p>

		{#if !older}
			<h2>Models you like the most</h2>
			<p class="muted small">The share of each system's battles you gave it: your taste, not a rating.</p>
			<Taste boards={data.taste} />
		{/if}

		<h2>History</h2>
		{#if data.history.battles.length === 0}
			<p class="muted">No votes yet. <a href="/battle">Start judging →</a></p>
		{:else}
			<div class="table-wrap">
				<table>
					<thead>
						<tr><th>Voted</th><th>Task · brief</th><th>A</th><th>B</th><th>Your vote</th></tr>
					</thead>
					<tbody>
						{#each data.history.battles as b (b.id)}
							<tr>
								<td class="mono nowrap"><a href={battleHref(b.id)}><Ago at={b.votedAt} /></a></td>
								<td>{b.task} <span class="muted">· {b.briefTitle}</span></td>
								<td class:win={b.choice === 'a'}><span class="who"><MakerLogo logo={b.a.logo} name={b.a.name} size={18} />{b.a.name}</span> <WeightsBadge weights={b.a.weights} variant={b.a.variant} /></td>
								<td class:win={b.choice === 'b'}><span class="who"><MakerLogo logo={b.b.logo} name={b.b.name} size={18} />{b.b.name}</span> <WeightsBadge weights={b.b.weights} variant={b.b.variant} /></td>
								<td><span class="badge">{VERDICT[b.choice] ?? b.choice}</span></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="pager">
				{#if older}<a class="btn btn-sm btn-ghost" href="/battles">Newest</a>{/if}
				{#if data.history.next}<a class="btn btn-sm btn-ghost" href="/battles?before={encodeURIComponent(data.history.next)}">Older battles</a>{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.who {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		vertical-align: middle; /* in line with the weights tags beside it */
		margin-right: 4px;
	}
	.page {
		padding-top: 40px;
		max-width: 1000px;
	}
	h2 {
		font-size: 1.4rem;
		margin: 34px 0 8px;
	}
	.muted {
		color: var(--muted);
	}
	.small {
		font-size: 0.88rem;
		margin-top: 0;
	}
	.nowrap {
		white-space: nowrap;
		font-size: 0.85rem;
	}
	td.win {
		font-weight: 600;
	}
	.pager {
		display: flex;
		gap: 10px;
		margin-top: 14px;
	}
</style>
