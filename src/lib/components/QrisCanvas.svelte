<script lang="ts">
	import { onMount } from 'svelte';
	import QRCode from 'qrcode';

	let { value, size = 220 }: { value: string; size?: number } = $props();
	let dataUrl = $state<string>('');

	$effect(() => {
		const payload = value;
		if (!payload) {
			dataUrl = '';
			return;
		}
		QRCode.toDataURL(payload, {
			width: size * 2,
			margin: 2,
			color: {
				dark: '#1a1a1a',
				light: '#ffffff'
			}
		})
			.then((url) => {
				dataUrl = url;
			})
			.catch(() => {
				dataUrl = '';
			});
	});

	onMount(() => {
		if (value && !dataUrl) {
			QRCode.toDataURL(value, { width: size * 2, margin: 2 }).then((u) => (dataUrl = u));
		}
	});
</script>

{#if dataUrl}
	<img
		src={dataUrl}
		alt="Kode QRIS pembayaran"
		width={size}
		height={size}
		class="mx-auto rounded-lg bg-white"
		style="width: {size}px; height: {size}px;"
	/>
{:else}
	<div
		class="mx-auto animate-pulse rounded-lg bg-muted"
		style="width: {size}px; height: {size}px;"
		aria-label="Memuat QRIS..."
	></div>
{/if}
