<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import {
		AlertCircle,
		CheckCircle2,
		Info,
		Loader2,
		Minus,
		Plus,
		Printer,
		Search,
		Trash2,
		UtensilsCrossed,
		X
	} from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import TablePicker from '$lib/components/TablePicker.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { dateTimeOf, queueLabel, rupiah, tableLabel } from '$lib/format';
	import { computeStockHelper, lowStockLabel, validateLinesStock } from '$lib/stock';
	import { wsClient } from '$lib/ws';
	import type { Addon, AdminMenuItem, Fulfillment, Order, PayMethod } from '$lib/types';

	let { data } = $props();

	const menuRes = createAsyncResource(() => data.menu);

	interface PosLine {
		key: string;
		menuItem: AdminMenuItem;
		addons: Addon[];
		qty: number;
	}

	let selectedCat = $state('all');
	let search = $state('');
	let lines = $state<PosLine[]>([]);
	let customerName = $state('');
	let fulfillment = $state<Fulfillment>('takeaway');
	let tableId = $state('');
	let note = $state('');
	let payMethod = $state<PayMethod>('cash');
	let cashReceived = $state<number>(0);

	// Addon picker
	let pickerItem = $state<AdminMenuItem | null>(null);
	let pickerAddonIds = $state<string[]>([]);

	let submitting = $state(false);
	let errorMsg = $state('');
	let receiptOrder = $state<Order | null>(null);

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated') {
				invalidate('app:pos-menu');
			}
		});
		return () => unsub();
	});

	let totalCents = $derived(
		lines.reduce((s, l) => {
			const u = l.menuItem.price_cents + l.addons.reduce((a, x) => a + x.price_cents, 0);
			return s + u * l.qty;
		}, 0)
	);

	let changeCents = $derived(Math.max(0, (cashReceived || totalCents) - totalCents));

	function addLine(menuItem: AdminMenuItem, addons: Addon[]) {
		const key = [menuItem.id, ...addons.map((a) => a.id).sort()].join('+');
		const idx = lines.findIndex((l) => l.key === key);
		if (idx >= 0) {
			lines[idx].qty += 1;
			lines = [...lines];
		} else {
			lines = [...lines, { key, menuItem, addons, qty: 1 }];
		}
	}

	function setLineQty(key: string, qty: number) {
		if (qty <= 0) {
			lines = lines.filter((l) => l.key !== key);
		} else {
			lines = lines.map((l) => (l.key === key ? { ...l, qty } : l));
		}
	}

	async function submitPos(e: Event, menus: AdminMenuItem[], addons: Addon[]) {
		e.preventDefault();
		errorMsg = '';

		if (lines.length === 0) {
			errorMsg = 'Pilih minimal 1 menu.';
			return;
		}
		const check = validateLinesStock(lines, menus, addons);
		if (!check.valid) {
			errorMsg = 'Stok tidak mencukupi untuk pesanan ini.';
			return;
		}
		const resolvedName = customerName.trim() || 'Pelanggan Kasir';
		if (fulfillment === 'delivery' && !tableId.trim()) {
			errorMsg = 'Pilih meja untuk antar ke meja.';
			return;
		}
		const paidCash = payMethod === 'cash' ? cashReceived || totalCents : undefined;
		if (payMethod === 'cash' && paidCash !== undefined && paidCash < totalCents) {
			errorMsg = 'Uang tunai kurang dari total pesanan.';
			return;
		}

		submitting = true;
		try {
			const ord = await apiFetch<Order>('/api/pos/orders', {
				method: 'POST',
				auth: true,
				body: JSON.stringify({
					customer_name: resolvedName,
					table_id: fulfillment === 'delivery' ? tableId.trim() : '',
					fulfillment,
					note: note.trim(),
					pay_method: payMethod,
					cash_received_cents: paidCash,
					lines: lines.map((l) => ({
						menu_item_id: l.menuItem.id,
						addon_ids: l.addons.map((a) => a.id),
						qty: l.qty
					}))
				})
			});
			receiptOrder = ord;
			lines = [];
			customerName = '';
			note = '';
			tableId = '';
			cashReceived = 0;
			await Promise.all([invalidate('app:pos-menu'), invalidate('app:owner-badges')]);
		} catch (err) {
			errorMsg = err instanceof ApiError ? err.message : 'Gagal membuat pesanan POS.';
		} finally {
			submitting = false;
		}
	}
