<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import {
		ArrowRight,
		Clock3,
		History,
		MapPin,
		QrCode,
		ScanLine,
		Soup,
		Star,
		Store,
		Wallet
	} from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import WhatsAppLink from '$lib/components/WhatsAppLink.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { dayName, getStoreOpenStatus, tableLabel } from '$lib/format';
	import { syncActiveGuestOrders } from '$lib/guest';
	import { activeGuestOrders, draftOrder, myOrderIds, setTableFromQr } from '$lib/stores';

	let { data } = $props();

	const configRes = createAsyncResource(() => data.config);
	const reviewsRes = createAsyncResource(() => data.reviews);

	$effect(() => {
		if (browser && data.tableParam) {
			setTableFromQr(data.tableParam);
		}
	});

	onMount(async () => {
		if ($myOrderIds.length > 0) {
			await syncActiveGuestOrders();
		}
	});

	const STEPS = [
		{ Icon: Soup, title: 'Pilih menu', desc: 'Tambah dadar dan minuman favorit ke keranjang.' },
		{ Icon: Wallet, title: 'Bayar QRIS', desc: 'Scan kode QRIS kantin, tanpa uang tunai.' },
		{ Icon: ScanLine, title: 'Pantau pesanan', desc: 'Lihat status dari dapur secara langsung.' }
	] as const;

	const today = new Date().getDay();
	const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
</script>

<div
	class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]"
