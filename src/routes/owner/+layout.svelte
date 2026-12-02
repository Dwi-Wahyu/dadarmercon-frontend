<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		BarChart3,
		Calculator,
		ClipboardList,
		LogOut,
		Menu,
		MessageSquareWarning,
		Package,
		Receipt,
		Settings,
		Star,
		X
	} from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch } from '$lib/api';
	import { playNotificationChime } from '$lib/sound';
	import { authSession, clearAuthSession } from '$lib/stores';
	import { wsClient } from '$lib/ws';

	let { children, data } = $props();
	let mobileNavOpen = $state(false);

	let isLogin = $derived(page.url.pathname === '/owner/login');

	$effect(() => {
		if (isLogin) return;
		const s = $authSession;
		if (!s) {
			goto('/owner/login');
		} else if (s.role === 'superadmin') {
			goto('/superadmin/dashboard');
		}
	});

	onMount(() => {
		const unsub = wsClient.subscribe(async (msg) => {
			if (isLogin || !$authSession) return;
			const cfg = await data.adminConfig.catch(() => null);
			if (msg.event === 'order.created' && (cfg?.sound_order ?? true)) {
				playNotificationChime('order');
			} else if (msg.event === 'payment.claimed' && (cfg?.sound_proof ?? true)) {
				playNotificationChime('proof');
			}
		});
		return () => unsub();
	});

	async function handleLogout() {
		await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
		clearAuthSession();
		await goto('/owner/login');
	}

	const NAV_ITEMS = [
		{ href: '/owner/dashboard', label: 'Dashboard', icon: BarChart3, ownerOnly: false },
		{ href: '/owner/orders', label: 'Order Board', icon: ClipboardList, ownerOnly: false },
		{ href: '/owner/pos', label: 'Kasir POS', icon: Calculator, ownerOnly: false },
		{ href: '/owner/products', label: 'Produk & Menu', icon: Package, ownerOnly: false },
		{ href: '/owner/transactions', label: 'Transaksi', icon: Receipt, ownerOnly: false },
		{ href: '/owner/disputes', label: 'Komplain & Refund', icon: MessageSquareWarning, ownerOnly: false },
		{ href: '/owner/reviews', label: 'Ulasan', icon: Star, ownerOnly: false },
		{ href: '/owner/settings', label: 'Pengaturan', icon: Settings, ownerOnly: true }
	];
</script>

{#if isLogin}
	{@render children()}
{:else if $authSession}
	<div class="flex min-h-dvh flex-col bg-background md:flex-row">
		<!-- Desktop Sidebar -->
		<aside class="no-print hidden w-60 shrink-0 flex-col border-r border-border bg-card md:flex">
			<div class="flex h-16 items-center gap-2.5 border-b border-border px-4">
				<Logo compact />
				<div class="min-w-0">
					{#await data.adminConfig}
						<div class="h-4 w-28 animate-pulse rounded bg-muted"></div>
					{:then cfg}
						<p class="truncate font-display text-sm font-bold">
							{cfg?.store_name || 'Panel Staff'}
						</p>
					{/await}
					<p class="text-[11px] font-bold uppercase tracking-wider text-primary">
						{$authSession.role} · {$authSession.username}
					</p>
				</div>
			</div>

			<nav class="flex flex-1 flex-col gap-1 p-3">
				{#each NAV_ITEMS as item}
					{#if !item.ownerOnly || $authSession.role === 'owner'}
						{@const active = page.url.pathname.startsWith(item.href)}
						{@const Icon = item.icon}
						<a
							href={item.href}
							class="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors {active
								? 'bg-primary text-on-primary'
								: 'text-foreground hover:bg-primary/10'}"
						>
							<Icon class="size-4 shrink-0" />
							<span>{item.label}</span>
						</a>
					{/if}
				{/each}
			</nav>

			<div class="border-t border-border p-3">
				<button
					type="button"
					onclick={handleLogout}
					class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-primary-strong hover:bg-primary/10"
				>
					<LogOut class="size-4" />
					<span>Keluar</span>
				</button>
			</div>
		</aside>

		<!-- Mobile Header -->
		<header class="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4 md:hidden">
			<div class="flex items-center gap-2.5">
				<Logo compact />
				<div>
					<p class="font-display text-sm font-bold">Panel {$authSession.role}</p>
				</div>
			</div>
			<button
				type="button"
				onclick={() => (mobileNavOpen = !mobileNavOpen)}
				class="grid size-10 place-items-center rounded-xl hover:bg-muted"
				aria-label="Menu navigasi"
			>
				{#if mobileNavOpen}
					<X class="size-5" />
				{:else}
					<Menu class="size-5" />
				{/if}
			</button>
		</header>

		{#if mobileNavOpen}
			<div class="no-print fixed inset-0 top-14 z-40 bg-black/40 md:hidden">
				<nav class="flex flex-col gap-1 border-b border-border bg-card p-3 shadow-xl">
					{#each NAV_ITEMS as item}
						{#if !item.ownerOnly || $authSession.role === 'owner'}
							{@const active = page.url.pathname.startsWith(item.href)}
							{@const Icon = item.icon}
							<a
								href={item.href}
								onclick={() => (mobileNavOpen = false)}
								class="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold {active
									? 'bg-primary text-on-primary'
									: 'text-foreground'}"
							>
								<Icon class="size-4" />
								<span>{item.label}</span>
							</a>
						{/if}
					{/each}
					<button
						type="button"
						onclick={handleLogout}
						class="mt-2 flex items-center gap-2.5 rounded-xl border-t border-border px-3 py-2.5 text-sm font-bold text-primary-strong"
					>
						<LogOut class="size-4" />
						<span>Keluar</span>
					</button>
				</nav>
			</div>
		{/if}

		<!-- Main Content -->
		<div class="flex min-w-0 flex-1 flex-col">
			{@render children()}
		</div>
	</div>
{/if}
