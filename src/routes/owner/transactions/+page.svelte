<script lang="ts">
	import { goto } from '$app/navigation';
	import { Calendar, Download, Eye, Info, Search, X } from 'lucide-svelte';
	import CustomSelect, { type SelectOption } from '$lib/components/CustomSelect.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { dateTimeOf, queueLabel, rupiah } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import type { AdminOrder } from '$lib/types';

	let { data } = $props();

	let q = $state('');
	let status = $state('');
	let source = $state('');
	let dateFrom = $state('');
	let dateTo = $state('');
	let detailOrder = $state<AdminOrder | null>(null);
	let feeInfoOpen = $state(false);

	const STATUS_OPTIONS: SelectOption<string>[] = [
		{ value: '', label: 'Semua Status' },
		{ value: 'done', label: 'Selesai' },
		{ value: 'cooking', label: 'Dimasak' },
		{ value: 'waiting', label: 'Menunggu' },
		{ value: 'cancelled', label: 'Dibatalkan' }
	];

	const SOURCE_OPTIONS: SelectOption<string>[] = [
		{ value: '', label: 'Semua Sumber' },
		{ value: 'qr', label: 'Online QR' },
		{ value: 'pos', label: 'Kasir POS' }
	];

	$effect(() => {
		q = data.filters.q ?? '';
		status = data.filters.status ?? '';
		source = data.filters.source ?? '';
		dateFrom = data.filters.date_from ?? '';
		dateTo = data.filters.date_to ?? '';
	});

	const filterKey = $derived(JSON.stringify(data.filters));
	const ordersRes = createAsyncResource(
		() => data.orders,
		() => filterKey
	);
	const configRes = createAsyncResource(() => data.config);

	function applyFilters(pageNum = 1) {
		const p = new URLSearchParams();
		if (q.trim()) p.set('q', q.trim());
		if (status) p.set('status', status);
		if (source) p.set('source', source);
		if (dateFrom) p.set('date_from', dateFrom);
		if (dateTo) p.set('date_to', dateTo);
		p.set('page', String(pageNum));
		goto(`/owner/transactions?${p.toString()}`, {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	function orderQty(ord: AdminOrder): number {
		return ord.lines.reduce((s, l) => s + l.qty, 0);
	}

	function calcOrderFee(ord: AdminOrder, feePerQty: number, freeThreshold: number): number {
		if (ord.status !== 'done') return 0;
		const qty = orderQty(ord);
		return qty > freeThreshold ? 0 : qty * feePerQty;
	}

	function downloadCsv(items: AdminOrder[]) {
		const header = [
			'Ref',
			'Antrean',
			'Waktu',
			'Pelanggan',
			'Source',
			'Status',
			'Bayar',
			'Total',
			'HPP',
			'Profit'
		];
		const rows = items.map((o) => [
			o.ref,
			queueLabel(o.queue_number),
			new Date(o.created_at).toISOString(),
			`"${o.customer_name.replaceAll('"', '""')}"`,
			o.source,
			o.status,
			o.payment_status,
			o.total_cents,
			o.hpp_cents,
			o.profit_cents
		]);
		const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `riwayat-transaksi-dadar-mercon.csv`;
		a.click();
		URL.revokeObjectURL(url);
		toast.success(`${items.length} baris transaksi berhasil diekspor ke CSV.`);
	}
</script>

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-3">
		<!-- Filter & Export Bar -->
		<form
			onsubmit={(e) => {
				e.preventDefault();
				applyFilters(1);
			}}
			class="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card p-3"
		>
			<div class="relative min-w-[200px] flex-1">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<input
					type="search"
					aria-label="Cari antrean, kode referensi, atau nama pemesan"
					bind:value={q}
					placeholder="Cari #antrean, DM-, nama..."
					class="h-11 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
				/>
			</div>

			<div class="w-44 [&>button]:h-11 [&>button]:min-h-11! [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-background [&>button]:px-3 [&>button]:text-sm">
				<CustomSelect
					id="tx-status"
					ariaLabel="Filter status transaksi"
					bind:value={status}
					options={STATUS_OPTIONS}
					onchange={() => applyFilters(1)}
				/>
			</div>

			<div class="w-44 [&>button]:h-11 [&>button]:min-h-11! [&>button]:rounded-md [&>button]:border [&>button]:border-border [&>button]:bg-background [&>button]:px-3 [&>button]:text-sm">
				<CustomSelect
					id="tx-source"
					ariaLabel="Filter sumber transaksi"
					bind:value={source}
					options={SOURCE_OPTIONS}
					onchange={() => applyFilters(1)}
				/>
			</div>

			<div class="flex items-center gap-2">
				<div class="relative">
					<Calendar
						class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
						aria-hidden="true"
					/>
					<input
						type="date"
						aria-label="Tanggal mulai"
						bind:value={dateFrom}
						onchange={() => applyFilters(1)}
						class="h-11 rounded-md border border-border bg-background pr-2.5 pl-8 text-xs font-semibold text-foreground focus:border-primary focus:outline-none"
					/>
				</div>
				<span class="text-xs font-bold text-muted-foreground">–</span>
				<input
					type="date"
					aria-label="Tanggal selesai"
					bind:value={dateTo}
					onchange={() => applyFilters(1)}
					class="h-11 rounded-md border border-border bg-background px-2.5 text-xs font-semibold text-foreground focus:border-primary focus:outline-none"
				/>
			</div>

			<button
				type="submit"
				class="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
			>
				Cari
			</button>

			{#if ordersRes.data}
				<button
					type="button"
					disabled={ordersRes.data.items.length === 0}
					onclick={() => downloadCsv(ordersRes.data!.items)}
					class="inline-flex h-11 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
				>
					<Download class="size-4" aria-hidden="true" />
					Ekspor CSV
				</button>
			{/if}
		</form>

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

			<!-- 5 Summary Cards -->
			<dl class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Selesai</dt>
					<dd class="truncate font-display text-lg font-bold tabular-nums">{doneItems.length}</dd>
				</div>
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Dibatalkan</dt>
					<dd class="truncate font-display text-lg font-bold text-primary-strong tabular-nums">
						{cancelCount}
					</dd>
				</div>
				<div class="min-w-0 rounded-lg border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Omzet</dt>
					<dd class="truncate font-display text-lg font-bold tabular-nums">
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
						{rupiah(feePerQty)}/item (qty &gt;{freeThreshold} gratis) · {isTrial
							? 'Rp0 ditagihkan'
							: 'Ditagih harian'}
					</p>
				</button>
			</dl>

			<section aria-label="Tabel transaksi" class="rounded-lg border border-border bg-card">
				{#if res.items.length === 0}
					<div class="px-4 py-12 text-center font-display text-base font-bold text-muted-foreground">
						Tidak ada transaksi
					</div>
				{:else}
					<!-- TABLET & DESKTOP (>=768px) -->
					<div class="hidden overflow-x-auto md:block">
						<table class="w-full border-collapse text-left text-sm">
							<thead>
								<tr class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground uppercase">
									<th class="px-4 py-3">Antrean</th>
									<th class="px-3 py-3">Waktu</th>
									<th class="px-3 py-3">Pemesan</th>
									<th class="px-3 py-3">Sumber</th>
									<th class="px-3 py-3">Status</th>
									<th class="px-3 py-3 text-right">Total</th>
									<th class="px-3 py-3 text-right">HPP</th>
									<th class="px-3 py-3 text-right">Profit</th>
									<th class="px-3 py-3 text-right">
										<span class="text-xs font-bold tracking-normal whitespace-nowrap text-muted-foreground normal-case tabular-nums">
											{res.total} transaksi
										</span>
									</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border">
								{#each res.items as ord (ord.id)}
									<tr
										onclick={() => (detailOrder = ord)}
										class="cursor-pointer transition-colors hover:bg-background"
									>
										<td class="px-4 py-3 align-top tabular-nums">
											<span class="block font-display text-sm font-bold">
												#{queueLabel(ord.queue_number)}
											</span>
											<span class="block font-mono text-xs text-muted-foreground">{ord.ref}</span>
										</td>
										<td class="px-3 py-3 align-top text-xs text-muted-foreground">
											{dateTimeOf(ord.created_at)}
										</td>
										<td class="px-3 py-3 align-top font-bold">{ord.customer_name}</td>
										<td class="px-3 py-3 align-top text-xs font-extrabold uppercase">
											{ord.source === 'qr' ? 'Online QR' : 'Kasir POS'}
										</td>
										<td class="px-3 py-3 align-top">
											<StatusPill status={ord.status} />
										</td>
										<td class="px-3 py-3 text-right align-top font-bold tabular-nums">
											{rupiah(ord.total_cents)}
										</td>
										<td class="px-3 py-3 text-right align-top text-xs text-muted-foreground tabular-nums">
											{rupiah(ord.hpp_cents)}
										</td>
										<td class="px-3 py-3 text-right align-top font-bold text-done tabular-nums">
											{rupiah(ord.profit_cents)}
										</td>
										<td class="px-3 py-3 text-right align-top">
											<button
												type="button"
												onclick={(e) => {
													e.stopPropagation();
													detailOrder = ord;
												}}
												aria-label="Detail {ord.ref}"
												class="inline-flex size-9 items-center justify-center rounded-md border border-border hover:border-primary"
											>
												<Eye class="size-4" aria-hidden="true" />
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<!-- MOBILE (<768px) -->
					<ul class="divide-y divide-border md:hidden">
						{#each res.items as ord (ord.id)}
							<li>
								<button
									type="button"
									onclick={() => (detailOrder = ord)}
									class="flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors hover:bg-background"
								>
									<div class="flex items-center justify-between gap-2">
										<span class="font-display text-sm font-bold">
											#{queueLabel(ord.queue_number)} · {ord.customer_name}
										</span>
										<StatusPill status={ord.status} />
									</div>
									<p class="text-xs text-muted-foreground">
										{ord.ref} · {dateTimeOf(ord.created_at)} · {ord.source === 'qr'
											? 'Online QR'
											: 'Kasir POS'}
									</p>
									<div class="flex items-center justify-between text-sm font-bold tabular-nums">
										<span>{rupiah(ord.total_cents)}</span>
										<span class="text-done">Profit {rupiah(ord.profit_cents)}</span>
									</div>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			{#if res.total > res.per_page}
				{@const totalPages = Math.ceil(res.total / res.per_page)}
				<div class="flex items-center justify-between text-xs font-bold">
					<span>Halaman {res.page} dari {totalPages} ({res.total} transaksi)</span>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={res.page <= 1}
							onclick={() => applyFilters(res.page - 1)}
							class="rounded-md border border-border bg-card px-3 py-1.5 disabled:opacity-40"
						>
							Sebelumnya
						</button>
						<button
							type="button"
							disabled={res.page >= totalPages}
							onclick={() => applyFilters(res.page + 1)}
							class="rounded-md border border-border bg-card px-3 py-1.5 disabled:opacity-40"
						>
							Berikutnya
						</button>
					</div>
				</div>
			{/if}

			{#if feeInfoOpen}
				<div
					class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
					role="dialog"
					aria-modal="true"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && (feeInfoOpen = false)}
					onclick={() => (feeInfoOpen = false)}
				>
					<div
						class="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<span class="grid size-11 place-items-center rounded-xl bg-done-soft text-done">
							<Info class="size-5" aria-hidden="true" />
						</span>
						<h2 class="mt-3 font-display text-xl font-bold">
							{isTrial
								? 'Biaya Layanan Belum Aktif (Masa Uji Coba)'
								: 'Rincian Biaya Layanan Platform'}
						</h2>
						<p class="mt-1 text-sm text-muted-foreground">
							{#if isTrial}
								Saat ini kedai masih dalam masa uji coba gratis, sehingga biaya layanan tidak
								ditagihkan dan tidak memotong profit bersih.
							{:else}
								Tarif platform {rupiah(feePerQty)} per qty item pada pesanan selesai. Pesanan dengan
								total qty lebih dari {freeThreshold} item dibebaskan biaya (Rp0).
							{/if}
						</p>
						<dl class="mt-4 space-y-2 rounded-xl border border-border bg-muted/50 p-3.5 text-sm tabular-nums">
							<div class="flex justify-between gap-2">
								<dt class="text-muted-foreground">Pesanan Selesai (halaman ini)</dt>
								<dd class="font-bold">{doneItems.length} pesanan</dd>
							</div>
							<div class="flex justify-between gap-2">
								<dt class="text-muted-foreground">Tarif per Item</dt>
								<dd class="font-bold">{rupiah(feePerQty)} (gratis &gt;{freeThreshold} item)</dd>
							</div>
							<div class="flex justify-between gap-2">
								<dt class="text-muted-foreground">Simulasi Periode Ini</dt>
								<dd class="font-bold">{rupiah(simFeeTotal)}</dd>
							</div>
							<div class="flex justify-between gap-2">
								<dt class="text-muted-foreground">Tagihan Saat Ini</dt>
								<dd class="font-bold text-done">
									{isTrial ? 'Rp0 (Gratis Masa Uji Coba)' : rupiah(simFeeTotal)}
								</dd>
							</div>
						</dl>
						<button
							type="button"
							onclick={() => (feeInfoOpen = false)}
							class="mt-5 h-10 w-full rounded-xl bg-primary text-sm font-bold text-on-primary"
						>
							Mengerti
						</button>
					</div>
				</div>
			{/if}
		{/if}
	</div>
</main>

{#if detailOrder}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && (detailOrder = null)}
		onclick={() => (detailOrder = null)}
	>
		<div
			class="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-card shadow-2xl"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="flex items-center justify-between border-b border-border px-5 py-3.5">
				<div>
					<h2 class="font-display text-lg font-bold">{detailOrder.ref}</h2>
					<p class="text-xs text-muted-foreground">
						{detailOrder.customer_name} · #{queueLabel(detailOrder.queue_number)}
					</p>
				</div>
				<button
					type="button"
					onclick={() => (detailOrder = null)}
					class="grid size-9 place-items-center rounded-lg hover:bg-muted"
					aria-label="Tutup detail"
				>
					<X class="size-5" aria-hidden="true" />
				</button>
			</div>
			<div class="flex-1 space-y-3 overflow-y-auto p-5 text-sm">
				<div class="space-y-1.5 rounded-xl bg-background p-3">
					{#each detailOrder.lines as l}
						<div class="flex justify-between">
							<span class="font-semibold">
								{l.qty}x {l.name}
								{#if l.addons.length > 0}
									<span class="text-xs text-muted-foreground">
										(+{l.addons.map((a) => a.name).join(', ')})
									</span>
								{/if}
							</span>
							<span class="font-bold tabular-nums">{rupiah(l.price_cents * l.qty)}</span>
						</div>
					{/each}
				</div>
				<div class="flex justify-between font-bold tabular-nums">
					<span>Total / HPP / Profit</span>
					<span>
						{rupiah(detailOrder.total_cents)} / {rupiah(detailOrder.hpp_cents)} /
						<span class="text-done">{rupiah(detailOrder.profit_cents)}</span>
					</span>
				</div>
				{#if detailOrder.proof_url}
					<div>
						<p class="mb-1.5 text-xs font-bold">Bukti Pembayaran</p>
						<img
							src={detailOrder.proof_url}
							alt="Bukti bayar"
							class="max-h-64 rounded-xl border border-border object-contain"
						/>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
