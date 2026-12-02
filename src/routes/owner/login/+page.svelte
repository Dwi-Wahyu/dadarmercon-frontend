<script lang="ts">
	import { goto } from '$app/navigation';
	import { ArrowLeft, Loader2, Lock } from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { setAuthSession } from '$lib/stores';
	import type { UserRole } from '$lib/types';

	let username = $state('');
	let password = $state('');
	let loading = $state(false);
	let errorMsg = $state('');

	async function handleLogin(e: Event) {
		e.preventDefault();
		errorMsg = '';
		loading = true;
		try {
			const res = await apiFetch<{
				access_token: string;
				role: UserRole;
				username: string;
				expires_in: number;
			}>('/api/auth/login', {
				method: 'POST',
				body: JSON.stringify({ username: username.trim(), password })
			});
			setAuthSession(res);
			if (res.role === 'superadmin') {
				await goto('/superadmin/dashboard');
			} else if (res.role === 'kasir') {
				await goto('/owner/orders');
			} else {
				await goto('/owner/dashboard');
			}
		} catch (err) {
			errorMsg = err instanceof ApiError ? err.message : 'Gagal masuk. Periksa koneksi Anda.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex min-h-dvh flex-col items-center justify-center bg-[#fbe3e3] px-4 py-8">
	<div class="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8">
		<div class="flex items-center justify-between">
			<Logo />
			<a href="/" class="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-primary">
				<ArrowLeft class="size-3.5" />
				<span>Kembali</span>
			</a>
		</div>

		<div class="mt-6">
			<h1 class="font-display text-2xl font-bold">Portal Staff & Pengelola</h1>
			<p class="mt-1 text-sm text-muted-foreground">
				Masuk sebagai Owner, Kasir, atau Superadmin.
			</p>
		</div>

		<form onsubmit={handleLogin} class="mt-6 flex flex-col gap-4">
			<div class="flex flex-col gap-1.5">
				<label for="login-user" class="text-sm font-bold">Username</label>
				<input
					id="login-user"
					type="text"
					required
					autocomplete="username"
					bind:value={username}
					placeholder="owner / kasir / superadmin"
					class="min-h-12 w-full rounded-xl border-2 border-border bg-background px-4 text-base focus:border-primary focus:outline-none"
				/>
			</div>

			<div class="flex flex-col gap-1.5">
				<label for="login-pass" class="text-sm font-bold">Password</label>
				<input
					id="login-pass"
					type="password"
					required
					autocomplete="current-password"
					bind:value={password}
					placeholder="••••••••"
					class="min-h-12 w-full rounded-xl border-2 border-border bg-background px-4 text-base focus:border-primary focus:outline-none"
				/>
			</div>

			{#if errorMsg}
				<p role="alert" class="rounded-xl bg-primary/10 px-3.5 py-2.5 text-sm font-bold text-primary-strong">
					{errorMsg}
				</p>
			{/if}

			<button
				type="submit"
				disabled={loading}
				class="mt-1 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:opacity-60"
			>
				{#if loading}
					<Loader2 class="size-5 animate-spin" />
					<span>Memproses...</span>
				{:else}
					<Lock class="size-4" />
					<span>Masuk</span>
				{/if}
			</button>
		</form>
	</div>
</div>
