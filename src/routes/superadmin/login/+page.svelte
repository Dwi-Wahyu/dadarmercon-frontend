<script lang="ts">
	import { goto } from '$app/navigation';
	import { ArrowRight, Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from 'lucide-svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { authSession, setAuthSession } from '$lib/stores';
	import type { UserRole } from '$lib/types';

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let loading = $state(false);
	let errorMsg = $state('');

	$effect(() => {
		const s = $authSession;
		if (s?.role === 'superadmin') {
			goto('/superadmin/dashboard');
		}
	});

	async function handleLogin(e: Event) {
		e.preventDefault();
		errorMsg = '';
		if (!username.trim() || !password) {
			errorMsg = 'Masukkan username dan kata sandi.';
			return;
		}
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

			if (res.role !== 'superadmin') {
				await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
				errorMsg = 'Akun ini tidak memiliki akses ke panel Superadmin.';
				return;
			}

			setAuthSession(res);
			await goto('/superadmin/dashboard');
		} catch (err) {
			errorMsg = err instanceof ApiError ? err.message : 'Gagal masuk. Periksa koneksi Anda.';
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8">
	<section class="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
		<div class="flex items-center justify-between gap-3">
			<Logo compact />
			<span class="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-1 text-xs font-bold text-primary-strong">
				<ShieldCheck class="size-3.5" aria-hidden="true" />
				Platform Billing
			</span>
		</div>

		<div class="mt-5">
			<h1 class="font-display text-2xl font-bold">Portal Superadmin</h1>
			<p class="mt-1.5 text-sm text-muted-foreground">
				Masuk untuk mengelola konfigurasi platform dan tagihan komisi harian.
			</p>
		</div>

		<form onsubmit={handleLogin} class="mt-6 flex flex-col gap-4">
			<div class="flex flex-col gap-2">
				<label for="sa-username" class="text-sm font-bold">Username</label>
				<div class="relative">
					<input
						id="sa-username"
						name="username"
						type="text"
						required
						autocomplete="username"
						bind:value={username}
						oninput={() => (errorMsg = '')}
						placeholder="superadmin"
						class="min-h-12 w-full rounded-xl border-2 border-border bg-card pr-4 pl-11 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none"
					/>
					<User
						class="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-muted-foreground"
						aria-hidden="true"
					/>
				</div>
			</div>

			<div class="flex flex-col gap-2">
				<label for="sa-password" class="text-sm font-bold">Kata Sandi</label>
				<div class="relative">
					<input
						id="sa-password"
						name="password"
						type={showPassword ? 'text' : 'password'}
						required
						autocomplete="current-password"
						bind:value={password}
						oninput={() => (errorMsg = '')}
						placeholder="Masukkan kata sandi"
						class="min-h-12 w-full rounded-xl border-2 border-border bg-card pr-12 pl-11 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none"
					/>
					<Lock
						class="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-muted-foreground"
						aria-hidden="true"
					/>
					<button
						type="button"
						onclick={() => (showPassword = !showPassword)}
						class="absolute top-1/2 right-1 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
						aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
					>
						{#if showPassword}
							<EyeOff class="size-5" aria-hidden="true" />
						{:else}
							<Eye class="size-5" aria-hidden="true" />
						{/if}
					</button>
				</div>
			</div>

			{#if errorMsg}
				<p role="alert" class="rounded-xl bg-primary/10 px-3.5 py-2.5 text-sm font-bold text-primary-strong">
					{errorMsg}
				</p>
			{/if}

			<button
				type="submit"
				disabled={loading}
				class="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
			>
				{#if loading}
					<Loader2 class="size-5 animate-spin" aria-hidden="true" />
					<span>Memproses...</span>
				{:else}
					<span>Masuk</span>
					<ArrowRight class="size-5" strokeWidth={2.5} aria-hidden="true" />
				{/if}
			</button>
		</form>
	</section>
</div>