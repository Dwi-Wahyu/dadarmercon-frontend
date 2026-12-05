<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ArrowLeft,
		CheckCircle2,
		Copy,
		ImagePlus,
		Loader2,
		QrCode,
		RefreshCw,
		Send,
		ShieldCheck,
		TimerOff,
		X
	} from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import WhatsAppLink from '$lib/components/WhatsAppLink.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { countdownLabel, orderCommissionDetail, queueLabel, rupiah, waHref } from '$lib/format';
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
	let fileInputEl: HTMLInputElement | undefined = $state();

	onMount(() => {
		const orderId = page.params.id;
		const t = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		const unsub = wsClient.subscribe(async (msg) => {
			if (msg.event === 'store.config_updated') {
				invalidate('app:config');
				return;
			}
			if (orderId && msg.payload?.order_id === orderId) {
				if (msg.event === 'payment.verified') {
					await syncGuestOrderById(orderId);
					await goto(`/order/${orderId}`);
					return;
				}
				invalidate(`app:order-${orderId}`);
			}
		});
		const unsubReconnect = wsClient.onReconnect(() => {
			if (orderId) invalidate(`app:order-${orderId}`);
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
					.then(() => invalidate(`app:order-${ord.id}`))
					.catch(() => {});
			}
		});
	});

	function copyRef(refCode: string) {
		navigator.clipboard?.writeText(refCode);
		copied = true;
		setTimeout(() => (copied = false), 1800);
	}

	function clearProofSelection() {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = '';
		selectedFile = null;
		uploadError = '';
		if (fileInputEl) fileInputEl.value = '';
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
			uploadError = 'Upload bukti pembayaran dulu sebelum mengirim.';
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

			await syncGuestOrderById(orderId);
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
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur">
		<a
			href="/menu"
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">Pembayaran QRIS</h1>
	</header>

	<main class="flex-1 px-4 pt-4 pb-36">
		{#await data.order}
			<Skeleton variant="detail" />
		{:then order}
			{#if order.payment_status === 'paid' || order.payment_status === 'claimed'}
				<div class="flex flex-col items-center rounded-3xl bg-card p-6 text-center shadow-[0_2px_0_0_var(--color-border)]">
					<CheckCircle2 class="size-12 text-done" aria-hidden="true" />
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
						class="mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
					>
						Pantau Status Pesanan
					</a>
				</div>
			{:else}
				{@const rejected = order.payment_status === 'rejected'}
				{@const lapsed = order.payment_status === 'unpaid' && nowMs >= order.pay_by}
				{@const gone = order.status === 'cancelled'}
				{@const expired = !rejected && (lapsed || gone)}
				<div class="flex flex-col gap-4">
					{#if rejected && !gone}
						<div class="flex gap-3 rounded-2xl border-2 border-primary/30 bg-card p-4" role="alert">
							<AlertTriangle class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
							<div>
								<p class="font-display text-lg font-semibold">Bukti pembayaran ditolak kasir</p>
								<p class="text-sm text-muted-foreground">
									{order.proof_reject_reason ? `Alasan: ${order.proof_reject_reason}. ` : ''}Upload ulang bukti yang benar, atau datangi kasir.
								</p>
							</div>
						</div>
					{/if}

					<!-- Summary Card -->
					<section class="rounded-3xl bg-foreground p-5 text-white">
						<p class="text-sm text-white/85">Total pembayaran</p>
						<p class="font-display text-4xl font-bold tabular-nums">{rupiah(order.total_cents)}</p>
						<div class="mt-4 grid grid-cols-2 gap-3 text-sm">
							<div>
								<p class="text-white/85">No. referensi</p>
								<p class="flex items-center gap-1 font-bold tracking-wide">
									<span>{order.ref}</span>
									<button
										type="button"
										onclick={() => copyRef(order.ref)}
										class="grid size-11 place-items-center rounded-lg hover:bg-white/10"
										aria-label="Salin nomor referensi"
									>
										<Copy class="size-4" aria-hidden="true" />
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

					<!-- Rincian pembayaran -->
					{#await data.config then pubCfg}
						{@const comm = orderCommissionDetail(order.lines, {
							status: order.status,
							feePerQty: pubCfg.platform_fee_per_qty_cents,
							freeThreshold: pubCfg.platform_free_threshold_qty,
							isTrial: pubCfg.platform_is_trial
						})}
						<section aria-label="Rincian pembayaran" class="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
							<div class="flex justify-between text-muted-foreground">
								<span>Subtotal Pesanan</span>
								<span class="tabular-nums">{rupiah(order.total_cents)}</span>
							</div>
							<div class="flex justify-between gap-3 text-muted-foreground">
								<span>Biaya Komisi</span>
								<span class="text-right tabular-nums">{comm.customerValueLabel}</span>
							</div>
							<div class="flex justify-between border-t border-border pt-2.5 text-base font-semibold">
								<span>Total Pembayaran</span>
								<span class="tabular-nums">{rupiah(order.total_cents)}</span>
							</div>
						</section>
					{/await}

					{#if expired || gone}
						<section class="flex gap-3 rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]" role="alert">
							<span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground">
								<TimerOff class="size-6" aria-hidden="true" />
							</span>
							<div>
								<p class="font-display text-lg font-semibold">Waktu pembayaran habis</p>
								<p class="text-sm text-muted-foreground">
									Waktu pembayaran habis. Pesanan otomatis dibatalkan dan stok dikembalikan, silakan buat pesanan ulang.
								</p>
								<button
									type="button"
									onclick={() => handleReorder(order, data.menu)}
									class="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
								>
									Buat Pesanan Ulang
								</button>
							</div>
						</section>
					{:else}
						<!-- Static QRIS Image Card -->
						<section class="flex flex-col items-center rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]">
							<h2 class="text-center text-xl font-semibold">Scan QRIS di bawah untuk membayar</h2>
							<p class="mt-1 text-center text-xs text-muted-foreground">
								Pastikan nominal transfer sesuai hingga digit terakhir.
							</p>
							{#if !rejected}
								<span
									class="mt-3 rounded-full px-4 py-2 text-sm font-bold tabular-nums {order.pay_by - nowMs < 120_000
										? 'bg-primary text-on-primary'
										: 'bg-accent-soft text-accent'}"
									role="timer"
								>
									Selesaikan pembayaran dalam {countdownLabel(order.pay_by, nowMs)}
								</span>
							{/if}

							{#await data.config}
								<div class="mt-4 size-60 animate-pulse rounded-2xl bg-muted"></div>
							{:then cfg}
								<div class="mt-4 rounded-2xl border-2 border-border bg-white p-3">
									{#if cfg.qris_image_url}
										<img
											src={cfg.qris_image_url}
											alt="QRIS Pembayaran {cfg.store_name}"
											class="size-60 rounded-lg object-contain"
										/>
									{:else}
										<div class="flex size-60 flex-col items-center justify-center gap-2 rounded-xl bg-background p-4 text-center text-muted-foreground">
											<QrCode class="size-10 text-primary/60" aria-hidden="true" />
											<p class="text-xs font-semibold">
												Gambar QRIS kedai belum diunggah di Pengaturan. Hubungi kasir via WhatsApp untuk pembayaran.
											</p>
										</div>
									{/if}
								</div>
								<p class="mt-3 font-display text-lg font-semibold">{cfg.store_name}</p>
								{#if cfg.qris_nmid}
									<p class="text-sm text-muted-foreground">NMID {cfg.qris_nmid}</p>
								{/if}
							{/await}

							<ol class="mt-4 w-full space-y-2 rounded-2xl bg-background p-4 text-sm">
								<li class="flex gap-3">
									<span class="grid size-6 shrink-0 place-items-center rounded-full bg-foreground font-display text-xs font-bold text-white">1</span>
									<span>Buka aplikasi m-banking atau e-wallet.</span>
								</li>
								<li class="flex gap-3">
									<span class="grid size-6 shrink-0 place-items-center rounded-full bg-foreground font-display text-xs font-bold text-white">2</span>
									<span>Scan kode QRIS di atas dan bayar {rupiah(order.total_cents)}.</span>
								</li>
								<li class="flex gap-3">
									<span class="grid size-6 shrink-0 place-items-center rounded-full bg-foreground font-display text-xs font-bold text-white">3</span>
									<span>Screenshot bukti bayar, lalu upload di bawah.</span>
								</li>
							</ol>
						</section>

						<!-- Proof Upload -->
						<section class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]" aria-labelledby="bukti">
							<h2 id="bukti" class="text-xl font-semibold">Upload bukti pembayaran</h2>
							<p class="mt-1 text-sm text-muted-foreground">
								Screenshot atau foto struk yang menampilkan nominal dan waktu transaksi.
							</p>

							<input
								bind:this={fileInputEl}
								id="proof-file"
								type="file"
								accept="image/jpeg,image/png"
								onchange={handleFileChange}
								class="peer sr-only"
								aria-describedby="proof-msg"
							/>

							{#if previewUrl}
								<div class="mt-4">
									<div class="relative overflow-hidden rounded-2xl border-2 border-border bg-background">
										<img src={previewUrl} alt="Pratinjau bukti pembayaran" class="mx-auto max-h-80 w-auto object-contain" />
										<button
											type="button"
											onclick={clearProofSelection}
											class="absolute top-2 right-2 grid size-11 place-items-center rounded-xl bg-foreground/80 text-white hover:bg-foreground"
											aria-label="Hapus bukti pembayaran"
										>
											<X class="size-5" aria-hidden="true" />
										</button>
									</div>
									<button
										type="button"
										onclick={() => fileInputEl?.click()}
										class="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-primary/10"
									>
										<RefreshCw class="size-4" aria-hidden="true" />
										Ganti foto
									</button>
								</div>
							{:else}
								<label
									for="proof-file"
									class="mt-4 flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 p-6 text-center transition-colors duration-150 hover:border-primary hover:bg-primary/10 peer-focus-visible:outline-3 peer-focus-visible:outline-ring"
								>
									<span class="grid size-12 place-items-center rounded-xl bg-primary text-on-primary">
										<ImagePlus class="size-6" aria-hidden="true" />
									</span>
									<span class="font-display text-lg font-semibold">Pilih foto bukti bayar</span>
									<span class="text-sm text-muted-foreground">JPG atau PNG, maksimal 5 MB</span>
								</label>
							{/if}

							<p
								id="proof-msg"
								class="mt-2 text-sm font-semibold text-primary-strong {uploadError ? '' : 'sr-only'}"
								role={uploadError ? 'alert' : undefined}
							>
								{uploadError}
							</p>
						</section>
					{/if}

					<p class="flex items-start gap-2 px-1 text-sm text-muted-foreground">
						<ShieldCheck class="mt-0.5 size-4 shrink-0 text-done" aria-hidden="true" />
						Kasir mengecek bukti pembayaranmu sebelum pesanan mulai dimasak.
					</p>

					{#await data.config then cfg}
						{#if cfg.wa_number}
							<WhatsAppLink
								href={waHref(cfg.wa_number, `Halo ${cfg.store_name}, saya ada kendala saat pembayaran QRIS untuk pesanan ${order.ref}.`)}
								class="w-full"
							>
								Kendala bayar? Chat Kasir
							</WhatsAppLink>
						{/if}
					{/await}
				</div>

				{#if !expired && !gone}
					<div class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-border/70 bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
						<button
							type="button"
							disabled={uploading || !selectedFile}
							onclick={() => submitProof(order.id)}
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
						>
							{#if uploading}
								<Loader2 class="size-5 animate-spin" aria-hidden="true" />
								<span>Mengunggah Bukti...</span>
							{:else}
								<Send class="size-5" aria-hidden="true" />
								<span>Kirim Bukti Pembayaran</span>
							{/if}
						</button>
						<p class="mt-2 text-center text-xs text-muted-foreground">
							Sistem akan mengecek pembayaranmu bersama kasir.
						</p>
					</div>
				{/if}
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