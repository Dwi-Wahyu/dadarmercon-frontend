<script lang="ts">
	import { fade } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import {
		Calendar,
		ChevronLeft,
		ChevronRight,
		Download,
		Eye,
		Info,
		Printer,
		RotateCcw,
		Search,
		SlidersHorizontal,
		X,
		ZoomIn,
		ZoomOut
	} from 'lucide-svelte';
	import CustomSelect, { type SelectOption } from '$lib/components/CustomSelect.svelte';
	import DrawerHandle from '$lib/components/DrawerHandle.svelte';
	import RangeCalendar from '$lib/components/RangeCalendar.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { apiDownloadBlob } from '$lib/api';
	import { createAsyncResource } from '$lib/async.svelte';
	import { sheetSlide, swipeSheet } from '$lib/drawer';
	import { dateTimeOf, orderCommissionDetail, queueLabel, rupiah, tableLabel, timeOf } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import type { AdminOrder, Fulfillment } from '$lib/types';
	import { formatYmd } from './+page';

	let { data } = $props();

	type DateRangeFilter = 'today' | '7d' | '30d' | 'all' | 'custom';
	type SourceFilter = 'all' | 'qr' | 'pos';
	type StatusFilter = 'all' | 'done' | 'cancelled';

	const DATE_OPTIONS: SelectOption<DateRangeFilter>[] = [
		{ value: 'today', label: 'Hari Ini' },
		{ value: '7d', label: '7 Hari Terakhir' },
		{ value: '30d', label: '30 Hari Terakhir' },
		{ value: 'all', label: 'Semua Waktu' },
		{ value: 'custom', label: 'Custom (Rentang Tanggal)' }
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
		'[&>button]:h-10 [&>button]:min-h-10! [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-background [&>button]:px-3 [&>button]:text-sm';

	let q = $state('');
	let dateRange = $state<DateRangeFilter>('30d');
	let dateFrom = $state('');
	let dateTo = $state('');
	let sourceFilter = $state<SourceFilter>('all');
	let statusFilter = $state<StatusFilter>('all');

	let detailOrder = $state<AdminOrder | null>(null);
	let zoomOpen = $state(false);
	let zoomScale = $state<1 | 1.75>(1.75);
	let feeInfoOpen = $state(false);
	let exporting = $state(false);

	// Filter Lanjutan popover
	let advancedFilterOpen = $state(false);
	let advancedFilterEl: HTMLDivElement | undefined = $state();

	$effect(() => {
		q = data.filters.q ?? '';
		dateRange = (data.filters.date_range as DateRangeFilter) || '30d';
		dateFrom = data.filters.date_from ?? '';
		dateTo = data.filters.date_to ?? '';
		sourceFilter = (data.filters.source as SourceFilter) || 'all';
		statusFilter = (data.filters.status as StatusFilter) || 'all';
	});

	$effect(() => {
		if (!advancedFilterOpen) return;
		const onDown = (e: MouseEvent | TouchEvent) => {
			if (advancedFilterEl && !advancedFilterEl.contains(e.target as Node)) {
				advancedFilterOpen = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				advancedFilterOpen = false;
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

	const activeAdvancedCount = $derived(
		(sourceFilter !== 'all' ? 1 : 0) +
			(statusFilter !== 'all' ? 1 : 0) +
			(dateRange === 'custom' || dateRange === '7d' ? 1 : 0)
	);

	const hasAnyFilter = $derived(
		q.trim() !== '' ||
			sourceFilter !== 'all' ||
			statusFilter !== 'all' ||
			dateRange !== '30d' ||
			dateFrom !== '' ||
			dateTo !== ''
	);

	function applyFilters(next: {
		q?: string;
		date_range?: DateRangeFilter;
		date_from?: string;
		date_to?: string;
		source?: SourceFilter;
		status?: StatusFilter;
		page?: number;
	} = {}) {
		const p = new URLSearchParams();
		const qVal = (next.q ?? q).trim();
		const dr = next.date_range ?? dateRange;
		const df = next.date_from !== undefined ? next.date_from : dateFrom;
		const dt = next.date_to !== undefined ? next.date_to : dateTo;
		const src = next.source ?? sourceFilter;
		const st = next.status ?? statusFilter;
		const pg = next.page ?? 1;

		if (dr === 'custom' && !df && !dt) {
			toast.error('Pilih tanggal awal atau rentang tanggal pada kalender terlebih dahulu.');
			return;
		}

		if (qVal) p.set('q', qVal);
		if (dr !== '30d') p.set('date_range', dr);
		if (dr === 'custom') {
			if (df) p.set('date_from', df);
			if (dt) p.set('date_to', dt);
		}
		if (src !== 'all') p.set('source', src);
		if (st !== 'all') p.set('status', st);
		if (pg > 1) p.set('page', String(pg));

		advancedFilterOpen = false;
		const qs = p.toString();
		goto(qs ? `/owner/transactions?${qs}` : '/owner/transactions', {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	function resetFilters() {
		q = '';
		dateRange = '30d';
		dateFrom = '';
		dateTo = '';
		sourceFilter = 'all';
		statusFilter = 'all';
		advancedFilterOpen = false;
		goto('/owner/transactions', {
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

	async function handleExportXlsx() {
		if (exporting) return;
		exporting = true;
		try {
			const params = new URLSearchParams();
			const f = data.filters;
			if (f.q?.trim()) params.set('q', f.q.trim());
			if (f.status === 'done' || f.status === 'cancelled') {
				params.set('status', f.status);
			} else {
				params.set('status', 'done,cancelled');
			}
			if (f.source === 'qr' || f.source === 'pos') {
				params.set('source', f.source);
			}
			const todayIso = formatYmd(new Date());
			if (f.date_range === 'today') {
				params.set('date_from', todayIso);
				params.set('date_to', todayIso);
			} else if (f.date_range === '7d') {
				params.set('date_from', formatYmd(new Date(Date.now() - 6 * 86_400_000)));
				params.set('date_to', todayIso);
			} else if (f.date_range === '30d') {
				params.set('date_from', formatYmd(new Date(Date.now() - 29 * 86_400_000)));
				params.set('date_to', todayIso);
			} else if (f.date_range === 'custom') {
				if (f.date_from) params.set('date_from', f.date_from);
				if (f.date_to) params.set('date_to', f.date_to);
			}

			const { blob, filename } = await apiDownloadBlob(
				`/api/admin/orders/export?${params.toString()}`
			);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download =
				filename ?? `laporan-keuangan-dadar-mercon-${formatYmd(new Date())}.xlsx`;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			URL.revokeObjectURL(url);
			toast.success('Laporan keuangan Excel (.xlsx) berhasil diunduh.');
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Gagal mengekspor laporan keuangan.');
		} finally {
			exporting = false;
		}
	}
</script>

<main class="no-print flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-3">
		{#if ordersRes.loading && !ordersRes.data}
			<Skeleton variant="transactions" />
		{:else if ordersRes.error && !ordersRes.data}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat transaksi: {ordersRes.error instanceof Error
					? ordersRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if ordersRes.data}
			{@const res = ordersRes.data}
			{@const cfg = configRes.data}
			{@const sum = res.summary}
			{@const doneItems = res.items.filter((o) => o.status === 'done')}
			{@const doneCount = sum?.done_count ?? doneItems.length}
			{@const cancelCount = sum?.cancelled_count ?? res.items.filter((o) => o.status === 'cancelled').length}
			{@const totalRevenue =
				sum?.revenue_cents ??
				doneItems.reduce((s, o) => s + o.total_cents - o.refund_amount_cents, 0)}
			{@const totalProfit =
				sum?.profit_cents ?? doneItems.reduce((s, o) => s + o.profit_cents, 0)}
			{@const feePerQty = cfg?.platform_fee_per_qty_cents ?? 500}
			{@const freeThreshold = cfg?.platform_free_threshold_qty ?? 5}
			{@const isTrial = cfg?.platform_is_trial ?? true}
			{@const simFeeTotal =
				sum?.sim_fee_cents ??
				doneItems.reduce((s, o) => s + calcOrderFee(o, feePerQty, freeThreshold), 0)}
			{@const totalPages = Math.max(1, Math.ceil(res.total / res.per_page))}

			<!-- RINGKASAN HASIL FILTER -->
			<dl class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Selesai</dt>
					<dd class="truncate font-display text-lg font-bold text-foreground tabular-nums">
						{doneCount}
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
					<dt class="text-xs font-bold text-muted-foreground">Laba Kotor</dt>
					<dd
						class="truncate font-display text-lg font-bold tabular-nums {totalProfit < 0
							? 'text-primary-strong'
							: 'text-done'}"
					>
						{rupiah(totalProfit)}
					</dd>
					{#if sum && sum.daily_purchase_cost_cents > 0}
						<dd class="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground tabular-nums">
							Termasuk belanja harian {rupiah(sum.daily_purchase_cost_cents)}
						</dd>
					{:else if sum && sum.is_filtered_subset && sum.daily_purchase_orders_count > 0}
						<dd class="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground">
							Sub-filter: belanja harian dihitung per hari penuh
						</dd>
					{/if}
				</div>
				<button
					type="button"
					onclick={() => (feeInfoOpen = true)}
					aria-haspopup="dialog"
					class="min-w-0 cursor-pointer rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40 max-md:col-span-2 md:max-lg:col-span-1"
				>
					<div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
						<span class="flex items-center gap-1 text-xs font-bold whitespace-nowrap text-muted-foreground">
							<span>Biaya Komisi</span>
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
						Skema tetap {rupiah(feePerQty)}/item (gratis &gt;{freeThreshold}) · {isTrial ? 'Rp0 ditagihkan' : 'Ditagih harian'}
					</p>
				</button>
			</dl>

			<!-- TABEL TRANSAKSI -->
			<section aria-label="Tabel transaksi" class="rounded-lg border border-border bg-card">
				<!-- Table Card Header: Quick Tabs + Search + Filter Lanjutan + Terapkan + Bersihkan + Ekspor -->
				<form
					onsubmit={(e) => {
						e.preventDefault();
						applyFilters({ page: 1 });
					}}
					class="flex flex-col gap-3 border-b border-border px-4 py-3"
				>
					<!-- Baris 1: Quick Period Tabs + Ekspor -->
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div
							role="tablist"
							aria-label="Tab periode transaksi"
							class="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1"
						>
							<button
								type="button"
								role="tab"
								aria-selected={dateRange === 'today'}
								onclick={() => {
									dateRange = 'today';
									dateFrom = '';
									dateTo = '';
									applyFilters({ date_range: 'today', date_from: '', date_to: '', page: 1 });
								}}
								class="inline-flex h-8 items-center rounded-md px-3 text-xs font-bold transition-colors {dateRange === 'today'
									? 'bg-primary text-on-primary shadow-xs'
									: 'text-muted-foreground hover:text-foreground'}"
							>
								Hari Ini
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={dateRange === '30d'}
								onclick={() => {
									dateRange = '30d';
									dateFrom = '';
									dateTo = '';
									applyFilters({ date_range: '30d', date_from: '', date_to: '', page: 1 });
								}}
								class="inline-flex h-8 items-center rounded-md px-3 text-xs font-bold transition-colors {dateRange === '30d'
									? 'bg-primary text-on-primary shadow-xs'
									: 'text-muted-foreground hover:text-foreground'}"
							>
								30 Hari
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={dateRange === 'all'}
								onclick={() => {
									dateRange = 'all';
									dateFrom = '';
									dateTo = '';
									applyFilters({ date_range: 'all', date_from: '', date_to: '', page: 1 });
								}}
								class="inline-flex h-8 items-center rounded-md px-3 text-xs font-bold transition-colors {dateRange === 'all'
									? 'bg-primary text-on-primary shadow-xs'
									: 'text-muted-foreground hover:text-foreground'}"
							>
								Semua Waktu
							</button>
							{#if dateRange === 'custom'}
								<span class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary/10 px-2.5 text-xs font-bold text-primary">
									<Calendar class="size-3.5" aria-hidden="true" />
									{dateFrom || '...'} – {dateTo || dateFrom || '...'}
								</span>
							{:else if dateRange === '7d'}
								<span class="inline-flex h-8 items-center rounded-md bg-primary/10 px-2.5 text-xs font-bold text-primary">
									7 Hari Terakhir
								</span>
							{/if}
						</div>

						<div class="flex items-center gap-2">
							{#if ordersRes.refreshing}
								<span class="text-xs font-semibold text-muted-foreground">Memuat...</span>
							{/if}
							<span class="hidden text-xs font-bold text-muted-foreground tabular-nums sm:inline">
								{res.total} transaksi
							</span>
							<button
								type="button"
								disabled={exporting || res.total === 0}
								onclick={handleExportXlsx}
								class="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
							>
								<Download class="size-4" aria-hidden="true" />
								{exporting ? 'Mengekspor...' : 'Ekspor'}
							</button>
						</div>
					</div>

					<!-- Baris 2: Pencarian + Filter Lanjutan + Terapkan + Bersihkan -->
					<div class="flex flex-wrap items-center gap-2">
						<div class="relative min-w-48 flex-1 sm:max-w-72">
							<Search
								class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
								aria-hidden="true"
							/>
							<input
								id="tx-search"
								type="search"
								aria-label="Cari antrean, kode referensi, atau nama pemesan"
								bind:value={q}
								placeholder="Cari #antrean, DM-, nama..."
								class="h-10 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
							/>
						</div>

						<!-- Popover Filter Lanjutan -->
						<div bind:this={advancedFilterEl} class="relative">
							<button
								type="button"
								onclick={() => (advancedFilterOpen = !advancedFilterOpen)}
								aria-expanded={advancedFilterOpen}
								class="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-semibold transition-colors {advancedFilterOpen || activeAdvancedCount > 0
									? 'border-primary/40 bg-primary/10 text-primary'
									: 'border-border bg-background text-foreground hover:bg-muted'}"
							>
								<SlidersHorizontal class="size-4" aria-hidden="true" />
								<span>Filter Lanjutan</span>
								{#if activeAdvancedCount > 0}
									<span class="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-on-primary">
										{activeAdvancedCount}
									</span>
								{/if}
							</button>

							{#if advancedFilterOpen}
								<div
									class="absolute left-0 top-full z-40 mt-2 rounded-xl border border-border bg-card p-4 shadow-lg {dateRange === 'custom'
										? 'w-[calc(100vw-2rem)] sm:w-[600px]'
										: 'w-[calc(100vw-2rem)] sm:w-80'}"
								>
									<div class="mb-3 flex items-center justify-between">
										<p class="text-sm font-bold text-foreground">Filter Lanjutan</p>
										<button
											type="button"
											onclick={() => (advancedFilterOpen = false)}
											class="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
											aria-label="Tutup filter lanjutan"
										>
											<X class="size-4" />
										</button>
									</div>

									<div class="grid gap-3 {dateRange === 'custom' ? 'sm:grid-cols-2' : ''}">
										<div>
											<label for="adv-source" class="mb-1 block text-xs font-bold text-muted-foreground">
												Sumber Transaksi
											</label>
											<div class={SELECT_COMPACT}>
												<CustomSelect
													id="adv-source"
													ariaLabel="Semua Sumber"
													bind:value={sourceFilter}
													options={SOURCE_OPTIONS}
												/>
											</div>
										</div>
										<div>
											<label for="adv-status" class="mb-1 block text-xs font-bold text-muted-foreground">
												Status
											</label>
											<div class={SELECT_COMPACT}>
												<CustomSelect
													id="adv-status"
													ariaLabel="Status transaksi"
													bind:value={statusFilter}
													options={STATUS_OPTIONS}
												/>
											</div>
										</div>
									</div>

									<div class="mt-3">
										<label for="adv-date-range" class="mb-1 block text-xs font-bold text-muted-foreground">
											Rentang Tanggal
										</label>
										<div class={SELECT_COMPACT}>
											<CustomSelect
												id="adv-date-range"
												ariaLabel="Rentang Tanggal"
												bind:value={dateRange}
												options={DATE_OPTIONS}
												onchange={(v) => {
													if (v !== 'custom') {
														dateFrom = '';
														dateTo = '';
													}
												}}
											>
												{#snippet leadingIcon()}
													<Calendar class="size-4" aria-hidden="true" />
												{/snippet}
											</CustomSelect>
										</div>
									</div>

									{#if dateRange === 'custom'}
										<div class="mt-3">
											<RangeCalendar
												bind:from={dateFrom}
												bind:to={dateTo}
												maxDate={formatYmd(new Date())}
											/>
										</div>
									{/if}

									<div class="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
										<button
											type="button"
											onclick={resetFilters}
											class="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
										>
											<RotateCcw class="size-3.5" aria-hidden="true" />
											Bersihkan Filter
										</button>
										<button
											type="button"
											onclick={() => applyFilters({ page: 1 })}
											class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-bold text-on-primary transition-colors hover:bg-primary-strong"
										>
											Terapkan Filter
										</button>
									</div>
								</div>
							{/if}
						</div>

						<button
							type="submit"
							class="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
						>
							Terapkan Filter
						</button>

						<button
							type="button"
							disabled={!hasAnyFilter}
							onclick={resetFilters}
							class="inline-flex h-10 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
						>
							<RotateCcw class="size-3.5" aria-hidden="true" />
							Bersihkan Filter
						</button>
					</div>
				</form>

				{#if res.items.length === 0}
					<div class="px-4 py-12 text-center font-display text-base font-bold text-muted-foreground">
						Tidak ada transaksi
					</div>
				{:else}
					<!-- TABLET & DESKTOP (>=768px) -->
					<div class="hidden md:block {ordersRes.refreshing ? 'opacity-65 transition-opacity' : ''}">
						<table class="w-full table-fixed border-collapse text-left text-sm">
							<thead>
								<tr class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground uppercase">
									<th class="w-[17%] px-4 py-3">Antrean</th>
									<th class="w-[14%] px-3 py-3">Waktu</th>
									<th class="w-[19%] px-3 py-3">Pemesan</th>
									<th class="hidden px-3 py-3 xl:table-cell">Item</th>
									<th class="w-[18%] px-3 py-3 text-right">Total</th>
									<th class="w-[12%] px-3 py-3">Status</th>
									<th class="w-28 px-3 py-3 text-right">Detail</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border">
								{#each res.items as o (o.id)}
									{@const cancelled = o.status === 'cancelled'}
									<tr class="transition-colors hover:bg-background/60">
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
													{#if o.profit_mode === 'DAILY_PURCHASE'}
														<span class="text-muted-foreground"> · Belanja Harian</span>
													{:else}
														<span class="text-done"> · +{rupiah(o.profit_cents)}</span>
													{/if}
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
												onclick={() => {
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
					<div class="md:hidden {ordersRes.refreshing ? 'opacity-65 transition-opacity' : ''}">
						<ul class="divide-y divide-border">
							{#each res.items as o (o.id)}
								{@const cancelled = o.status === 'cancelled'}
								<li class="flex flex-col gap-2 px-4 py-3 text-left">
									<div class="flex items-center justify-between gap-2">
										<div class="flex min-w-0 items-baseline gap-2">
											<span class="shrink-0 font-display text-lg font-bold text-foreground tabular-nums">
												#{queueLabel(o.queue_number)}
											</span>
											<span class="truncate font-display text-base font-bold text-foreground">
												{o.customer_name}
											</span>
										</div>
										<div class="flex items-center gap-1.5">
											<span
												class="inline-block rounded-md px-2 py-0.5 text-xs font-extrabold whitespace-nowrap {cancelled
													? 'bg-primary/10 text-primary-strong'
													: 'bg-done-soft text-done'}"
											>
												{cancelled ? 'Dibatalkan' : 'Selesai'}
											</span>
											<button
												type="button"
												onclick={() => {
													detailOrder = o;
													zoomOpen = false;
												}}
												class="inline-grid size-9 place-items-center rounded-lg text-primary transition-colors hover:bg-primary/10"
												aria-label="Detail transaksi #{queueLabel(o.queue_number)} {o.customer_name}"
											>
												<Eye class="size-4" aria-hidden="true" />
											</button>
										</div>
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
											{#if o.profit_mode === 'DAILY_PURCHASE'}
												<span class="text-xs font-semibold text-muted-foreground">
													Mode Belanja Harian
												</span>
											{:else}
												<span class="text-xs font-bold text-done">
													+{rupiah(o.profit_cents)}
												</span>
											{/if}
										{/if}
									</div>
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
								? 'Biaya Komisi Belum Aktif (Masa Uji Coba)'
								: 'Rincian Biaya Komisi Platform'}
						</h2>
						<p class="mt-1 text-sm text-muted-foreground">
							{#if isTrial}
								Saat ini kedai masih dalam masa uji coba gratis, sehingga biaya komisi tidak
								ditagihkan dan tidak memotong profit bersih Anda.
							{:else}
								Tarif komisi platform {rupiah(feePerQty)} per qty item pada pesanan selesai. Pesanan dengan
								total qty lebih dari {freeThreshold} item dibebaskan biaya komisi (Rp0).
							{/if}
						</p>
						<dl class="mt-4 space-y-2 rounded-lg border border-border bg-muted/50 p-3.5 text-sm tabular-nums">
							<div class="flex items-baseline justify-between gap-3">
								<dt class="text-muted-foreground">Transaksi Selesai (sesuai filter)</dt>
								<dd class="text-right font-bold text-foreground">{doneCount} transaksi</dd>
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
	{@const comm = orderCommissionDetail(o.lines, {
		status: o.status,
		feePerQty: cfg?.platform_fee_per_qty_cents,
		freeThreshold: cfg?.platform_free_threshold_qty,
		isTrial: cfg?.platform_is_trial
	})}
	<div
		transition:fade={{ duration: 170 }}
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
			transition:sheetSlide={{ variant: 'responsive-right' }}
			use:swipeSheet={{ variant: 'responsive-right', onClose: () => (detailOrder = null) }}
			class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card md:h-full md:max-h-none md:max-w-lg md:rounded-none md:border-t-0 md:border-l print:max-h-none print:max-w-none print:border-0"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="no-print md:hidden">
				<DrawerHandle always />
			</div>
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
						<div class="flex justify-between">
							<span>Subtotal</span>
							<span>{rupiah(o.total_cents)}</span>
						</div>
						<div class="flex justify-between">
							<span>Biaya Komisi</span>
							<span>{comm.ownerValueLabel}</span>
						</div>
						<div class="flex justify-between pt-1 text-sm font-extrabold">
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
						{#if o.profit_mode === 'DAILY_PURCHASE'}
							<p class="text-xs font-semibold text-muted-foreground">
								Transaksi ini dicatat dengan <strong class="text-foreground">Mode Belanja Harian</strong>. Laba kotor dihitung di level harian berdasarkan omzet dikurangi total biaya belanja modal pada tanggal pembukuan.
							</p>
							<div class="mt-2 flex justify-between border-t border-border/60 pt-2">
								<span class="text-muted-foreground">Biaya Komisi Platform</span>
								<span class="font-bold text-foreground">{comm.ownerValueLabel}</span>
							</div>
						{:else}
							<div class="flex justify-between">
								<span class="text-muted-foreground">Estimasi Modal Bahan (HPP)</span>
								<span class="font-bold text-foreground">{rupiah(o.hpp_cents)}</span>
							</div>
							<div class="mt-1 flex justify-between">
								<span class="text-muted-foreground">Biaya Komisi Platform</span>
								<span class="font-bold text-foreground">{comm.ownerValueLabel}</span>
							</div>
							<div class="mt-1 flex justify-between border-t border-border/60 pt-1">
								<span class="text-muted-foreground">Keuntungan Bersih</span>
								<span class="font-display text-sm font-bold text-done">
									+{rupiah(o.profit_cents)}
								</span>
							</div>
						{/if}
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
