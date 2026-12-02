<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import {
		ArrowRight,
		Clock3,
		History,
		MapPin,
		QrCode,
		ShieldCheck,
		Star,
		UtensilsCrossed
	} from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { dayName, getStoreOpenStatus, queueLabel, rupiah, tableLabel } from '$lib/format';
	import { syncActiveGuestOrders } from '$lib/guest';
	import { activeGuestOrders, myOrderIds, setTableFromQr } from '$lib/stores';

	let { data } = $props();

	let loadingActive = $state(false);
	let showAllHours = $state(false);

	$effect(() => {
		if (browser && data.tableParam) {
			setTableFromQr(data.tableParam);
		}
	});

	onMount(async () => {
		if ($myOrderIds.length === 0) return;
		loadingActive = $activeGuestOrders.length === 0;
		try {
			await syncActiveGuestOrders();
		} finally {
			loadingActive = false;
		}
	});

	const STEPS = [
		{
			no: '1',
			title: 'Pilih Menu',
			desc: 'Pilih paket nasi, dadar spesial, dan lauk tambahan favoritmu.'
		},
		{
			no: '2',
			title: 'Bayar QRIS',
			desc: 'Scan QRIS kedai, transfer sesuai nominal hingga digit terakhir, lalu unggah bukti.'
		},
		{
			no: '3',
			title: 'Pantau Antrean',
			desc: 'Kasir verifikasi, pesanan dimasak, dan kamu dapat notifikasi saat siap.'
		}
	];
</script>

