<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { goto, invalidate } from '$app/navigation';
	import {
		ArrowRight,
		Banknote,
		Check,
		CheckCircle2,
		ChevronUp,
		CircleAlert,
		ClipboardList,
		Info,
		Loader2,
		Minimize2,
		Minus,
		PanelRightClose,
		Plus,
		Printer,
		QrCode,
		RotateCcw,
		Search,
		ShoppingCart,
		StickyNote,
		Trash2,
		UtensilsCrossed,
		X
	} from 'lucide-svelte';
	import DrawerHandle from '$lib/components/DrawerHandle.svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { sheetSlide, swipeHorizontal, swipeSheet } from '$lib/drawer';
	import { dateTimeOf, orderCommissionDetail, queueLabel, rupiah, tableLabel } from '$lib/format';
	import { computeStockHelper, lowStockLabel, validateLinesStock } from '$lib/stock';
	import { ownerFocusMode } from '$lib/stores';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type { Addon, AdminMenuItem, Order, PayMethod } from '$lib/types';

	let { data } = $props();

	const menuRes = createAsyncResource(() => data.menu);

	interface PosLine {
		key: string;
		menuItem: AdminMenuItem;
		addons: Addon[];
		qty: number;
	}

	const NOTE_CHIPS = ['Tidak pedas', 'Ekstra pedas', 'Sambal dipisah', 'Tanpa bawang'];
	const SPLIT_MIN = 860;
	const PANEL_W = 380;

	let selectedCat = $state('all');
	let search = $state('');
	let lines = $state<PosLine[]>([]);
	let customerName = $state('');
	let nameError = $state(false);
	let note = $state('');
	let noteOpen = $state(false);

	let mainWidth = $state(1024);
	let posSlideEl: HTMLElement | undefined = $state();
	let swipeBackPx = $state(0);
	let isMobile = $state(false);
	let dockOpen = $state(true);
	let sheetOpen = $state(false);

	// Addon picker modal
	let pickerItem = $state<AdminMenuItem | null>(null);
	let pickerAddonIds = $state<string[]>([]);
	let pickerQty = $state(1);

	// Payment modal
	let paymentOpen = $state(false);
	let payMethod = $state<PayMethod>('cash');
	let cashDigits = $state('');
	let submitting = $state(false);
	let errorMsg = $state('');

	// Thermal receipt
	let receiptOrder = $state<Order | null>(null);
	let receiptPrinted = $state(false);

	onMount(() => {
		const mq = window.matchMedia('(min-width: 768px)');
		const syncMedia = () => (isMobile = !mq.matches);
		syncMedia();
		mq.addEventListener('change', syncMedia);

		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated') {
				invalidate('app:pos-menu');
			}
		});
		return () => {
			mq.removeEventListener('change', syncMedia);
			unsub();
		};
	});

	const split = $derived(!isMobile && mainWidth >= SPLIT_MIN);
	const docked = $derived(split && dockOpen);
	const catalogW = $derived(docked ? mainWidth - PANEL_W : mainWidth);
	const menuCols = $derived(
		isMobile ? 2 : docked ? 3 : catalogW >= 1100 ? 5 : catalogW >= 800 ? 4 : 3
	);

	const totalCents = $derived(
		lines.reduce((s, l) => {
			const u = l.menuItem.price_cents + l.addons.reduce((a, x) => a + x.price_cents, 0);
			return s + u * l.qty;
		}, 0)
	);
	const totalCount = $derived(lines.reduce((s, l) => s + l.qty, 0));

	const cashNum = $derived(cashDigits ? Number(cashDigits) : 0);
	const cashChange = $derived(cashNum - totalCents);

	const quickCashOptions = $derived([
		{ id: 'exact', label: 'Uang Pas', amount: totalCents },
		{ id: '20k', label: '20rb', amount: 20_000 },
		{ id: '50k', label: '50rb', amount: 50_000 },
		{ id: '100k', label: '100rb', amount: 100_000 }
	]);

	function itemQty(menuId: string): number {
		return lines.filter((l) => l.menuItem.id === menuId).reduce((s, l) => s + l.qty, 0);
	}

	function addLine(menuItem: AdminMenuItem, addons: Addon[], qty = 1) {
		const key = [menuItem.id, ...addons.map((a) => a.id).sort()].join('+');
		const idx = lines.findIndex((l) => l.key === key);
		if (idx >= 0) {
			lines[idx].qty += qty;
			lines = [...lines];
		} else {
			lines = [...lines, { key, menuItem, addons, qty }];
		}
	}

	function setLineQty(key: string, qty: number) {
		if (qty <= 0) {
			lines = lines.filter((l) => l.key !== key);
		} else {
			lines = lines.map((l) => (l.key === key ? { ...l, qty } : l));
		}
	}

	function resetOrderForm() {
		lines = [];
		customerName = '';
		nameError = false;
		note = '';
		noteOpen = false;
		cashDigits = '';
		errorMsg = '';
		paymentOpen = false;
		sheetOpen = false;
		payMethod = 'cash';
	}

	function openSummary() {
		if (split) dockOpen = true;
		else sheetOpen = true;
	}

	function closeSummary() {
		paymentOpen = false;
		sheetOpen = false;
		if (split) dockOpen = false;
	}

	function handleOpenPayment() {
		if (lines.length === 0) {
			errorMsg = 'Pilih minimal satu menu terlebih dahulu.';
			return;
		}
		errorMsg = '';
		paymentOpen = true;
	}

	function appendNoteChip(chip: string) {
		note = note ? `${note.replace(/[,\s]+$/, '')}, ${chip}` : chip;
	}

	async function handleProcessCheckout(menus: AdminMenuItem[], addons: Addon[]) {
		errorMsg = '';
		if (lines.length === 0) return;
		if (payMethod === 'cash' && (!cashDigits || cashNum < totalCents)) return;

		const check = validateLinesStock(lines, menus, addons);
		if (!check.valid) return;

		const resolvedName = customerName.trim() || 'Pelanggan Kasir';
		submitting = true;
		try {
			const ord = await apiFetch<Order>('/api/pos/orders', {
				method: 'POST',
				auth: true,
				body: JSON.stringify({
					customer_name: resolvedName,
					table_id: '',
					fulfillment: 'pickup',
					note: note.trim(),
					pay_method: payMethod,
					cash_received_cents: payMethod === 'cash' ? cashNum : totalCents,
					lines: lines.map((l) => ({
						menu_item_id: l.menuItem.id,
						addon_ids: l.addons.map((a) => a.id),
						qty: l.qty
					}))
				})
			});
			resetOrderForm();
			receiptPrinted = false;
			receiptOrder = ord;
			toast.success(`Pesanan #${queueLabel(ord.queue_number)} (${ord.customer_name}) masuk ke dapur.`);
			await Promise.all([invalidate('app:pos-menu'), invalidate('app:owner-badges')]);
		} catch (err) {
			const msg = err instanceof ApiError ? err.message : 'Gagal membuat pesanan POS.';
			errorMsg = msg;
			toast.error(msg);
		} finally {
			submitting = false;
		}
	}