</script>

<main class="no-print flex-1 p-4 lg:p-6">
	{#if menuRes.loading}
		<Skeleton variant="menu" count={6} />
	{:else if menuRes.error}
		<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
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
		<div class="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[1fr_380px]">
			<!-- Left: Menu Selection -->
			<section class="flex flex-col gap-4">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h1 class="font-display text-2xl font-bold">Kasir POS</h1>
					<div class="relative w-full sm:w-64">
						<Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
						<input
							type="search"
							bind:value={search}
							placeholder="Cari menu..."
							class="h-10 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm"
						/>
					</div>
				</div>

				{#await data.categories then cats}
					<div class="no-scrollbar flex gap-2 overflow-x-auto pb-1">
						<button
							type="button"
							onclick={() => (selectedCat = 'all')}
							class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold {selectedCat === 'all'
								? 'bg-primary text-on-primary'
								: 'bg-card ring-1 ring-border'}"
						>
							Semua
						</button>
						{#each cats as c}
							<button
								type="button"
								onclick={() => (selectedCat = c.slug)}
								class="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold {selectedCat === c.slug
									? 'bg-primary text-on-primary'
									: 'bg-card ring-1 ring-border'}"
							>
								{c.label}
							</button>
						{/each}
					</div>
				{/await}

				<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
					{#each items as item}
						{@const soldOut = stock.out('menu', item.id)}
						{@const left = stock.left('menu', item.id)}
						{@const low = lowStockLabel(left)}
						{@const disabled = soldOut || left <= 0}
						<button
							type="button"
							{disabled}
							onclick={() => {
								if (item.has_addons) {
									pickerItem = item;
									pickerAddonIds = [];
								} else {
									addLine(item, []);
								}
							}}
							class="relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm transition hover:border-primary disabled:cursor-not-allowed disabled:opacity-60"
						>
							<div class="relative aspect-[16/10] w-full overflow-hidden bg-muted">
								{#if item.image_url}
									<img
										src={item.image_url}
										alt={item.name}
										class="h-full w-full object-cover {soldOut ? 'grayscale' : ''}"
									/>
								{:else}
									<div class="grid h-full w-full place-items-center text-primary/40">
										<UtensilsCrossed class="size-6" />
									</div>
								{/if}
								{#if soldOut}
									<span class="absolute bottom-1.5 left-1.5 inline-flex items-center whitespace-nowrap rounded-md bg-foreground/85 px-2 py-0.5 text-[11px] font-bold text-white">
										Habis
									</span>
								{:else if low !== null}
									<span class="absolute bottom-1.5 left-1.5 inline-flex items-center whitespace-nowrap rounded-md bg-waiting-soft px-2 py-0.5 text-[11px] font-bold text-waiting">
										Sisa {low}
									</span>
								{/if}
							</div>
							<div class="p-3">
								<p class="line-clamp-1 font-display text-sm font-bold">{item.name}</p>
								<p class="mt-0.5 text-xs font-extrabold text-primary-strong">
									{rupiah(item.price_cents)}
								</p>
							</div>
						</button>
					{/each}
				</div>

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
					{@const canAdd = stock.room(currentPicker.id, activeIds) >= 1}
					<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
						<div class="w-full max-w-md rounded-3xl bg-card p-5 shadow-2xl">
							<div class="flex items-center justify-between">
								<h2 class="font-display text-lg font-bold">{currentPicker.name}</h2>
								<button type="button" onclick={() => (pickerItem = null)}>
									<X class="size-5" />
								</button>
							</div>
							<div class="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto">
								{#each eligible as a}
									{@const checked = activeIds.includes(a.id)}
									{@const shared = Boolean(a.shared_stock_role)}
									{@const aLeft = stock.left('addon', a.id)}
									{@const aOut =
										!checked &&
										(shared
											? stock.room(currentPicker.id, [...activeIds, a.id]) < 1
											: aLeft <= 0)}
									{@const aLow = shared ? null : lowStockLabel(aLeft)}
									<label
										class="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm {aOut
											? 'cursor-not-allowed bg-muted/60 text-muted-foreground'
											: 'cursor-pointer'}"
									>
										<span class="flex items-center gap-2 font-bold">
											<input
												type="checkbox"
												{checked}
												disabled={aOut}
												onchange={() =>
													(pickerAddonIds = checked
														? pickerAddonIds.filter((x) => x !== a.id)
														: [...pickerAddonIds, a.id])}
											/>
											<span>{a.name}</span>
											{#if aLow !== null && !aOut}
												<span class="text-xs text-waiting">Sisa {aLow}</span>
											{/if}
										</span>
										{#if aOut}
											<span class="rounded bg-foreground/85 px-1.5 py-0.5 text-[11px] font-bold text-white">Habis</span>
										{:else}
											<span class="font-bold text-primary">+{rupiah(a.price_cents)}</span>
										{/if}
									</label>
								{/each}
							</div>
							<button
								type="button"
								disabled={!canAdd}
								onclick={() => {
									addLine(
										currentPicker,
										eligible.filter((a) => activeIds.includes(a.id))
									);
									pickerItem = null;
								}}
								class="mt-4 min-h-11 w-full rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-50"
							>
								Tambahkan ke Pesanan
							</button>
						</div>
					</div>
				{/if}
			</section>

			<!-- Right: POS Ticket -->
			<aside class="flex h-fit flex-col gap-4 rounded-3xl border border-border bg-card p-4 shadow-sm">
				<h2 class="font-display text-lg font-bold">Pesanan POS</h2>

				<form onsubmit={(e) => submitPos(e, menu.items, menu.addons)} class="flex flex-col gap-3.5">
					<div class="flex max-h-56 flex-col gap-2 overflow-y-auto">
						{#if lines.length === 0}
							<p class="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
								Ketuk menu di sebelah kiri untuk menambahkan item.
							</p>
						{:else}
							{#each lines as l}
								{@const unit = l.menuItem.price_cents + l.addons.reduce((s, a) => s + a.price_cents, 0)}
								{@const room = stock.room(
									l.menuItem.id,
									l.addons.map((a) => a.id)
								)}
								<div class="flex items-center justify-between gap-2 rounded-xl bg-background p-2.5 text-xs">
									<div class="min-w-0 flex-1">
										<p class="truncate font-bold">{l.menuItem.name}</p>
										{#if l.addons.length > 0}
											<p class="truncate text-[11px] text-muted-foreground">
												+{l.addons.map((a) => a.name).join(', ')}
											</p>
										{/if}
										<p class="font-bold text-primary">{rupiah(unit * l.qty)}</p>
									</div>
									<div class="flex items-center gap-1">
										<button
											type="button"
											onclick={() => setLineQty(l.key, l.qty - 1)}
											class="grid size-7 place-items-center rounded-lg bg-card ring-1 ring-border"
										>
											<Minus class="size-3" />
										</button>
										<span class="min-w-5 text-center font-bold">{l.qty}</span>
										<button
											type="button"
											disabled={room <= 0}
											onclick={() => setLineQty(l.key, l.qty + 1)}
											class="grid size-7 place-items-center rounded-lg bg-primary text-on-primary disabled:bg-muted disabled:text-muted-foreground"
										>
											<Plus class="size-3" />
										</button>
										<button
											type="button"
											onclick={() => setLineQty(l.key, 0)}
											class="grid size-7 place-items-center text-muted-foreground hover:text-primary"
										>
											<Trash2 class="size-3.5" />
										</button>
									</div>
								</div>
							{/each}
						{/if}
					</div>

					<input
						type="text"
						bind:value={customerName}
						placeholder="Nama pelanggan (opsional)"
						class="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"
					/>

					<div class="grid grid-cols-3 gap-1.5 text-xs font-bold">
						{#each [
							{ id: 'takeaway', label: 'Bungkus' },
							{ id: 'pickup', label: 'Pick Up' },
							{ id: 'delivery', label: 'Meja' }
						] as f}
							<button
								type="button"
								onclick={() => (fulfillment = f.id as Fulfillment)}
								class="rounded-xl border py-2 {fulfillment === f.id
									? 'border-primary bg-primary/10 text-primary'
									: 'border-border'}"
							>
								{f.label}
							</button>
						{/each}
					</div>

					{#if fulfillment === 'delivery'}
						{#await data.floorPlan then floors}
							<TablePicker {floors} value={tableId} onChange={(id) => (tableId = id)} />
						{/await}
					{/if}

					<input
						type="text"
						bind:value={note}
						placeholder="Catatan (opsional)"
						class="min-h-10 rounded-xl border border-border bg-background px-3 text-xs"
					/>

					<div class="grid grid-cols-2 gap-2 text-xs font-bold">
						<button
							type="button"
							onclick={() => (payMethod = 'cash')}
							class="rounded-xl border py-2.5 {payMethod === 'cash'
								? 'border-primary bg-primary/10 text-primary'
								: 'border-border'}"
						>
							Tunai
						</button>
						<button
							type="button"
							onclick={() => (payMethod = 'qris')}
							class="rounded-xl border py-2.5 {payMethod === 'qris'
								? 'border-primary bg-primary/10 text-primary'
								: 'border-border'}"
						>
							QRIS Kasir
						</button>
					</div>

					{#if payMethod === 'cash'}
						<div class="flex flex-col gap-1.5 rounded-xl bg-background p-3">
							<label for="pos-cash" class="text-xs font-bold">Uang Diterima (Rp)</label>
							<input
								id="pos-cash"
								type="number"
								min="0"
								bind:value={cashReceived}
								placeholder={String(totalCents)}
								class="min-h-10 rounded-lg border border-border bg-card px-3 text-sm font-bold"
							/>
							<div class="flex flex-wrap gap-1.5 pt-1">
								{#each [totalCents, 20000, 50000, 100000] as preset}
									{#if preset > 0}
										<button
											type="button"
											onclick={() => (cashReceived = preset)}
											class="rounded-lg bg-card px-2 py-1 text-[11px] font-bold ring-1 ring-border"
										>
											{rupiah(preset)}
										</button>
									{/if}
								{/each}
							</div>
							<p class="mt-1 flex justify-between text-xs font-bold">
								<span>Kembalian:</span>
								<span class="text-done">{rupiah(changeCents)}</span>
							</p>
						</div>
					{:else}
						<div class="flex items-start gap-2 rounded-xl bg-background p-3 text-xs text-muted-foreground">
							<Info class="mt-0.5 size-4 shrink-0 text-primary" />
							<span>Pelanggan scan stiker QRIS fisik di meja kasir. Pesanan langsung ditandai lunas &amp; masuk dapur.</span>
						</div>
					{/if}

					{#if !stockCheck.valid}
						<div class="flex items-start gap-2 rounded-xl bg-primary/10 p-3 text-xs font-bold text-primary-strong">
							<AlertCircle class="mt-0.5 size-4 shrink-0" />
							<span>
								Stok kurang: {stockCheck.shortages.map((s) => `${s.name} (sisa ${s.available})`).join(', ')}
							</span>
						</div>
					{/if}

					<div class="flex items-center justify-between border-t border-border pt-3">
						<span class="text-sm font-bold text-muted-foreground">Total</span>
						<span class="font-display text-xl font-bold text-primary-strong">
							{rupiah(totalCents)}
						</span>
					</div>

					{#if errorMsg}
						<p class="rounded-xl bg-primary/10 px-3 py-2 text-xs font-bold text-primary-strong">
							{errorMsg}
						</p>
					{/if}

					<button
						type="submit"
						disabled={submitting || lines.length === 0 || !stockCheck.valid}
						class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] disabled:opacity-50"
					>
						{#if submitting}
							<Loader2 class="size-5 animate-spin" />
						{/if}
						<span>Buat Pesanan & Cetak</span>
					</button>
				</form>
			</aside>
		</div>
	{/if}
</main>

<!-- Thermal Receipt Modal (Printable) -->
{#if receiptOrder}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:static print:bg-white print:p-0">
		<div class="w-full max-w-sm rounded-3xl bg-card p-5 shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
			<div class="no-print mb-4 flex items-center justify-between">
				<span class="inline-flex items-center gap-1.5 text-sm font-bold text-done">
					<CheckCircle2 class="size-4" /> Pesanan POS Dibuat
				</span>
				<button type="button" onclick={() => (receiptOrder = null)}>
					<X class="size-5" />
				</button>
			</div>

			<div class="rounded-xl border border-dashed border-border bg-white p-4 font-mono text-xs text-black print:border-0">
				{#await data.adminConfig then cfg}
					<p class="text-center text-sm font-bold">{cfg?.store_name || 'Dadar Mercon'}</p>
					{#if cfg?.location}
						<p class="text-center text-[10px]">{cfg.location}</p>
					{/if}
				{/await}
				<hr class="my-2 border-dashed border-black/40" />
				<p>Ref: {receiptOrder.ref}</p>
				<p>Antrean: #{queueLabel(receiptOrder.queue_number)}</p>
				<p>Pelanggan: {receiptOrder.customer_name}</p>
				{#if receiptOrder.table_id}
					<p>Meja: {tableLabel(receiptOrder.table_id)}</p>
				{/if}
				<p>Waktu: {dateTimeOf(receiptOrder.created_at)}</p>
				<hr class="my-2 border-dashed border-black/40" />

				{#each receiptOrder.lines as line}
					<div class="flex justify-between">
						<span>{line.qty}x {line.name}</span>
						<span>{rupiah(line.price_cents * line.qty)}</span>
					</div>
					{#if line.addons.length > 0}
						<p class="pl-3 text-[10px]">+{line.addons.map((a) => a.name).join(', ')}</p>
					{/if}
				{/each}

				<hr class="my-2 border-dashed border-black/40" />
				<div class="flex justify-between font-bold">
					<span>TOTAL</span>
					<span>{rupiah(receiptOrder.total_cents)}</span>
				</div>
				<div class="flex justify-between">
					<span>Bayar ({receiptOrder.pay_method.toUpperCase()})</span>
					<span>
						{rupiah(receiptOrder.cash_received_cents ?? receiptOrder.total_cents)}
					</span>
				</div>
				{#if receiptOrder.cash_change_cents !== null}
					<div class="flex justify-between">
						<span>Kembalian</span>
						<span>{rupiah(receiptOrder.cash_change_cents)}</span>
					</div>
				{/if}
				<hr class="my-2 border-dashed border-black/40" />
				{#await data.adminConfig then cfg}
					<p class="text-center text-[10px]">{cfg?.receipt_footer || ''}</p>
				{/await}
			</div>

			<div class="no-print mt-4 flex gap-2">
				<button
					type="button"
					onclick={() => (receiptOrder = null)}
					class="min-h-11 flex-1 rounded-xl border border-border text-sm font-bold"
				>
					Tutup
				</button>
				<button
					type="button"
					onclick={() => window.print()}
					class="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-on-primary"
				>
					<Printer class="size-4" />
					Cetak Struk
				</button>
			</div>
		</div>
	</div>
{/if}
