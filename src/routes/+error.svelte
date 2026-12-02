<script lang="ts">
	import { page } from '$app/state';
	import { AlertTriangle, ArrowLeft, Home, SearchX, ShieldAlert, UtensilsCrossed } from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';

	let status = $derived(page.status || 500);
	let isOwnerRoute = $derived(page.url.pathname.startsWith('/owner'));
	let isNotFound = $derived(status === 404);
	let isForbidden = $derived(status === 403 || status === 401);

	let heading = $derived(
		isNotFound
			? 'Halaman tidak ditemukan'
			: isForbidden
				? 'Akses tidak diizinkan'
				: 'Terjadi kendala sementara'
	);

	let description = $derived(
		page.error?.message && page.error.message !== 'Not Found'
			? page.error.message
			: isNotFound
				? 'Maaf, halaman yang kamu cari tidak tersedia atau tautannya sudah berubah.'
				: isForbidden
					? 'Kamu perlu izin atau sesi masuk yang sesuai untuk membuka halaman ini.'
					: 'Permintaan tidak dapat diproses saat ini. Silakan muat ulang atau coba beberapa saat lagi.'
	);
</script>

<div
	class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]"
>
	<header
		class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur"
	>
		<a
			href={isOwnerRoute ? '/owner/dashboard' : '/'}
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<div class="flex-1">
			<Logo />
		</div>
	</header>

	<main class="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
		<span
			class="grid size-20 place-items-center rounded-3xl {isForbidden
				? 'bg-waiting-soft text-waiting'
				: 'bg-primary/10 text-primary'}"
		>
			{#if isNotFound}
				<SearchX class="size-9" aria-hidden="true" />
			{:else if isForbidden}
				<ShieldAlert class="size-9" aria-hidden="true" />
			{:else}
				<AlertTriangle class="size-9" aria-hidden="true" />
			{/if}
		</span>

		<span
			class="mt-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide uppercase {isForbidden
				? 'bg-waiting-soft text-waiting'
				: 'bg-primary/10 text-primary-strong'}"
		>
			{isForbidden ? 'Peringatan' : 'Error'} · {status}
		</span>

		<h1 class="mt-3 font-display text-2xl font-bold text-balance text-foreground">{heading}</h1>
		<p class="mt-2 max-w-xs text-sm text-pretty text-muted-foreground">{description}</p>

		<div class="mt-7 flex w-full flex-col gap-3">
			{#if isOwnerRoute}
				<a
					href="/owner/dashboard"
					class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)]"
				>
					<Home class="size-5" aria-hidden="true" />
					Ke Dashboard Owner
				</a>
				<a
					href="/owner/login"
					class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
				>
					Masuk Ulang
				</a>
			{:else}
				<a
					href="/menu"
					class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)]"
				>
					<UtensilsCrossed class="size-5" aria-hidden="true" />
					Lihat Daftar Menu
				</a>
				<a
					href="/"
					class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
				>
					<Home class="size-5" aria-hidden="true" />
					Kembali ke Beranda
				</a>
			{/if}
		</div>
	</main>
</div>