</script>

{#snippet orderSummary(
	stock: ReturnType<typeof computeStockHelper>,
	stockCheck: ReturnType<typeof validateLinesStock>,
	menuItems: AdminMenuItem[],
	addons: Addon[]
)}
	<div class="relative flex h-full min-h-0 flex-1 flex-col divide-y divide-border overflow-hidden">
		<!-- 0. Header -->
		<div class="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
			<div class="flex min-w-0 items-center gap-2">
				<h2 id="ticket-title" class="truncate font-display text-lg font-bold">
					Ringkasan Order
				</h2>
				{#if totalCount > 0}
					<span
						class="rounded-full bg-primary/10 px-3 py-0.5 font-display text-xs font-bold text-primary tabular-nums"
					>
						{totalCount}
					</span>
				{/if}
			</div>
			<div class="flex items-center gap-1">
				{#if totalCount > 0}
					<button
						type="button"
						onclick={resetOrderForm}
						class="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary-strong"
					>
						<RotateCcw class="size-4" aria-hidden="true" />
						Reset
					</button>
				{/if}
				<button
					type="button"
					onclick={closeSummary}
					class="grid size-11 place-items-center rounded-lg text-foreground transition-colors hover:bg-primary/10"
					aria-label="Tutup Ringkasan Order"
					title="Tutup panel"
				>
					{#if docked}
						<PanelRightClose class="size-5" aria-hidden="true" />
					{:else}
						<X class="size-5" aria-hidden="true" />
					{/if}
				</button>
			</div>
		</div>

		<!-- Nama pemesan -->
		<div class="shrink-0 px-4 py-3">
			<input
				id="pos-nama"
				aria-label="Nama pemesan (opsional)"
				value={customerName}
				oninput={(e) => {
					const raw = e.currentTarget.value;
					const clean = raw.replace(/[^a-zA-Z\s]/g, '');
					nameError = clean !== raw;
					if (clean !== raw) e.currentTarget.value = clean;
					customerName = clean;
				}}
				aria-invalid={nameError}
				aria-describedby={nameError ? 'pos-nama-error' : undefined}
				placeholder="Nama pemesan (opsional)"
				class="h-11 w-full rounded-md border-2 border-border bg-card px-4 text-base text-foreground transition-colors placeholder:text-muted-foreground focus:border-primary focus:outline-none"
			/>
			{#if nameError}
				<p id="pos-nama-error" role="alert" class="mt-1 text-xs text-rose-600">
					Nama hanya boleh berisi huruf dan spasi (tanpa angka, simbol, atau emoji).
				</p>
			{/if}
		</div>

		<!-- Daftar Item -->
		<section
			aria-label="Daftar item pesanan"
			class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
		>
			{#if lines.length === 0}
				<div class="grid h-full min-h-32 place-items-center px-4 text-center">
					<div class="flex flex-col items-center gap-2 text-muted-foreground">
						<ShoppingCart class="size-8" aria-hidden="true" />
						<p class="font-display text-base font-semibold">Belum ada item</p>
					</div>
				</div>
			{:else}
				<ul class="divide-y divide-border">
					{#each lines as l (l.key)}
						{@const unit =
							l.menuItem.price_cents + l.addons.reduce((s, a) => s + a.price_cents, 0)}
						{@const room = stock.room(
							l.menuItem.id,
							l.addons.map((a) => a.id)
						)}
						<li class="px-4 py-3">
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0 flex-1">
									<p class="leading-snug font-bold text-foreground">{l.menuItem.name}</p>
									{#each l.addons as a (a.id)}
										<p class="text-sm leading-snug font-bold text-primary">+ {a.name}</p>
									{/each}
								</div>
								<span class="shrink-0 font-display text-base font-bold text-foreground tabular-nums">
									{rupiah(unit * l.qty)}
								</span>
							</div>
							<div class="mt-2 flex items-center justify-between gap-2">
								<span class="text-sm font-semibold text-muted-foreground tabular-nums">
									{rupiah(unit)}
								</span>
								<div class="flex items-center gap-1">
									<QtyStepper
										qty={l.qty}
										name={l.menuItem.name}
										disablePlus={room <= 0}
										onChange={(next) =>
											setLineQty(l.key, next > l.qty ? Math.min(next, l.qty + room) : next)}
									/>
									<button
										type="button"
										onclick={() => setLineQty(l.key, 0)}
										class="grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary-strong"
										aria-label="Hapus {l.menuItem.name}"
									>
										<Trash2 class="size-5" aria-hidden="true" />
									</button>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<!-- Catatan Pesanan -->
		<div class="shrink-0 px-4 py-2">
			{#if noteOpen || note}
				<div class="flex flex-col gap-2 py-1">
					<div class="flex items-center justify-between">
						<label
							for="pos-note"
							class="text-xs font-extrabold tracking-wide text-muted-foreground uppercase"
						>
							Catatan
						</label>
						{#if !note}
							<button
								type="button"
								onclick={() => (noteOpen = false)}
								class="grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-primary/10"
								aria-label="Sembunyikan catatan"
							>
								<X class="size-4" aria-hidden="true" />
							</button>
						{/if}
					</div>
					<div class="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" data-no-page-swipe>
						{#each NOTE_CHIPS as chip (chip)}
							<button
								type="button"
								onclick={() => appendNoteChip(chip)}
								class="min-h-11 shrink-0 rounded-md border border-border bg-card px-3 text-sm font-bold whitespace-nowrap text-foreground transition-colors hover:border-primary/50"
							>
								+ {chip}
							</button>
						{/each}
					</div>
					<textarea
						id="pos-note"
						bind:value={note}
						rows="2"
						maxlength="200"
						placeholder="Catatan untuk dapur"
						class="w-full rounded-xl border-2 border-border bg-card px-4 py-3 text-base text-foreground transition-colors placeholder:text-muted-foreground focus:border-primary focus:outline-none"
					></textarea>
				</div>
			{:else}
				<button
					type="button"
					onclick={() => (noteOpen = true)}
					class="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-bold text-primary transition-colors hover:text-primary-strong"
				>
					<StickyNote class="size-4" aria-hidden="true" />
					Tambah catatan pesanan
				</button>
			{/if}
		</div>

		<!-- Footer sticky -->
		<div class="shrink-0 bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
			{#if errorMsg}
				<p
					class="mb-2 rounded-lg bg-primary/10 px-3 py-2 text-sm font-bold text-primary-strong"
					role="alert"
				>
					{errorMsg}
				</p>
			{/if}
			<div class="mb-3 flex items-baseline justify-between gap-2">
				<span class="text-sm font-bold text-muted-foreground">Total Tagihan</span>
				<span class="font-display text-2xl font-bold text-foreground tabular-nums">
					{rupiah(totalCents)}
				</span>
			</div>
			<button
				type="button"
				disabled={lines.length === 0}
				onclick={handleOpenPayment}
				class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
			>
				Metode Pembayaran
				<ArrowRight class="size-5" strokeWidth={2.5} aria-hidden="true" />
			</button>
		</div>

		<!-- MODAL PEMBAYARAN -->
		{#if paymentOpen}
			<div
				class="fixed inset-0 z-50 grid place-items-center bg-foreground/55 p-4"
				role="dialog"
				aria-modal="true"
				aria-label="Metode pembayaran"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (paymentOpen = false)}
				onclick={() => (paymentOpen = false)}
			>
				<div
					class="flex max-h-[min(92dvh,760px)] w-full max-w-md animate-[sheet-up_180ms_ease-out] flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-lg"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<div class="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
						<div class="min-w-0">
							<h3 class="font-display text-lg leading-tight font-bold">Pembayaran</h3>
							<p class="truncate text-xs font-semibold text-muted-foreground">Pick Up</p>
						</div>
						<button
							type="button"
							onclick={() => (paymentOpen = false)}
							class="grid size-11 shrink-0 place-items-center rounded-lg text-foreground transition-colors hover:bg-primary/10"
							aria-label="Tutup pembayaran dan kembali ke daftar item"
						>
							<X class="size-5" aria-hidden="true" />
						</button>
					</div>

					<div class="flex shrink-0 items-baseline justify-between gap-2 px-4 py-4">
						<span class="text-sm font-bold text-muted-foreground tabular-nums">
							Total Tagihan · {totalCount} item
						</span>
						<span class="font-display text-3xl font-bold text-foreground tabular-nums">
							{rupiah(totalCents)}
						</span>
					</div>

					<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
						<div
							role="radiogroup"
							aria-label="Metode pembayaran"
							class="grid shrink-0 grid-cols-2 gap-1 rounded-lg bg-background p-1"
						>
							{#each [
								{ id: 'cash' as PayMethod, label: 'Tunai', Icon: Banknote },
								{ id: 'qris' as PayMethod, label: 'QRIS', Icon: QrCode }
							] as m (m.id)}
								{@const active = payMethod === m.id}
								<button
									type="button"
									role="radio"
									aria-checked={active}
									onclick={() => (payMethod = m.id)}
									class="inline-flex min-h-12 items-center justify-center gap-2 rounded-md font-display text-base font-semibold transition-colors {active
										? 'bg-card text-primary shadow-sm ring-1 ring-primary/40'
										: 'text-foreground hover:bg-card/70'}"
								>
									<m.Icon class="size-5" aria-hidden="true" />
									{m.label}
								</button>
							{/each}
						</div>

						{#if payMethod === 'cash'}
							<div class="flex flex-col gap-3">
								<div>
									<label
										for="pos-cash"
										class="mb-2 block text-xs font-extrabold tracking-wide text-muted-foreground uppercase"
									>
										Uang diterima
									</label>
									<div
										class="relative flex items-center rounded-xl border-2 border-primary/50 bg-card transition-colors focus-within:border-primary"
									>
										<span class="pl-4 font-display text-lg font-bold text-muted-foreground select-none">
											Rp
										</span>
										<input
											id="pos-cash"
											type="text"
											inputmode="numeric"
											value={cashDigits ? Number(cashDigits).toLocaleString('id-ID') : ''}
											oninput={(e) => {
												cashDigits = e.currentTarget.value.replace(/\D/g, '');
											}}
											placeholder="0"
											class="min-h-14 w-full bg-transparent px-3 pr-12 font-display text-2xl font-bold text-foreground tabular-nums placeholder:text-muted-foreground focus:outline-none"
										/>
										{#if cashDigits}
											<button
												type="button"
												onclick={() => (cashDigits = '')}
												class="absolute right-1 grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
												aria-label="Bersihkan nominal"
											>
												<X class="size-4" aria-hidden="true" />
											</button>
										{/if}
									</div>
								</div>

								<div class="grid grid-cols-4 gap-2">
									{#each quickCashOptions as opt (opt.id)}
										{@const isCurrent = cashNum === opt.amount && cashDigits !== ''}
										<button
											type="button"
											onclick={() => (cashDigits = String(opt.amount))}
											class="min-h-12 rounded-lg border px-1 font-display text-sm font-bold tabular-nums transition-colors {isCurrent
												? 'border-primary bg-primary text-on-primary'
												: 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/10'}"
										>
											{opt.label}
										</button>
									{/each}
								</div>

								<div
									class="flex min-h-14 items-center justify-between gap-2 rounded-lg px-4 py-3 {!cashDigits
										? 'bg-background text-muted-foreground'
										: cashChange >= 0
											? 'bg-done-soft text-done'
											: 'bg-primary/10 text-primary-strong'}"
									role={cashDigits && cashChange < 0 ? 'alert' : undefined}
									aria-live="polite"
								>
									{#if !cashDigits}
										<span class="text-sm font-bold">Kembalian</span>
										<span class="font-display text-xl font-bold tabular-nums">Rp0</span>
									{:else if cashChange >= 0}
										<span class="text-sm font-bold">Kembalian</span>
										<span class="font-display text-2xl font-bold tabular-nums">
											{rupiah(cashChange)}
										</span>
									{:else}
										<span class="font-display text-lg font-bold tabular-nums">
											Uang kurang {rupiah(Math.abs(cashChange))}
										</span>
									{/if}
								</div>
							</div>
						{:else}
							<div
								class="flex items-start gap-2 rounded-lg border border-border bg-muted/60 p-3 text-sm font-semibold text-foreground"
							>
								<Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
								<p>
									Pelanggan scan stiker QRIS fisik di meja kasir dan perlihatkan bukti pembayaran.
								</p>
							</div>
						{/if}
					</div>

					<div class="shrink-0 bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
						{#if !stockCheck.valid}
							<section
								class="mb-3 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-3 text-sm font-semibold text-primary-strong"
								role="alert"
								aria-label="Stok tidak cukup"
							>
								<CircleAlert class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
								<ul class="space-y-1">
									{#each stockCheck.shortages as sh (`${sh.kind}-${sh.id}`)}
										<li>
											{sh.available > 0
												? `Stok ${sh.name} tinggal ${sh.available} porsi. Kurangi jumlah pesanan untuk melanjutkan.`
												: `Stok ${sh.name} habis. Hapus dari order untuk melanjutkan.`}
										</li>
									{/each}
								</ul>
							</section>
						{/if}
						<button
							type="button"
							disabled={submitting ||
								!stockCheck.valid ||
								(payMethod === 'cash' && (!cashDigits || cashNum < totalCents))}
							onclick={() => handleProcessCheckout(menuItems, addons)}
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
						>
							{#if submitting}
								<Loader2 class="size-5 animate-spin" aria-hidden="true" />
							{:else}
								<Check class="size-5" strokeWidth={3} aria-hidden="true" />
							{/if}
							Bayar & Proses Pesanan
						</button>
					</div>
				</div>
			</div>
		{/if}
	</div>
{/snippet}

<main
	bind:clientWidth={mainWidth}
	use:swipeHorizontal={{
		allowLeft: false,
		allowRight: true,
		disabled: () => sheetOpen || pickerItem !== null || paymentOpen || receiptOrder !== null,
		translateTarget: () => posSlideEl,
		onDrag: (dx) => {
			swipeBackPx = Math.max(0, dx);
		},
		onSwipeRight: () => {
			swipeBackPx = 0;
			goto('/owner/orders');
		}
	}}
	class="no-print relative flex min-h-0 flex-1 touch-pan-y bg-background"
>
	{#if swipeBackPx > 24}
		<div
			class="pointer-events-none fixed top-1/2 left-3 z-30 flex -translate-y-1/2 items-center gap-2 rounded-full bg-foreground px-3.5 py-2 font-display text-xs font-bold text-white shadow-lg"
		>
			<ClipboardList class="size-4" aria-hidden="true" />
			<span>Manajemen Order</span>
		</div>
	{/if}
	{#if menuRes.loading}
		<div class="flex-1 p-4 lg:p-6">
			<Skeleton variant="menu" count={6} />
		</div>
	{:else if menuRes.error}
		<div class="m-4 rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
			Gagal memuat menu POS: {menuRes.error instanceof Error
				? menuRes.error.message
				: 'Terjadi kesalahan'}
		</div>
	{:else if menuRes.data}
		{@const menu = menuRes.data}
		{@const stock = computeStockHelper(lines, menu.items, menu.addons)}
		{@const stockCheck = validateLinesStock(lines, menu.items, menu.addons)}
		{@const q = search.trim().toLowerCase()}
		{@const items = menu.items.filter(
			(i) =>
				(selectedCat === 'all' || i.category.slug === selectedCat) &&
				(!q || i.name.toLowerCase().includes(q))
		)}

		<div bind:this={posSlideEl} class="flex min-h-0 min-w-0 flex-1">
			<!-- KATALOG -->
			<section class="flex min-w-0 flex-1 flex-col md:min-h-0">
			<!-- TOOLBAR + KATEGORI -->
			<div
				class="z-20 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-4 py-3 max-md:sticky max-md:top-0 lg:px-6"
			>
				<div class="flex items-center gap-2 sm:gap-3">
					{#if $ownerFocusMode}
						<button
							type="button"
							onclick={() => goto('/owner/orders')}
							aria-label="Kembali ke Manajemen Order"
							title="Manajemen Order"
							class="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-sm font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
						>
							<ClipboardList class="size-4 text-primary" aria-hidden="true" />
							<span class="hidden sm:inline">Order</span>
						</button>
					{/if}
					<div class="relative min-w-0 flex-1">
						<Search
							class="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
							aria-hidden="true"
						/>
						<input
							id="pos-cari"
							type="search"
							aria-label="Cari menu"
							bind:value={search}
							placeholder="Cari menu..."
							class="h-11 w-full rounded-md border-2 border-border bg-card pr-3 pl-10 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
						/>
					</div>

					{#if $ownerFocusMode}
						<button
							type="button"
							onclick={() => ownerFocusMode.set(false)}
							aria-label="Keluar dari Mode Fokus"
							title="Keluar Fokus"
							class="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-foreground bg-foreground px-3 text-sm font-bold text-white transition-colors"
						>
							<Minimize2 class="size-4" aria-hidden="true" />
							<span class="hidden sm:inline">Keluar Fokus</span>
						</button>
					{/if}

					{#if !docked && !isMobile}
						<button
							type="button"
							onclick={openSummary}
							class="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-4 font-display text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
							aria-label="Buka Ringkasan Order, {totalCount} item, total {rupiah(totalCents)}"
						>
							<ShoppingCart class="size-5 shrink-0" aria-hidden="true" />
							<span class="hidden lg:inline">Ringkasan Order</span>
							{#if totalCount > 0}
								<span class="rounded bg-white/20 px-2 font-bold tabular-nums">{totalCount}</span>
							{/if}
							<span class="tabular-nums">{rupiah(totalCents)}</span>
						</button>
					{/if}
				</div>

				{#await data.categories then cats}
					<div
						class="no-scrollbar flex gap-2 overflow-x-auto"
						role="tablist"
						aria-label="Kategori menu"
						data-no-page-swipe
					>
						<button
							type="button"
							role="tab"
							aria-selected={selectedCat === 'all'}
							onclick={() => (selectedCat = 'all')}
							class="min-h-11 shrink-0 rounded-md border px-4 text-sm font-bold whitespace-nowrap transition-colors {selectedCat ===
							'all'
								? 'border-foreground bg-foreground text-white'
								: 'border-border bg-card text-foreground hover:bg-primary/10'}"
						>
							Semua
						</button>
						{#each cats as c (c.slug)}
							<button
								type="button"
								role="tab"
								aria-selected={selectedCat === c.slug}
								onclick={() => (selectedCat = c.slug)}
								class="min-h-11 shrink-0 rounded-md border px-4 text-sm font-bold whitespace-nowrap transition-colors {selectedCat ===
								c.slug
									? 'border-foreground bg-foreground text-white'
									: 'border-border bg-card text-foreground hover:bg-primary/10'}"
							>
								{c.label}
							</button>
						{/each}
					</div>
				{/await}
			</div>

			<ul
				class="grid content-start gap-3 p-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:p-4 {isMobile
					? 'pb-28'
					: ''}"
				style="grid-template-columns: repeat({menuCols}, minmax(0, 1fr))"
			>
				{#each items as item (item.id)}
					{@const qty = itemQty(item.id)}
					{@const isAvailable = !stock.out('menu', item.id)}
					{@const left = stock.left('menu', item.id)}
					{@const low = lowStockLabel(left)}
					{@const capped = isAvailable && left <= 0}
					<li>
						<button
							type="button"
							disabled={!isAvailable || capped}
							onclick={() => {
								if (!isAvailable || capped) return;
								if (item.has_addons) {
									pickerItem = item;
									pickerAddonIds = [];
									pickerQty = 1;
								} else {
									addLine(item, [], 1);
								}
							}}
							class="group relative flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition-[transform,border-color,box-shadow] duration-100 enabled:active:scale-[0.97] {!isAvailable
								? 'cursor-not-allowed border-border/60 opacity-60 grayscale'
								: capped
									? 'cursor-not-allowed border-primary opacity-80 ring-1 ring-primary'
									: qty > 0
										? 'border-primary ring-1 ring-primary'
										: 'border-border hover:border-primary/50'}"
						>
							<div class="relative aspect-[4/3] w-full overflow-hidden bg-background">
								{#if item.image_url}
									<img
										src={item.image_url}
										alt=""
										loading="lazy"
										class="h-full w-full object-cover"
										style="object-position: {item.image_position || '50% 50%'}"
									/>
								{:else}
									<div class="grid h-full w-full place-items-center text-primary/40">
										<UtensilsCrossed class="size-6" aria-hidden="true" />
									</div>
								{/if}
								{#if !isAvailable}
									<span class="absolute inset-0 grid place-items-center bg-foreground/55">
										<span
											class="rounded-full bg-card px-3 py-1 font-display text-xs font-bold text-foreground uppercase"
										>
											Habis
										</span>
									</span>
								{/if}
								{#if isAvailable && qty > 0}
									<span
										class="absolute top-2 right-2 grid min-w-7 place-items-center rounded-full bg-primary px-2 py-0.5 font-display text-sm font-bold text-on-primary tabular-nums shadow"
									>
										{qty}
									</span>
								{/if}
							</div>
							<span class="flex flex-1 flex-col gap-2 p-3">
								<span
									class="line-clamp-2 block min-h-[2.5rem] text-sm leading-snug font-bold text-foreground"
								>
									{item.name}
								</span>
								<span class="mt-auto flex items-center justify-between gap-2">
									<span class="font-display text-base font-bold text-primary tabular-nums">
										{rupiah(item.price_cents)}
									</span>
									{#if isAvailable && low !== null}
										<span
											class="shrink-0 rounded-md bg-waiting-soft px-2 py-0.5 text-xs font-extrabold text-waiting tabular-nums"
										>
											Sisa {low}
										</span>
									{:else if isAvailable && item.has_addons}
										<span
											class="shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-extrabold text-accent"
										>
											+ Add-on
										</span>
									{/if}
								</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>

			<!-- PANEL DOCKED (>=860px) -->
			{#if docked}
				<aside
					aria-labelledby="ticket-title"
					style="width: {PANEL_W}px"
					class="flex h-full min-h-0 shrink-0 flex-col border-l border-border bg-card"
				>
					{@render orderSummary(stock, stockCheck, menu.items, menu.addons)}
				</aside>
			{/if}
		</div>

		<!-- MOBILE: floating cart bar -->
		{#if isMobile && !sheetOpen}
			<div
				class="fixed inset-x-3 z-20 {$ownerFocusMode
					? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
					: 'bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.5rem)]'}"
			>
				<button
					type="button"
					onclick={openSummary}
					class="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl bg-primary px-4 text-on-primary shadow-lg transition-transform active:scale-[0.98]"
				>
					<span class="flex items-center gap-3">
						<ShoppingCart class="size-5" aria-hidden="true" />
						<span class="font-display text-base font-bold">Ringkasan Order</span>
						{#if totalCount > 0}
							<span class="rounded-md bg-white/20 px-2 font-display text-sm font-bold tabular-nums">
								{totalCount}
							</span>
						{/if}
					</span>
					<span class="flex items-center gap-2 font-display text-lg font-bold tabular-nums">
						{rupiah(totalCents)}
						<ChevronUp class="size-5" aria-hidden="true" />
					</span>
				</button>
			</div>
		{/if}

		<!-- TABLET: drawer kanan -->
		{#if !split && !isMobile && sheetOpen}
			<div
				class="fixed inset-0 z-40 flex justify-end bg-foreground/55"
				role="dialog"
				aria-modal="true"
				aria-labelledby="ticket-title"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (sheetOpen = false)}
				onclick={() => (sheetOpen = false)}
			>
				<div
					class="flex h-dvh w-[380px] max-w-full animate-[drawer-in-right_180ms_ease-out] flex-col border-l border-border bg-card"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					{@render orderSummary(stock, stockCheck, menu.items, menu.addons)}
				</div>
			</div>
		{/if}

		<!-- MOBILE: bottom sheet -->
		{#if isMobile && sheetOpen}
			<div
				transition:fade={{ duration: 170 }}
				class="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/55"
				role="dialog"
				aria-modal="true"
				aria-labelledby="ticket-title"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (sheetOpen = false)}
				onclick={() => (sheetOpen = false)}
			>
				<div
					transition:sheetSlide={{ variant: 'bottom' }}
					use:swipeSheet={{ variant: 'bottom', onClose: () => (sheetOpen = false) }}
					class="flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<DrawerHandle always />
					{@render orderSummary(stock, stockCheck, menu.items, menu.addons)}
				</div>
			</div>
		{/if}

		<!-- ADDON MODAL -->
		{#if pickerItem}
			{@const currentPicker = pickerItem}
			{@const eligible = menu.addons.filter(
				(a) =>
					currentPicker.eligible_addon_ids.length === 0 ||
					currentPicker.eligible_addon_ids.includes(a.id)
			)}
			{@const activeIds = pickerAddonIds.reduce<string[]>(
				(acc, id) => (stock.room(currentPicker.id, [...acc, id]) >= 1 ? [...acc, id] : acc),
				[]
			)}
			{@const maxQty = stock.room(currentPicker.id, activeIds)}
			{@const noRoom = Number.isFinite(maxQty) && maxQty < 1}
			{@const shownQty = Math.min(pickerQty, Math.max(1, maxQty))}
			{@const extra = activeIds.reduce(
				(s, id) => s + (eligible.find((a) => a.id === id)?.price_cents ?? 0),
				0
			)}
			{@const subtotal = (currentPicker.price_cents + extra) * shownQty}
			<div
				transition:fade={{ duration: 170 }}
				class="fixed inset-0 z-50 flex items-end justify-center bg-foreground/55 p-0 sm:items-center sm:p-4"
				role="dialog"
				aria-modal="true"
				aria-labelledby="pos-addon-title"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (pickerItem = null)}
				onclick={() => (pickerItem = null)}
			>
				<div
					transition:sheetSlide={{ variant: 'sm-center' }}
					use:swipeSheet={{ variant: 'sm-center', onClose: () => (pickerItem = null) }}
					class="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border-2 border-border bg-card sm:rounded-3xl"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<DrawerHandle breakpoint="sm" />
					<div class="flex items-center gap-3 border-b border-border/80 p-4">
						{#if currentPicker.image_url}
							<img
								src={currentPicker.image_url}
								alt=""
								class="size-14 shrink-0 rounded-xl border border-border object-cover"
								style="object-position: {currentPicker.image_position || '50% 50%'}"
							/>
						{:else}
							<span
								class="grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-muted text-primary/40"
							>
								<UtensilsCrossed class="size-6" aria-hidden="true" />
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<h2 id="pos-addon-title" class="truncate font-display text-lg font-bold">
								{currentPicker.name}
							</h2>
							<p class="font-display text-base font-bold text-primary tabular-nums">
								{rupiah(currentPicker.price_cents)}
							</p>
						</div>
						<button
							type="button"
							onclick={() => (pickerItem = null)}
							class="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-primary/10"
							aria-label="Tutup pilihan add-on"
						>
							<X class="size-5" aria-hidden="true" />
						</button>
					</div>

					<div class="overflow-y-auto p-4">
						<fieldset>
							<legend class="px-0.5 pb-2 text-sm font-bold">
								Menu tambahan <span class="font-medium text-muted-foreground">(opsional)</span>
							</legend>
							<ul class="grid gap-2">
								{#each eligible as a (a.id)}
									{@const checked = activeIds.includes(a.id)}
									{@const shared = Boolean(a.shared_stock_role)}
									{@const aLeft = stock.left('addon', a.id)}
									{@const available =
										checked ||
										(shared
											? stock.room(currentPicker.id, [...activeIds, a.id]) >= 1
											: aLeft > 0)}
									{@const aLow = shared ? null : lowStockLabel(aLeft)}
									<li>
										<label
											class="flex min-h-12 items-center gap-3 rounded-xl border-2 px-3 transition-colors {!available
												? 'cursor-not-allowed border-border/60 bg-muted/50 opacity-55'
												: checked
													? 'border-primary bg-primary/8'
													: 'border-border bg-card hover:border-primary/40'}"
										>
											<input
												type="checkbox"
												disabled={!available}
												{checked}
												onchange={() => {
													if (!available) return;
													pickerAddonIds = checked
														? pickerAddonIds.filter((x) => x !== a.id)
														: [...pickerAddonIds, a.id];
												}}
												class="sr-only"
											/>
											<span
												class="grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors {checked
													? 'border-primary bg-primary text-on-primary'
													: 'border-border bg-card'}"
												aria-hidden="true"
											>
												{#if checked}
													<Check class="size-4" strokeWidth={3} />
												{/if}
											</span>
											<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
												<span class="font-semibold">{a.name}</span>
												{#if available && aLow !== null}
													<span class="text-xs font-semibold text-waiting tabular-nums">
														Sisa {aLow}
													</span>
												{/if}
											</span>
											{#if !available}
												<span
													class="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-bold text-muted-foreground"
												>
													Habis
												</span>
											{:else}
												<span class="font-display font-semibold text-primary tabular-nums">
													+ {rupiah(a.price_cents)}
												</span>
											{/if}
										</label>
									</li>
								{/each}
							</ul>
						</fieldset>

						<div class="mt-4 flex items-center justify-between rounded-2xl bg-background p-3">
							<span class="text-sm font-bold">Jumlah Porsi</span>
							<div class="inline-flex items-center gap-2">
								<button
									type="button"
									onclick={() => (pickerQty = Math.max(1, shownQty - 1))}
									class="grid size-11 place-items-center rounded-xl border border-border bg-card hover:bg-primary/10"
									aria-label="Kurangi porsi"
								>
									<Minus class="size-4" strokeWidth={3} aria-hidden="true" />
								</button>
								<span class="min-w-8 text-center font-display text-xl font-bold tabular-nums">
									{shownQty}
								</span>
								<button
									type="button"
									onclick={() => (pickerQty = Math.min(shownQty + 1, maxQty))}
									disabled={shownQty >= maxQty}
									class="grid size-11 place-items-center rounded-xl bg-primary text-on-primary hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-40"
									aria-label="Tambah porsi"
								>
									<Plus class="size-4" strokeWidth={3} aria-hidden="true" />
								</button>
							</div>
						</div>
					</div>

					<div class="border-t border-border/80 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
						{#if noRoom || (Number.isFinite(maxQty) && shownQty >= maxQty)}
							<p class="mb-2 text-xs font-semibold text-waiting" role="status">
								{noRoom
									? 'Stok kombinasi ini sudah habis di order. Pilih kombinasi lain.'
									: `Batas stok tercapai: maksimal ${maxQty} porsi.`}
							</p>
						{/if}
						<button
							type="button"
							disabled={noRoom}
							onclick={() => {
								addLine(
									currentPicker,
									eligible.filter((a) => activeIds.includes(a.id)),
									shownQty
								);
								pickerItem = null;
							}}
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
						>
							Tambah ke Order · <span class="tabular-nums">{rupiah(subtotal)}</span>
						</button>
					</div>
				</div>
			</div>
		{/if}
	{/if}
</main>

<!-- Thermal Receipt Modal (Printable) -->
{#if receiptOrder}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-foreground/60 p-4 print:static print:bg-white print:p-0"
		role="dialog"
		aria-modal="true"
		aria-labelledby="receipt-modal-title"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && (receiptOrder = null)}
	>
		<div
			class="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border-2 border-border bg-card shadow-[0_6px_0_0_var(--color-border)] print:max-h-none print:max-w-none print:rounded-none print:border-0 print:shadow-none"
		>
			<div class="no-print flex items-center justify-between border-b border-border/80 px-5 py-4">
				<div>
					<h2 id="receipt-modal-title" class="font-display text-lg font-bold">
						Pesanan Masuk ke Dapur
					</h2>
					<p class="text-xs font-semibold text-done">
						Status langsung Sedang Dikerjakan di Manajemen Order
					</p>
				</div>
				<button
					type="button"
					onclick={() => (receiptOrder = null)}
					class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
					aria-label="Tutup struk"
				>
					<X class="size-5" aria-hidden="true" />
				</button>
			</div>

			<div class="overflow-y-auto bg-background/70 p-4 sm:p-5 print:bg-white print:p-0">
				<div
					class="mx-auto rounded-2xl border-2 border-dashed border-border bg-white p-5 font-mono text-sm leading-relaxed text-foreground tabular-nums print:rounded-none print:border-0"
				>
					{#await data.adminConfig then cfg}
						<div class="text-center">
							<p class="text-base font-extrabold tracking-wider uppercase">
								{cfg?.store_name || 'Dadar Mercon'}
							</p>
							{#if cfg?.location}
								<p class="text-xs text-muted-foreground">{cfg.location}</p>
							{/if}
							<p
								class="mt-2 inline-block rounded-lg bg-foreground px-3 py-1 text-base font-bold text-white"
							>
								ANTREAN #{queueLabel(receiptOrder.queue_number)}
							</p>
						</div>
					{/await}

					<div class="my-3 border-t border-dashed border-foreground/30 pt-3 text-xs">
						<div class="flex justify-between gap-2">
							<span>No. Ref</span>
							<span class="font-bold">{receiptOrder.ref}</span>
						</div>
						<div class="flex justify-between gap-2">
							<span>Waktu</span>
							<span>{dateTimeOf(receiptOrder.created_at)}</span>
						</div>
						<div class="flex justify-between gap-2">
							<span>Pemesan</span>
							<span class="font-bold">{receiptOrder.customer_name}</span>
						</div>
						<div class="flex justify-between gap-2">
							<span>Tipe</span>
							<span class="font-bold">
								Pick Up{receiptOrder.table_id ? ` (${tableLabel(receiptOrder.table_id)})` : ''}
							</span>
						</div>
					</div>

					<div class="my-3 space-y-2 border-t border-dashed border-foreground/30 pt-3">
						{#each receiptOrder.lines as line}
							<div>
								<div class="flex justify-between gap-2 font-bold">
									<span>{line.qty}x {line.name}</span>
									<span>{rupiah(line.price_cents * line.qty)}</span>
								</div>
								{#if line.addons.length > 0}
									<p class="pl-3 text-xs text-muted-foreground">
										+ {line.addons.map((a) => a.name).join(', ')}
									</p>
								{/if}
							</div>
						{/each}
					</div>

					{#if receiptOrder.note}
						<div class="my-3 border-t border-dashed border-foreground/30 pt-2 text-xs">
							<span class="font-bold">Catatan:</span> {receiptOrder.note}
						</div>
					{/if}

					{#await data.config then pubCfg}
						{@const comm = orderCommissionDetail(receiptOrder.lines, {
							status: receiptOrder.status,
							feePerQty: pubCfg.platform_fee_per_qty_cents,
							freeThreshold: pubCfg.platform_free_threshold_qty,
							isTrial: pubCfg.platform_is_trial
						})}
						<div class="mt-3 space-y-1 border-t-2 border-dashed border-foreground/40 pt-3 text-xs">
							<div class="flex justify-between">
								<span>Subtotal</span>
								<span>{rupiah(receiptOrder.total_cents)}</span>
							</div>
							<div class="flex justify-between gap-2">
								<span>Biaya Komisi</span>
								<span class="text-right">{comm.ownerValueLabel}</span>
							</div>
							<div class="flex justify-between pt-1 text-sm font-extrabold">
								<span>TOTAL</span>
								<span>{rupiah(receiptOrder.total_cents)}</span>
							</div>
							<div class="flex justify-between">
								<span>Metode Bayar</span>
								<span class="font-bold uppercase">
									{receiptOrder.pay_method === 'cash' ? 'TUNAI' : 'QRIS'} (LUNAS)
								</span>
							</div>
							{#if receiptOrder.pay_method === 'cash' && receiptOrder.cash_received_cents !== null}
								<div class="flex justify-between">
									<span>Uang Diterima</span>
									<span>{rupiah(receiptOrder.cash_received_cents)}</span>
								</div>
								<div class="flex justify-between font-bold">
									<span>Kembalian</span>
									<span>{rupiah(receiptOrder.cash_change_cents ?? 0)}</span>
								</div>
							{/if}
						</div>
					{/await}

					<p class="mt-4 border-t border-dashed border-foreground/30 pt-3 text-center text-xs text-muted-foreground">
						Terima kasih telah memesan di Dadar Mercon
					</p>
				</div>
				{#if receiptPrinted}
					<p class="no-print mt-2 text-center text-xs font-bold text-done" aria-live="polite">
						Perintah cetak struk telah dikirim ke printer perangkat.
					</p>
				{/if}
			</div>

			<div class="no-print grid grid-cols-2 gap-3 border-t border-border/80 bg-card p-4">
				<button
					type="button"
					onclick={() => {
						receiptPrinted = true;
						window.print();
					}}
					class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-base font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-background"
				>
					<Printer class="size-4" aria-hidden="true" />
					Cetak Struk
				</button>
				<button
					type="button"
					onclick={() => (receiptOrder = null)}
					class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
				>
					<Plus class="size-5" strokeWidth={2.5} aria-hidden="true" />
					Pesanan Baru
				</button>
			</div>
		</div>
	</div>
{/if}
