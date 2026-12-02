<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { BarChart3, LogOut, Menu, Receipt, X } from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch } from '$lib/api';
	import { authSession, clearAuthSession } from '$lib/stores';

	let { children } = $props();
	let mobileNav = $state(false);

	$effect(() => {
		const s = $authSession;
		if (!s) {
			goto('/owner/login');
		} else if (s.role !== 'superadmin') {
			goto('/owner/dashboard');
		}
	});

	async function handleLogout() {
		await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
		clearAuthSession();
		await goto('/owner/login');
	}

	const NAV = [
		{ href: '/superadmin/dashboard', label: 'Dashboard Platform', icon: BarChart3 },
		{ href: '/superadmin/billing', label: 'Tagihan Harian', icon: Receipt }
	];
</script>

{#if $authSession && $authSession.role === 'superadmin'}
	<div class="flex min-h-dvh flex-col bg-background md:flex-row">
		<aside class="hidden w-60 shrink-0 flex-col border-r border-border bg-card md:flex">
			<div class="flex h-16 items-center gap-2.5 border-b border-border px-4">
				<Logo compact />
				<div>
					<p class="font-display text-sm font-bold">Superadmin</p>
					<p class="text-[11px] font-bold uppercase tracking-wider text-primary">
						Platform Billing
					</p>
				</div>
			</div>

			<nav class="flex flex-1 flex-col gap-1 p-3">
				{#each NAV as item}
					{@const active = page.url.pathname.startsWith(item.href)}
					{@const Icon = item.icon}
					<a
						href={item.href}
						class="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold {active
							? 'bg-primary text-on-primary'
							: 'text-foreground hover:bg-primary/10'}"
					>
						<Icon class="size-4" />
						<span>{item.label}</span>
					</a>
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

		<header class="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4 md:hidden">
			<div class="flex items-center gap-2">
				<Logo compact />
				<span class="font-display text-sm font-bold">Superadmin</span>
			</div>
			<button type="button" onclick={() => (mobileNav = !mobileNav)}>
				{#if mobileNav}<X class="size-5" />{:else}<Menu class="size-5" />{/if}
			</button>
		</header>

		{#if mobileNav}
			<div class="fixed inset-0 top-14 z-40 bg-black/40 md:hidden">
				<nav class="flex flex-col gap-1 bg-card p-3 shadow-xl">
					{#each NAV as item}
						<a
							href={item.href}
							onclick={() => (mobileNav = false)}
							class="rounded-xl px-3 py-2.5 text-sm font-bold {page.url.pathname.startsWith(item.href)
								? 'bg-primary text-on-primary'
								: 'text-foreground'}"
						>
							{item.label}
						</a>
					{/each}
					<button
						type="button"
						onclick={handleLogout}
						class="mt-2 rounded-xl border-t border-border px-3 py-2.5 text-left text-sm font-bold text-primary-strong"
					>
						Keluar
					</button>
				</nav>
			</div>
		{/if}

		<div class="flex min-w-0 flex-1 flex-col">
			{@render children()}
		</div>
	</div>
{/if}
