<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ArrowLeft,
		CheckCircle2,
		Clock3,
		Copy,
		ImagePlus,
		Loader2,
		MessageCircle,
		QrCode,
		RefreshCw,
		TimerOff
	} from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { countdownLabel, queueLabel, rupiah, waHref } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import { syncGuestOrderById } from '$lib/guest';
	import { reorderFromOrder } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { MenuResponse, Order } from '$lib/types';

	let { data } = $props();

	let nowMs = $state(Date.now());
	let selectedFile = $state<File | null>(null);
	let previewUrl = $state<string>('');
	let uploading = $state(false);
	let uploadError = $state('');
	let copied = $state(false);
	let expiredSyncedFor = $state<string | null>(null);

	onMount(() => {
		const orderId = page.params.id;
		const t = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		const unsub = wsClient.subscribe(async (msg) => {
			if (msg.event === 'store.config_updated') {
				invalidateAll();
				return;
			}
			if (orderId && msg.payload?.order_id === orderId) {
				if (msg.event === 'payment.verified') {
					await syncGuestOrderById(orderId);
					await goto(`/order/${orderId}`);
					return;
				}
				invalidateAll();
			}
		});
		const unsubReconnect = wsClient.onReconnect(() => {
			invalidateAll();
		});
		return () => {
			clearInterval(t);
			unsub();
			unsubReconnect();
			if (previewUrl) URL.revokeObjectURL(previewUrl);
		};
	});

	$effect(() => {
		data.order.then((ord) => {
			if (
				ord &&
				ord.status === 'waiting' &&
				ord.payment_status === 'unpaid' &&
				nowMs >= ord.pay_by &&
				expiredSyncedFor !== ord.id
			) {
				expiredSyncedFor = ord.id;
				apiFetch(`/api/orders/${ord.id}/expire`, { method: 'POST' })
					.then(() => invalidateAll())
					.catch(() => {});
			}
		});
	});

	function copyRef(refCode: string) {
		navigator.clipboard?.writeText(refCode);
		copied = true;
		setTimeout(() => (copied = false), 1800);
	}

	function handleFileChange(e: Event) {
		uploadError = '';
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		const err = validateUploadFile(file, UPLOAD_RULES.orderProof);
		if (err) {
			uploadError = err;
			input.value = '';
			return;
		}
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		selectedFile = file;
		previewUrl = URL.createObjectURL(file);
	}

	async function submitProof(orderId: string) {
		if (!selectedFile) {
			uploadError = 'Pilih foto bukti pembayaran terlebih dahulu.';
			return;
		}
		const rawErr = validateUploadFile(selectedFile, UPLOAD_RULES.orderProof);
		if (rawErr) {
			uploadError = rawErr;
			return;
		}
		uploadError = '';
		uploading = true;
		try {
			const targetMime = selectedFile.type === 'image/png' ? 'image/png' : 'image/jpeg';
			const { blob, contentType } = await prepareUploadImage(selectedFile, {
				maxDim: 1600,
				targetMime,
				quality: 0.85
			});
			const prepErr = validateUploadFile(
				new Blob([blob], { type: contentType }),
				UPLOAD_RULES.orderProof
			);
			if (prepErr) {
				uploadError = prepErr;
				return;
			}

			const presigned = await apiFetch<{
				upload_url: string;
				object_key: string;
				expires_at: number;
			}>(`/api/orders/${orderId}/proof/upload-url`, {
				method: 'POST',
				body: JSON.stringify({
					content_type: contentType,
					file_size_bytes: blob.size
				})
			});

			await uploadFileToPresignedUrl(presigned.upload_url, blob, contentType);

			await apiFetch(`/api/orders/${orderId}/proof/confirm`, {
				method: 'POST',
				body: JSON.stringify({ object_key: presigned.object_key })
			});

			await goto(`/order/${orderId}`);
		} catch (err) {
			if (err instanceof ApiError) {
				uploadError = err.message;
			} else if (err instanceof Error) {
				uploadError = err.message;
			} else {
				uploadError = 'Gagal mengunggah bukti pembayaran.';
			}
		} finally {
			uploading = false;
		}
	}

	async function handleReorder(order: Order, menuPromise: Promise<MenuResponse>) {
		try {
			const m = await menuPromise;
			reorderFromOrder(order, m.items, m.addons);
		} finally {
			await goto('/cart');
		}
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/menu"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke menu"
		>
			<ArrowLeft class="size-5" />
		</a>
		<h1 class="flex-1 font-display text-xl font-semibold">Pembayaran QRIS</h1>
	</header>

	<main class="flex-1 px-4 py-5 pb-12">
		{#await data.order}
			<Skeleton variant="detail" />
		{:then order}
			{#if order.payment_status === 'paid' || order.payment_status === 'claimed'}
				<div class="flex flex-col items-center rounded-3xl border border-border bg-card p-6 text-center shadow-sm">
					<CheckCircle2 class="size-12 text-done" />
					<h2 class="mt-3 font-display text-xl font-bold">
						{order.payment_status === 'paid'
							? 'Pembayaran Sudah Lunas'
							: 'Bukti Pembayaran Sedang Dicek'}
					</h2>
					<p class="mt-1 text-sm text-muted-foreground">
						Antrean #{queueLabel(order.queue_number)} · {order.ref}
					</p>
					<a
						href="/order/{order.id}"
						class="mt-5 inline-flex min-h-12 items-center justify-center rounded-2xl bg-primary px-6 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)]"
					>
						Pantau Status Pesanan
					</a>
				</div>
			{:else}
				{@const lapsed = order.payment_status === 'unpaid' && nowMs >= order.pay_by}
				{@const gone = order.status === 'cancelled'}
				{@const expired = lapsed || gone}
				<div class="flex flex-col gap-5">
					{#if order.payment_status === 'rejected' && !gone}
						<div class="flex items-start gap-3 rounded-2xl border-2 border-primary/40 bg-primary/10 p-4 text-primary-strong">
							<AlertTriangle class="mt-0.5 size-5 shrink-0" />
							<div>
								<p class="font-bold">Bukti pembayaran sebelumnya ditolak</p>
								<p class="text-sm">{order.proof_reject_reason || 'Silakan unggah ulang bukti transfer yang jelas.'}</p>
							</div>
						</div>
					{/if}

					<!-- Summary Card -->
					<section class="rounded-3xl bg-foreground p-5 text-white">
						<p class="text-sm text-white/85">Total pembayaran</p>
						<p class="font-display text-4xl font-bold tabular-nums">{rupiah(order.total_cents)}</p>
						<div class="mt-4 grid grid-cols-2 gap-3 text-sm">
							<div>
								<p class="text-white/85">Kode order</p>
								<p class="flex items-center gap-1.5 font-bold tracking-wide">
									<span>{order.ref}</span>
									<button
										type="button"
										onclick={() => copyRef(order.ref)}
										class="grid size-9 place-items-center rounded-lg hover:bg-white/10"
										aria-label="Salin kode order"
									>
										<Copy class="size-4" />
									</button>
									{#if copied}
										<span class="text-xs font-normal text-emerald-300">Tersalin</span>
									{/if}
								</p>
							</div>
							<div>
								<p class="text-white/85">No. antrean</p>
								<p class="font-display text-lg font-bold">#{queueLabel(order.queue_number)}</p>
							</div>
						</div>
					</section>

					{#if expired}
						<section class="flex gap-3 rounded-3xl border border-border bg-card p-5 shadow-sm" role="alert">
							<span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground">
								<TimerOff class="size-6" />
							</span>
							<div>
								<p class="font-display text-lg font-semibold">Waktu pembayaran habis</p>
								<p class="mt-1 text-sm text-muted-foreground">
									Waktu pembayaran habis. Pesanan otomatis dibatalkan dan stok dikembalikan, silakan buat pesanan ulang.
								</p>
								<button
									type="button"
									onclick={() => handleReorder(order, data.menu)}
									class="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 font-display text-sm font-semibold text-on-primary shadow-[0_3px_0_0_var(--color-primary-strong)] hover:bg-primary-strong"
								>
									Buat Pesanan Ulang
								</button>
							</div>
						</section>
					{:else}
						<!-- Static QRIS Image Card -->
						<section class="flex flex-col items-center rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
							<h2 class="font-display text-xl font-semibold">Scan QRIS di bawah untuk membayar</h2>
							<p class="mt-1 text-xs text-muted-foreground">
								Pastikan nominal transfer sesuai hingga digit terakhir ({rupiah(order.total_cents)}).
							</p>
							<span
								class="mt-3 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-bold tabular-nums {order.pay_by - nowMs < 120_000
									? 'bg-primary text-on-primary'
									: 'bg-amber-100 text-amber-900'}"
								role="timer"
							>
								<Clock3 class="size-4" />
								Selesaikan pembayaran dalam {countdownLabel(order.pay_by, nowMs)}
							</span>

							{#await data.config}
								<div class="mt-4 size-60 animate-pulse rounded-2xl bg-muted"></div>
							{:then cfg}
								<div class="mt-4 flex flex-col items-center rounded-2xl border-2 border-border bg-white p-4 shadow-inner">
									{#if cfg.qris_image_url}
										<img
											src={cfg.qris_image_url}
											alt="QRIS Pembayaran {cfg.store_name}"
											class="size-60 rounded-lg object-contain"
										/>
									{:else}
										<div class="flex size-60 flex-col items-center justify-center gap-2 rounded-xl bg-background p-4 text-center text-muted-foreground">
											<QrCode class="size-10 text-primary/60" />
											<p class="text-xs font-semibold">
												Gambar QRIS kedai belum diunggah di Pengaturan. Hubungi kasir via WhatsApp untuk pembayaran.
											</p>
										</div>
									{/if}
									<p class="mt-2 font-bold text-foreground">{cfg.store_name}</p>
									{#if cfg.qris_nmid}
										<p class="text-xs text-muted-foreground">NMID: {cfg.qris_nmid}</p>
									{/if}
								</div>
							{/await}

							<ol class="mt-4 w-full space-y-1.5 rounded-2xl bg-background p-3.5 text-left text-xs text-muted-foreground">
								<li><strong class="text-foreground">1.</strong> Scan gambar QRIS di atas dengan e-wallet atau mobile banking.</li>
								<li><strong class="text-foreground">2.</strong> Masukkan nominal persis <strong class="text-foreground">{rupiah(order.total_cents)}</strong> hingga digit terakhir.</li>
								<li><strong class="text-foreground">3.</strong> Screenshot bukti transaksi berhasil lalu unggah di bawah ini.</li>
							</ol>
						</section>

						<!-- Proof Upload -->
						<section class="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5 shadow-sm">
							<h2 class="font-display text-lg font-bold">Unggah Bukti Transfer</h2>

							{#if previewUrl}
								<div class="relative overflow-hidden rounded-2xl border border-border bg-background">
									<img src={previewUrl} alt="Preview bukti transfer" class="mx-auto max-h-72 object-contain" />
									<label
										for="proof-file"
										class="absolute right-3 bottom-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-foreground/85 px-3 py-1.5 text-xs font-bold text-white backdrop-blur"
									>
										<RefreshCw class="size-3.5" />
										Ganti Foto
									</label>
								</div>
							{:else}
								<label
									for="proof-file"
									class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-background p-8 text-center transition-colors hover:border-primary/50"
								>
									<ImagePlus class="size-8 text-primary" />
									<span class="text-sm font-bold">Pilih Screenshot / Foto Bukti Bayar</span>
									<span class="text-xs text-muted-foreground">Format JPG atau PNG, maks 5 MB</span>
								</label>
							{/if}

							<input
								id="proof-file"
								type="file"
								accept="image/jpeg,image/png"
								onchange={handleFileChange}
								class="sr-only"
							/>

							{#if uploadError}
								<p role="alert" class="rounded-xl bg-primary/10 px-3 py-2 text-sm font-bold text-primary-strong">
									{uploadError}
								</p>
							{/if}

							<button
								type="button"
								disabled={uploading || !selectedFile}
								onclick={() => submitProof(order.id)}
								class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
							>
								{#if uploading}
									<Loader2 class="size-5 animate-spin" />
									<span>Mengunggah Bukti...</span>
								{:else}
									<span>Kirim Bukti Pembayaran</span>
								{/if}
							</button>
							<p class="text-center text-xs text-muted-foreground">
								Sistem akan meneruskan pembayaranmu ke kasir untuk verifikasi.
							</p>
						</section>
					{/if}

					{#await data.config then cfg}
						{#if cfg.wa_number}
							<a
								href={waHref(cfg.wa_number, `Halo ${cfg.store_name}, saya butuh bantuan pembayaran untuk pesanan ${order.ref}.`)}
								target="_blank"
								rel="noreferrer"
								class="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-done px-4 text-sm font-bold text-white hover:bg-[#166534]"
							>
								<MessageCircle class="size-4" />
								<span>Butuh Bantuan? Chat Kasir</span>
							</a>
						{/if}
					{/await}
				</div>
			{/if}
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-5 text-center">
				<p class="font-bold text-primary-strong">
					{err instanceof Error ? err.message : 'Pesanan tidak ditemukan'}
				</p>
				<a href="/" class="mt-3 inline-block text-sm font-bold text-primary underline">Kembali ke Beranda</a>
			</div>
		{/await}
	</main>
</div>
