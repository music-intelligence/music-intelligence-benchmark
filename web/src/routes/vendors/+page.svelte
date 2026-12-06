<script lang="ts">
	import Seo from '#lib/components/Seo.svelte';
	import MakerLogo from '#lib/components/MakerLogo.svelte';
	let { data } = $props();
</script>

<Seo title="Music AI makers" description="The companies, labs and research groups behind music AI models, apps and tools, with their models and benchmark results." />

<div class="wrap page">
	<p class="eyebrow">Vendors</p>
	<h1>Who makes the models</h1>
	<p class="lede">The companies, labs and communities behind the models and tools on the <a href="/models">Models</a> page, including those MIB rates. Each has a page with what it makes.</p>

	<div class="vendors">
		{#each data.vendors as v (v.id)}
			<a class="vendor card" href="/vendors/{v.id}">
				<h3><MakerLogo logo={v.meta.logo} name={v.name} size={30} />{v.name}</h3>
				{#if v.meta.description}<p class="desc">{v.meta.description}</p>{/if}
				<p class="foot">{v.models} {v.models === 1 ? 'model' : 'models'}</p>
			</a>
		{/each}
	</div>
</div>

<style>
	.vendor h3 {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.page {
		padding-top: 40px;
	}
	.vendors {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 14px;
		margin-top: 24px;
	}
	.vendor {
		display: block;
		color: inherit;
		text-decoration: none;
	}
	.vendor:hover {
		border-color: var(--ink-2);
	}
	h3 {
		margin: 0;
	}
	.desc {
		color: var(--ink-2);
		margin: 8px 0 0;
		font-size: 0.92rem;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.foot {
		margin: 10px 0 0;
		color: var(--muted);
		font-size: 0.85rem;
	}
</style>
