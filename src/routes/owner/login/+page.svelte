<script lang="ts">
	import { goto } from '$app/navigation';
	import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, LockKeyhole, Mail } from 'lucide-svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { getStoreOpenStatus } from '$lib/format';
	import { authSession, setAuthSession } from '$lib/stores';
	import type { UserRole } from '$lib/types';

	let { data } = $props();

	const configRes = createAsyncResource(() => data.config);

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let userError = $state('');
	let passError = $state('');
	let loading = $state(false);
	let errorMsg = $state('');

	$effect(() => {
		const s = $authSession;
		if (s?.role === 'owner') {
			goto('/owner/dashboard');
		} else if (s?.role === 'kasir') {
			goto('/owner/orders');
		}
	});

	async function handleLogin(e: Event) {
		e.preventDefault();
		errorMsg = '';
		let valid = true;

		if (!username.trim()) {
			userError = 'Masukkan username pemilik atau kasir.';
			valid = false;
		} else {
			userError = '';
		}

		if (!password) {
			passError = 'Masukkan kata sandi.';
			valid = false;
		} else if (password.length < 4) {
			passError = 'Kata sandi minimal 4 karakter.';
			valid = false;
		} else {
			passError = '';
		}

		if (!valid) return;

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

			if (res.role !== 'owner' && res.role !== 'kasir') {
				await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
				errorMsg = 'Username atau password salah.';
				return;
			}

			setAuthSession(res);
			if (res.role === 'kasir') {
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

<div class="flex min-h-dvh flex-col justify-between bg-background px-4 py-6 sm:px-6">
	<div class="mx-auto flex w-full max-w-6xl items-center justify-between lg:px-4">
		<a
			href="/"
			class="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
		>
			<ArrowLeft class="size-4" aria-hidden="true" />
			Ke Halaman Pelanggan
		</a>

		{#if configRes.data}
			{@const status = getStoreOpenStatus(
				configRes.data.business_hours,
				configRes.data.open_mode,
				configRes.data.closed_note
			)}
			<span
				class="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold {status.open
					? 'border-done/30 bg-done-soft text-done'
					: 'border-primary/30 bg-primary/10 text-primary-strong'}"
			>
				<span
					class="size-2 rounded-full {status.open ? 'bg-done' : 'bg-primary'}"
					aria-hidden="true"
				></span>
				{status.open ? 'Toko Buka' : 'Toko Tutup'}
			</span>
		{/if}
	</div>

	<main class="mx-auto my-6 grid w-full max-w-6xl items-center gap-8 lg:grid-cols-12 lg:gap-12 lg:px-4">
		<div class="lg:col-span-5">
			<section class="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
				<div class="flex items-center justify-between gap-3">
					<img
						src="/logo-dadar-mercon.webp"
						alt="Dadar Mercon"
						draggable="false"
						class="h-12 w-auto select-none object-contain"
					/>
					<span class="inline-flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-1 text-xs font-bold text-accent">
						<LockKeyhole class="size-3.5" aria-hidden="true" />
						Owner &amp; Kasir
					</span>
				</div>

				<div class="mt-5">
					<h1 class="font-display text-2xl font-bold sm:text-3xl">Masuk Panel Pemilik</h1>
					<p class="mt-2 text-sm text-muted-foreground">
						Akses operasional Kantin Dadar Mercon untuk kasir POS, verifikasi bukti bayar, dan
						laporan keuntungan.
					</p>
				</div>

				<form onsubmit={handleLogin} novalidate class="mt-6 flex flex-col gap-4">
					<div class="flex flex-col gap-2">
						<label for="owner-username" class="text-sm font-bold">Username</label>
						<div class="relative">
							<input
								id="owner-username"
								name="username"
								type="text"
								autocomplete="username"
								value={username}
								oninput={(e) => {
									username = e.currentTarget.value;
									errorMsg = '';
									if (userError && username.trim()) userError = '';
								}}
								placeholder="owner / kasir"
								aria-invalid={Boolean(userError)}
								aria-describedby={userError ? 'owner-username-msg' : undefined}
								class="min-h-12 w-full rounded-xl border-2 border-border bg-card pr-4 pl-11 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none aria-[invalid=true]:border-[#DC2626]"
							/>
							<Mail
								class="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-muted-foreground"
								aria-hidden="true"
							/>
						</div>
						{#if userError}
							<p id="owner-username-msg" class="text-xs font-semibold text-primary" role="alert">
								{userError}
							</p>
						{/if}
					</div>

					<div class="flex flex-col gap-2">
						<label for="owner-password" class="text-sm font-bold">Kata Sandi</label>
						<div class="relative">
							<input
								id="owner-password"
								name="password"
								type={showPassword ? 'text' : 'password'}
								autocomplete="current-password"
								value={password}
								oninput={(e) => {
									password = e.currentTarget.value;
									errorMsg = '';
									if (passError && password.length >= 4) passError = '';
								}}
								placeholder="Masukkan kata sandi"
								aria-invalid={Boolean(passError)}
								aria-describedby={passError ? 'owner-password-msg' : undefined}
								class="min-h-12 w-full rounded-xl border-2 border-border bg-card pr-12 pl-11 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none aria-[invalid=true]:border-[#DC2626]"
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
						{#if passError}
							<p id="owner-password-msg" class="text-xs font-semibold text-primary" role="alert">
								{passError}
							</p>
						{/if}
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
							<span>Masuk ke Dashboard</span>
							<ArrowRight class="size-5" strokeWidth={2.5} aria-hidden="true" />
						{/if}
					</button>
				</form>
			</section>
		</div>

		<!-- Ilustrasi booth: hanya desktop agar layar HP langsung fokus ke form -->
		<div class="relative hidden items-center justify-center lg:col-span-7 lg:flex" aria-hidden="true">
			<div class="absolute top-1/2 left-1/2 h-[88%] w-[88%] -translate-x-1/2 -translate-y-1/2 rounded-[46%_54%_58%_42%/52%_44%_56%_48%] bg-amber-100/60"></div>
			<div class="absolute top-[58%] left-[44%] h-[60%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[58%_42%_44%_56%/46%_56%_44%_54%] bg-primary/5"></div>
			<img
				src="/booth-dadar-mercon.webp"
				alt=""
				draggable="false"
				class="relative max-h-[520px] w-auto select-none object-contain mix-blend-multiply"
			/>
		</div>
	</main>

	<footer class="mx-auto w-full max-w-md text-center text-xs font-semibold text-muted-foreground">
		Kantin Dadar Mercon · Panel Operasional Kedai
	</footer>
</div>