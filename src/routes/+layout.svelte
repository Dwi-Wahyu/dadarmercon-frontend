<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { get } from 'svelte/store';
	import { syncActiveGuestOrders, syncGuestOrderById } from '$lib/guest';
	import { myOrderIds } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import FirstVisitNotice from '$lib/components/FirstVisitNotice.svelte';
	import ToastViewport from '$lib/components/ToastViewport.svelte';

	let { children, data } = $props();

	const ORDER_WS_EVENTS = new Set([
		'order.created',
		'order.status_changed',
		'payment.claimed',
		'payment.verified',
		'payment.rejected',
		'order.cancelled',
		'dispute.updated'
	]);

	onMount(() => {
		if (get(myOrderIds).length > 0) {
			syncActiveGuestOrders();
		}

		const unsubMsg = wsClient.subscribe(async (msg) => {
			if (msg.event === 'store.config_updated') {
				invalidate('app:config');
				invalidate('app:admin-config');
				return;
			}
			if (ORDER_WS_EVENTS.has(msg.event)) {
				const orderId = typeof msg.payload?.order_id === 'string' ? msg.payload.order_id : null;
				if (orderId && get(myOrderIds).includes(orderId)) {
					await syncGuestOrderById(orderId);
					if (page.url.pathname === '/history' || page.url.pathname === '/') {
						invalidate('app:history');
					}
				}
			}
		});

		const unsubReconnect = wsClient.onReconnect(() => {
			if (get(myOrderIds).length > 0) {
				syncActiveGuestOrders();
			}
			invalidate('app:config');
		});

		const onVisible = () => {
			if (document.visibilityState === 'visible' && get(myOrderIds).length > 0) {
				syncActiveGuestOrders();
			}
		};
		document.addEventListener('visibilitychange', onVisible);

		return () => {
			unsubMsg();
			unsubReconnect();
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
</script>

<svelte:head>
	{#await data.config then cfg}
		<title>{cfg.store_name}</title>
	{/await}
</svelte:head>

<div class="min-h-dvh bg-[#fbe3e3] text-foreground">
	{@render children()}
</div>

<ToastViewport />

{#if !page.url.pathname.startsWith('/owner') && !page.url.pathname.startsWith('/superadmin')}
	<FirstVisitNotice />
{/if}
