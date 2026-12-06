<script lang="ts">
	// Share a benchmark's leaderboard: an image made in the browser (wide or square,
	// dark or light) to download, copy or hand to the device's share sheet, the link,
	// and buttons that open a post on the main networks with the text and link filled in.
	import { Dialog } from '@ark-ui/svelte/dialog';
	import { Portal } from '@ark-ui/svelte/portal';
	import { SegmentGroup } from '@ark-ui/svelte/segment-group';
	import ShareIcon from '~icons/iconoir/share-ios';
	import XIcon from '~icons/iconoir/xmark';
	import DownloadIcon from '~icons/iconoir/download';
	import CopyIcon from '~icons/iconoir/copy';
	import LinkIcon from '~icons/iconoir/link';
	import { canvasFile, drawShareImage, type ShareFormat, type ShareInput, type ShareTheme } from '#lib/shareImage.ts';
	import { systemLabel } from '#lib/api.ts';

	let { input, slug }: { input: ShareInput; slug: string } = $props();

	let open = $state(false);
	let format = $state<ShareFormat>('wide');
	let theme = $state<ShareTheme>('dark');
	let canvas: HTMLCanvasElement | undefined = $state();
	let drawing = $state(false);
	let note = $state<string | null>(null);

	const leader = $derived(input.rows.find((r) => r.rank === 1));
	const text = $derived(
		`${input.title} leaderboard on the Music Intelligence Benchmark${leader ? `: ${systemLabel(input.systems[leader.system], leader.system)} leads` : ''} after ${input.votesRated} blind votes. Listen and vote:`
	);
	const fileName = $derived(`mib-${slug}-${format}.png`);
	const canShareFiles = $derived(typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([], 'x.png', { type: 'image/png' })] }));
	const canCopyImage = $derived(typeof window !== 'undefined' && 'ClipboardItem' in window);

	$effect(() => {
		// Redraw whenever the dialog opens or a choice changes.
		if (!open || !canvas) return;
		const c = canvas;
		drawing = true;
		drawShareImage(c, input, format, theme).finally(() => (drawing = false));
	});

	function flash(msg: string) {
		note = msg;
		setTimeout(() => note === msg && (note = null), 2500);
	}
	async function download() {
		if (!canvas) return;
		const a = document.createElement('a');
		a.href = URL.createObjectURL(await canvasFile(canvas, fileName));
		a.download = fileName;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
	async function copyImage() {
		if (!canvas) return;
		try {
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasFile(canvas, fileName) })]);
			flash('Image copied');
		} catch {
			flash('Your browser would not copy the image: download it instead');
		}
	}
	async function copyLink() {
		try {
			await navigator.clipboard.writeText(input.url);
			flash('Link copied');
		} catch {
			flash(input.url);
		}
	}
	async function shareSheet() {
		if (!canvas) return;
		try {
			await navigator.share({ files: [await canvasFile(canvas, fileName)], text: `${text} ${input.url}` });
		} catch {
			/* cancelled */
		}
	}

	const enc = encodeURIComponent;
	const networks = $derived([
		{ name: 'X', href: `https://x.com/intent/post?text=${enc(text)}&url=${enc(input.url)}` },
		{ name: 'Bluesky', href: `https://bsky.app/intent/compose?text=${enc(`${text} ${input.url}`)}` },
		{ name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(input.url)}` },
		{ name: 'Reddit', href: `https://www.reddit.com/submit?url=${enc(input.url)}&title=${enc(`${input.title} leaderboard: blind votes on music AI`)}` }
	]);
</script>

