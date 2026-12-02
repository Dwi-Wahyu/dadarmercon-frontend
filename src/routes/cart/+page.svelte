<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import { goto, invalidateAll } from '$app/navigation';
	import { AlertCircle, ArrowLeft, Loader2, ShoppingBag, Smartphone, Trash2 } from 'lucide-svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import TablePicker from '$lib/components/TablePicker.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { rupiah } from '$lib/format';
	import { syncGuestOrderById } from '$lib/guest';
	import { enterLandscape } from '$lib/landscape';
	import { computeStockHelper, validateLinesStock } from '$lib/stock';
	import {
		cartLines,
		cartTotalCents,
		clearCart,
		clearDraftNote,
		draftOrder,
		pushMyOrderId,
		setCartQty
	} from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { Fulfillment, MenuResponse } from '$lib/types';

	let { data } = $props();

	let submitting = $state(false);
	let errorMsg = $state('');
	let pickerOpen = $state(false);
	let rotateAlert = $state(false);

	function openPicker() {
		if (rotateAlert) return;
		enterLandscape();
		rotateAlert = true;
		window.setTimeout(() => {
			rotateAlert = false;
			pickerOpen = true;
		}, 1600);
	}

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated' || msg.event === 'store.config_updated') {
				invalidateAll();
			}
		});
		return () => unsub();
	});

	const FULFILLMENT_OPTIONS: { id: Fulfillment; label: string; desc: string }[] = [
		{ id: 'delivery', label: 'Antar ke Meja', desc: 'Diantar ke meja pilihanmu' },
		{ id: 'pickup', label: 'Ambil Sendiri', desc: 'Ambil di konter kasir' },
		{ id: 'takeaway', label: 'Bungkus', desc: 'Dibungkus untuk dibawa pulang' }
	];

	const NOTE_CHIPS = [
		'Sambal dipisah',
		'Tidak terlalu pedas',
		'Tanpa bawang goreng',
		'Es sedikit'
	];

	function addChip(chip: string) {
		draftOrder.update((d) => {
			if (d.note.includes(chip)) return d;
			return { ...d, note: d.note.trim() ? `${d.note.trim()}, ${chip}` : chip };
		});
	}

	async function submitOrder(e: Event, menuData?: MenuResponse) {
		e.preventDefault();
		errorMsg = '';

		if ($cartLines.length === 0) {
			errorMsg = 'Keranjang masih kosong.';
			return;
		}
		if (menuData) {
			const check = validateLinesStock($cartLines, menuData.items, menuData.addons);
			if (!check.valid) {
				errorMsg = 'Stok beberapa item di keranjang tidak mencukupi. Kurangi jumlah terlebih dahulu.';
				return;
			}
		}
		if (!$draftOrder.customerName.trim()) {
			errorMsg = 'Nama pemesan wajib diisi agar pesanan tidak tertukar.';
			return;
		}
		if ($draftOrder.fulfillment === 'delivery' && !$draftOrder.tableId.trim()) {
			errorMsg = 'Pilih nomor meja terlebih dahulu atau ganti ke metode Ambil Sendiri.';
			return;
		}

		submitting = true;
		try {
			const res = await apiFetch<{ id: string }>('/api/orders', {
				method: 'POST',
				body: JSON.stringify({
					customer_name: $draftOrder.customerName.trim(),
					table_id: $draftOrder.fulfillment === 'delivery' ? $draftOrder.tableId.trim() : '',
					fulfillment: $draftOrder.fulfillment,
					note: $draftOrder.note.trim(),
					lines: $cartLines.map((l) => ({
						menu_item_id: l.menuItem.id,
						addon_ids: l.addons.map((a) => a.id),
						qty: l.qty
					}))
				})
			});
			pushMyOrderId(res.id);
			syncGuestOrderById(res.id);
			clearCart();
			clearDraftNote();
			await goto(`/pay/${res.id}`);
		} catch (err) {
			if (err instanceof ApiError) {
				errorMsg = err.message;
			} else {
				errorMsg = 'Gagal membuat pesanan. Silakan coba lagi.';
			}
		} finally {
			submitting = false;
		}
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/menu"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke menu"
		>
			<ArrowLeft class="size-5" />
		</a>
		<h1 class="flex-1 font-display text-xl font-semibold">Keranjang & Checkout</h1>
	</header>

	<main class="flex-1 px-4 py-5 pb-12">
		{#if $cartLines.length === 0}
			<div class="flex flex-col items-center rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
				<span class="grid size-16 place-items-center rounded-2xl bg-primary/10 text-primary">
					<ShoppingBag class="size-8" />
				</span>
				<h2 class="mt-4 font-display text-xl font-bold">Belum ada menu dipilih</h2>
				<p class="mt-1 text-sm text-muted-foreground">
					Yuk, pilih makanan favoritmu dulu!
				</p>
				<a
					href="/menu"
					class="mt-5 inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary px-6 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong"
				>
					Lihat Menu
				</a>
			</div>
		{:else}
			{#await data.menu}
				<Skeleton variant="detail" />
			{:then menuData}
				{@const stock = computeStockHelper($cartLines, menuData.items, menuData.addons)}
				{@const stockCheck = validateLinesStock($cartLines, menuData.items, menuData.addons)}
				<form onsubmit={(e) => submitOrder(e, menuData)} class="flex flex-col gap-5">
					<!-- Cart Items -->
					<section class="flex flex-col gap-2.5 rounded-3xl border border-border bg-card p-4 shadow-sm">
						<div class="flex items-center justify-between">
							<h2 class="font-display text-lg font-bold">Ringkasan Pesanan</h2>
							<a href="/menu" class="text-xs font-bold text-primary hover:underline">+ Tambah Menu</a>
						</div>

						<div class="divide-y divide-border/70">
							{#each $cartLines as line}
								{@const unitPrice =
									line.menuItem.price_cents +
									line.addons.reduce((s, a) => s + a.price_cents, 0)}
								{@const room = stock.room(
									line.menuItem.id,
									line.addons.map((a) => a.id)
								)}
								<div class="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
									<div class="min-w-0 flex-1">
										<p class="font-bold leading-snug">{line.menuItem.name}</p>
										{#if line.addons.length > 0}
											<p class="text-xs text-muted-foreground">
												+{line.addons.map((a) => a.name).join(', ')}
											</p>
										{/if}
										<p class="mt-1 text-sm font-bold text-primary tabular-nums">
											{rupiah(unitPrice * line.qty)}
										</p>
									</div>
									<div class="flex items-center gap-2">
										<QtyStepper
											qty={line.qty}
											name={line.menuItem.name}
											size="sm"
											disablePlus={room <= 0}
											onChange={(next) => setCartQty(line.key, Math.max(1, next))}
										/>
										<button
											type="button"
											onclick={() => setCartQty(line.key, 0)}
											class="grid size-9 place-items-center rounded-xl text-muted-foreground hover:bg-primary/10 hover:text-primary"
											aria-label="Hapus {line.menuItem.name}"
										>
											<Trash2 class="size-4" />
										</button>
									</div>
								</div>
							{/each}
						</div>

						<div class="flex items-center justify-between border-t border-border pt-3">
							<span class="font-bold text-muted-foreground">Total Pembayaran</span>
							<span class="font-display text-xl font-bold text-primary-strong tabular-nums">
								{rupiah($cartTotalCents)}
							</span>
						</div>
					</section>

					<!-- Customer Details -->
					<section class="flex flex-col gap-4 rounded-3xl border border-border bg-card p-4 shadow-sm">
						<h2 class="font-display text-lg font-bold">Detail Pemesan</h2>

						<div class="flex flex-col gap-1.5">
							<label for="customer-name" class="text-sm font-bold">Nama Pemesan</label>
							<input
								id="customer-name"
								type="text"
								required
								bind:value={$draftOrder.customerName}
								placeholder="Masukkan nama panggilanmu"
								class="min-h-12 w-full rounded-xl border-2 border-border bg-background px-4 text-base focus:border-primary focus:outline-none"
							/>
						</div>

						<div class="flex flex-col gap-2">
							<span class="text-sm font-bold">Metode Pengambilan</span>
							<div class="grid grid-cols-3 gap-2">
								{#each FULFILLMENT_OPTIONS as opt}
									{@const active = $draftOrder.fulfillment === opt.id}
									<button
										type="button"
										onclick={() =>
											draftOrder.update((d) => ({ ...d, fulfillment: opt.id }))}
										class="flex flex-col items-start rounded-2xl border-2 p-3 text-left transition-colors {active
											? 'border-primary bg-primary/5'
											: 'border-border bg-background hover:border-primary/40'}"
									>
										<span class="text-sm font-extrabold">{opt.label}</span>
										<span class="mt-0.5 text-[11px] leading-tight text-muted-foreground">
											{opt.desc}
										</span>
									</button>
								{/each}
							</div>
						</div>

						{#if $draftOrder.fulfillment === 'delivery'}
							<div class="flex flex-col gap-1.5">
								<span class="text-sm font-bold">Nomor Meja</span>
								{#await data.floorPlan}
									<Skeleton variant="card" count={1} />
								{:then floors}
									<TablePicker
										{floors}
										value={$draftOrder.tableId}
										bind:open={pickerOpen}
										onOpenClick={openPicker}
										onChange={(tid) =>
											draftOrder.update((d) => ({ ...d, tableId: tid }))}
									/>
								{:catch}
									<input
										type="text"
										bind:value={$draftOrder.tableId}
										placeholder="Contoh: 1-5"
										class="min-h-12 w-full rounded-xl border-2 border-border bg-background px-4 text-base"
									/>
								{/await}
							</div>
						{/if}

						{#if rotateAlert}
							<div
								transition:fade={{ duration: 200 }}
								class="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-[2px]"
								role="alert"
							>
								<p
									transition:scale={{ start: 0.9, duration: 220 }}
									class="flex max-w-xs flex-col items-center gap-3 rounded-2xl bg-foreground px-6 py-5 text-center text-base font-semibold text-white shadow-xl"
								>
									<Smartphone class="size-8 shrink-0 -rotate-90" aria-hidden="true" />
									Layar HP akan miring ke mode landscape
								</p>
							</div>
						{/if}

						<div class="flex flex-col gap-2">
							<label for="order-note" class="text-sm font-bold">
								Catatan <span class="font-medium text-muted-foreground">(opsional)</span>
							</label>
							<div class="flex flex-wrap gap-1.5">
								{#each NOTE_CHIPS as chip}
									<button
										type="button"
										onclick={() => addChip(chip)}
										class="rounded-full border border-border bg-background px-3 py-1 text-xs font-bold hover:border-primary/50"
									>
										+ {chip}
									</button>
								{/each}
							</div>
							<textarea
								id="order-note"
								rows="2"
								bind:value={$draftOrder.note}
								placeholder="Tulis catatan untuk dapur..."
								class="w-full rounded-xl border-2 border-border bg-background px-4 py-2.5 text-sm focus:border-primary focus:outline-none"
							></textarea>
						</div>
					</section>

					{#if !stockCheck.valid}
						<div
							role="alert"
							class="flex items-start gap-2.5 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-bold text-primary-strong"
						>
							<AlertCircle class="mt-0.5 size-5 shrink-0" />
							<ul class="space-y-1">
								{#each stockCheck.shortages as s}
									<li>
										{#if s.available > 0}
											{s.kind === 'menu'
												? `Stok ${s.name} tinggal ${s.available} porsi termasuk tambahan nasi/telur. Kurangi jumlah untuk melanjutkan.`
												: `Stok ${s.name} tinggal ${s.available} porsi. Kurangi jumlah untuk melanjutkan.`}
										{:else}
											Stok {s.name} habis. Hapus dari pesanan untuk melanjutkan.
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if errorMsg}
						<div
							role="alert"
							class="rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-bold text-primary-strong"
						>
							{errorMsg}
						</div>
					{/if}

					<p class="text-center text-xs text-muted-foreground">
						Pesanan yang sudah dimasak tidak dapat dibatalkan, namun bisa dibungkus atau dialihkan.
					</p>

					<button
						type="submit"
						disabled={submitting || !stockCheck.valid}
						class="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-all hover:bg-primary-strong active:translate-y-[2px] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
					>
						{#if submitting}
							<Loader2 class="size-5 animate-spin" />
							<span>Membuat Pesanan...</span>
						{:else}
							<span>Lanjut ke Pembayaran · {rupiah($cartTotalCents)}</span>
						{/if}
					</button>
				</form>
			{:catch}
				<form onsubmit={(e) => submitOrder(e)} class="flex flex-col gap-5">
					<p class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
						Gagal memuat data stok terkini.
					</p>
				</form>
			{/await}
		{/if}
	</main>
</div>
