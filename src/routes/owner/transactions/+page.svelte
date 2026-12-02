<script lang="ts">
	import { goto } from '$app/navigation';
	import { Download, Eye, Info, Search, X } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { dateTimeOf, queueLabel, rupiah } from '$lib/format';
	import type { AdminOrder } from '$lib/types';

	let { data } = $props();

	let q = $state('');
	let status = $state('');
	let source = $state('');
	let dateFrom = $state('');
	let dateTo = $state('');
	let detailOrder = $state<AdminOrder | null>(null);
	let feeInfoOpen = $state(false);

	$effect(() => {
		q = data.filters.q ?? '';
		status = data.filters.status ?? '';
		source = data.filters.source ?? '';
		dateFrom = data.filters.date_from ?? '';
		dateTo = data.filters.date_to ?? '';
	});

	function applyFilters(pageNum = 1) {
		const p = new URLSearchParams();
		if (q.trim()) p.set('q', q.trim());
		if (status) p.set('status', status);
		if (source) p.set('source', source);
		if (dateFrom) p.set('date_from', dateFrom);
		if (dateTo) p.set('date_to', dateTo);
		p.set('page', String(pageNum));
		goto(`/owner/transactions?${p.toString()}`);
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
		const header = ['Ref', 'Antrean', 'Waktu', 'Pelanggan', 'Source', 'Status', 'Bayar', 'Total', 'HPP', 'Profit'];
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
		const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `transaksi-dadarmercon.csv`;
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="font-display text-2xl font-bold">Laporan Transaksi</h1>
				<p class="text-sm text-muted-foreground">Riwayat seluruh pesanan QR & POS lengkap dengan HPP, profit, dan simulasi biaya layanan.</p>
			</div>

			{#await data.orders then res}
				<button
					type="button"
					onclick={() => downloadCsv(res.items)}
					class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-extrabold hover:border-primary"
				>
					<Download class="size-4 text-primary" /> Export CSV
				</button>
			{/await}
		</div>

		<!-- Filters -->
		<form
			onsubmit={(e) => {
				e.preventDefault();
				applyFilters(1);
			}}
			class="grid gap-2.5 rounded-2xl border border-border bg-card p-3 sm:grid-cols-6"
		>
			<div class="relative sm:col-span-2">
				<Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
				<input
					type="search"
					bind:value={q}
					placeholder="Cari nama / ref..."
					class="h-10 w-full rounded-xl border border-border bg-background pr-3 pl-9 text-sm"
				/>
			</div>
			<select bind:value={status} class="h-10 rounded-xl border border-border bg-background px-2.5 text-xs font-bold">
				<option value="">Semua Status</option>
				<option value="done">Selesai</option>
				<option value="cooking">Dimasak</option>
				<option value="waiting">Menunggu</option>
				<option value="cancelled">Dibatalkan</option>
			</select>
			<select bind:value={source} class="h-10 rounded-xl border border-border bg-background px-2.5 text-xs font-bold">
				<option value="">Semua Source</option>
				<option value="qr">QR Self-Service</option>
				<option value="pos">POS Kasir</option>
			</select>
			<input type="date" bind:value={dateFrom} class="h-10 rounded-xl border border-border bg-background px-2.5 text-xs" />
			<div class="flex gap-2">
				<input type="date" bind:value={dateTo} class="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-2.5 text-xs" />
				<button type="submit" class="h-10 rounded-xl bg-primary px-4 text-xs font-extrabold text-on-primary">
					Filter
				</button>
			</div>
		</form>

		{#await Promise.all([data.orders, data.config])}
			<Skeleton variant="kpi" count={4} />
			<Skeleton variant="table" count={6} />
		{:then [res, cfg]}
			{@const doneItems = res.items.filter((o) => o.status === 'done')}
			{@const cancelCount = res.items.filter((o) => o.status === 'cancelled').length}
			{@const totalRevenue = doneItems.reduce((s, o) => s + o.total_cents - o.refund_amount_cents, 0)}
			{@const totalProfit = doneItems.reduce((s, o) => s + o.profit_cents, 0)}
			{@const feePerQty = cfg?.platform_fee_per_qty_cents ?? 500}
			{@const freeThreshold = cfg?.platform_free_threshold_qty ?? 5}
			{@const isTrial = cfg?.platform_is_trial ?? true}
			{@const simFeeTotal = doneItems.reduce((s, o) => s + calcOrderFee(o, feePerQty, freeThreshold), 0)}

			<!-- 5 Summary Cards -->
			<dl class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Selesai</dt>
					<dd class="font-display text-lg font-bold tabular-nums">{doneItems.length}</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Dibatalkan</dt>
					<dd class="font-display text-lg font-bold text-primary-strong tabular-nums">{cancelCount}</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Omzet</dt>
					<dd class="font-display text-lg font-bold tabular-nums">{rupiah(totalRevenue)}</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Profit Bersih</dt>
					<dd class="font-display text-lg font-bold text-done tabular-nums">{rupiah(totalProfit)}</dd>
				</div>
				<button
					type="button"
					onclick={() => (feeInfoOpen = true)}
					class="col-span-2 rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:border-primary/40 md:col-span-1"
				>
					<div class="flex flex-wrap items-center justify-between gap-1">
						<span class="flex items-center gap-1 text-xs font-bold text-muted-foreground">
							Biaya Layanan <Info class="size-3.5" />
						</span>
						<span class="rounded-md px-1.5 py-0.5 text-[11px] font-bold {isTrial ? 'bg-done-soft text-done' : 'bg-waiting-soft text-waiting'}">
							{isTrial ? 'Uji Coba · Gratis' : 'Tarif Aktif'}
						</span>
					</div>
					<p class="mt-0.5 font-display text-lg font-bold tabular-nums">{rupiah(simFeeTotal)}</p>
					<p class="text-[11px] font-semibold text-muted-foreground">
						{rupiah(feePerQty)}/item (qty &gt;{freeThreshold} gratis) · {isTrial ? 'Rp0 ditagihkan' : 'Ditagih harian'}
					</p>
				</button>
			</dl>

			<div class="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
				<table class="w-full text-left text-sm">
					<thead class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground">
						<tr>
							<th class="p-3">Ref</th>
							<th class="p-3">Pelanggan</th>
							<th class="p-3">Waktu</th>
							<th class="p-3">Source</th>
							<th class="p-3">Status</th>
							<th class="p-3 text-right">Total</th>
							<th class="p-3 text-right">HPP</th>
							<th class="p-3 text-right">Profit</th>
							<th class="p-3 text-center">Detail</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border/60">
						{#each res.items as ord}
							<tr class="hover:bg-background/60">
								<td class="p-3 font-mono text-xs font-bold">{ord.ref}</td>
								<td class="p-3 font-bold">{ord.customer_name}</td>
								<td class="p-3 text-xs text-muted-foreground">{dateTimeOf(ord.created_at)}</td>
								<td class="p-3 text-xs font-extrabold uppercase">{ord.source}</td>
								<td class="p-3"><StatusPill status={ord.status} /></td>
								<td class="p-3 text-right font-bold tabular-nums">{rupiah(ord.total_cents)}</td>
								<td class="p-3 text-right text-xs text-muted-foreground tabular-nums">{rupiah(ord.hpp_cents)}</td>
								<td class="p-3 text-right font-bold text-done tabular-nums">{rupiah(ord.profit_cents)}</td>
								<td class="p-3 text-center">
									<button
										type="button"
										onclick={() => (detailOrder = ord)}
										class="inline-flex size-8 items-center justify-center rounded-lg border border-border hover:border-primary"
									>
										<Eye class="size-4" />
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if res.total > res.per_page}
				{@const totalPages = Math.ceil(res.total / res.per_page)}
				<div class="flex items-center justify-between text-xs font-bold">
					<span>Halaman {res.page} dari {totalPages} ({res.total} transaksi)</span>
					<div class="flex gap-2">
						<button
							type="button"
							disabled={res.page <= 1}
							onclick={() => applyFilters(res.page - 1)}
							class="rounded-xl border border-border bg-card px-3 py-1.5 disabled:opacity-40"
						>
							Sebelumnya
						</button>
						<button
							type="button"
							disabled={res.page >= totalPages}
							onclick={() => applyFilters(res.page + 1)}
							class="rounded-xl border border-border bg-card px-3 py-1.5 disabled:opacity-40"
						>
							Berikutnya
						</button>
					</div>
				</div>
			{/if}

			{#if feeInfoOpen}
				<div class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onclick={() => (feeInfoOpen = false)}>
					<div class="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl" onclick={(e) => e.stopPropagation()}>
						<span class="grid size-11 place-items-center rounded-xl bg-done-soft text-done">
							<Info class="size-5" />
						</span>
						<h2 class="mt-3 font-display text-xl font-bold">
							{isTrial ? 'Biaya Layanan Belum Aktif (Masa Uji Coba)' : 'Rincian Biaya Layanan Platform'}
						</h2>
						<p class="mt-1 text-sm text-muted-foreground">
							{#if isTrial}
								Saat ini kedai masih dalam masa uji coba gratis, sehingga biaya layanan tidak ditagihkan dan tidak memotong profit bersih.
							{:else}
								Tarif platform {rupiah(feePerQty)} per qty item pada pesanan selesai. Pesanan dengan total qty lebih dari {freeThreshold} item dibebaskan biaya (Rp0).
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
								<dd class="font-bold text-done">{isTrial ? 'Rp0 (Gratis Masa Uji Coba)' : rupiah(simFeeTotal)}</dd>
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
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat transaksi: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</div>
</main>

{#if detailOrder}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
		<div class="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-card shadow-2xl">
			<div class="flex items-center justify-between border-b border-border px-5 py-3.5">
				<div>
					<h2 class="font-display text-lg font-bold">{detailOrder.ref}</h2>
					<p class="text-xs text-muted-foreground">
						{detailOrder.customer_name} · #{queueLabel(detailOrder.queue_number)}
					</p>
				</div>
				<button type="button" onclick={() => (detailOrder = null)}><X class="size-5" /></button>
			</div>
			<div class="flex-1 space-y-3 overflow-y-auto p-5 text-sm">
				<div class="space-y-1.5 rounded-2xl bg-background p-3">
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
							<span class="font-bold">{rupiah(l.price_cents * l.qty)}</span>
						</div>
					{/each}
				</div>
				<div class="flex justify-between font-bold">
					<span>Total / HPP / Profit</span>
					<span>
						{rupiah(detailOrder.total_cents)} / {rupiah(detailOrder.hpp_cents)} /
						<span class="text-done">{rupiah(detailOrder.profit_cents)}</span>
					</span>
				</div>
				{#if detailOrder.proof_url}
					<div>
						<p class="mb-1.5 text-xs font-bold">Bukti Pembayaran (R2)</p>
						<img src={detailOrder.proof_url} alt="Bukti bayar" class="max-h-64 rounded-xl border border-border object-contain" />
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