<div class="mx-auto flex min-h-dvh max-w-2xl flex-col bg-background shadow-xl">
	<!-- Top Navigation -->
	<header class="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border/70 bg-background/95 px-4 backdrop-blur">
		<a href="/" aria-label="Beranda">
			<Logo />
		</a>
		<div class="flex items-center gap-2">
			<a
				href="/history"
				class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-sm font-bold text-foreground hover:border-primary/40"
			>
				<History class="size-4 text-primary" />
				<span>Riwayat</span>
			</a>
			<a
				href="/owner/login"
				class="inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-muted-foreground hover:bg-primary/10 hover:text-foreground"
				title="Portal Staff & Owner"
			>
				<ShieldCheck class="size-4" />
				<span class="hidden sm:inline">Staff</span>
			</a>
		</div>
	</header>

	<main class="flex flex-1 flex-col gap-6 px-4 py-5 pb-24">
		<!-- QR Meja Banner -->
		{#if data.tableParam}
			<div class="flex items-center gap-3 rounded-2xl border-2 border-primary/30 bg-card p-3.5 shadow-sm">
				<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-on-primary">
					<QrCode class="size-5" />
				</span>
				<div class="min-w-0 flex-1">
					<p class="text-xs font-extrabold uppercase tracking-wider text-primary">QR Meja Terdeteksi</p>
					<p class="truncate font-display text-base font-bold">
						Kamu memesan untuk {tableLabel(data.tableParam)}
					</p>
				</div>
			</div>
		{/if}

		<!-- Store Hero & Status -->
		{#await data.config}
			<Skeleton variant="detail" />
		{:then cfg}
			{@const openInfo = getStoreOpenStatus(cfg.business_hours, cfg.open_mode, cfg.closed_note)}
			<section class="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
				{#await data.menu}
					<div class="aspect-[16/9] w-full animate-pulse bg-muted"></div>
				{:then menuData}
					{@const heroItem = menuData.items.find((i) => i.image_url) ?? null}
					<div class="relative aspect-[16/9] w-full overflow-hidden bg-foreground/10">
						<img
							src={heroItem?.image_url || '/menu/hero.webp'}
							alt={cfg.store_name}
							class="h-full w-full object-cover"
							style="object-position: {heroItem?.image_position || '40% 50%'}"
						/>
						<div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"></div>
						<div class="absolute right-4 bottom-4 left-4 text-white">
							<div class="mb-2 flex flex-wrap items-center gap-2">
								<span
									class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold {openInfo.open
										? 'bg-done text-white'
										: 'bg-primary text-white'}"
								>
									<span class="size-2 rounded-full bg-white"></span>
									{openInfo.open ? 'Buka Sekarang' : 'Tutup'}
								</span>
								<span class="rounded-full bg-black/50 px-2.5 py-1 text-xs font-semibold backdrop-blur-sm">
									{openInfo.label}
								</span>
							</div>
							<h1 class="font-display text-2xl font-bold sm:text-3xl">{cfg.store_name}</h1>
							<p class="mt-1 flex items-center gap-1.5 text-sm text-white/90">
								<MapPin class="size-4 shrink-0" />
								<span>{cfg.location}</span>
							</p>
						</div>
					</div>
				{:catch}
					<div class="p-5">
						<h1 class="font-display text-2xl font-bold">{cfg.store_name}</h1>
						<p class="text-sm text-muted-foreground">{cfg.location}</p>
					</div>
				{/await}

				<div class="flex flex-col gap-3 p-4">
					<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
						<button
							type="button"
							onclick={() => (showAllHours = !showAllHours)}
							class="inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
						>
							<Clock3 class="size-4" />
							<span>{showAllHours ? 'Sembunyikan jadwal buka' : 'Lihat jadwal jam buka'}</span>
						</button>
						<span class="text-xs font-semibold text-muted-foreground">
							Estimasi masak ~{cfg.prep_minutes} menit
						</span>
					</div>

					{#if showAllHours}
						<div class="grid grid-cols-1 gap-1.5 rounded-2xl bg-background p-3 text-sm sm:grid-cols-2">
							{#each [1, 2, 3, 4, 5, 6, 0] as dow}
								{@const row = cfg.business_hours.find((h) => h.day_of_week === dow)}
								<div class="flex items-center justify-between rounded-lg bg-card px-3 py-1.5 ring-1 ring-border/60">
									<span class="font-bold">{dayName(dow)}</span>
									{#if !row || row.is_closed}
										<span class="text-xs font-bold text-primary-strong">Tutup</span>
									{:else}
										<span class="text-xs font-semibold tabular-nums text-muted-foreground">
											{row.open_time} – {row.close_time}
										</span>
									{/if}
								</div>
							{/each}
						</div>
					{/if}

					<a
						href="/menu"
						class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-transform hover:bg-primary-strong active:translate-y-[2px]"
					>
						<UtensilsCrossed class="size-5" />
						<span>Lihat Menu & Pesan Sekarang</span>
						<ArrowRight class="size-5" />
					</a>
				</div>
			</section>
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat info toko: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}

		<!-- Active Orders on Device -->
		{#if loadingActive && $activeGuestOrders.length === 0}
			<Skeleton variant="card" count={1} />
		{:else if $activeGuestOrders.length > 0}
			<section class="flex flex-col gap-2.5">
				<h2 class="font-display text-lg font-bold">Pesanan Aktif Kamu</h2>
				{#each $activeGuestOrders.slice(0, 3) as ord}
					<a
						href={ord.payment_status === 'unpaid' || ord.payment_status === 'rejected'
							? `/pay/${ord.id}`
							: `/order/${ord.id}`}
						class="flex items-center justify-between gap-3 rounded-2xl border-2 border-primary/25 bg-card p-3.5 shadow-sm transition hover:border-primary"
					>
						<div class="flex items-center gap-3">
							<span class="grid size-12 place-items-center rounded-xl bg-primary/10 font-display text-lg font-bold text-primary">
								#{queueLabel(ord.queue_number)}
							</span>
							<div>
								<p class="font-bold">{ord.ref} · {rupiah(ord.total_cents)}</p>
								<p class="text-xs text-muted-foreground">
									{ord.lines.map((l) => `${l.qty}x ${l.name}`).join(', ')}
								</p>
							</div>
						</div>
						<StatusPill status={ord.status} />
					</a>
				{/each}
			</section>
		{/if}

		<!-- Cara Pesan -->
		<section class="flex flex-col gap-3">
			<h2 class="font-display text-lg font-bold">Cara Pesan Mandiri</h2>
			<div class="grid gap-3 sm:grid-cols-3">
				{#each STEPS as step}
					<div class="rounded-2xl border border-border bg-card p-4 shadow-sm">
						<span class="grid size-8 place-items-center rounded-xl bg-primary/10 font-display text-sm font-bold text-primary">
							{step.no}
						</span>
						<h3 class="mt-2.5 font-display text-base font-bold">{step.title}</h3>
						<p class="mt-1 text-xs text-muted-foreground">{step.desc}</p>
					</div>
				{/each}
			</div>
		</section>

		<!-- Ulasan Terbaru -->
		<section class="flex flex-col gap-3">
			<h2 class="font-display text-lg font-bold">Kata Pelanggan</h2>
			{#await data.reviews}
				<Skeleton variant="card" count={2} />
			{:then reviews}
				{#if reviews.length === 0}
					<p class="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
						Belum ada ulasan terbaru. Jadilah yang pertama memberi ulasan setelah memesan!
					</p>
				{:else}
					<div class="grid gap-3 sm:grid-cols-2">
						{#each reviews as rev}
							<article class="rounded-2xl border border-border bg-card p-4 shadow-sm">
								<div class="flex items-center justify-between gap-2">
									<p class="font-bold">{rev.customer_name}</p>
									<span class="inline-flex items-center gap-0.5 text-amber-500">
										{#each Array(rev.rating) as _}
											<Star class="size-3.5 fill-current" />
										{/each}
									</span>
								</div>
								<p class="mt-1.5 text-sm text-muted-foreground">"{rev.comment}"</p>
								{#if rev.reply}
									<div class="mt-2 rounded-xl bg-amber-50/70 px-3 py-2 text-xs">
										<span class="font-bold text-amber-900">Balasan kedai:</span>
										<span class="text-foreground"> {rev.reply}</span>
									</div>
								{/if}
							</article>
						{/each}
					</div>
				{/if}
			{:catch}
				<!-- ignore error -->
			{/await}
		</section>
	</main>
</div>
