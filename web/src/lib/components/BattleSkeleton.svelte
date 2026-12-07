<script lang="ts">
	// Stands in for a battle while it loads: the same shape (the request, then the
	// two versions), so the page keeps its height and doesn't jump when the battle
	// arrives. Screen readers hear the label once.
	let { label = 'Finding a battle…' }: { label?: string } = $props();
	// A calm, fixed waveform outline (no real audio yet).
	const bars = Array.from({ length: 90 }, (_, i) => 30 + 22 * Math.abs(Math.sin(i * 0.37)) + 10 * Math.abs(Math.sin(i * 1.7)));
</script>

<div class="skeleton" role="status" aria-live="polite" aria-busy="true">
	<span class="sr-only">{label}</span>
	<div class="card brief" aria-hidden="true">
		<span class="line eyebrow-line"></span>
		<span class="line l1"></span>
		<span class="line l2"></span>
		<span class="line l3"></span>
	</div>
	<div class="duel" aria-hidden="true">
		{#each ['A', 'B'] as side (side)}
			<div class="side">
				<span class="letter">{side}</span>
				<div class="deck">
					<span class="play"><span class="ring"></span></span>
					<svg viewBox="0 0 {bars.length} 100" preserveAspectRatio="none">
						{#each bars as p, i (i)}<rect x={i + 0.2} width="0.6" y={(100 - p) / 2} height={p} rx="0.3" />{/each}
					</svg>
				</div>
				<span class="pick"></span>
			</div>
		{/each}
	</div>
</div>

<style>
	.skeleton {
		display: grid;
		gap: 14px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.brief {
		display: grid;
		gap: 12px;
		padding: 22px 24px 26px;
	}
	/* Text lines, with a soft light passing over them. */
	.line,
	.pick {
		display: block;
		border-radius: 8px;
		background: linear-gradient(90deg, var(--surface-2) 0%, color-mix(in srgb, var(--surface-2) 55%, var(--line-strong)) 50%, var(--surface-2) 100%) 0 0 / 200% 100%;
		animation: shimmer 1.6s ease-in-out infinite;
	}
	.eyebrow-line {
		width: 34%;
		height: 10px;
		margin-bottom: 6px;
	}
	.l1,
	.l2,
	.l3 {
		height: 20px;
	}
	.l1 {
		width: 92%;
	}
	.l2 {
		width: 84%;
	}
	.l3 {
		width: 46%;
	}
	.duel {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 14px;
	}
	.side {
		display: grid;
		gap: 14px;
		padding: 18px;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--surface);
	}
	.letter {
		font-family: var(--font-serif);
		font-size: 2.4rem;
		line-height: 1;
		color: var(--line-strong);
	}
	.deck {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.play {
		position: relative;
		flex: none;
		width: 52px;
		height: 52px;
		border-radius: 50%;
		background: var(--surface-2);
	}
	.ring {
		position: absolute;
		inset: -5px;
		border-radius: 50%;
		border: 2px solid color-mix(in srgb, var(--signal) 20%, transparent);
		border-top-color: var(--signal);
		animation: spin 0.8s linear infinite;
	}
	svg {
		flex: 1;
		height: 64px;
		min-width: 0;
	}
	rect {
		fill: var(--surface-2);
	}
	svg {
		animation: breathe 1.6s ease-in-out infinite;
	}
	.pick {
		height: 44px;
		border-radius: 999px;
	}
	@keyframes shimmer {
		from {
			background-position: 100% 0;
		}
		to {
			background-position: -100% 0;
		}
	}
	@keyframes breathe {
		50% {
			opacity: 0.55;
		}
	}
	@keyframes spin {
		to {
			rotate: 360deg;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.line,
		.pick,
		svg {
			animation: none;
		}
		.ring {
			animation-duration: 2.4s;
		}
	}
	@media (max-width: 720px) {
		.duel {
			grid-template-columns: 1fr;
		}
		.side + .side {
			display: none; /* one card is enough to hold the place on a phone */
		}
	}
</style>
