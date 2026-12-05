<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { scheduleMenuRefresh } from '$lib/menu-refresh';
	import {
		AlertCircle,
		ArrowLeft,
		ConciergeBell,
		Hand,
		Loader2,
		ShoppingBag,
		Smartphone,
		Trash2,
		UserRound
	} from 'lucide-svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import TablePicker from '$lib/components/TablePicker.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { orderCommissionDetail, rupiah } from '$lib/format';
	import { syncGuestOrderById } from '$lib/guest';
	import { enterLandscape } from '$lib/landscape';
	import { computeStockHelper, validateLinesStock } from '$lib/stock';
	import {
		cartCount,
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

	const menuRes = createAsyncResource(() => data.menu);
	const floorRes = createAsyncResource(() => data.floorPlan);

	let submitting = $state(false);
	let errorMsg = $state('');
	let fieldErrors = $state<{ name?: string; table?: string }>({});
	let nameInvalid = $state(false);
	let pickerOpen = $state(false);
	let rotateAlert = $state(false);

	const sanitizeName = (v: string) => v.replace(/[^a-zA-Z\s]/g, '');
	const isValidName = (v: string) => /^[a-zA-Z\s]+$/.test(v) && v.trim().length > 0;
	const NAME_INVALID_MSG =
		'Nama hanya boleh berisi huruf dan spasi (tidak boleh angka, simbol, atau emoji/stiker).';

	let complete = $derived(
		Boolean($draftOrder.customerName.trim()) &&
			($draftOrder.fulfillment !== 'delivery' || Boolean($draftOrder.tableId.trim()))
	);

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
		// Normalize legacy 'takeaway' fulfillment to 'pickup' if persisted
		if ($draftOrder.fulfillment === 'takeaway') {
			draftOrder.update((d) => ({ ...d, fulfillment: 'pickup' }));
		}
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated' || msg.event === 'store.config_updated') {
				scheduleMenuRefresh();
			}
		});
		return () => unsub();
	});

	const FULFILLMENT_OPTIONS: { id: Fulfillment; label: string; desc: string; Icon: typeof Hand }[] =
		[
			{
				id: 'delivery',
				label: 'Antar ke Meja',
				desc: 'Diantar pelayan ke meja',
				Icon: ConciergeBell
			},
			{
				id: 'pickup',
				label: 'Pick Up',
				desc: 'Ambil sendiri di kasir',
				Icon: Hand
			}
		];

	const NOTE_CHIPS = ['Tidak pedas', 'Ekstra pedas', 'Sambal dipisah', 'Tanpa bawang'];

	function addChip(chip: string) {
		draftOrder.update((d) => {
			const cleaned = d.note.replace(/[,\s]+$/, '');
			const next = cleaned ? `${cleaned}, ${chip}` : chip;
			return { ...d, note: next.slice(0, 100) };
		});
	}

	async function submitOrder(e: Event, menuData?: MenuResponse) {
		e.preventDefault();
		errorMsg = '';
		const nextErrors: { name?: string; table?: string } = {};

		if ($cartLines.length === 0) {
			errorMsg = 'Keranjang masih kosong.';
			return;
		}
		if (menuData) {
			const check = validateLinesStock($cartLines, menuData.items, menuData.addons);
			if (!check.valid) return;
		}
		const badName = Boolean($draftOrder.customerName.trim()) && !isValidName($draftOrder.customerName);
		nameInvalid = badName;
		if (!$draftOrder.customerName.trim()) {
			nextErrors.name = 'Nama pemesan wajib diisi agar pesanan tidak tertukar.';
		}
		if ($draftOrder.fulfillment === 'delivery' && !$draftOrder.tableId.trim()) {
			nextErrors.table = 'Pilih nomor meja terlebih dahulu atau ganti ke metode Pick Up.';
		}
		fieldErrors = nextErrors;
		if (nextErrors.name || nextErrors.table || badName) {
			document.getElementById(nextErrors.name || badName ? 'nama' : 'meja')?.focus();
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

<div
	class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]"
>
	<header
		class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur"
	>
		<a
			href="/menu"
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">
			{$cartLines.length === 0 ? 'Keranjang' : 'Keranjang & Checkout'}
		</h1>
	</header>

	{#if $cartLines.length === 0}
		<div class="px-6 pt-24 text-center">
			<span class="mx-auto grid size-20 place-items-center rounded-3xl bg-primary/10 text-primary">
				<ShoppingBag class="size-9" aria-hidden="true" />
			</span>
			<p class="mt-4 font-display text-2xl font-semibold">Belum ada menu dipilih</p>
			<p class="mt-1 text-muted-foreground">Yuk, pilih makanan dulu!</p>
			<a
				href="/menu"
				class="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)]"
			>
				Lihat Menu
			</a>
		</div>
	{:else if menuRes.loading}
		<main class="flex-1 px-4 pt-4 pb-12">
			<Skeleton variant="detail" />
		</main>
	{:else if menuRes.error}
		<main class="flex-1 px-4 pt-4 pb-12">
			<p class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat data stok terkini.
			</p>
		</main>
	{:else if menuRes.data}
		{@const menuData = menuRes.data}
		{@const stock = computeStockHelper($cartLines, menuData.items, menuData.addons)}
		{@const stockCheck = validateLinesStock($cartLines, menuData.items, menuData.addons)}
		<form
			onsubmit={(e) => submitOrder(e, menuData)}
			novalidate
			class="flex-1 {stockCheck.valid ? 'pb-44' : 'pb-72'}"
		>
			<main class="flex flex-col gap-6 px-4 pt-4">
				<!-- Pesananmu -->
				<section
					aria-labelledby="pesanan"
					class="rounded-2xl bg-card p-4 shadow-[0_2px_0_0_var(--color-border)]"
				>
					<div class="flex items-center justify-between">
						<h2 id="pesanan" class="text-xl font-semibold">Pesananmu</h2>
						<a
							href="/menu"
							class="inline-flex min-h-11 items-center px-2 text-sm font-bold text-primary hover:underline"
						>
							+ Tambah menu
						</a>
					</div>

					<ul class="mt-2 divide-y divide-border/70">
						{#each $cartLines as line (line.key)}
							{@const unitPrice =
								line.menuItem.price_cents +
								line.addons.reduce((s, a) => s + a.price_cents, 0)}
							{@const room = stock.room(
								line.menuItem.id,
								line.addons.map((a) => a.id)
							)}
							<li class="flex items-center gap-3 py-3">
								<div class="min-w-0 flex-1">
									<p class="font-semibold">{line.menuItem.name}</p>
									{#if line.addons.length > 0}
										<p class="text-sm font-semibold text-primary">
											+ {line.addons.map((a) => a.name).join(', ')}
										</p>
									{/if}
									<p class="text-sm text-muted-foreground tabular-nums">
										{rupiah(unitPrice)} ·
										<span class="font-bold text-foreground">{rupiah(unitPrice * line.qty)}</span>
									</p>
								</div>
								<QtyStepper
									qty={line.qty}
									name={line.menuItem.name}
									size="sm"
									disablePlus={room <= 0}
									onChange={(next) =>
										setCartQty(
											line.key,
											next > line.qty ? Math.min(next, line.qty + room) : Math.max(1, next)
										)}
								/>
								<button
									type="button"
									onclick={() => setCartQty(line.key, 0)}
									class="grid size-11 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
									aria-label="Hapus {line.menuItem.name}"
								>
									<Trash2 class="size-5" aria-hidden="true" />
								</button>
							</li>
						{/each}
					</ul>

					<div class="mt-2 flex flex-col gap-2">
						<label for="catatan" class="text-sm font-bold">Catatan Pesanan</label>
						<div class="flex flex-wrap gap-2">
							{#each NOTE_CHIPS as chip (chip)}
								<button
									type="button"
									onclick={() => addChip(chip)}
									class="min-h-11 rounded-full border-2 border-border bg-background px-3 text-sm font-semibold hover:border-primary/50"
								>
									+ {chip}
								</button>
							{/each}
						</div>
						<textarea
							id="catatan"
							bind:value={$draftOrder.note}
							rows="2"
							maxlength="100"
							placeholder="Contoh: Sambal dipisah, tidak pakai daun bawang"
							class="min-h-12 w-full resize-none rounded-xl border-2 border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none"
						></textarea>
						<p class="text-xs text-muted-foreground">Opsional · Maksimal 100 karakter</p>
					</div>
				</section>

				<!-- Data Pemesan -->
				<section
					aria-labelledby="data"
					class="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-[0_2px_0_0_var(--color-border)]"
				>
					<div>
						<h2 id="data" class="text-xl font-semibold">Data Pemesan</h2>
						<p class="mt-1 flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
							<UserRound class="size-4 shrink-0" aria-hidden="true" />
							Mode tamu · Riwayat tersimpan di perangkat ini
						</p>
					</div>

					<div class="flex flex-col gap-2">
						<label for="nama" class="text-sm font-bold">
							Nama Pemesan <span class="ml-0.5 text-primary" aria-hidden="true">*</span>
						</label>
						<input
							id="nama"
							type="text"
							autocomplete="given-name"
							value={$draftOrder.customerName}
							oninput={(e) => {
								const raw = e.currentTarget.value;
								const clean = sanitizeName(raw);
								nameInvalid = clean !== raw;
								if (clean !== raw) e.currentTarget.value = clean;
								draftOrder.update((d) => ({ ...d, customerName: clean }));
								if (fieldErrors.name) fieldErrors = { ...fieldErrors, name: undefined };
							}}
							onpaste={(e) => {
								e.preventDefault();
								const el = e.currentTarget;
								const raw = e.clipboardData?.getData('text') ?? '';
								const clean = sanitizeName(raw);
								const start = el.selectionStart ?? el.value.length;
								const end = el.selectionEnd ?? start;
								const nextVal = el.value.slice(0, start) + clean + el.value.slice(end);
								nameInvalid = clean !== raw;
								draftOrder.update((d) => ({ ...d, customerName: nextVal }));
								if (fieldErrors.name) fieldErrors = { ...fieldErrors, name: undefined };
							}}
							placeholder="Masukkan nama panggilanmu"
							aria-invalid={Boolean(fieldErrors.name) || nameInvalid}
							aria-describedby={nameInvalid ? 'nama-invalid' : 'nama-msg'}
							class="min-h-12 w-full rounded-xl border-2 border-border bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none aria-[invalid=true]:border-[#DC2626] {nameInvalid
								? 'border-rose-500!'
								: ''}"
						/>
						{#if nameInvalid}
							<p id="nama-invalid" role="alert" class="flex items-center gap-1.5 text-xs font-semibold text-rose-600">
								<AlertCircle class="size-3.5 shrink-0" aria-hidden="true" />
								{NAME_INVALID_MSG}
							</p>
						{/if}
						{#if fieldErrors.name}
							<p id="nama-msg" class="text-xs font-semibold text-primary" role="alert">
								{fieldErrors.name}
							</p>
						{:else}
							<p id="nama-msg" class="text-xs text-muted-foreground">
								Dipakai untuk memanggil pesanan saat sudah siap
							</p>
						{/if}
					</div>

					<fieldset>
						<legend class="text-sm font-bold">Metode Pengambilan</legend>
						<div class="mt-2 grid grid-cols-2 gap-3">
							{#each FULFILLMENT_OPTIONS as o (o.id)}
								{@const on = $draftOrder.fulfillment === o.id}
								{@const Icon = o.Icon}
								<label
									class="flex cursor-pointer flex-col gap-1 rounded-2xl border-2 p-3 transition-colors duration-150 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring {on
										? 'border-primary bg-primary/5'
										: 'border-border bg-card hover:border-primary/40'}"
								>
									<input
										type="radio"
										name="fulfillment"
										value={o.id}
										checked={on}
										onchange={() => {
											draftOrder.update((d) => ({ ...d, fulfillment: o.id }));
											fieldErrors = { ...fieldErrors, table: undefined };
										}}
										class="sr-only"
									/>
									<Icon
										class="size-6 {on ? 'text-primary' : 'text-muted-foreground'}"
										aria-hidden="true"
									/>
									<span class="font-display text-base font-semibold">{o.label}</span>
									<span class="text-xs text-muted-foreground">{o.desc}</span>
								</label>
							{/each}
						</div>
					</fieldset>

					{#if $draftOrder.fulfillment === 'delivery'}
						<div class="flex flex-col gap-2">
							<label for="meja" class="text-sm font-bold">
								Nomor Meja <span class="ml-0.5 text-primary" aria-hidden="true">*</span>
							</label>
							{#if floorRes.loading}
								<Skeleton variant="card" count={1} />
							{:else if floorRes.data}
								<TablePicker
									floors={floorRes.data}
									value={$draftOrder.tableId}
									bind:open={pickerOpen}
									onOpenClick={openPicker}
									onChange={(tid) => {
										draftOrder.update((d) => ({ ...d, tableId: tid }));
										fieldErrors = { ...fieldErrors, table: undefined };
									}}
								/>
							{:else}
								<input
									id="meja"
									type="text"
									bind:value={$draftOrder.tableId}
									placeholder="Contoh: 1-5"
									class="min-h-12 w-full rounded-xl border-2 border-border bg-card px-4 text-base"
								/>
							{/if}
							{#if fieldErrors.table}
								<p id="meja-msg" class="text-xs font-semibold text-primary" role="alert">
									{fieldErrors.table}
								</p>
							{:else}
								<p id="meja-msg" class="text-xs text-muted-foreground">
									Denah Lantai 1 &amp; 2 (tampilan landscape)
								</p>
							{/if}
						</div>
					{/if}

					{#if rotateAlert}
						<div
							transition:fade={{ duration: 200 }}
							class="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-[2px]"
							role="alert"
						>
							<p
								transition:scale={{ start: 0.9, duration: 220 }}
								class="flex max-w-xs flex-col items-center gap-3 rounded-2xl bg-foreground px-6 py-5 text-center text-base font-semibold text-white shadow-lg"
							>
								<Smartphone class="size-8 shrink-0 -rotate-90" aria-hidden="true" />
								Layar HP akan miring ke mode landscape
							</p>
						</div>
					{/if}
				</section>

				<!-- Ringkasan -->
				{#await data.config then pubCfg}
					{@const comm = orderCommissionDetail($cartLines, {
						feePerQty: pubCfg.platform_fee_per_qty_cents,
						freeThreshold: pubCfg.platform_free_threshold_qty,
						isTrial: pubCfg.platform_is_trial
					})}
					<section
						aria-label="Ringkasan"
						class="space-y-2 rounded-xl border border-border bg-card p-4"
					>
						<div class="flex justify-between text-muted-foreground">
							<span>Subtotal Pesanan ({$cartCount} item)</span>
							<span class="tabular-nums">{rupiah($cartTotalCents)}</span>
						</div>
						<div class="flex justify-between gap-3 text-muted-foreground">
							<span>Biaya Komisi</span>
							<span class="text-right tabular-nums">{comm.customerValueLabel}</span>
						</div>
						<div
							class="flex justify-between border-t border-border pt-2.5 text-base font-semibold"
						>
							<span>Total Pembayaran</span>
							<span class="tabular-nums">{rupiah($cartTotalCents)}</span>
						</div>
					</section>
				{/await}

				{#if errorMsg}
					<div
						role="alert"
						class="rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-bold text-primary-strong"
					>
						{errorMsg}
					</div>
				{/if}
			</main>

			<!-- Sticky Bottom Bar -->
			<div
				class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-border/70 bg-background/95 px-4 pt-[14px] pb-[max(20px,env(safe-area-inset-bottom))] backdrop-blur"
			>
				{#if !stockCheck.valid}
					<section
						class="mb-[10px] flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-3 text-sm font-semibold text-primary-strong"
						role="alert"
						aria-label="Stok tidak cukup"
					>
						<AlertCircle class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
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
					</section>
				{/if}
				<p class="mb-[10px] text-center text-xs leading-snug text-balance text-muted-foreground">
					Pesanan yang sudah dimasak tidak dapat dibatalkan, namun bisa dibungkus atau dialihkan.
				</p>
				<button
					type="submit"
					disabled={submitting || !stockCheck.valid}
					aria-describedby={complete || !stockCheck.valid ? undefined : 'checkout-note'}
					class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 font-display text-lg font-semibold transition-[transform,box-shadow,background-color] duration-150 {complete &&
					stockCheck.valid
						? 'bg-primary text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)]'
						: 'bg-muted text-muted-foreground shadow-none'} disabled:cursor-not-allowed"
				>
					{#if submitting}
						<Loader2 class="size-5 animate-spin" aria-hidden="true" />
						<span>Membuat Pesanan...</span>
					{:else}
						<span>Lanjut ke Pembayaran · <span class="tabular-nums">{rupiah($cartTotalCents)}</span></span>
					{/if}
				</button>
				{#if !complete && stockCheck.valid}
					<p id="checkout-note" class="mt-2 text-center text-xs text-muted-foreground">
						{$draftOrder.fulfillment === 'delivery'
							? 'Lengkapi nama dan nomor meja untuk lanjut bayar.'
							: 'Lengkapi nama untuk lanjut bayar.'}
					</p>
				{/if}
			</div>
		</form>
	{/if}
</div>
