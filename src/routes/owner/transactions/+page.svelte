<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		Calendar,
		Check,
		ChevronDown,
		ChevronLeft,
		ChevronRight,
		Download,
		Eye,
		Info,
		Printer,
		Search,
		X,
		ZoomIn,
		ZoomOut
	} from 'lucide-svelte';
	import CustomSelect, { type SelectOption } from '$lib/components/CustomSelect.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { dateTimeOf, queueLabel, rupiah, tableLabel, timeOf } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import type { AdminOrder, Fulfillment } from '$lib/types';

	let { data } = $props();

	type DateRangeFilter = 'today' | '7d' | '30d' | 'all';
	type SourceFilter = 'all' | 'qr' | 'pos';
	type StatusFilter = 'all' | 'done' | 'cancelled';

	const DATE_OPTIONS: SelectOption<DateRangeFilter>[] = [
		{ value: 'today', label: 'Hari Ini' },
		{ value: '7d', label: '7 Hari Terakhir' },
		{ value: '30d', label: '30 Hari Terakhir' },
		{ value: 'all', label: 'Semua Waktu' }
	];

	const SOURCE_OPTIONS: SelectOption<SourceFilter>[] = [
		{ value: 'all', label: 'Semua Sumber' },
		{ value: 'qr', label: 'Online QR' },
		{ value: 'pos', label: 'Kasir POS' }
	];

	const STATUS_OPTIONS: SelectOption<StatusFilter>[] = [
		{ value: 'all', label: 'Semua Status' },
		{ value: 'done', label: 'Selesai' },
		{ value: 'cancelled', label: 'Dibatalkan' }
	];

	const FULFILLMENT_LABEL: Record<Fulfillment, string> = {
		delivery: 'Antar ke Meja',
		pickup: 'Pick Up',
		takeaway: 'Bungkus'
	};

	const SELECT_COMPACT =
		'[&>button]:h-11 [&>button]:min-h-11! [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-background [&>button]:px-3 [&>button]:text-sm';

	let q = $state('');
	let dateRange = $state<DateRangeFilter>('30d');
	let sourceFilter = $state<SourceFilter>('all');
	let statusFilter = $state<StatusFilter>('all');

	let detailOrder = $state<AdminOrder | null>(null);
	let zoomOpen = $state(false);
	let zoomScale = $state<1 | 1.75>(1.75);
	let feeInfoOpen = $state(false);

	// Column filter popovers
	let timeFilterOpen = $state(false);
	let statusFilterOpen = $state(false);
	let timeFilterEl: HTMLDivElement | undefined = $state();
	let statusFilterEl: HTMLDivElement | undefined = $state();

	$effect(() => {
		q = data.filters.q ?? '';
		dateRange = (data.filters.date_range as DateRangeFilter) || '30d';
		sourceFilter = (data.filters.source as SourceFilter) || 'all';
		statusFilter = (data.filters.status as StatusFilter) || 'all';
	});

	$effect(() => {
		if (!timeFilterOpen && !statusFilterOpen) return;
		const onDown = (e: MouseEvent | TouchEvent) => {
			if (timeFilterOpen && timeFilterEl && !timeFilterEl.contains(e.target as Node)) {
				timeFilterOpen = false;
			}
			if (statusFilterOpen && statusFilterEl && !statusFilterEl.contains(e.target as Node)) {
				statusFilterOpen = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				timeFilterOpen = false;
				statusFilterOpen = false;
			}
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('touchstart', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('touchstart', onDown);
			document.removeEventListener('keydown', onKey);
		};
	});

	const filterKey = $derived(JSON.stringify(data.filters));
	const ordersRes = createAsyncResource(
		() => data.orders,
		() => filterKey
	);
	const configRes = createAsyncResource(() => data.config);

	function applyFilters(next: {
		q?: string;
		date_range?: DateRangeFilter;
		source?: SourceFilter;
		status?: StatusFilter;
		page?: number;
	} = {}) {
		const p = new URLSearchParams();
		const qVal = (next.q ?? q).trim();
		const dr = next.date_range ?? dateRange;
		const src = next.source ?? sourceFilter;
		const st = next.status ?? statusFilter;
		const pg = next.page ?? 1;

		if (qVal) p.set('q', qVal);
		if (dr !== '30d') p.set('date_range', dr);
		if (src !== 'all') p.set('source', src);
		if (st !== 'all') p.set('status', st);
		if (pg > 1) p.set('page', String(pg));

		const qs = p.toString();
		goto(qs ? `/owner/transactions?${qs}` : '/owner/transactions', {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	function locationOf(o: AdminOrder): string {
		return o.fulfillment === 'delivery' && o.table_id
			? tableLabel(o.table_id)
			: FULFILLMENT_LABEL[o.fulfillment];
	}

	function lineLabel(l: AdminOrder['lines'][number]): string {
		return l.addons.length > 0 ? `${l.name} (+${l.addons.map((a) => a.name).join(', ')})` : l.name;
	}

	function orderQty(ord: AdminOrder): number {
		return ord.lines.reduce((s, l) => s + l.qty, 0);
	}

	function calcOrderFee(ord: AdminOrder, feePerQty: number, freeThreshold: number): number {
		if (ord.status !== 'done') return 0;
		const qty = orderQty(ord);
		return qty > freeThreshold ? 0 : qty * feePerQty;
	}

	function handleExportCsv(items: AdminOrder[]) {
		const headers = [
			'No Antrean',
			'Kode Referensi',
			'Waktu',
			'Sumber',
			'Nama Pemesan',
			'Pengambilan / Meja',
			'Item Pesanan',
			'Metode Bayar',
			'Total (Rp)',
			'Estimasi Profit (Rp)',
			'Status'
		];

		const rows = items.map((o) => {
			const cancelled = o.status === 'cancelled';
			const loc =
				o.fulfillment === 'delivery' && o.table_id
					? `${FULFILLMENT_LABEL[o.fulfillment]} (${tableLabel(o.table_id)})`
					: FULFILLMENT_LABEL[o.fulfillment];
			const itemsText = o.lines.map((l) => `${l.qty}x ${lineLabel(l)}`).join('; ');
			return [
				`#${queueLabel(o.queue_number)}`,
				o.ref,
				dateTimeOf(o.created_at),
				o.source === 'qr' ? 'Online QR' : 'Kasir POS',
				o.customer_name,
				loc,
				itemsText,
				o.pay_method === 'cash' ? 'Tunai' : 'QRIS',
				String(cancelled ? 0 : o.total_cents),
				String(cancelled ? 0 : o.profit_cents),
				cancelled ? `Dibatalkan (${o.cancel_reason || 'Kasir'})` : 'Selesai'
			];
		});

		const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
		const csvContent =
			'\uFEFF' +
			[headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

		const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `riwayat-transaksi-dadar-mercon-${new Date().toISOString().slice(0, 10)}.csv`;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);

		toast.success(`${items.length} baris transaksi berhasil diekspor ke CSV.`);
	}
</script>

<main class="no-print flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-3">
		{#if ordersRes.loading}
			<Skeleton variant="transactions" />
		{:else if ordersRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat transaksi: {ordersRes.error instanceof Error
					? ordersRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if ordersRes.data}
			{@const res = ordersRes.data}
			{@const cfg = configRes.data}
			{@const doneItems = res.items.filter((o) => o.status === 'done')}
			{@const cancelCount = res.items.filter((o) => o.status === 'cancelled').length}
			{@const totalRevenue = doneItems.reduce(
				(s, o) => s + o.total_cents - o.refund_amount_cents,
				0
			)}
			{@const totalProfit = doneItems.reduce((s, o) => s + o.profit_cents, 0)}
			{@const feePerQty = cfg?.platform_fee_per_qty_cents ?? 500}
			{@const freeThreshold = cfg?.platform_free_threshold_qty ?? 5}
			{@const isTrial = cfg?.platform_is_trial ?? true}
			{@const simFeeTotal = doneItems.reduce(
				(s, o) => s + calcOrderFee(o, feePerQty, freeThreshold),
				0
			)}
			{@const totalPages = Math.max(1, Math.ceil(res.total / res.per_page))}

			<!-- RINGKASAN HASIL FILTER -->
			<dl class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Selesai</dt>
					<dd class="truncate font-display text-lg font-bold text-foreground tabular-nums">
						{doneItems.length}
					</dd>
				</div>
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Dibatalkan</dt>
					<dd class="truncate font-display text-lg font-bold text-primary-strong tabular-nums">
						{cancelCount}
					</dd>
				</div>
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Omzet</dt>
					<dd class="truncate font-display text-lg font-bold text-foreground tabular-nums">
						{rupiah(totalRevenue)}
					</dd>
				</div>
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Profit Bersih</dt>
					<dd class="truncate font-display text-lg font-bold text-done tabular-nums">
						{rupiah(totalProfit)}
					</dd>
				</div>
				<button
					type="button"
					onclick={() => (feeInfoOpen = true)}
					aria-haspopup="dialog"
					class="min-w-0 cursor-pointer rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40 max-md:col-span-2 md:max-lg:col-span-1"
				>
					<div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
						<span class="flex items-center gap-1 text-xs font-bold whitespace-nowrap text-muted-foreground">
							<span>Biaya Layanan</span>
							<Info class="size-3.5 shrink-0" aria-hidden="true" />
						</span>
						<span
							class="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold whitespace-nowrap {isTrial
								? 'bg-done-soft text-done'
								: 'bg-waiting-soft text-waiting'}"
						>
							{isTrial ? 'Uji Coba · Gratis' : 'Tarif Aktif'}
						</span>
					</div>
					<p class="truncate font-display text-lg font-bold text-foreground tabular-nums">
						{rupiah(simFeeTotal)}
					</p>
					<p class="text-xs font-semibold text-balance text-muted-foreground tabular-nums">
						Simulasi {rupiah(feePerQty)}/item · {isTrial ? 'Rp0 ditagihkan' : 'Ditagih harian'}
					</p>
				</button>
			</dl>

			<!-- TABEL TRANSAKSI -->
			<section aria-label="Tabel transaksi" class="rounded-lg border border-border bg-card">
				<!-- Table Bar: Search + Source Select + Ekspor CSV -->
				<form
					onsubmit={(e) => {
						e.preventDefault();
						applyFilters({ page: 1 });
					}}
					class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3"
				>
					<div class="flex flex-wrap items-center gap-3">
						<div class="relative w-56 sm:w-64">
							<Search
								class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
								aria-hidden="true"
							/>
							<input
								id="tx-search"
								type="search"
								aria-label="Cari antrean, kode referensi, atau nama pemesan"
								bind:value={q}
								oninput={() => applyFilters({ q, page: 1 })}
								placeholder="Cari #antrean, DM-, nama..."
								class="h-11 w-full rounded-md border border-border bg-background pr-3 pl-9 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none sm:text-sm"
							/>
						</div>
						<div class="w-44 {SELECT_COMPACT}">
							<CustomSelect
								id="tx-source"
								ariaLabel="Filter sumber transaksi"
								bind:value={sourceFilter}
								options={SOURCE_OPTIONS}
								onchange={(v) => applyFilters({ source: v, page: 1 })}
							/>
						</div>
						<button
							type="button"
							disabled={res.items.length === 0}
							onclick={() => handleExportCsv(res.items)}
							class="inline-flex h-11 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
						>
							<Download class="size-4" aria-hidden="true" />
							Ekspor CSV
						</button>
					</div>
				</form>

				<!-- Mobile Filters (Waktu & Status) -->
				<div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 md:hidden">
					<div class="min-w-0 flex-1 {SELECT_COMPACT}">
						<CustomSelect
							id="tx-date-range"
							ariaLabel="Filter rentang tanggal"
							bind:value={dateRange}
							options={DATE_OPTIONS}
							onchange={(v) => applyFilters({ date_range: v, page: 1 })}
						>
							{#snippet leadingIcon()}
								<Calendar class="size-4" aria-hidden="true" />
							{/snippet}
						</CustomSelect>
					</div>
					<div class="min-w-0 flex-1 {SELECT_COMPACT}">
						<CustomSelect
							id="tx-status"
							ariaLabel="Filter status transaksi"
							bind:value={statusFilter}
							options={STATUS_OPTIONS}
							onchange={(v) => applyFilters({ status: v, page: 1 })}
						/>
					</div>
					<p class="w-full text-xs font-bold text-muted-foreground tabular-nums">
						{res.total} transaksi
					</p>
				</div>

				{#if res.items.length === 0}
					<div class="px-4 py-12 text-center font-display text-base font-bold text-muted-foreground">
						Tidak ada transaksi
					</div>
				{:else}
					<!-- TABLET & DESKTOP (>=768px) -->
					<div class="hidden md:block">
						<table class="w-full table-fixed border-collapse text-left text-sm">
							<thead>
								<tr class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground uppercase">
									<th class="w-[17%] px-4 py-3">Antrean</th>
									<th class="w-[14%] px-3 py-2">
										<div bind:this={timeFilterEl} class="relative inline-block normal-case">
											<button
												type="button"
												onclick={() => {
													timeFilterOpen = !timeFilterOpen;
													statusFilterOpen = false;
												}}
												aria-haspopup="listbox"
												aria-expanded={timeFilterOpen}
												class="-ml-2 inline-flex h-11 items-center gap-2 rounded-md px-2 text-xs font-extrabold tracking-normal uppercase transition-colors hover:bg-muted {timeFilterOpen
													? 'bg-muted text-foreground'
													: ''}"
											>
												Waktu
												<ChevronDown
													class="size-3.5 transition-transform duration-150 {timeFilterOpen
														? 'rotate-180'
														: ''}"
													aria-hidden="true"
												/>
											</button>
											{#if timeFilterOpen}
												<ul
													role="listbox"
													aria-label="Pilihan Waktu"
													class="absolute top-full left-0 z-40 mt-1 w-48 rounded-lg border border-border bg-card p-1 shadow-sm"
												>
													{#each DATE_OPTIONS as opt (opt.value)}
														{@const selected = opt.value === dateRange}
														<li>
															<button
																type="button"
																role="option"
																aria-selected={selected}
																onclick={() => {
																	timeFilterOpen = false;
																	applyFilters({ date_range: opt.value, page: 1 });
																}}
																class="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm font-semibold normal-case transition-colors {selected
																	? 'bg-primary/10 text-primary'
																	: 'text-foreground hover:bg-background'}"
															>
																{opt.label}
																{#if selected}
																	<Check class="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />
																{/if}
															</button>
														</li>
													{/each}
												</ul>
											{/if}
										</div>
									</th>
									<th class="w-[19%] px-3 py-3">Pemesan</th>
									<th class="hidden px-3 py-3 xl:table-cell">Item</th>
									<th class="w-[16%] px-3 py-3 text-right">Total</th>
									<th class="w-[12%] px-3 py-2">
										<div bind:this={statusFilterEl} class="relative inline-block normal-case">
											<button
												type="button"
												onclick={() => {
													statusFilterOpen = !statusFilterOpen;
													timeFilterOpen = false;
												}}
												aria-haspopup="listbox"
												aria-expanded={statusFilterOpen}
												class="-ml-2 inline-flex h-11 items-center gap-2 rounded-md px-2 text-xs font-extrabold tracking-normal uppercase transition-colors hover:bg-muted {statusFilterOpen
													? 'bg-muted text-foreground'
													: ''}"
											>
												Status
												<ChevronDown
													class="size-3.5 transition-transform duration-150 {statusFilterOpen
														? 'rotate-180'
														: ''}"
													aria-hidden="true"
												/>
											</button>
											{#if statusFilterOpen}
												<ul
													role="listbox"
													aria-label="Pilihan Status"
													class="absolute top-full left-0 z-40 mt-1 w-48 rounded-lg border border-border bg-card p-1 shadow-sm"
												>
													{#each STATUS_OPTIONS as opt (opt.value)}
														{@const selected = opt.value === statusFilter}
														<li>
															<button
																type="button"
																role="option"
																aria-selected={selected}
																onclick={() => {
																	statusFilterOpen = false;
																	applyFilters({ status: opt.value, page: 1 });
																}}
																class="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm font-semibold normal-case transition-colors {selected
																	? 'bg-primary/10 text-primary'
																	: 'text-foreground hover:bg-background'}"
															>
																{opt.label}
																{#if selected}
																	<Check class="size-4 shrink-0" strokeWidth={3} aria-hidden="true" />
																{/if}
															</button>
														</li>
													{/each}
												</ul>
											{/if}
										</div>
									</th>
									<th class="w-40 px-3 py-3 text-right">
										<span class="text-xs font-bold tracking-normal whitespace-nowrap text-muted-foreground normal-case tabular-nums">
											{res.total} transaksi
										</span>
										<span class="sr-only"> · Detail</span>
									</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border">
								{#each res.items as o (o.id)}
									{@const cancelled = o.status === 'cancelled'}
									<tr
										onclick={() => {
											detailOrder = o;
											zoomOpen = false;
										}}
										class="cursor-pointer transition-colors hover:bg-background"
									>
										<td class="px-4 py-3 align-top tabular-nums">
											<span class="font-display text-base font-bold text-foreground">
												#{queueLabel(o.queue_number)}
											</span>
											<span class="block truncate font-mono text-xs font-semibold text-muted-foreground">
												{o.ref}
											</span>
										</td>
										<td class="px-3 py-3 align-top text-xs font-semibold text-muted-foreground tabular-nums">
											{dateTimeOf(o.created_at)}
										</td>
										<td class="px-3 py-3 align-top">
											<span class="block truncate font-bold text-foreground">
												{o.customer_name}
											</span>
											<span class="block truncate text-xs font-semibold text-muted-foreground">
												{o.source === 'qr' ? 'Online QR' : 'Kasir POS'} · {locationOf(o)}
											</span>
										</td>
										<td class="hidden px-3 py-3 align-top xl:table-cell">
											<p class="line-clamp-2 text-xs font-semibold text-foreground">
												{o.lines.map((l) => `${l.qty}× ${lineLabel(l)}`).join(', ')}
											</p>
										</td>
										<td class="px-3 py-3 text-right align-top tabular-nums">
											<span
												class="block font-display text-base font-bold {cancelled
													? 'text-muted-foreground line-through'
													: 'text-foreground'}"
											>
												{rupiah(o.total_cents)}
											</span>
											<span class="block truncate text-xs font-bold text-muted-foreground">
												{o.pay_method === 'cash' ? 'Tunai' : 'QRIS'}
												{#if !cancelled}
													<span class="text-done"> · +{rupiah(o.profit_cents)}</span>
												{/if}
											</span>
										</td>
										<td class="px-3 py-3 align-top">
											<span
												class="inline-block rounded-md px-2 py-0.5 text-xs font-extrabold whitespace-nowrap {cancelled
													? 'bg-primary/10 text-primary-strong'
													: 'bg-done-soft text-done'}"
											>
												{cancelled ? 'Dibatalkan' : 'Selesai'}
											</span>
										</td>
										<td class="px-3 py-2 text-right align-top">
											<button
												type="button"
												onclick={(e) => {
													e.stopPropagation();
													detailOrder = o;
													zoomOpen = false;
												}}
												class="inline-grid size-11 place-items-center rounded-lg text-primary transition-colors hover:bg-primary/10"
												aria-label="Detail transaksi #{queueLabel(o.queue_number)} {o.customer_name}"
											>
												<Eye class="size-5" aria-hidden="true" />
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<!-- MOBILE (<768px) -->
					<div class="md:hidden">
						<ul class="divide-y divide-border">
							{#each res.items as o (o.id)}
								{@const cancelled = o.status === 'cancelled'}
								<li>
									<button
										type="button"
										onclick={() => {
											detailOrder = o;
											zoomOpen = false;
										}}
										class="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors active:bg-background"
									>
										<div class="flex items-center justify-between gap-2">
											<div class="flex min-w-0 items-baseline gap-2">
												<span class="shrink-0 font-display text-lg font-bold text-foreground tabular-nums">
													#{queueLabel(o.queue_number)}
												</span>
												<span class="truncate font-display text-base font-bold text-foreground">
													{o.customer_name}
												</span>
											</div>
											<span
												class="inline-block rounded-md px-2 py-0.5 text-xs font-extrabold whitespace-nowrap {cancelled
													? 'bg-primary/10 text-primary-strong'
													: 'bg-done-soft text-done'}"
											>
												{cancelled ? 'Dibatalkan' : 'Selesai'}
											</span>
										</div>
										<p class="truncate text-xs font-semibold text-muted-foreground tabular-nums">
											{o.source === 'qr' ? 'Online QR' : 'Kasir POS'} · {locationOf(o)} · {dateTimeOf(o.created_at)}
										</p>
										<p class="line-clamp-1 text-xs font-semibold text-muted-foreground">
											{o.lines.map((l) => `${l.qty}× ${lineLabel(l)}`).join(', ')}
										</p>
										<div class="flex items-baseline justify-between gap-2 tabular-nums">
											<span
												class="font-display text-base font-bold {cancelled
													? 'text-muted-foreground line-through'
													: 'text-foreground'}"
											>
												{rupiah(o.total_cents)}
												<span class="ml-2 text-xs font-bold text-muted-foreground">
													{o.pay_method === 'cash' ? 'Tunai' : 'QRIS'}
												</span>
											</span>
											{#if !cancelled}
												<span class="text-xs font-bold text-done">
													+{rupiah(o.profit_cents)}
												</span>
											{/if}
										</div>
									</button>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</section>

			<!-- PAGINASI -->
			{#if res.total > 0}
				<nav
					aria-label="Navigasi halaman transaksi"
					class="flex items-center justify-between gap-3"
				>
					<p class="min-w-0 text-xs font-bold text-muted-foreground tabular-nums">
						{(res.page - 1) * res.per_page + 1}–{Math.min(res.page * res.per_page, res.total)} dari {res.total}
					</p>
					<div class="flex shrink-0 items-center gap-1">
						<button
							type="button"
							disabled={res.page <= 1}
							onclick={() => applyFilters({ page: Math.max(1, res.page - 1) })}
							class="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-card px-3 text-sm font-bold text-foreground transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-45"
							aria-label="Halaman sebelumnya"
						>
							<ChevronLeft class="size-4" aria-hidden="true" />
							<span class="hidden sm:inline">Sebelumnya</span>
						</button>
						<span class="px-2 font-display text-sm font-bold text-foreground tabular-nums">
							{res.page} / {totalPages}
						</span>
						<button
							type="button"
							disabled={res.page >= totalPages}
							onclick={() => applyFilters({ page: Math.min(totalPages, res.page + 1) })}
							class="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-card px-3 text-sm font-bold text-foreground transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-45"
							aria-label="Halaman berikutnya"
						>
							<span class="hidden sm:inline">Berikutnya</span>
							<ChevronRight class="size-4" aria-hidden="true" />
						</button>
					</div>
				</nav>
			{/if}

			{#if feeInfoOpen}
				<div
					class="fixed inset-0 z-50 grid place-items-center bg-foreground/60 p-4"
					role="dialog"
					aria-modal="true"
					aria-labelledby="fee-info-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && (feeInfoOpen = false)}
					onclick={() => (feeInfoOpen = false)}
				>
					<div
						class="w-full max-w-md rounded-xl border border-border bg-card p-5"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<span class="grid size-11 place-items-center rounded-lg bg-done-soft text-done">
							<Info class="size-5" aria-hidden="true" />
						</span>
						<h2 id="fee-info-title" class="mt-3 text-xl font-bold">
							{isTrial
								? 'Biaya Layanan Belum Aktif (Masa Uji Coba)'
								: 'Rincian Biaya Layanan Platform'}
						</h2>
						<p class="mt-1 text-sm text-muted-foreground">
							{#if isTrial}
								Saat ini kedai masih dalam masa uji coba gratis, sehingga biaya layanan tidak
								ditagihkan dan tidak memotong profit bersih Anda.
							{:else}
								Tarif platform {rupiah(feePerQty)} per qty item pada pesanan selesai. Pesanan dengan
								total qty lebih dari {freeThreshold} item dibebaskan biaya (Rp0).
							{/if}
						</p>
						<dl class="mt-4 space-y-2 rounded-lg border border-border bg-muted/50 p-3.5 text-sm tabular-nums">
							<div class="flex items-baseline justify-between gap-3">
								<dt class="text-muted-foreground">Transaksi Selesai (halaman ini)</dt>
								<dd class="text-right font-bold text-foreground">{doneItems.length} transaksi</dd>
							</div>
							<div class="flex items-baseline justify-between gap-3">
								<dt class="text-muted-foreground">Tarif per Item</dt>
								<dd class="text-right font-bold text-foreground">
									{rupiah(feePerQty)} (gratis &gt;{freeThreshold} item)
								</dd>
							</div>
							<div class="flex items-baseline justify-between gap-3">
								<dt class="text-muted-foreground">Total Simulasi Periode Ini</dt>
								<dd class="text-right font-bold text-foreground">{rupiah(simFeeTotal)}</dd>
							</div>
							<div class="flex items-baseline justify-between gap-3">
								<dt class="text-muted-foreground">Tagihan Saat Ini</dt>
								<dd class="text-right font-bold text-done">
									{isTrial ? 'Rp0 (Gratis Masa Uji Coba)' : rupiah(simFeeTotal)}
								</dd>
							</div>
						</dl>
						<button
							type="button"
							onclick={() => (feeInfoOpen = false)}
							class="mt-5 inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
						>
							Mengerti
						</button>
					</div>
				</div>
			{/if}
		{/if}
	</div>
</main>

<!-- SLIDE-OVER ARCHIVE DRAWER -->
{#if detailOrder}
	{@const o = detailOrder}
	{@const cancelled = o.status === 'cancelled'}
	{@const cfg = configRes.data}
	<div
		class="fixed inset-0 z-50 flex flex-col justify-end bg-foreground/60 md:flex-row md:justify-end print:static print:bg-white"
		role="dialog"
		aria-modal="true"
		aria-labelledby="tx-detail-title"
		tabindex="-1"
		onkeydown={(e) => {
			if (e.key === 'Escape' && !zoomOpen) detailOrder = null;
		}}
		onclick={() => (detailOrder = null)}
	>
		<div
			class="flex max-h-[92dvh] w-full animate-[sheet-up_180ms_ease-out] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card md:h-full md:max-h-none md:max-w-lg md:animate-none md:rounded-none md:border-t-0 md:border-l print:max-h-none print:max-w-none print:border-0"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="no-print flex shrink-0 items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
				<div>
					<div class="flex items-center gap-2">
						<h2 id="tx-detail-title" class="text-xl font-bold tabular-nums">
							Arsip #{queueLabel(o.queue_number)}
						</h2>
						<span
							class="rounded-full px-3 py-0.5 text-xs font-extrabold {cancelled
								? 'bg-primary/10 text-primary-strong'
								: 'bg-done-soft text-done'}"
						>
							{cancelled ? 'Dibatalkan' : 'Selesai'}
						</span>
					</div>
					<p class="text-xs font-bold text-muted-foreground tabular-nums">
						{o.ref} · {o.source === 'qr' ? 'Online QR' : 'Kasir POS'}
					</p>
				</div>
				<button
					type="button"
					onclick={() => (detailOrder = null)}
					class="grid size-11 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
					aria-label="Tutup arsip transaksi"
				>
					<X class="size-5" aria-hidden="true" />
				</button>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 print:p-0">
				{#if cancelled}
					<div class="rounded-2xl border border-primary/35 bg-primary/10 p-4 text-xs font-bold text-primary-strong">
						Alasan pembatalan: {o.cancel_reason || 'Dibatalkan oleh kasir'}
					</div>
				{/if}

				<div class="rounded-2xl border-2 border-dashed border-border bg-white p-4 font-mono text-sm leading-relaxed text-foreground tabular-nums print:border-0">
					<div class="text-center">
						<p class="text-sm font-extrabold uppercase">{cfg?.store_name || 'Dadar Mercon'}</p>
						<p class="text-xs text-muted-foreground">{cfg?.location || ''}</p>
					</div>

					<div class="my-3 space-y-0.5 border-t border-dashed border-foreground/30 pt-2 text-xs">
						<div class="flex justify-between">
							<span>No. Antrean</span>
							<span class="font-bold">#{queueLabel(o.queue_number)}</span>
						</div>
						<div class="flex justify-between">
							<span>Referensi</span>
							<span class="font-bold">{o.ref}</span>
						</div>
						<div class="flex justify-between">
							<span>Waktu</span>
							<span>{dateTimeOf(o.created_at)}</span>
						</div>
						<div class="flex justify-between">
							<span>Pemesan</span>
							<span class="font-bold">{o.customer_name}</span>
						</div>
						<div class="flex justify-between">
							<span>Pengambilan</span>
							<span class="font-bold">
								{FULFILLMENT_LABEL[o.fulfillment]}
								{o.table_id ? ` (${tableLabel(o.table_id)})` : ''}
							</span>
						</div>
					</div>

					<div class="my-3 space-y-2 border-t border-dashed border-foreground/30 pt-2">
						{#each o.lines as l}
							<div>
								<div class="flex justify-between gap-2 font-bold">
									<span>{l.qty}x {l.name}</span>
									<span>{rupiah(l.price_cents * l.qty)}</span>
								</div>
								{#if l.addons.length > 0}
									<p class="pl-3 text-xs text-muted-foreground">
										+ {l.addons.map((a) => a.name).join(', ')}
									</p>
								{/if}
							</div>
						{/each}
					</div>

					{#if o.note}
						<div class="my-2 border-t border-dashed border-foreground/30 pt-2 text-xs">
							<span class="font-bold">Catatan:</span> {o.note}
						</div>
					{/if}

					<div class="mt-3 space-y-1 border-t-2 border-dashed border-foreground/40 pt-2 text-xs">
						<div class="flex justify-between text-sm font-extrabold">
							<span>TOTAL</span>
							<span>{rupiah(o.total_cents)}</span>
						</div>
						<div class="flex justify-between">
							<span>Pembayaran</span>
							<span class="font-bold uppercase">
								{o.pay_method === 'cash' ? 'TUNAI' : 'QRIS'}
							</span>
						</div>
						{#if o.pay_method === 'cash' && o.cash_received_cents !== null}
							<div class="flex justify-between">
								<span>Tunai Diterima</span>
								<span>{rupiah(o.cash_received_cents)}</span>
							</div>
							<div class="flex justify-between">
								<span>Kembalian</span>
								<span>{rupiah(o.cash_change_cents ?? 0)}</span>
							</div>
						{/if}
					</div>
				</div>

				{#if !cancelled}
					<div class="no-print rounded-2xl border border-border bg-background/75 p-4 text-xs font-semibold tabular-nums">
						<p class="mb-2 font-extrabold text-muted-foreground uppercase">
							Kalkulasi Internal Owner
						</p>
						<div class="flex justify-between">
							<span class="text-muted-foreground">Estimasi Modal Bahan (HPP)</span>
							<span class="font-bold text-foreground">{rupiah(o.hpp_cents)}</span>
						</div>
						<div class="mt-1 flex justify-between">
							<span class="text-muted-foreground">Keuntungan Bersih</span>
							<span class="font-display text-sm font-bold text-done">
								+{rupiah(o.profit_cents)}
							</span>
						</div>
					</div>
				{/if}

				{#if o.proof_url}
					<div class="no-print">
						<div class="mb-2 flex items-center justify-between">
							<p class="text-sm font-bold text-foreground">Arsip Bukti Pembayaran</p>
							<button
								type="button"
								onclick={() => (zoomOpen = true)}
								class="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-bold text-primary"
							>
								<ZoomIn class="size-3.5" aria-hidden="true" />
								Perbesar
							</button>
						</div>
						<button
							type="button"
							onclick={() => (zoomOpen = true)}
							class="block w-full overflow-hidden rounded-2xl border-2 border-border bg-[#2a0a0a] p-3 text-center"
						>
							<img
								src={o.proof_url}
								alt="Arsip bukti bayar {o.customer_name}"
								class="mx-auto max-h-56 w-auto rounded-lg object-contain"
							/>
							{#if o.proof_at}
								<span class="mt-2 block text-xs font-semibold text-white/85 tabular-nums">
									Diunggah {timeOf(o.proof_at)}
								</span>
							{/if}
						</button>
					</div>
				{/if}
			</div>

			<div class="no-print grid shrink-0 grid-cols-2 gap-3 border-t border-border/80 bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
				<button
					type="button"
					onclick={() => window.print()}
					class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-base font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-background"
				>
					<Printer class="size-4" aria-hidden="true" />
					Cetak Struk
				</button>
				<button
					type="button"
					onclick={() => (detailOrder = null)}
					class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
				>
					Tutup
				</button>
			</div>
		</div>
	</div>

	{#if zoomOpen && o.proof_url}
		<div
			class="fixed inset-0 z-[60] flex flex-col bg-black/90"
			role="dialog"
			aria-modal="true"
			aria-label="Perbesar arsip bukti bayar"
			tabindex="-1"
			onkeydown={(e) => e.key === 'Escape' && (zoomOpen = false)}
		>
			<div class="flex items-center justify-between border-b border-white/15 px-4 py-3 text-white">
				<p class="font-display text-base font-bold tabular-nums">
					Arsip Bukti #{queueLabel(o.queue_number)} · {o.ref}
				</p>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => (zoomScale = zoomScale === 1 ? 1.75 : 1)}
						class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white"
					>
						{#if zoomScale > 1}
							<ZoomOut class="size-4" aria-hidden="true" />
						{:else}
							<ZoomIn class="size-4" aria-hidden="true" />
						{/if}
						<span class="tabular-nums">{Math.round(zoomScale * 100)}%</span>
					</button>
					<button
						type="button"
						onclick={() => (zoomOpen = false)}
						class="grid size-11 place-items-center rounded-xl bg-white/15 text-white"
						aria-label="Tutup perbesaran"
					>
						<X class="size-5" aria-hidden="true" />
					</button>
				</div>
			</div>
			<div class="flex-1 overflow-auto p-4">
				<div class="grid min-h-full place-items-center">
					<img
						src={o.proof_url}
						alt="Arsip bukti bayar {o.customer_name}"
						style="width: {Math.round(340 * zoomScale)}px; max-width: none;"
						class="rounded-xl bg-white"
					/>
				</div>
			</div>
		</div>
	{/if}
{/if}
