<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { ArrowLeft, ChevronRight, Loader2, ReceiptText, RotateCcw, Search, Trash2, UserRound } from 'lucide-svelte';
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
	import type { MenuResponse, Order, PaymentStatus } from '$lib/types';

	let { data } = $props();

	const PAYMENT_META: Record<PaymentStatus, { label: string; tone: string }> = {
		unpaid: { label: 'Belum bayar', tone: 'bg-muted text-muted-foreground' },
		claimed: { label: 'Cek bukti', tone: 'bg-waiting-soft text-waiting' },
		paid: { label: 'Lunas', tone: 'bg-done-soft text-done' },
		rejected: { label: 'Bukti ditolak', tone: 'bg-primary/10 text-primary-strong' }
	};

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

	function isAwaitingProof(ord: Order): boolean {
		return (
			ord.status === 'waiting' &&
			(ord.payment_status === 'unpaid' || ord.payment_status === 'rejected')
		);
	}

	function lineSummary(ord: Order): string {
		return ord.lines
			.map((l) => `${l.qty}× ${l.name}${l.addons.length ? ` (+ ${l.addons.map((a) => a.name).join(', ')})` : ''}`)
			.join(', ');
	}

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
			const nextPath = isAwaitingProof(ord) ? `/pay/${ord.id}` : `/order/${ord.id}`;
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
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur">
		<a
			href="/"
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">Riwayat Pesanan</h1>
	</header>

	<main class="flex-1 px-4 pt-4 pb-10">
		<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
			<p class="flex items-center gap-2">
				<UserRound class="size-4 shrink-0" aria-hidden="true" />
				<span>
					Mode tamu · Riwayat tersimpan di perangkat ini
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
							class="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground"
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
						<Trash2 class="size-3.5" aria-hidden="true" />
						Reset Perangkat
					</button>
				{/if}
			{/if}
		</div>

		<!-- Track by Code Form -->
		<form
			onsubmit={handleLookup}
			class="mt-4 rounded-2xl bg-card p-4 shadow-[0_2px_0_0_var(--color-border)]"
		>
			<label for="track-code" class="text-sm font-bold">
				Pesananmu tidak muncul?
			</label>
			<div class="mt-2 flex gap-2">
				<input
					id="track-code"
					bind:value={trackCode}
					oninput={() => (trackError = '')}
					placeholder="Masukkan kode order (contoh: DM-051226-4928)"
					autocapitalize="characters"
					aria-invalid={Boolean(trackError)}
					class="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-border bg-background px-3 text-sm uppercase outline-none focus:border-primary aria-[invalid=true]:border-[#DC2626]"
				/>
				<button
					type="submit"
					disabled={tracking}
					class="inline-flex min-h-11 items-center gap-2 rounded-xl bg-foreground px-4 text-sm font-bold text-white disabled:opacity-60"
				>
					{#if tracking}
						<Loader2 class="size-4 animate-spin" aria-hidden="true" />
					{:else}
						<Search class="size-4" aria-hidden="true" />
					{/if}
					<span>Lacak</span>
				</button>
			</div>
			{#if trackError}
				<p class="mt-2 text-xs font-semibold text-primary" role="alert">
					{trackError}
				</p>
			{/if}
			{#await data.config then cfg}
				{#if cfg.wa_number}
					<a
						href={waHref(cfg.wa_number, `Halo ${cfg.store_name}, saya lupa kode order saya. Saya melampirkan bukti bayar QRIS.`)}
						target="_blank"
						rel="noopener noreferrer"
						class="mt-1 block py-3 text-xs text-balance text-muted-foreground"
					>
						Lupa kode order?
						<span class="font-bold text-primary underline">Hubungi kasir via WhatsApp</span>
						dengan melampirkan bukti bayar QRIS.
					</a>
				{/if}
			{/await}
		</form>

		{#await data.orders}
			{#if $historyGuestOrders.length > 0}
				<ul class="mt-4 grid gap-3">
					{#each $historyGuestOrders as ord (ord.id)}
						{@const awaiting = isAwaitingProof(ord)}
						<li class="overflow-hidden rounded-2xl bg-card shadow-[0_2px_0_0_var(--color-border)]">
							<a
								href={awaiting ? `/pay/${ord.id}` : `/order/${ord.id}`}
								class="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-background/60"
								aria-label="Lihat pesanan nomor {queueLabel(ord.queue_number)}"
							>
								<span class="grid size-12 shrink-0 place-items-center rounded-xl bg-foreground font-display text-sm font-bold text-white tabular-nums">
									#{queueLabel(ord.queue_number)}
								</span>
								<span class="min-w-0 flex-1">
									<span class="flex flex-wrap items-center justify-between gap-2">
										<span class="text-sm text-muted-foreground">{dateTimeOf(ord.created_at)}</span>
										{#if awaiting}
											<span class="rounded-full px-3 py-1 text-xs font-bold {PAYMENT_META[ord.payment_status].tone}">
												{PAYMENT_META[ord.payment_status].label}
											</span>
										{:else}
											<StatusPill status={ord.status} />
										{/if}
									</span>
									<span class="mt-1 block truncate font-semibold">{lineSummary(ord)}</span>
									<span class="mt-0.5 block font-display text-lg font-bold tabular-nums">
										{rupiah(ord.total_cents)}
									</span>
								</span>
								<ChevronRight class="mt-3 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<div class="mt-4">
					<Skeleton variant="card" count={3} />
				</div>
			{/if}
		{:then orders}
			{@const list = $historyGuestOrders.length > 0 ? $historyGuestOrders : orders}
			{#if list.length === 0}
				<div class="pt-12 text-center">
					<span class="mx-auto grid size-20 place-items-center rounded-3xl bg-primary/10 text-primary">
						<ReceiptText class="size-9" aria-hidden="true" />
					</span>
					<p class="mt-4 font-display text-2xl font-semibold">
						Belum ada riwayat pesanan di perangkat ini.
					</p>
					<p class="mt-1 text-muted-foreground">Pesanan yang kamu buat akan muncul di sini.</p>
					<a
						href="/menu"
						class="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
					>
						Pesan Sekarang
					</a>
				</div>
			{:else}
				<ul class="mt-4 grid gap-3">
					{#each list as ord (ord.id)}
						{@const awaiting = isAwaitingProof(ord)}
						<li class="overflow-hidden rounded-2xl bg-card shadow-[0_2px_0_0_var(--color-border)]">
							<a
								href={awaiting ? `/pay/${ord.id}` : `/order/${ord.id}`}
								class="flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-background/60"
								aria-label="Lihat pesanan nomor {queueLabel(ord.queue_number)}"
							>
								<span class="grid size-12 shrink-0 place-items-center rounded-xl bg-foreground font-display text-sm font-bold text-white tabular-nums">
									#{queueLabel(ord.queue_number)}
								</span>
								<span class="min-w-0 flex-1">
									<span class="flex flex-wrap items-center justify-between gap-2">
										<span class="text-sm text-muted-foreground">{dateTimeOf(ord.created_at)}</span>
										{#if awaiting}
											<span class="rounded-full px-3 py-1 text-xs font-bold {PAYMENT_META[ord.payment_status].tone}">
												{PAYMENT_META[ord.payment_status].label}
											</span>
										{:else}
											<StatusPill status={ord.status} />
										{/if}
									</span>
									<span class="mt-1 block truncate font-semibold">{lineSummary(ord)}</span>
									<span class="mt-0.5 block font-display text-lg font-bold tabular-nums">
										{rupiah(ord.total_cents)}
									</span>
								</span>
								<ChevronRight class="mt-3 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
							</a>
							<div class="border-t border-border/70 px-2 py-1">
								<button
									type="button"
									onclick={() => handleReorder(ord, data.menu)}
									class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/10"
								>
									<RotateCcw class="size-4" aria-hidden="true" />
									Pesan lagi
								</button>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{:catch err}
			<div class="mt-4 rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat riwayat: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</main>
</div>