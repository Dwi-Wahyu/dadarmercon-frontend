<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { BarChart3, LogOut, Menu, Receipt, X } from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch } from '$lib/api';
	import { authSession, clearAuthSession } from '$lib/stores';

	let { children } = $props();
	let mobileNav = $state(false);

	let isLogin = $derived(page.url.pathname === '/superadmin/login');

	$effect(() => {
		if (isLogin) return;
		const s = $authSession;
		if (!s) {
			goto('/superadmin/login');
		} else if (s.role !== 'superadmin') {
			goto('/owner/dashboard');
		}
	});

	$effect(() => {
		page.url.pathname;
		mobileNav = false;
	});

	async function handleLogout() {
		mobileNav = false;
		await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
		clearAuthSession();
		await goto('/superadmin/login');
	}

	const NAV = [
		{ href: '/superadmin/dashboard', label: 'Dashboard Platform', icon: BarChart3 },
		{ href: '/superadmin/billing', label: 'Tagihan Harian', icon: Receipt }
	];
</script>

{#if isLogin}
	{@render children()}
{:else if $authSession && $authSession.role === 'superadmin'}
	<div class="flex min-h-dvh bg-background text-foreground">
		<!-- Desktop: sidebar tetap -->
		<aside class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between border-r border-border bg-card lg:flex">
			<div>
				<div class="flex items-center gap-3 px-5 py-5">
					<Logo compact />
					<div class="min-w-0">
						<p class="font-display text-lg leading-tight font-bold text-foreground">Superadmin</p>
						<p class="text-[11px] font-bold tracking-wider text-primary uppercase">
							Platform Billing
						</p>
					</div>
				</div>

				<nav aria-label="Navigasi superadmin" class="flex flex-col gap-1 px-3">
					{#each NAV as item (item.href)}
						{@const active = page.url.pathname.startsWith(item.href)}
						{@const Icon = item.icon}
						<a
							href={item.href}
							aria-current={active ? 'page' : undefined}
							class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors {active
								? 'bg-primary text-on-primary'
								: 'text-foreground hover:bg-primary/10'}"
						>
							<Icon class="size-5 shrink-0" aria-hidden="true" />
							<span>{item.label}</span>
						</a>
					{/each}
				</nav>
			</div>

			<div class="border-t border-border p-3">
				<button
					type="button"
					onclick={handleLogout}
					class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
				>
					<LogOut class="size-5 shrink-0" aria-hidden="true" />
					<span>Keluar</span>
				</button>
			</div>
		</aside>

		<!-- Mobile/tablet: header ringkas + konten -->
		<div class="flex min-w-0 flex-1 flex-col">
			<header class="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card px-4 lg:hidden">
				<button
					type="button"
					onclick={() => (mobileNav = true)}
					aria-label="Buka menu"
					class="grid size-11 place-items-center rounded-md border border-border bg-background"
				>
					<Menu class="size-5" aria-hidden="true" />
				</button>
				<p class="font-display text-base font-bold">Superadmin</p>
				<span class="text-[11px] font-bold tracking-wider text-primary uppercase">Platform Billing</span>
			</header>

			<div class="flex min-w-0 flex-1 flex-col">
				{@render children()}
			</div>
		</div>

		{#if mobileNav}
			<div
				class="fixed inset-0 z-50 bg-foreground/50 lg:hidden"
				role="dialog"
				aria-modal="true"
				tabindex="-1"
				onclick={() => (mobileNav = false)}
				onkeydown={(e) => e.key === 'Escape' && (mobileNav = false)}
			>
				<aside
					class="relative flex h-full w-64 max-w-[85vw] flex-col justify-between bg-card"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<button
						type="button"
						onclick={() => (mobileNav = false)}
						aria-label="Tutup menu"
						class="absolute top-3 right-3 z-10 grid size-10 place-items-center rounded-md text-muted-foreground"
					>
						<X class="size-5" aria-hidden="true" />
					</button>
					<div>
						<div class="flex items-center gap-3 px-5 py-5">
							<Logo compact />
							<div class="min-w-0">
								<p class="font-display text-lg leading-tight font-bold text-foreground">Superadmin</p>
								<p class="text-[11px] font-bold tracking-wider text-primary uppercase">
									Platform Billing
								</p>
							</div>
						</div>
						<nav aria-label="Navigasi superadmin" class="flex flex-col gap-1 px-3">
							{#each NAV as item (item.href)}
								{@const active = page.url.pathname.startsWith(item.href)}
								{@const Icon = item.icon}
								<a
									href={item.href}
									aria-current={active ? 'page' : undefined}
									onclick={() => (mobileNav = false)}
									class="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors {active
										? 'bg-primary text-on-primary'
										: 'text-foreground hover:bg-primary/10'}"
								>
									<Icon class="size-5 shrink-0" aria-hidden="true" />
									<span>{item.label}</span>
								</a>
							{/each}
						</nav>
					</div>
					<div class="border-t border-border p-3">
						<button
							type="button"
							onclick={handleLogout}
							class="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
						>
							<LogOut class="size-5 shrink-0" aria-hidden="true" />
							<span>Keluar</span>
						</button>
					</div>
				</aside>
			</div>
		{/if}
	</div>
{/if}