<script lang="ts">
	// A score's notation, drawn from its ABC with abcjs (loaded only in the browser,
	// only when shown). Lines wrap to the card's width: four bars a line on wide
	// screens, two on phones, drawn again when the width changes.
	import { onMount } from 'svelte';

	let { abc }: { abc: string } = $props();
	let el: HTMLDivElement | undefined = $state(); // measured
	let paper: HTMLDivElement | undefined = $state(); // drawn into (abcjs sizes it)
	let failed = $state(false);

	type Abcjs = { renderAbc: (el: HTMLElement, abc: string, opts: object) => unknown };

	onMount(() => {
		let abcjs: Abcjs | null = null;
		let drawnAt = 0;
		const draw = () => {
			if (!abcjs || !el || !paper) return;
			const width = el.clientWidth - 24;
			if (width <= 0 || Math.abs(width - drawnAt) < 8) return;
			drawnAt = width;
			const scale = width < 480 ? 0.8 : 1; // staffwidth is before scaling
			abcjs.renderAbc(paper, abc, {
				add_classes: true,
				responsive: 'resize', // the drawing scales to the box; staffwidth decides the line breaks
				staffwidth: Math.floor(width / scale) - 10,
				paddingleft: 0,
				paddingright: 0,
				scale,
				wrap: { minSpacing: 1.6, maxSpacing: 2.6, preferredMeasuresPerLine: width < 480 ? 2 : 4 }
			});
		};
		const watch = new ResizeObserver(() => draw());
		import('abcjs')
			.then((m) => {
				abcjs = ((m as { default?: Abcjs }).default ?? m) as Abcjs;
				draw();
				if (el) watch.observe(el);
			})
			.catch(() => (failed = true));
		return () => watch.disconnect();
	});
</script>

{#if failed}
	<pre class="abc mono">{abc.trim()}</pre>
{:else}
	<div class="notation" bind:this={el} aria-label="The score in notation"><div bind:this={paper}></div></div>
{/if}

<style>
	.notation {
		background: #fbfaf6;
		color: #1b1b1d;
		border-radius: 10px;
		padding: 10px 12px;
		min-width: 0;
	}
	.notation :global(svg) {
		max-width: 100%;
	}
	.abc {
		font-size: 0.78rem;
		white-space: pre-wrap;
		margin: 0;
	}
</style>