>
	<header class="flex h-16 items-center justify-between px-4">
		<a href="/" aria-label="Beranda">
			<Logo />
		</a>
		<a
			href="/history"
			class="relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
		>
			<History class="size-5" aria-hidden="true" />
			Riwayat
			{#if $activeGuestOrders.length > 0}
				<span
					class="absolute -top-0.5 right-0 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-on-primary"
				>
					{$activeGuestOrders.length}
					<span class="sr-only"> pesanan aktif</span>
				</span>
			{/if}
		</a>
	</header>

	<main class="flex-1 px-4 pb-32">
		<section
			class="relative overflow-hidden rounded-[28px] bg-primary text-on-primary shadow-[0_6px_0_0_var(--color-primary-strong)]"
		>
			<img
				src="/menu/hero.webp"
				alt="Nasi dadar mercon dengan taburan cabai dan semangkuk sambal"
				class="aspect-[4/3] w-full object-cover"
				width="1400"
				height="933"
				fetchpriority="high"
			/>
			{#if configRes.data}
				{@const cfg = configRes.data}
				{@const status = getStoreOpenStatus(cfg.business_hours, cfg.open_mode, cfg.closed_note)}
				<span
					class="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold shadow-md {status.open
						? 'bg-done-soft text-done'
						: 'bg-card text-muted-foreground'}"
				>
					<span
						class="size-2 rounded-full {status.open
							? 'animate-pulse bg-done'
							: 'bg-muted-foreground'}"
						aria-hidden="true"
					></span>
					{status.open ? 'Buka' : 'Tutup'} · {status.label}
				</span>
			{:else}
				<span
					class="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-card px-3 py-2 text-sm font-bold text-muted-foreground shadow-md"
				>
					<span class="size-2 rounded-full bg-muted-foreground" aria-hidden="true"></span>
					Memuat...
				</span>
			{/if}
			<div class="p-5 pt-4">
				<p class="text-sm font-bold tracking-wide text-on-primary/80 uppercase">Kantin Kampus</p>
				<h1 class="mt-1 text-[2.1rem] font-bold text-balance">Dadar pedas, pesan tanpa antre.</h1>
				<p class="mt-2 text-on-primary/90">
					Dadar telur tebal dengan sambal mercon khas kami. Pesan dari meja, bayar QRIS, kami antar
					saat siap.
				</p>
			</div>
		</section>

		{#if data.tableParam && $draftOrder.tableId}
			<div
				class="mt-4 flex items-center gap-3 rounded-2xl border-2 border-dashed border-primary/40 bg-card p-4"
			>
				<span class="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
					<QrCode class="size-5" aria-hidden="true" />
				</span>
				<div>
					<p class="font-display text-lg font-semibold">Kamu di {tableLabel($draftOrder.tableId)}</p>
					<p class="text-sm text-muted-foreground">Nomor meja terisi otomatis dari QR Code.</p>
				</div>
			</div>
		{/if}

		<section class="mt-8" aria-labelledby="cara-pesan">
			<h2 id="cara-pesan" class="text-2xl font-semibold">Cara pesan</h2>
			<ol class="mt-3 grid gap-3">
				{#each STEPS as s, i (s.title)}
					<li
						class="flex items-center gap-4 rounded-2xl bg-card p-4 shadow-[0_2px_0_0_var(--color-border)]"
					>
						<span
							class="relative grid size-12 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"
						>
							<s.Icon class="size-6" aria-hidden="true" />
							<span
								class="absolute -top-1.5 -left-1.5 grid size-6 place-items-center rounded-full bg-foreground font-display text-xs font-bold text-white"
							>
								{i + 1}
							</span>
						</span>
						<div>
							<p class="font-display text-lg font-semibold">{s.title}</p>
							<p class="text-sm text-muted-foreground">{s.desc}</p>
						</div>
					</li>
				{/each}
			</ol>
		</section>

		{#if reviewsRes.data && reviewsRes.data.length > 0}
			{@const reviews = reviewsRes.data}
			{@const shown = reviews.filter((r) => r.comment).slice(0, 3)}
			<section class="mt-8" aria-labelledby="testimoni">
				<div class="flex items-end justify-between gap-3">
					<h2 id="testimoni" class="text-2xl font-semibold">Kata pelanggan</h2>
					<p class="flex items-center gap-1 font-display text-lg font-bold tabular-nums">
						<Star class="size-5 fill-accent text-accent" aria-hidden="true" />
						{(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}
						<span class="text-sm font-semibold text-muted-foreground">({reviews.length})</span>
					</p>
				</div>
				{#if shown.length > 0}
					<ul class="mt-3 grid gap-3">
						{#each shown as rev (rev.id)}
							<li class="rounded-2xl bg-card p-4 shadow-[0_2px_0_0_var(--color-border)]">
								<div class="flex items-center justify-between gap-2">
									<p class="font-display text-base font-semibold">{rev.customer_name}</p>
									<span
										class="inline-flex items-center gap-0.5"
										role="img"
										aria-label="{rev.rating} dari 5 bintang"
									>
										{#each [1, 2, 3, 4, 5] as n (n)}
											<Star
												class="size-4 {n <= rev.rating
													? 'fill-accent text-accent'
													: 'text-border'}"
												aria-hidden="true"
											/>
										{/each}
									</span>
								</div>
								<p class="mt-1 text-foreground/90">“{rev.comment}”</p>
								{#if rev.reply}
									<p class="mt-2 rounded-xl bg-accent-soft px-3 py-2 text-sm">
										<span class="font-bold text-accent">Balasan kedai: </span>
										{rev.reply}
									</p>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}

		{#if configRes.data}
			{@const cfg = configRes.data}
			<section
				class="mt-8 rounded-2xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
				aria-labelledby="jam"
			>
				<div class="flex items-center gap-2">
					<Clock3 class="size-5 text-primary" aria-hidden="true" />
					<h2 id="jam" class="text-xl font-semibold">Jam operasional</h2>
				</div>
				<dl class="mt-3 divide-y divide-border/70">
					{#each DAY_ORDER as d (d)}
						{@const h = cfg.business_hours.find((item) => item.day_of_week === d)}
						<div class="flex justify-between py-2 {d === today ? 'font-bold text-primary' : ''}">
							<dt>
								{dayName(d)}
								{#if d === today}
									<span class="sr-only"> (hari ini)</span>
								{/if}
							</dt>
							<dd class="tabular-nums">
								{#if h && !h.is_closed && h.open_time && h.close_time}
									{h.open_time} – {h.close_time}
								{:else}
									Tutup
								{/if}
							</dd>
						</div>
					{/each}
				</dl>
				<p class="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
					<MapPin class="size-4 shrink-0" aria-hidden="true" />
					{cfg.location || 'Kantin Pusat, lantai dasar Gedung Student Center'}
				</p>
			</section>

			<section
				class="mt-8 flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
			>
				<div>
					<h2 class="text-xl font-semibold">Ada pertanyaan?</h2>
					<p class="text-sm text-muted-foreground">
						Tanya menu, stok, atau pesanan langsung ke kasir lewat WhatsApp.
					</p>
				</div>
				{#if cfg.wa_number}
					<WhatsAppLink href="https://wa.me/{cfg.wa_number.replace(/\D/g, '')}">
						Chat via WhatsApp
					</WhatsAppLink>
				{/if}
			</section>
		{/if}

		<a
			href="/owner/login"
			class="mx-auto mt-8 flex min-h-11 w-fit items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
		>
			<Store class="size-4" aria-hidden="true" />
			Masuk sebagai pemilik kantin
		</a>
	</main>

	<div
		class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md bg-gradient-to-t from-background via-background to-background/0 px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]"
	>
		<a
			href="/menu"
			class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)]"
		>
			Pesan Sekarang
			<ArrowRight class="size-5" strokeWidth={2.5} aria-hidden="true" />
		</a>
	</div>
</div>
