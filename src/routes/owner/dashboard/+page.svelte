<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import {
		ArrowRight,
		Loader2,
		PackageCheck,
		TrendingDown,
		TrendingUp,
		UtensilsCrossed
	} from 'lucide-svelte';
	import OpenStoreStockModal from '$lib/components/OpenStoreStockModal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch } from '$lib/api';
	import { getStoreOpenStatus, rupiah, timeOf } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type { AnalyticsBucket } from '$lib/types';

	let { data } = $props();

	const analyticsRes = createAsyncResource(
		() => data.analytics,
		() => data.period
	);
	const adminCfgRes = createAsyncResource(() => data.adminConfig);
	const menuRes = createAsyncResource(() => data.menu);

	let showRevenue = $state(true);
	let showProfit = $state(true);
	let activeBucketIdx = $state<number | null>(null);
	let chartWrapWidth = $state(640);
	let openModal = $state(false);
	let togglingStore = $state(false);

	const PERIODS = [
		{ id: 'today', label: 'Hari Ini', compareLabel: '' },
		{ id: '7d', label: '7 Hari', compareLabel: 'vs 7 hari sebelumnya' },
		{ id: 'month', label: 'Bulan Ini', compareLabel: 'vs periode bulan lalu' }
	];

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (['order.created', 'order.status_changed', 'payment.verified'].includes(msg.event)) {
				invalidate('app:analytics');
			} else if (msg.event === 'store.config_updated') {
				invalidate('app:admin-config');
			}
		});
		return () => unsub();
	});

	function showToast(msg: string) {
		toast.success(msg);
	}

	function deltaPct(cur: number, prev: number | null): number | null {
		if (prev === null || prev === 0) return null;
		return Math.round(((cur - prev) / prev) * 100);
	}

	function compactRupiah(n: number): string {
		if (n === 0) return 'Rp0';
		const abs = Math.abs(n);
		const sign = n < 0 ? '-' : '';
		if (abs >= 1_000_000) return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt`;
		if (abs >= 1_000) return `${sign}Rp${Math.round(abs / 1_000)}rb`;
		return `${sign}Rp${abs}`;
	}

	async function setStoreMode(mode: 'open' | 'closed') {
		togglingStore = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ open_mode: mode })
			});
			await invalidate('app:admin-config');
		} finally {
			togglingStore = false;
		}
	}

	function buildChartGeometry(buckets: AnalyticsBucket[], width: number) {
		const H = 260;
		const PAD = { top: 16, right: 16, bottom: 32, left: 56 };
		const plotW = Math.max(200, width - PAD.left - PAD.right);
		const plotH = H - PAD.top - PAD.bottom;
		const n = buckets.length;

		const vals = buckets.flatMap((b) => [
			showRevenue && b.revenue_cents !== null ? b.revenue_cents : 0,
			showProfit && b.profit_cents !== null ? b.profit_cents : 0
		]);
		const maxRaw = Math.max(100_000, ...vals);
		const minRaw = Math.min(0, ...vals);
		const roughStep = (maxRaw - minRaw) / 4;
		const mag = 10 ** Math.floor(Math.log10(roughStep));
		const norm = roughStep / mag;
		const factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
		const step = factor * mag;
		const yMin = minRaw < 0 ? Math.floor(minRaw / step) * step : 0;
		const yMax = yMin + Math.ceil((maxRaw - yMin) / step) * step;
		const ticks: number[] = [];
		for (let v = yMin; v <= yMax + 1e-6; v += step) ticks.push(v);

		const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (plotW * i) / (n - 1));
		const y = (v: number) => PAD.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;

		const pathFor = (pick: (b: AnalyticsBucket) => number | null) => {
			let d = '';
			let pen = false;
			buckets.forEach((b, i) => {
				const v = pick(b);
				if (v === null) {
					pen = false;
					return;
				}
				d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
				pen = true;
			});
			return d.trim();
		};

		return { H, PAD, plotW, plotH, ticks, x, y, pathFor };
	}
</script>

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="@container mx-auto flex w-full max-w-7xl flex-col gap-3 @3xl:gap-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap items-center gap-2">
				{#if adminCfgRes.data}
					{@const cfg = adminCfgRes.data}
					{@const storeStatus = getStoreOpenStatus(cfg.business_hours, cfg.open_mode, cfg.closed_note)}
					<div class="inline-flex h-10 items-center gap-3 rounded-lg border border-border bg-card pr-2 pl-3">
						<span class="size-2.5 shrink-0 rounded-full {storeStatus.open ? 'bg-done' : 'bg-primary'}"></span>
						<span class="font-display text-sm font-bold">
							{storeStatus.open ? 'Kedai Buka' : 'Kedai Tutup'}
						</span>
						<button
							type="button"
							role="switch"
							disabled={togglingStore}
							aria-checked={storeStatus.open}
							aria-label="Ubah status kedai"
							onclick={() => {
								if (storeStatus.open) {
									setStoreMode('closed').then(() => showToast('Kedai ditutup sementara.'));
								} else {
									openModal = true;
								}
							}}
							class="grid h-11 place-items-center px-1"
						>
							{#if togglingStore}
								<Loader2 class="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
							{:else}
								<span
									class="relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 {storeStatus.open
										? 'bg-done'
										: 'bg-muted-foreground/45'}"
								>
									<span
										class="size-5 rounded-full bg-white shadow transition-transform duration-150 {storeStatus.open
											? 'translate-x-5'
											: 'translate-x-0'}"
									></span>
								</span>
							{/if}
						</button>
					</div>
				{/if}

				<a
					href="/owner/products?tab=stock"
					class="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 font-display text-sm font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10"
				>
					<PackageCheck class="size-4 text-primary" aria-hidden="true" />
					Update Stok
				</a>
			</div>

			<div
				role="group"
				aria-label="Filter periode laporan"
				class="inline-flex shrink-0 gap-0.5 rounded-lg border border-border bg-card p-0.5"
			>
				{#each PERIODS as p}
					{@const active = data.period === p.id || (data.period === '30d' && p.id === 'month')}
					<button
						type="button"
						aria-pressed={active}
						onclick={() => {
							activeBucketIdx = null;
							goto(`/owner/dashboard?period=${p.id}`, {
								keepFocus: true,
								noScroll: true,
								replaceState: true
							});
						}}
						class="min-h-11 rounded-md px-3 font-display text-sm font-semibold whitespace-nowrap transition-colors duration-150 sm:px-4 {active
							? 'bg-primary/10 text-primary'
							: 'text-foreground hover:bg-background'}"
					>
						{p.label}
					</button>
				{/each}
			</div>
		</div>

		{#if analyticsRes.loading}
			<Skeleton variant="dashboard" />
		{:else if analyticsRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat analytics: {analyticsRes.error instanceof Error
					? analyticsRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if analyticsRes.data}
			{@const stats = analyticsRes.data}
				{@const periodMeta = PERIODS.find((p) => p.id === data.period) ?? PERIODS[0]}
				{@const revDelta = deltaPct(stats.revenue_cents, stats.prev_revenue_cents)}
				{@const profDelta = deltaPct(stats.profit_cents, stats.prev_profit_cents)}
				{@const posRatio =
					stats.completed_orders > 0
						? Math.round((stats.pos_orders / stats.completed_orders) * 100)
						: 0}
				{@const menuLookup = new Map((menuRes.data?.items ?? []).map((m) => [m.id, m]))}

				<p
					class="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-muted-foreground tabular-nums"
				>
					<span class="inline-flex items-center gap-2">
						<span
							class="size-2 rounded-full bg-done motion-safe:animate-pulse"
							aria-hidden="true"
						></span>
						Diperbarui {timeOf(Date.now())}
					</span>
					<span aria-hidden="true">·</span>
					<span>
						<span class="text-foreground">{stats.live_paid_count}</span> transaksi lunas
					</span>
				</p>

				<!-- KPI: 2x2 di tablet portrait & mobile, 4 kolom saat area konten lega -->
				<section
					aria-label="Ringkasan performa utama"
					class="grid grid-cols-2 gap-3 @3xl:grid-cols-4"
				>
					<article class="flex min-w-0 flex-col rounded-lg border border-border bg-card p-4">
						<p class="min-h-10 text-sm leading-tight font-bold text-muted-foreground">
							Pendapatan Kotor
						</p>
						<p
							class="mt-1 truncate font-display text-xl font-bold tracking-tight text-foreground tabular-nums @3xl:text-2xl"
						>
							{rupiah(stats.revenue_cents)}
						</p>
						<div class="mt-auto flex flex-col gap-1 pt-3 text-xs font-semibold text-muted-foreground tabular-nums">
							{#if (stats.cogs_cost_cents ?? 0) > 0 && (stats.daily_purchase_cost_cents ?? 0) > 0}
								<span>
									HPP {compactRupiah(stats.cogs_cost_cents ?? 0)} + Belanja {compactRupiah(stats.daily_purchase_cost_cents ?? 0)}
								</span>
							{:else if stats.profit_mode === 'DAILY_PURCHASE' || (stats.daily_purchase_cost_cents ?? 0) > 0}
								<span>Belanja modal {compactRupiah(stats.hpp_cents)}</span>
							{:else}
								<span>Modal bahan {compactRupiah(stats.hpp_cents)}</span>
							{/if}
							{#if revDelta !== null}
								<p
									class="flex items-center gap-1 text-xs font-bold tabular-nums {revDelta >= 0
										? 'text-done'
										: 'text-primary-strong'}"
								>
									{#if revDelta >= 0}
										<TrendingUp class="size-3.5 shrink-0" aria-hidden="true" />
									{:else}
										<TrendingDown class="size-3.5 shrink-0" aria-hidden="true" />
									{/if}
									<span>
										{revDelta >= 0 ? '+' : ''}{revDelta}% {periodMeta.compareLabel}
									</span>
								</p>
							{/if}
						</div>
					</article>

					<article class="flex min-w-0 flex-col rounded-lg border border-border bg-card p-4">
						<p class="min-h-10 text-sm leading-tight font-bold text-muted-foreground">
							Est. Keuntungan Bersih
						</p>
						<p
							class="mt-1 truncate font-display text-xl font-bold tracking-tight text-done tabular-nums @3xl:text-2xl"
						>
							{rupiah(stats.profit_cents)}
						</p>
						<div class="mt-auto flex flex-col gap-1 pt-3 text-xs font-semibold text-muted-foreground tabular-nums">
							<span>
								Margin {stats.margin_pct}% setelah
								{(stats.cogs_cost_cents ?? 0) > 0 && (stats.daily_purchase_cost_cents ?? 0) > 0
									? 'HPP & belanja'
									: stats.profit_mode === 'DAILY_PURCHASE' || (stats.daily_purchase_cost_cents ?? 0) > 0
										? 'belanja modal'
										: 'HPP'}
							</span>
							{#if profDelta !== null}
								<p
									class="flex items-center gap-1 text-xs font-bold tabular-nums {profDelta >= 0
										? 'text-done'
										: 'text-primary-strong'}"
								>
									{#if profDelta >= 0}
										<TrendingUp class="size-3.5 shrink-0" aria-hidden="true" />
									{:else}
										<TrendingDown class="size-3.5 shrink-0" aria-hidden="true" />
									{/if}
									<span>
										{profDelta >= 0 ? '+' : ''}{profDelta}% {periodMeta.compareLabel}
									</span>
								</p>
							{/if}
						</div>
					</article>

					<article class="flex min-w-0 flex-col rounded-lg border border-border bg-card p-4">
						<p class="min-h-10 text-sm leading-tight font-bold text-muted-foreground">
							Pesanan Selesai
						</p>
						<p
							class="mt-1 truncate font-display text-xl font-bold tracking-tight text-foreground tabular-nums @3xl:text-2xl"
						>
							{stats.completed_orders}
						</p>
						<div class="mt-auto flex flex-col gap-1 pt-3 text-xs font-semibold text-muted-foreground tabular-nums">
							<div class="flex items-center justify-between gap-1 font-bold">
								<span class="text-foreground">POS {stats.pos_orders}</span>
								<span class="text-primary">QR {stats.qr_orders}</span>
							</div>
							<div class="flex h-1 overflow-hidden rounded-full bg-primary/20" aria-hidden="true">
								<span
									class="bg-foreground transition-[width] duration-300"
									style="width: {posRatio}%"
								></span>
							</div>
						</div>
					</article>

					<a
						href="/owner/orders"
						class="group flex min-w-0 flex-col rounded-lg border p-4 text-left transition-colors duration-150 {stats.pending_verify_count > 0
							? 'border-waiting/60 bg-waiting-soft/50 hover:bg-waiting-soft'
							: 'border-border bg-card hover:border-primary/50 hover:bg-background'}"
					>
						<p class="min-h-10 text-sm leading-tight font-bold text-muted-foreground">
							Perlu Verifikasi Bayar
						</p>
						<p
							class="mt-1 truncate font-display text-xl font-bold tracking-tight tabular-nums @3xl:text-2xl {stats.pending_verify_count > 0
								? 'text-waiting'
								: 'text-foreground'}"
						>
							{stats.pending_verify_count}
						</p>
						<div class="mt-auto flex flex-col gap-1 pt-3 text-xs font-semibold text-muted-foreground tabular-nums">
							<span class="flex items-center justify-between gap-1 text-sm font-bold text-primary">
								{stats.pending_verify_count > 0 ? 'Buka antrean' : 'Lihat order'}
								<ArrowRight
									class="size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
									aria-hidden="true"
								/>
							</span>
						</div>
					</a>
				</section>

				<!-- BAWAH: 1 kolom di mobile, 2 kolom di tablet/desktop -->
				{@const geo = buildChartGeometry(stats.buckets, chartWrapWidth)}
				{@const activeBucket = activeBucketIdx !== null ? stats.buckets[activeBucketIdx] : null}
				<div class="grid grid-cols-1 gap-3 @2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] @3xl:gap-4">
					<section
						aria-labelledby="chart-heading"
						class="flex min-w-0 flex-col rounded-lg border border-border bg-card p-4"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div>
								<h2 id="chart-heading" class="text-base font-bold @3xl:text-lg">
									Omzet vs Profit Bersih
								</h2>
								{#if activeBucket}
									<p class="text-xs font-bold text-primary tabular-nums">
										{activeBucket.full_label}: Omzet {rupiah(activeBucket.revenue_cents ?? 0)}
										{#if activeBucket.profit_cents !== null}
											· Profit {rupiah(activeBucket.profit_cents)}
										{/if}
										({activeBucket.transactions} transaksi)
									</p>
								{:else if data.period === 'today' && stats.profit_mode === 'DAILY_PURCHASE'}
									<p class="text-xs font-semibold text-muted-foreground">
										Mode Belanja Harian: laba dihitung per hari (lihat ringkasan KPI di atas atau filter 7 Hari / Bulan Ini).
									</p>
								{/if}
							</div>
							<div class="flex items-center gap-1" role="group" aria-label="Tampilkan seri grafik">
								<button
									type="button"
									aria-pressed={showRevenue}
									onclick={() => {
										if (showRevenue && !showProfit) return;
										showRevenue = !showRevenue;
									}}
									class="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors {showRevenue
										? 'text-foreground'
										: 'text-muted-foreground opacity-60'}"
								>
									<span class="h-0.5 w-4 rounded-full bg-primary" aria-hidden="true"></span>
									Omzet
								</button>
								<button
									type="button"
									aria-pressed={showProfit}
									onclick={() => {
										if (showProfit && !showRevenue) return;
										showProfit = !showProfit;
									}}
									class="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors {showProfit
										? 'text-foreground'
										: 'text-muted-foreground opacity-60'}"
								>
									<span class="h-0.5 w-4 rounded-full bg-done" aria-hidden="true"></span>
									Profit Bersih
								</button>
							</div>
						</div>

						<div class="mt-3 w-full overflow-x-auto" bind:clientWidth={chartWrapWidth}>
							<svg width={Math.max(320, chartWrapWidth)} height={geo.H} class="select-none">
								{#each geo.ticks as t}
									<line
										x1={geo.PAD.left}
										x2={Math.max(320, chartWrapWidth) - geo.PAD.right}
										y1={geo.y(t)}
										y2={geo.y(t)}
										class="stroke-border/70"
										stroke-width="1"
									/>
									<text
										x={geo.PAD.left - 8}
										y={geo.y(t)}
										text-anchor="end"
										dominant-baseline="middle"
										class="fill-muted-foreground text-[11px] font-bold tabular-nums"
									>
										{compactRupiah(t)}
									</text>
								{/each}

								{#each stats.buckets as b, i}
									{#if data.period !== 'month' || i % 5 === 0}
										<text
											x={geo.x(i)}
											y={geo.H - 10}
											text-anchor="middle"
											class="fill-muted-foreground text-[11px] font-bold tabular-nums"
										>
											{b.label}
										</text>
									{/if}
								{/each}

								{#if showRevenue}
									<path
										d={geo.pathFor((b) => b.revenue_cents)}
										fill="none"
										class="stroke-primary"
										stroke-width="2.5"
										stroke-linejoin="round"
										stroke-linecap="round"
									/>
								{/if}
								{#if showProfit}
									<path
										d={geo.pathFor((b) => b.profit_cents)}
										fill="none"
										class="stroke-done"
										stroke-width="2.5"
										stroke-linejoin="round"
										stroke-linecap="round"
									/>
								{/if}

								{#each stats.buckets as b, i}
									{#if b.revenue_cents !== null || b.profit_cents !== null}
										<g
											role="button"
											tabindex="0"
											onmouseenter={() => (activeBucketIdx = i)}
											onclick={() => (activeBucketIdx = i)}
											onkeydown={(e) => e.key === 'Enter' && (activeBucketIdx = i)}
											class="cursor-pointer"
										>
											<rect
												x={geo.x(i) - 14}
												y={geo.PAD.top}
												width="28"
												height={geo.plotH}
												fill="transparent"
											/>
											{#if showRevenue && b.revenue_cents !== null}
												<circle
													cx={geo.x(i)}
													cy={geo.y(b.revenue_cents)}
													r={activeBucketIdx === i ? 5 : 3.5}
													class="fill-card stroke-primary"
													stroke-width="2"
												/>
											{/if}
											{#if showProfit && b.profit_cents !== null}
												<circle
													cx={geo.x(i)}
													cy={geo.y(b.profit_cents)}
													r={activeBucketIdx === i ? 5 : 3.5}
													class="fill-card stroke-done"
													stroke-width="2"
												/>
											{/if}
										</g>
									{/if}
								{/each}
							</svg>
						</div>
					</section>

					<!-- Menu Terlaris -->
					<section
						aria-labelledby="top-menu-heading"
						class="flex min-w-0 flex-col rounded-lg border border-border bg-card"
					>
						<div class="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
							<h2 id="top-menu-heading" class="min-w-0 truncate text-base font-bold @3xl:text-lg">
								Menu Terlaris · {periodMeta.label}
							</h2>
							<span class="shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
								Top {stats.top_menus.length}
							</span>
						</div>

						{#if stats.top_menus.length === 0}
							<div class="grid flex-1 place-items-center px-4 py-10 text-center text-sm font-semibold text-muted-foreground">
								Belum ada penjualan pada periode ini.
							</div>
						{:else}
							{@const maxQty = stats.top_menus[0]?.qty || 1}
							<ol class="divide-y divide-border">
								{#each stats.top_menus as tm, idx (tm.menu_item_id ?? tm.name)}
									{@const menuItem = tm.menu_item_id ? menuLookup.get(tm.menu_item_id) : undefined}
									{@const widthPct = Math.max(8, Math.round((tm.qty / maxQty) * 100))}
									<li class="px-4 py-3">
										<div class="flex items-center gap-3">
											<span
												class="w-5 shrink-0 text-center font-display text-sm font-bold tabular-nums {idx === 0
													? 'text-primary'
													: 'text-muted-foreground'}"
											>
												{idx + 1}
											</span>
											{#if menuItem?.image_url}
												<img
													src={menuItem.image_url}
													alt=""
													loading="lazy"
													width="44"
													height="44"
													class="size-11 shrink-0 rounded-lg object-cover"
													style="object-position: {menuItem.image_position || '50% 50%'}"
												/>
											{:else}
												<span class="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-primary/40">
													<UtensilsCrossed class="size-5" aria-hidden="true" />
												</span>
											{/if}
											<div class="min-w-0 flex-1">
												<p class="line-clamp-2 font-display text-sm leading-snug font-bold text-foreground">
													{tm.name}
												</p>
												<p class="text-xs font-semibold text-muted-foreground tabular-nums">
													{tm.qty} porsi · {tm.category}
												</p>
											</div>
											<div class="shrink-0 text-right tabular-nums">
												<p class="font-display text-sm font-bold text-foreground">
													{rupiah(tm.revenue_cents)}
												</p>
												{#if tm.profit_cents !== 0 || stats.profit_mode !== 'DAILY_PURCHASE'}
													<p class="text-xs font-bold text-done">
														+{rupiah(tm.profit_cents)}
													</p>
												{/if}
											</div>
										</div>
										<div
											class="mt-2 ml-8 h-1 overflow-hidden rounded-full bg-primary/10"
											aria-hidden="true"
										>
											<div
												class="h-full rounded-full bg-primary transition-[width] duration-300"
												style="width: {widthPct}%"
											></div>
										</div>
									</li>
								{/each}
							</ol>
						{/if}
					</section>
				</div>
		{/if}
	</div>
</main>

{#if menuRes.data}
	<OpenStoreStockModal
		open={openModal}
		menus={menuRes.data.items}
		addons={menuRes.data.addons}
		profitMode={adminCfgRes.data?.profit_mode ?? 'COGS'}
		busy={togglingStore}
		onClose={() => (openModal = false)}
		onUseCurrentStock={async () => {
			await setStoreMode('open');
			openModal = false;
			showToast('Kedai sekarang buka dengan stok saat ini.');
		}}
		onGoToDailyStock={async () => {
			await setStoreMode('open');
			openModal = false;
			await goto('/owner/products?tab=stock&edit=1');
		}}
	/>
{/if}
