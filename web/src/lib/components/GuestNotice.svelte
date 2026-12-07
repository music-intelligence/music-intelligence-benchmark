<script lang="ts">
	// Shown to guests where they vote and where they see their votes: plainly
	// saying those votes don't count, with the way to make them count.
	import { page } from '$app/state';

	const me = $derived(page.data.me);
</script>

{#if me?.kind === 'guest'}
	<aside class="guest" aria-label="Guest mode">
		<div class="text">
			<p class="title">You're voting as a guest<span class="long">: your votes don't count</span><span class="short">. Votes don't count yet.</span></p>
			<p class="why">
				They're kept only in this browser and never enter the leaderboards{me.votes
					? ` (${me.votes} so far)`
					: ''}. Register to keep your history and make every vote count, past ones included.
			</p>
		</div>
		<a class="btn btn-signal" href="/signup?next={encodeURIComponent(page.url.pathname)}">Register</a>
	</aside>
{/if}

<style>
	.guest {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 20px;
		margin-bottom: 22px;
		padding: 16px 20px;
		border: 1px solid color-mix(in srgb, var(--signal) 55%, transparent);
		border-radius: 14px;
		background: color-mix(in srgb, var(--signal) 12%, var(--surface));
	}
	.title {
		margin: 0 0 4px;
		font-weight: 650;
		font-size: 1.05rem;
	}
	.text p:last-child {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.93rem;
	}
	.btn {
		flex-shrink: 0;
	}
	.short {
		display: none;
	}
	/* Phones: one line and the button, so the battle starts on the first screen. */
	@media (max-width: 640px) {
		.guest {
			gap: 12px;
			margin-bottom: 14px;
			padding: 10px 12px 10px 14px;
		}
		.title {
			margin: 0;
			font-size: 0.92rem;
			font-weight: 600;
		}
		.long,
		.why {
			display: none;
		}
		.short {
			display: inline;
			font-weight: 400;
			color: var(--ink-2);
		}
		.btn {
			padding-inline: 14px;
		}
	}
</style>