<Dialog.Root {open} onOpenChange={(d) => (open = d.open)} lazyMount unmountOnExit>
	<Dialog.Trigger class="btn share-trigger"><ShareIcon aria-hidden="true" />Share</Dialog.Trigger>
	<Portal>
		<Dialog.Backdrop class="share-backdrop" />
		<Dialog.Positioner>
			<Dialog.Content class="share-dialog">
				<div class="sd-head">
					<Dialog.Title class="sd-title">Share this leaderboard</Dialog.Title>
					<Dialog.CloseTrigger class="sd-close" aria-label="Close"><XIcon aria-hidden="true" /></Dialog.CloseTrigger>
				</div>
				<Dialog.Description class="sd-desc">An image of the current ranking, made in your browser, to post wherever you like.</Dialog.Description>

				<div class="sd-preview" class:square={format === 'square'} class:busy={drawing}>
					<canvas bind:this={canvas} aria-label="Preview of the image: {input.title} leaderboard"></canvas>
				</div>

				<div class="sd-options">
					<SegmentGroup.Root class="sd-seg" orientation="horizontal" value={format} aria-label="Shape" onValueChange={(d) => d.value && (format = d.value as ShareFormat)}>
						<SegmentGroup.Item value="wide" title="1200 × 675: X, LinkedIn, Bluesky"><SegmentGroup.ItemText>Wide</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
						<SegmentGroup.Item value="square" title="1080 × 1080: Instagram, Threads"><SegmentGroup.ItemText>Square</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
					</SegmentGroup.Root>
					<SegmentGroup.Root class="sd-seg" orientation="horizontal" value={theme} aria-label="Colours" onValueChange={(d) => d.value && (theme = d.value as ShareTheme)}>
						<SegmentGroup.Item value="dark"><SegmentGroup.ItemText>Dark</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
						<SegmentGroup.Item value="light"><SegmentGroup.ItemText>Light</SegmentGroup.ItemText><SegmentGroup.ItemHiddenInput /></SegmentGroup.Item>
					</SegmentGroup.Root>
				</div>

				<div class="sd-actions">
					{#if canShareFiles}<button class="btn btn-signal" onclick={shareSheet}><ShareIcon aria-hidden="true" />Share…</button>{/if}
					<button class="btn" class:btn-signal={!canShareFiles} onclick={download}><DownloadIcon aria-hidden="true" />Download</button>
					{#if canCopyImage}<button class="btn" onclick={copyImage}><CopyIcon aria-hidden="true" />Copy image</button>{/if}
					<button class="btn" onclick={copyLink}><LinkIcon aria-hidden="true" />Copy link</button>
				</div>

				<div class="sd-post">
					<span class="muted">Post on</span>
					{#each networks as n (n.name)}<a href={n.href} target="_blank" rel="noopener">{n.name}</a>{/each}
				</div>
				<p class="sd-hint muted">The post opens with the text and link filled in; add the image you downloaded or copied.</p>
				<p class="sd-note" aria-live="polite">{note ?? ''}</p>
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog.Root>

<style>
	:global(.share-backdrop) {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: color-mix(in srgb, var(--bg) 60%, transparent);
		backdrop-filter: blur(3px);
	}
	:global(.share-dialog) {
		position: fixed;
		z-index: 51;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		width: min(720px, calc(100vw - 24px));
		max-height: calc(100vh - 24px);
		overflow: auto;
		padding: 22px 24px 16px;
		border: 1px solid var(--line-strong);
		border-radius: 18px;
		background: var(--surface);
		box-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.5);
		outline: none;
	}
	:global(.share-dialog .sd-head) {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	:global(.share-dialog .sd-title) {
		margin: 0;
		font-size: 1.15rem;
	}
	:global(.share-dialog .sd-close) {
		display: inline-grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	:global(.share-dialog .sd-close:hover) {
		background: var(--surface-2);
		color: var(--ink);
	}
	:global(.share-dialog .sd-desc) {
		margin: 4px 0 14px;
		color: var(--muted);
		font-size: 0.88rem;
	}
	:global(.share-dialog .sd-preview) {
		border: 1px solid var(--line);
		border-radius: 10px;
		overflow: hidden;
		transition: opacity 0.15s;
	}
	:global(.share-dialog .sd-preview.square) {
		width: min(100%, 440px);
		margin: 0 auto;
	}
	:global(.share-dialog .sd-preview.busy) {
		opacity: 0.6;
	}
	:global(.share-dialog canvas) {
		display: block;
		width: 100%;
		height: auto;
	}
	:global(.share-dialog .sd-options) {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin: 14px 0 12px;
	}
	:global(.share-dialog .sd-seg) {
		display: inline-flex;
		gap: 2px;
		padding: 2px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--bg);
	}
	:global(.share-dialog .sd-seg [data-part='item']) {
		padding: 3px 12px;
		border-radius: 999px;
		font-size: 0.82rem;
		color: var(--ink-2);
		cursor: pointer;
	}
	:global(.share-dialog .sd-seg [data-part='item'][data-state='checked']) {
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
	}
	:global(.share-dialog .sd-actions) {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	:global(.share-dialog .sd-actions svg),
	:global(.share-trigger svg) {
		width: 16px;
		height: 16px;
	}
	:global(.share-dialog .sd-post) {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 14px;
		margin-top: 14px;
		font-size: 0.88rem;
	}
	:global(.share-dialog .sd-post a) {
		color: var(--ink);
	}
	:global(.share-dialog .sd-hint) {
		margin: 4px 0 0;
		font-size: 0.78rem;
	}
	:global(.share-dialog .sd-note) {
		min-height: 1.2em;
		margin: 6px 0 0;
		font-size: 0.82rem;
		color: var(--ok);
	}
</style>
