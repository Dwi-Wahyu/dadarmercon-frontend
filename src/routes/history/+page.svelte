<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { ArrowLeft, ChevronRight, History, Loader2, RotateCcw, Search, Trash2, UserRound } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { dateTimeOf, queueLabel, rupiah, tableLabel, waHref } from '$lib/format';
	import {
		clearGuestSession,
		draftOrder,
		historyGuestOrders,
		reorderFromOrder,
		upsertGuestOrder
	} from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { MenuResponse, Order } from '$lib/types';

	let { data } = $props();

	let trackCode = $state('');
	let trackError = $state('');
	let tracking = $state(false);
	let confirmReset = $state(false);

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (
				msg.event === 'order.status_changed' ||
				msg.event === 'payment.claimed' ||
				msg.event === 'payment.verified' ||
				msg.event === 'payment.rejected' ||
				msg.event === 'order.cancelled' ||
				msg.event === 'dispute.updated'
			) {
				invalidate('app:history');
			}
		});
		const unsubReconnect = wsClient.onReconnect(() => invalidate('app:history'));
		return () => {
			unsub();
			unsubReconnect();
		};
	});

	async function handleLookup(e: Event) {
		e.preventDefault();
		trackError = '';
		const q = trackCode.trim().replace(/^#/, '').toUpperCase();
		if (!q) {
			trackError = 'Masukkan kode order terlebih dahulu.';
			return;
		}
		tracking = true;
		try {
			const ord = await apiFetch<Order>(`/api/orders/lookup?ref=${encodeURIComponent(q)}`);
			upsertGuestOrder(ord);
			const nextPath =
				ord.payment_status === 'unpaid' || ord.payment_status === 'rejected'
					? `/pay/${ord.id}`
					: `/order/${ord.id}`;
			await goto(nextPath);
		} catch (err) {
			trackError =
				err instanceof ApiError
					? err.message
					: 'Kode order tidak ditemukan. Periksa kembali kode di struk atau bukti bayarmu.';
		} finally {
			tracking = false;
		}
	}

	async function handleReorder(order: Order, menuPromise: Promise<MenuResponse>) {
		try {
			const m = await menuPromise;
			reorderFromOrder(order, m.items, m.addons);
		} finally {
			await goto('/cart');
		}
	}

	async function handleResetGuest() {
		clearGuestSession();
		confirmReset = false;
		await invalidate('app:history');
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke beranda"
		>
			<ArrowLeft class="size-5" />
		</a>
		<h1 class="flex-1 font-display text-xl font-semibold">Riwayat Pesanan</h1>
	</header>

	<main class="flex flex-1 flex-col gap-4 px-4 py-5">
		<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs">
			<p class="flex items-center gap-2 text-muted-foreground">
				<UserRound class="size-4 shrink-0 text-primary" />
				<span>
					Mode tamu · Tersimpan di perangkat ini
					{#if $draftOrder.customerName}
						· <strong class="text-foreground">{$draftOrder.customerName}</strong>
					{/if}
					{#if $draftOrder.tableId}
						({tableLabel($draftOrder.tableId)})
					{/if}
				</span>
			</p>
			{#if $historyGuestOrders.length > 0 || $draftOrder.customerName}
				{#if confirmReset}
					<div class="flex items-center gap-1.5">
						<button
							type="button"
							onclick={handleResetGuest}
							class="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-on-primary"
						>
							Ya, Hapus
						</button>
						<button
							type="button"
							onclick={() => (confirmReset = false)}
							class="rounded-lg border border-border px-2.5 py-1 text-[11px] font-bold"
						>
							Batal
						</button>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => (confirmReset = true)}
						class="inline-flex items-center gap-1 font-bold text-muted-foreground hover:text-primary-strong"
					>
						<Trash2 class="size-3.5" />
						Reset Perangkat
					</button>
				{/if}
			{/if}
		</div>

		<!-- Track by Code Form -->
		<form
			onsubmit={handleLookup}
			class="rounded-2xl border border-border bg-card p-4 shadow-sm"
		>
			<label for="track-code" class="text-sm font-bold">
				Pesananmu tidak muncul? Lacak dengan Kode Order
			</label>
			<div class="mt-2 flex gap-2">
				<input
					id="track-code"
					bind:value={trackCode}
					oninput={() => (trackError = '')}
					placeholder="Contoh: DM-4928"
					autocapitalize="characters"
					class="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-border bg-background px-3 text-sm uppercase focus:border-primary focus:outline-none"
				/>
				<button
					type="submit"
					disabled={tracking}
					class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-foreground px-4 text-sm font-bold text-white hover:bg-foreground/90 disabled:opacity-60"
				>
					{#if tracking}
						<Loader2 class="size-4 animate-spin" />
					{:else}
						<Search class="size-4" />
					{/if}
					<span>Lacak</span>
				</button>
			</div>
			{#if trackError}
				<p class="mt-2 text-xs font-bold text-primary-strong" role="alert">
					{trackError}
				</p>
			{/if}
			{#await data.config then cfg}
				{#if cfg.wa_number}
					<a
						href={waHref(cfg.wa_number, `Halo ${cfg.store_name}, saya lupa kode order saya. Saya melampirkan bukti bayar QRIS.`)}
						target="_blank"
						rel="noreferrer"
						class="mt-2 inline-block text-xs text-muted-foreground"
					>
						Lupa kode order? <span class="font-bold text-primary underline">Hubungi kasir via WhatsApp</span> dengan melampirkan bukti bayar QRIS.
					</a>
				{/if}
			{/await}
		</form>

		{#await data.orders}
			{#if $historyGuestOrders.length > 0}
				<div class="flex flex-col gap-3">
					{#each $historyGuestOrders as ord}
						<div class="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
							<a
								href={ord.payment_status === 'unpaid' || ord.payment_status === 'rejected'
									? `/pay/${ord.id}`
									: `/order/${ord.id}`}
								class="flex items-start justify-between gap-3 p-4 transition hover:bg-background/50"
							>
								<div class="min-w-0 flex-1">
									<div class="flex items-center justify-between gap-2">
										<div class="flex items-center gap-2">
											<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-primary/10 px-2.5 py-0.5 font-display text-sm font-bold text-primary">
												#{queueLabel(ord.queue_number)}
											</span>
											<span class="font-mono text-xs font-bold text-muted-foreground">{ord.ref}</span>
										</div>
										<StatusPill status={ord.status} />
									</div>
									<p class="mt-2 truncate text-sm font-semibold text-foreground">
										{ord.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}
									</p>
									<div class="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
										<span>{dateTimeOf(ord.created_at)}</span>
										<span class="font-display text-base font-bold text-primary-strong tabular-nums">
											{rupiah(ord.total_cents)}
										</span>
									</div>
								</div>
								<ChevronRight class="mt-3 size-5 shrink-0 text-muted-foreground" />
							</a>
						</div>
					{/each}
				</div>
			{:else}
				<Skeleton variant="card" count={3} />
			{/if}
		{:then orders}
			{@const list = $historyGuestOrders.length > 0 ? $historyGuestOrders : orders}
			{#if list.length === 0}
				<div class="flex flex-col items-center rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
					<span class="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
						<History class="size-7" />
					</span>
					<h2 class="mt-3 font-display text-lg font-bold">Belum ada riwayat pesanan di perangkat ini</h2>
					<p class="mt-1 text-sm text-muted-foreground">
						Pesanan yang kamu buat akan muncul di sini.
					</p>
					<a
						href="/menu"
						class="mt-5 inline-flex min-h-11 items-center justify-center rounded-2xl bg-primary px-5 font-display text-sm font-semibold text-on-primary"
					>
						Pesan Sekarang
					</a>
				</div>
			{:else}
				<div class="flex flex-col gap-3">
					{#each list as ord}
						<div class="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
							<a
								href={ord.payment_status === 'unpaid' || ord.payment_status === 'rejected'
									? `/pay/${ord.id}`
									: `/order/${ord.id}`}
								class="flex items-start justify-between gap-3 p-4 transition hover:bg-background/50"
							>
								<div class="min-w-0 flex-1">
									<div class="flex items-center justify-between gap-2">
										<div class="flex items-center gap-2">
											<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-primary/10 px-2.5 py-0.5 font-display text-sm font-bold text-primary">
												#{queueLabel(ord.queue_number)}
											</span>
											<span class="font-mono text-xs font-bold text-muted-foreground">{ord.ref}</span>
										</div>
										<StatusPill status={ord.status} />
									</div>

									<p class="mt-2 truncate text-sm font-semibold text-foreground">
										{ord.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}
									</p>

									<div class="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
										<span>{dateTimeOf(ord.created_at)}</span>
										<span class="font-display text-base font-bold text-primary-strong tabular-nums">
											{rupiah(ord.total_cents)}
										</span>
									</div>
								</div>
								<ChevronRight class="mt-3 size-5 shrink-0 text-muted-foreground" />
							</a>
							<div class="border-t border-border/70 px-4 py-2">
								<button
									type="button"
									onclick={() => handleReorder(ord, data.menu)}
									class="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
								>
									<RotateCcw class="size-3.5" />
									Pesan Lagi
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat riwayat: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</main>
</div>
