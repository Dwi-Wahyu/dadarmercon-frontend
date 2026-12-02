<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		Calculator,
		ChevronRight,
		ChevronUp,
		ClipboardList,
		ExternalLink,
		LayoutDashboard,
		LogOut,
		MoreHorizontal,
		PanelLeft,
		ReceiptText,
		Scale,
		Settings,
		Star,
		User,
		UtensilsCrossed,
		X
	} from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch } from '$lib/api';
	import { getStoreOpenStatus } from '$lib/format';
	import { playNotificationChime } from '$lib/sound';
	import { authSession, clearAuthSession } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import { createAsyncResource } from '$lib/async.svelte';

	let { children, data } = $props();

	let collapsed = $state(false);
	let profileOpen = $state(false);
	let moreSheetOpen = $state(false);
	let profileWrapEl: HTMLDivElement | undefined = $state();

	const adminCfgRes = createAsyncResource(() => data.adminConfig);
	const badgesRes = createAsyncResource(() => data.badges);

	let isLogin = $derived(page.url.pathname === '/owner/login');

	onMount(() => {
		try {
			collapsed = localStorage.getItem('dm_owner_sidebar_collapsed') === '1';
		} catch {
			// ignore
		}

		const unsub = wsClient.subscribe(async (msg) => {
			if (isLogin || !$authSession) return;
			const cfg = adminCfgRes.data;
			if (msg.event === 'order.created' && (cfg?.sound_order ?? true)) {
				playNotificationChime('order');
			} else if (msg.event === 'payment.claimed' && (cfg?.sound_proof ?? true)) {
				playNotificationChime('proof');
			}
			if (
				[
					'order.created',
					'order.status_changed',
					'payment.claimed',
					'payment.verified',
					'payment.rejected',
					'order.cancelled',
					'dispute.updated',
					'review.created'
				].includes(msg.event)
			) {
				invalidate('app:owner-badges');
			}
			if (msg.event === 'store.config_updated') {
				invalidate('app:admin-config');
			}
		});
		return () => unsub();
	});

	$effect(() => {
		if (isLogin) return;
		const s = $authSession;
		if (!s) {
			goto('/owner/login');
		} else if (s.role === 'superadmin') {
			goto('/superadmin/dashboard');
		}
	});

	$effect(() => {
		// Close popovers on route change
		page.url.pathname;
		profileOpen = false;
		moreSheetOpen = false;
	});

	$effect(() => {
		if (!profileOpen) return;
		const onDown = (e: MouseEvent | TouchEvent) => {
			if (profileWrapEl && !profileWrapEl.contains(e.target as Node)) {
				profileOpen = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') profileOpen = false;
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

	function toggleSidebar() {
		collapsed = !collapsed;
		try {
			localStorage.setItem('dm_owner_sidebar_collapsed', collapsed ? '1' : '0');
		} catch {
			// ignore
		}
	}

	async function handleLogout() {
		profileOpen = false;
		moreSheetOpen = false;
		await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
		clearAuthSession();
		await goto('/owner/login');
	}

	type NavId =
		| 'dashboard'
		| 'pos'
		| 'orders'
		| 'products'
		| 'transactions'
		| 'disputes'
		| 'reviews'
		| 'settings';

	const badges = $derived(
		badgesRes.data ?? { verifyCount: 0, openDisputes: 0, pendingReviews: 0 }
	);

	const navItems = $derived([
		{
			id: 'dashboard' as NavId,
			label: 'Dashboard',
			shortLabel: 'Dashboard',
			title: 'Dashboard',
			href: '/owner/dashboard',
			Icon: LayoutDashboard,
			badge: 0,
			ownerOnly: false
		},
		{
			id: 'pos' as NavId,
			label: 'Kasir Pemesanan',
			shortLabel: 'Kasir',
			title: 'Kasir Pemesanan',
			href: '/owner/pos',
			Icon: Calculator,
			badge: 0,
			ownerOnly: false
		},
		{
			id: 'orders' as NavId,
			label: 'Manajemen Order',
			shortLabel: 'Order',
			title: 'Manajemen Order',
			href: '/owner/orders',
			Icon: ClipboardList,
			badge: badges.verifyCount,
			ownerOnly: false
		},
		{
			id: 'products' as NavId,
			label: 'Daftar Produk',
			shortLabel: 'Produk',
			title: 'Daftar Produk',
			href: '/owner/products',
			Icon: UtensilsCrossed,
			badge: 0,
			ownerOnly: false
		},
		{
			id: 'transactions' as NavId,
			label: 'Riwayat Transaksi',
			shortLabel: 'Transaksi',
			title: 'Laporan Transaksi',
			href: '/owner/transactions',
			Icon: ReceiptText,
			badge: 0,
			ownerOnly: false
		},
		{
			id: 'disputes' as NavId,
			label: 'Sengketa',
			shortLabel: 'Sengketa',
			title: 'Sengketa Keuangan',
			href: '/owner/disputes',
			Icon: Scale,
			badge: badges.openDisputes,
			ownerOnly: false
		},
		{
			id: 'reviews' as NavId,
			label: 'Testimoni',
			shortLabel: 'Testimoni',
			title: 'Testimoni',
			href: '/owner/reviews',
			Icon: Star,
			badge: badges.pendingReviews,
			ownerOnly: false
		},
		{
			id: 'settings' as NavId,
			label: 'Pengaturan Toko',
			shortLabel: 'Pengaturan',
			title: 'Pengaturan Toko',
			href: '/owner/settings',
			Icon: Settings,
			badge: 0,
			ownerOnly: true
		}
	]);

	const NAV_GROUPS: { label: string; ids: NavId[] }[] = [
		{ label: 'Operasional', ids: ['dashboard', 'pos', 'orders'] },
		{ label: 'Data', ids: ['products', 'transactions', 'disputes', 'reviews'] }
	];

	let activeNav = $derived(
		navItems.find((n) => page.url.pathname.startsWith(n.href)) ?? navItems[0]
	);
	let mobilePrimaryTabs = $derived(navItems.slice(0, 4));
	let mobileMoreTabs = $derived(
		navItems.slice(4).filter((i) => !i.ownerOnly || $authSession?.role === 'owner')
	);
	let isMoreActive = $derived(
		['transactions', 'disputes', 'reviews', 'settings'].includes(activeNav.id)
	);
	let storeOpen = $derived(
		adminCfgRes.data
			? getStoreOpenStatus(
					adminCfgRes.data.business_hours,
					adminCfgRes.data.open_mode,
					adminCfgRes.data.closed_note
				).open
			: true
	);
</script>

{#if isLogin}
	{@render children()}
{:else if $authSession}
	<div class="flex h-dvh overflow-hidden bg-background">
		<!-- >=1024px: sidebar penuh (232px) atau icon rail (64px) saat ditutup -->
		<aside
			aria-label="Navigasi pemilik kedai"
			class="no-print relative z-40 hidden shrink-0 lg:block"
		>
			{#if collapsed}
				<!-- Icon Rail (64px) -->
				<div class="flex h-dvh w-16 flex-col items-center border-r border-border bg-card py-3">
					<span
						class="relative shrink-0"
						role="img"
						aria-label="Dadar Mercon. Toko {storeOpen ? 'Buka' : 'Tutup'}"
					>
						<Logo compact />
						<span
							class="absolute -top-0.5 -right-0.5 size-3 rounded-full ring-2 ring-card {storeOpen
								? 'bg-done'
								: 'bg-primary-strong'}"
							aria-hidden="true"
						></span>
					</span>

					<nav aria-label="Menu utama owner" class="mt-5 flex w-full flex-col items-center">
						{#each NAV_GROUPS as group, gi (group.label)}
							<div class="flex w-full flex-col items-center">
								{#if gi > 0}
									<span role="separator" class="my-3 h-px w-7 bg-border"></span>
								{/if}
								<div class="flex w-full flex-col items-center gap-2">
									{#each group.ids as id (id)}
										{@const item = navItems.find((i) => i.id === id)}
										{#if item}
											{@const active = item.id === activeNav.id}
											{@const hasBadge = item.badge > 0}
											{@const Icon = item.Icon}
											<div class="relative flex w-full justify-center">
												{#if active}
													<span
														class="absolute top-1/2 left-0 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary"
														aria-hidden="true"
													></span>
												{/if}
												<a
													href={item.href}
													aria-current={active ? 'page' : undefined}
													aria-label="{item.label}{hasBadge
														? `, ${item.badge} perlu ditindaklanjuti`
														: ''}"
													class="group relative grid size-11 place-items-center rounded-xl transition-colors {active
														? 'bg-primary/10 text-primary'
														: 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'}"
												>
													<Icon
														class="size-5"
														strokeWidth={active ? 2.5 : 2}
														aria-hidden="true"
													/>
													{#if hasBadge}
														<span
															class="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-waiting px-1 font-display text-xs leading-4 font-bold text-white tabular-nums ring-2 ring-card"
														>
															{item.badge}
														</span>
													{/if}
													<span
														role="tooltip"
														class="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 rounded-md bg-foreground px-2 py-1 text-xs font-bold whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
													>
														{item.label}
													</span>
												</a>
											</div>
										{/if}
									{/each}
								</div>
							</div>
						{/each}
					</nav>

					<div
						bind:this={profileWrapEl}
						class="relative mt-auto flex w-full justify-center border-t border-border pt-3"
					>
						{#if profileOpen}
							<div
								role="menu"
								aria-label="Menu profil owner"
								class="absolute bottom-0 left-full z-50 ml-3 w-52 rounded-xl border border-border bg-card p-1 shadow-md"
							>
								{#if $authSession.role === 'owner'}
									<a
										href="/owner/settings"
										role="menuitem"
										aria-current={activeNav.id === 'settings' ? 'page' : undefined}
										onclick={() => (profileOpen = false)}
										class="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold transition-colors {activeNav.id ===
										'settings'
											? 'bg-primary/10 text-primary-strong'
											: 'text-foreground hover:bg-background'}"
									>
										<Settings class="size-4 shrink-0" aria-hidden="true" />
										Pengaturan Toko
									</a>
								{/if}
								<button
									type="button"
									role="menuitem"
									onclick={handleLogout}
									class="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-primary-strong transition-colors hover:bg-primary/10"
								>
									<LogOut class="size-4 shrink-0" aria-hidden="true" />
									Keluar
								</button>
							</div>
						{/if}
						<button
							type="button"
							onclick={() => (profileOpen = !profileOpen)}
							aria-haspopup="menu"
							aria-expanded={profileOpen}
							aria-label="Profil {$authSession.username}"
							class="group relative grid size-11 place-items-center rounded-full bg-foreground text-background transition-shadow {activeNav.id ===
								'settings' || profileOpen
								? 'ring-2 ring-primary ring-offset-2 ring-offset-card'
								: ''}"
						>
							<User class="size-5" aria-hidden="true" />
							{#if !profileOpen}
								<span
									role="tooltip"
									class="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 rounded-md bg-foreground px-2 py-1 text-xs font-bold whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
								>
									Profil &amp; Pengaturan
								</span>
							{/if}
						</button>
					</div>
				</div>
			{:else}
				<!-- Full Sidebar (232px) -->
				<div class="flex h-dvh w-[232px] flex-col border-r border-border bg-card">
					<div class="flex h-14 shrink-0 items-center border-b border-border px-4">
						<Logo />
					</div>

					<nav class="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4" aria-label="Menu utama owner">
						{#each NAV_GROUPS as group (group.label)}
							<div class="flex flex-col gap-1">
								<p class="px-3 pb-1 text-xs font-extrabold tracking-wide text-muted-foreground uppercase">
									{group.label}
								</p>
								{#each group.ids as id (id)}
									{@const item = navItems.find((i) => i.id === id)}
									{#if item}
										{@const active = item.id === activeNav.id}
										{@const hasBadge = item.badge > 0}
										{@const Icon = item.Icon}
										<a
											href={item.href}
											aria-current={active ? 'page' : undefined}
											class="group relative flex min-h-12 w-full items-center gap-3 rounded-lg pr-3 pl-4 text-left transition-colors duration-150 {active
												? 'bg-primary/10 text-primary-strong'
												: 'text-foreground hover:bg-background'}"
										>
											{#if active}
												<span
													class="absolute top-2.5 bottom-2.5 left-0 w-1 rounded-r-full bg-primary"
													aria-hidden="true"
												></span>
											{/if}
											<Icon
												class="size-5 shrink-0 {active
													? 'text-primary'
													: 'text-muted-foreground group-hover:text-foreground'}"
												strokeWidth={active ? 2.5 : 2}
												aria-hidden="true"
											/>
											<span
												class="flex-1 truncate font-display text-base {active
													? 'font-bold'
													: 'font-semibold'}"
											>
												{item.label}
											</span>
											{#if hasBadge}
												<span
													class="grid min-w-6 place-items-center rounded-full bg-waiting px-2 py-0.5 font-display text-xs font-bold text-white tabular-nums"
												>
													{item.badge}
													<span class="sr-only"> perlu ditindaklanjuti</span>
												</span>
											{/if}
										</a>
									{/if}
								{/each}
							</div>
						{/each}
					</nav>

					<div bind:this={profileWrapEl} class="relative border-t border-border p-3">
						{#if profileOpen}
							<div
								role="menu"
								aria-label="Menu profil owner"
								class="absolute bottom-full left-0 z-50 mb-2 w-full rounded-xl border border-border bg-card p-1 shadow-md"
							>
								{#if $authSession.role === 'owner'}
									<a
										href="/owner/settings"
										role="menuitem"
										aria-current={activeNav.id === 'settings' ? 'page' : undefined}
										onclick={() => (profileOpen = false)}
										class="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold transition-colors {activeNav.id ===
										'settings'
											? 'bg-primary/10 text-primary-strong'
											: 'text-foreground hover:bg-background'}"
									>
										<Settings class="size-4 shrink-0" aria-hidden="true" />
										Pengaturan Toko
									</a>
								{/if}
								<button
									type="button"
									role="menuitem"
									onclick={handleLogout}
									class="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-bold text-primary-strong transition-colors hover:bg-primary/10"
								>
									<LogOut class="size-4 shrink-0" aria-hidden="true" />
									Keluar
								</button>
							</div>
						{/if}
						<button
							type="button"
							onclick={() => (profileOpen = !profileOpen)}
							aria-haspopup="menu"
							aria-expanded={profileOpen}
							class="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors {activeNav.id ===
								'settings' || profileOpen
								? 'bg-primary/10'
								: 'hover:bg-background'}"
						>
							<span
								class="grid size-9 shrink-0 place-items-center rounded-full bg-foreground text-white"
								aria-hidden="true"
							>
								<User class="size-4" />
							</span>
							<span class="min-w-0 flex-1">
								<span class="block truncate font-display text-sm leading-tight font-bold capitalize">
									{$authSession.role} Kedai
								</span>
								<span class="block truncate text-xs font-semibold text-muted-foreground">
									{$authSession.username}
								</span>
							</span>
							<ChevronUp class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
						</button>
					</div>
				</div>
			{/if}
		</aside>

		<!-- Area kerja: header + konten (persisten) -->
		<div class="flex min-w-0 flex-1 flex-col">
			<header class="no-print h-14 w-full shrink-0 border-b border-border bg-card">
				<div class="flex h-full items-center gap-3 px-4 lg:px-6">
					<!-- Hanya tampil di desktop (>=1024px); mobile & tablet memakai bottombar -->
					<button
						type="button"
						onclick={toggleSidebar}
						class="relative hidden size-11 shrink-0 place-items-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-primary/10 lg:grid"
						aria-label="Buka atau tutup menu navigasi"
						title="Menu navigasi"
					>
						<PanelLeft class="size-5" aria-hidden="true" />
					</button>
					<h1 class="truncate font-display text-lg leading-tight font-bold md:text-xl">
						{activeNav.title ?? activeNav.label}
					</h1>
				</div>
			</header>

			<div
				class="relative flex min-h-0 flex-1 flex-col max-lg:block max-lg:overflow-y-auto max-lg:pb-[calc(4.5rem+env(safe-area-inset-bottom))]"
			>
				{#key activeNav.id}
					<div class="flex min-h-0 flex-1 animate-[page-in_140ms_ease-out] flex-col max-lg:block">
						{@render children()}
					</div>
				{/key}
			</div>
		</div>

		<!-- MOBILE & TABLET (<1024px): Bottom Navigation 5 tab -->
		<nav
			aria-label="Navigasi bawah owner"
			class="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
		>
			<div class="grid grid-cols-5 px-1 py-1">
				{#each mobilePrimaryTabs as item (item.id)}
					{@const active = item.id === activeNav.id && !moreSheetOpen}
					{@const Icon = item.Icon}
					<a
						href={item.href}
						onclick={() => (moreSheetOpen = false)}
						aria-current={active ? 'page' : undefined}
						class="relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-colors {active
							? 'bg-primary/10 text-primary'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						<span class="relative">
							<Icon class="size-5" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
							{#if item.badge > 0}
								<span
									class="absolute -top-1.5 -right-2.5 grid min-w-[18px] place-items-center rounded-full bg-waiting px-1 font-display text-xs leading-4 font-bold text-white tabular-nums"
								>
									{item.badge}
									<span class="sr-only"> perlu ditindaklanjuti</span>
								</span>
							{/if}
						</span>
						<span class="text-xs leading-tight {active ? 'font-extrabold text-primary' : 'font-bold'}">
							{item.shortLabel}
						</span>
					</a>
				{/each}

				<button
					type="button"
					onclick={() => (moreSheetOpen = !moreSheetOpen)}
					aria-expanded={moreSheetOpen}
					aria-haspopup="dialog"
					class="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-colors {isMoreActive ||
					moreSheetOpen
						? 'bg-primary/10 text-primary'
						: 'text-muted-foreground hover:text-foreground'}"
				>
					<MoreHorizontal
						class="size-5"
						strokeWidth={isMoreActive || moreSheetOpen ? 2.5 : 2}
						aria-hidden="true"
					/>
					<span
						class="text-xs leading-tight {isMoreActive || moreSheetOpen
							? 'font-extrabold text-primary'
							: 'font-bold'}"
					>
						Lainnya
					</span>
				</button>
			</div>
		</nav>

		<!-- MOBILE & TABLET "LAINNYA" BOTTOM SHEET -->
		{#if moreSheetOpen}
			<div
				class="no-print fixed inset-0 z-50 flex flex-col justify-end bg-foreground/55 lg:hidden"
				role="dialog"
				aria-modal="true"
				aria-labelledby="more-sheet-title"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (moreSheetOpen = false)}
				onclick={() => (moreSheetOpen = false)}
			>
				<div
					class="animate-[sheet-up_180ms_ease-out] rounded-t-2xl border-t border-border bg-card px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
					onclick={(e) => e.stopPropagation()}
					role="presentation"
				>
					<div class="flex items-center justify-between gap-3 pb-3">
						<h2 id="more-sheet-title" class="font-display text-lg font-bold">Lainnya</h2>
						<button
							type="button"
							onclick={() => (moreSheetOpen = false)}
							class="grid size-11 place-items-center rounded-lg hover:bg-primary/10"
							aria-label="Tutup menu lainnya"
						>
							<X class="size-5" aria-hidden="true" />
						</button>
					</div>

					<div class="flex flex-col divide-y divide-border border-y border-border">
						{#each mobileMoreTabs as item (item.id)}
							{@const active = item.id === activeNav.id}
							{@const Icon = item.Icon}
							<a
								href={item.href}
								onclick={() => (moreSheetOpen = false)}
								class="flex min-h-14 items-center gap-3 px-1 text-left font-semibold transition-colors {active
									? 'text-primary'
									: 'text-foreground'}"
							>
								<Icon class="size-5 shrink-0" aria-hidden="true" />
								<span class="flex-1 font-display text-base">{item.label}</span>
								{#if item.badge > 0}
									<span
										class="grid min-w-6 place-items-center rounded-full bg-waiting px-2 py-0.5 font-display text-xs font-bold text-white tabular-nums"
									>
										{item.badge}
									</span>
								{/if}
								<ChevronRight class="size-4 text-muted-foreground" aria-hidden="true" />
							</a>
						{/each}
						<a
							href="/"
							target="_blank"
							rel="noreferrer"
							class="flex min-h-14 items-center gap-3 px-1 text-sm font-bold text-muted-foreground"
						>
							<ExternalLink class="size-5 shrink-0" aria-hidden="true" />
							<span class="flex-1">Tampilan Pelanggan</span>
						</a>
					</div>

					<button
						type="button"
						onclick={handleLogout}
						class="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 font-display text-base font-semibold text-primary-strong transition-colors hover:bg-primary/15"
					>
						<LogOut class="size-5" aria-hidden="true" />
						Keluar
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}
