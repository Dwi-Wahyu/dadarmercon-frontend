<script lang="ts">
	import { ArrowLeft, Download } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { dateTimeOf, rupiah } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import type { BillingLineItem } from '$lib/types';

	let { data } = $props();
	let freeThreshold = $state<number | null>(null);

	$effect(() => {
		data.platformConfig.then((cfg) => {
			if (cfg) freeThreshold = cfg.free_threshold_qty;
		});
	});

	function downloadCsv(periodStart: string, lines: BillingLineItem[]) {
		const header = ['Ref', 'Waktu', 'Pelanggan', 'Total Qty', 'Gratis', 'Biaya', 'Reversal', 'Net'];
		const rows = lines.map((l) => [
			l.ref,
			new Date(l.created_at).toISOString(),
			`"${l.customer_name.replaceAll('"', '""')}"`,
			l.total_qty,
			l.is_free ? 'Ya' : 'Tidak',
			l.fee_cents,
			l.reversal_cents,
			l.net_fee_cents
		]);
		const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `billing-${periodStart}.csv`;
		a.click();
		URL.revokeObjectURL(url);
		toast.success(`CSV billing-${periodStart}.csv berhasil diunduh.`);
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-6xl flex-col gap-4">
		<div class="flex items-center justify-between gap-3">
			<a
				href="/superadmin/billing"
				class="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
			>
				<ArrowLeft class="size-4" /> Kembali ke Riwayat Tagihan
			</a>
			{#await data.detail then res}
				{#if res}
					<button
						type="button"
						onclick={() => downloadCsv(res.billing.period_start, res.lines)}
						class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-extrabold"
					>
						<Download class="size-4 text-primary" /> Download CSV
					</button>
				{/if}
			{/await}
		</div>

		{#await data.detail}
			<Skeleton variant="table" count={6} />
		{:then res}
			{#if res}
				<section class="rounded-2xl border border-border bg-card p-5 shadow-sm">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h1 class="font-display text-xl font-bold">
							Rincian Tagihan {res.billing.period_start === res.billing.period_end
								? res.billing.period_start
								: `${res.billing.period_start} s/d ${res.billing.period_end}`}
						</h1>
						{#if res.billing.is_trial_waived}
							<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
								Gratis Masa Uji Coba (Simulasi {rupiah(res.billing.simulated_fee_cents)})
							</span>
						{/if}
					</div>
					<div class="mt-3 grid grid-cols-3 gap-3 text-sm">
						<div class="rounded-xl bg-background p-3">
							<p class="text-xs text-muted-foreground">Bruto</p>
							<p class="font-display text-lg font-bold">{rupiah(res.billing.gross_fee_cents)}</p>
						</div>
						<div class="rounded-xl bg-background p-3">
							<p class="text-xs text-muted-foreground">Reversal Refund</p>
							<p class="font-display text-lg font-bold text-primary-strong">
								-{rupiah(res.billing.reversal_cents)}
							</p>
						</div>
						<div class="rounded-xl bg-background p-3">
							<p class="text-xs text-muted-foreground">Total Bersih</p>
							<p class="font-display text-lg font-bold text-done">{rupiah(res.billing.net_fee_cents)}</p>
						</div>
					</div>
				</section>

				<div class="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground">
							<tr>
								<th class="p-3">Ref Order</th>
								<th class="p-3">Waktu</th>
								<th class="p-3">Pelanggan</th>
								<th class="p-3 text-right">Qty</th>
								<th class="p-3">Bebas Biaya</th>
								<th class="p-3 text-right">Biaya</th>
								<th class="p-3 text-right">Reversal</th>
								<th class="p-3 text-right">Net</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border/60">
							{#each res.lines as l}
								<tr>
									<td class="p-3 font-mono text-xs font-bold">{l.ref}</td>
									<td class="p-3 text-xs text-muted-foreground">{dateTimeOf(l.created_at)}</td>
									<td class="p-3 font-bold">{l.customer_name}</td>
									<td class="p-3 text-right font-bold tabular-nums">{l.total_qty}</td>
									<td class="p-3 text-xs whitespace-nowrap">
										{#if l.is_free}
											<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-done-soft px-2 py-0.5 font-extrabold text-done">
												{freeThreshold != null ? `Gratis (>${freeThreshold})` : 'Gratis'}
											</span>
										{:else}
											<span class="text-muted-foreground">Normal</span>
										{/if}
									</td>
									<td class="p-3 text-right tabular-nums">{rupiah(l.fee_cents)}</td>
									<td class="p-3 text-right tabular-nums text-primary-strong">
										{l.is_reversed ? `-${rupiah(l.reversal_cents)}` : '-'}
									</td>
									<td class="p-3 text-right font-extrabold tabular-nums">{rupiah(l.net_fee_cents)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat rincian tagihan: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</div>
</main>
