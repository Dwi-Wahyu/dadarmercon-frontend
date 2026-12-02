<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { ArrowRight, FlaskConical, Loader2, Power } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { rupiah } from '$lib/format';
	import { toast as globalToast } from '$lib/toast.svelte';

	let { data } = $props();

	let feePerQty = $state(500);
	let freeThreshold = $state(5);
	let overdueDays = $state(7);
	let isTrial = $state(false);
	let cfgInit = $state(false);
	let savingCfg = $state(false);
	let togglingTrial = $state(false);

	$effect(() => {
		data.platformConfig.then((c) => {
			if (c && !cfgInit) {
				cfgInit = true;
				feePerQty = c.fee_per_qty_cents;
				freeThreshold = c.free_threshold_qty;
				overdueDays = c.overdue_after_days;
				isTrial = c.is_trial;
			}
		});
	});

	async function toggleTrialMode(nextTrial: boolean) {
		togglingTrial = true;
		try {
			await apiFetch('/api/superadmin/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ is_trial: nextTrial })
			});
			isTrial = nextTrial;
			await invalidateAll();
			globalToast.success(
				nextTrial
					? 'Mode Uji Coba (Trial) diaktifkan. Tagihan layanan digratiskan (Rp 0).'
					: 'Mode Uji Coba (Trial) dinonaktifkan. Penagihan komisi normal aktif.'
			);
		} catch (err) {
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal mengubah status Mode Trial.');
		} finally {
			togglingTrial = false;
		}
	}

	async function savePlatformConfig(e: Event) {
		e.preventDefault();
		savingCfg = true;
		try {
			await apiFetch('/api/superadmin/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					fee_per_qty_cents: Number(feePerQty),
					free_threshold_qty: Number(freeThreshold),
					overdue_after_days: Number(overdueDays),
					is_trial: isTrial
				})
			});
			await invalidateAll();
			globalToast.success('Tarif platform disimpan.');
		} catch (err) {
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan konfigurasi.');
		} finally {
			savingCfg = false;
		}
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="font-display text-2xl font-bold">Dashboard Platform</h1>
				<p class="text-sm text-muted-foreground">Monitoring pemakaian dan tagihan komisi harian.</p>
			</div>

			<div class="flex items-center gap-2">
				<div class="inline-flex rounded-xl border border-border bg-card p-1">
					{#each ['7d', '30d', '90d'] as p}
						<button
							type="button"
							onclick={() => goto(`/superadmin/dashboard?period=${p}`)}
							class="rounded-lg px-3 py-1.5 text-xs font-extrabold {data.period === p
								? 'bg-primary text-on-primary'
								: 'text-muted-foreground'}"
						>
							{p}
						</button>
					{/each}
				</div>
				<a
					href="/superadmin/billing"
					class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-on-primary"
				>
					<span>Kelola Tagihan</span>
					<ArrowRight class="size-4" />
				</a>
			</div>
		</div>



		{#await data.analytics}
			<Skeleton variant="kpi" count={4} />
			<Skeleton variant="card" count={2} />
		{:then stats}
			{#if stats}
				<div
					class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs {stats.is_trial
						? 'border-amber-300 bg-amber-50 text-amber-900'
						: 'border-done/30 bg-done-soft/60 text-foreground'}"
				>
					<div class="flex items-start gap-2.5 sm:items-center">
						<span
							class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl sm:mt-0 {stats.is_trial
								? 'bg-amber-200/70 text-amber-900'
								: 'bg-done/15 text-done'}"
						>
							<FlaskConical class="size-4" />
						</span>
						<div>
							<p class="font-extrabold">
								{stats.is_trial
									? 'Mode Uji Coba Aktif'
									: 'Mode Penagihan Normal Aktif (Trial Nonaktif)'}
							</p>
							<p class="mt-0.5 font-medium opacity-85">
								{stats.is_trial
									? 'Tagihan layanan digratiskan (Rp 0), namun simulasi komisi tetap dicatat untuk evaluasi.'
									: 'Komisi layanan harian dihitung dan ditagihkan normal sesuai konfigurasi tarif.'}
							</p>
						</div>
					</div>
					<button
						type="button"
						disabled={togglingTrial || savingCfg}
						onclick={() => toggleTrialMode(!stats.is_trial)}
						class="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition disabled:opacity-50 {stats.is_trial
							? 'bg-amber-900 text-white hover:bg-amber-950'
							: 'border border-border bg-card text-foreground hover:bg-muted'}"
					>
						{#if togglingTrial}
							<Loader2 class="size-3.5 animate-spin" />
						{:else}
							<Power class="size-3.5" />
						{/if}
						<span>{stats.is_trial ? 'Nonaktifkan Mode Trial' : 'Nyalakan Mode Trial'}</span>
					</button>
				</div>
				<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<div class="rounded-2xl border border-border bg-card p-4 shadow-sm">
						<p class="text-xs font-bold text-muted-foreground">Komisi Hari Ini</p>
						<p class="mt-1 font-display text-xl font-bold text-primary-strong">
							{rupiah(stats.current_week_fee_cents)}
						</p>
						{#if stats.is_trial || stats.current_week_simulated_fee_cents > 0}
							<p class="mt-1 text-xs font-bold text-amber-700">
								Simulasi: {rupiah(stats.current_week_simulated_fee_cents)}
							</p>
						{:else}
							<p class="mt-1 text-xs text-muted-foreground">
								Reversal: {rupiah(stats.current_week_reversal_cents)}
							</p>
						{/if}
					</div>

					<div class="rounded-2xl border border-border bg-card p-4 shadow-sm">
						<p class="text-xs font-bold text-muted-foreground">Tagihan Outstanding</p>
						<p class="mt-1 font-display text-xl font-bold text-waiting">
							{rupiah(stats.outstanding_fee_cents)}
						</p>
						<p class="mt-1 text-xs text-muted-foreground">
							Pending {stats.pending_billings_count} · Overdue {stats.overdue_billings_count}
						</p>
					</div>

					<div class="rounded-2xl border border-border bg-card p-4 shadow-sm">
						<p class="text-xs font-bold text-muted-foreground">Total Order ({data.period})</p>
						<p class="mt-1 font-display text-xl font-bold">{stats.total_orders}</p>
						<p class="mt-1 text-xs text-muted-foreground">
							Rata-rata {stats.avg_qty_per_order} item · {stats.free_orders_pct}% gratis
						</p>
					</div>

					<div class="rounded-2xl border border-border bg-card p-4 shadow-sm">
						<p class="text-xs font-bold text-muted-foreground">Akumulasi Bersih</p>
						<p class="mt-1 font-display text-xl font-bold text-done">
							{rupiah(stats.total_accumulated_net_cents)}
						</p>
						<p class="mt-1 text-xs text-muted-foreground">
							Bruto {rupiah(stats.total_accumulated_fee_cents)}
							{#if stats.total_accumulated_simulated_cents > 0}
								· Simulasi {rupiah(stats.total_accumulated_simulated_cents)}
							{/if}
						</p>
					</div>
				</div>

				<!-- Daily / Period Bar Chart -->
				{@const maxFee = Math.max(
					1,
					...stats.weekly_buckets.map((b) =>
						b.is_trial_waived ? b.simulated_fee_cents : b.gross_fee_cents
					)
				)}
				<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h2 class="font-display text-lg font-bold">Pendapatan Platform Harian</h2>
						<span class="text-xs text-muted-foreground">Batang bernilai simulasi ditandai (Trial)</span>
					</div>
					{#if stats.weekly_buckets.length === 0}
						<p class="mt-3 text-sm text-muted-foreground">Belum ada data tagihan harian.</p>
					{:else}
						<div class="mt-5 flex h-52 items-end gap-3 overflow-x-auto pt-4">
							{#each stats.weekly_buckets as b}
								{@const val = b.is_trial_waived ? b.simulated_fee_cents : b.net_fee_cents}
								{@const h = Math.max(6, Math.round((val / maxFee) * 145))}
								<div class="flex min-w-20 flex-col items-center gap-1.5">
									<span class="text-[10px] font-bold text-foreground">
										{rupiah(val)}{b.is_trial_waived ? ' (Trial)' : ''}
									</span>
									<div
										class="w-10 rounded-t-lg {b.is_trial_waived
											? 'border border-dashed border-amber-500 bg-amber-300/70'
											: b.status === 'paid'
												? 'bg-done'
												: b.status === 'overdue'
													? 'bg-primary'
													: b.status === 'current'
														? 'bg-amber-400'
														: 'bg-waiting'}"
										style="height: {h}px"
									></div>
									<span class="text-[10px] font-bold text-muted-foreground">
										{b.period_start === b.period_end
											? b.period_start.slice(5)
											: `${b.period_start.slice(5)}–${b.period_end.slice(5)}`}
									</span>
								</div>
							{/each}
						</div>
					{/if}
				</section>
			{/if}
		{/await}

		<!-- Platform Config -->
		{#await data.platformConfig then cfg}
			{#if cfg}
				<form onsubmit={savePlatformConfig} class="rounded-3xl border border-border bg-card p-5 shadow-sm">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h2 class="font-display text-lg font-bold">Konfigurasi Tarif Platform</h2>
						<span class="rounded-full bg-background px-3 py-1 text-xs font-bold text-muted-foreground">
							Siklus: {cfg.billing_period === 'daily' ? 'Harian' : cfg.billing_period}
						</span>
					</div>
					<div class="mt-4 grid gap-4 sm:grid-cols-3">
						<div>
							<label for="pc-fee" class="text-xs font-bold">Biaya per Qty (Rp)</label>
							<input id="pc-fee" type="number" min="0" bind:value={feePerQty} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
						<div>
							<label for="pc-th" class="text-xs font-bold">Batas Gratis (qty &gt; nilai ini gratis)</label>
							<input id="pc-th" type="number" min="1" bind:value={freeThreshold} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
						<div>
							<label for="pc-od" class="text-xs font-bold">Jatuh Tempo Overdue (hari)</label>
							<input id="pc-od" type="number" min="1" bind:value={overdueDays} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
					</div>
					<label class="mt-4 flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-bold">
						<input type="checkbox" bind:checked={isTrial} class="size-4 accent-primary" />
						<span>Aktifkan Mode Uji Coba (Biaya layanan 100% digratiskan, simulasi tetap tercatat)</span>
					</label>
					<button
						type="submit"
						disabled={savingCfg}
						class="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-foreground px-4 text-xs font-extrabold text-white"
					>
						{#if savingCfg}<Loader2 class="size-4 animate-spin" />{/if}
						<span>Simpan Tarif</span>
					</button>
				</form>
			{/if}
		{/await}
	</div>
</main>
