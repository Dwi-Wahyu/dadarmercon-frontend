<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ArrowLeft,
		Bell,
		BellRing,
		CheckCircle2,
		Clock3,
		Download,
		Flag,
		History,
		ImagePlus,
		Info,
		Loader2,
		MessageCircle,
		ReceiptText,
		RotateCcw,
		Star,
		X
	} from 'lucide-svelte';
	import ProgressSteps from '$lib/components/ProgressSteps.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { countdownLabel, dateTimeOf, queueLabel, rupiah, tableLabel, timeOf, waHref } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import { getCurrentPushSubscription, isPushSupported, subscribeWebPush } from '$lib/push';
	import { downloadReceiptPng } from '$lib/receipt';
	import { reorderFromOrder } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { DisputeStatus, DisputeType, MenuRatingItem, MenuResponse, Order, OrderDispute } from '$lib/types';

	let { data } = $props();

	const orderRes = createAsyncResource(
		() => data.order,
		() => page.params.id ?? ''
	);

	const REFUND_AUTO_CONFIRM_MS = 15 * 60 * 1000;

	const COMPLAIN_REASONS = [
		{ id: 'service', label: 'Pelayanan atau antrean' },
		{ id: 'food', label: 'Rasa atau kualitas makanan' },
		{ id: 'payment', label: 'Masalah pembayaran' },
		{ id: 'other', label: 'Lainnya' }
	];

	const REFUND_REASONS = [
		{ id: 'late', label: 'Pesanan melewati estimasi waktu' },
		{ id: 'damaged', label: 'Pesanan rusak' },
		{ id: 'wrong_order', label: 'Kesalahan pesanan (tidak sesuai paket dipilih)' },
		{ id: 'other', label: 'Lainnya (dll)' }
	];

	const DISPUTE_STATUS_META: Record<DisputeStatus, { label: string; tone: string }> = {
		open: { label: 'Menunggu ditinjau', tone: 'bg-waiting-soft text-waiting' },
		reviewing: { label: 'Sedang ditinjau', tone: 'bg-cooking-soft text-cooking' },
		approved: { label: 'Dana diproses', tone: 'bg-cooking-soft text-cooking' },
		resolved: { label: 'Selesai', tone: 'bg-done-soft text-done' },
		rejected: { label: 'Ditolak', tone: 'bg-primary/10 text-primary-strong' }
	};

	let nowMs = $state(Date.now());
	let pushSupported = $state(false);
	let pushEnabled = $state(false);
	let pushLoading = $state(false);

	// Review state
	let rating = $state(5);
	let menuRatings = $state<Record<string, number>>({});
	let comment = $state('');
	let reviewSaving = $state(false);
	let reviewError = $state('');

	// Dispute state
	let showDisputeForm = $state(false);
	let disputeType = $state<DisputeType>('complain');
	let disputeReason = $state('service');
	let disputeDesc = $state('');
	let disputeFiles = $state<{ file: File; preview: string }[]>([]);
	let disputeSaving = $state(false);
	let disputeError = $state('');
	let confirmingId = $state<string | null>(null);

	onMount(() => {
		const orderId = page.params.id;
		const tick = setInterval(() => {
			nowMs = Date.now();
		}, 1000);

		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'store.config_updated') {
				invalidate('app:config');
			} else if (msg.payload?.order_id === orderId) {
				invalidate(`app:order-${orderId}`);
			}
		});

		(async () => {
			pushSupported = await isPushSupported();
			if (pushSupported) {
				const sub = await getCurrentPushSubscription();
				pushEnabled = !!sub;
			}
		})();

		return () => {
			clearInterval(tick);
			unsub();
			for (const f of disputeFiles) URL.revokeObjectURL(f.preview);
		};
	});

	async function enablePush(orderId: string) {
		pushLoading = true;
		try {
			const ok = await subscribeWebPush({ orderId });
			if (ok) pushEnabled = true;
		} finally {
			pushLoading = false;
		}
	}

	function uniqueOrderMenus(order: Order): { menuId: string; name: string }[] {
		const seen = new Set<string>();
		const out: { menuId: string; name: string }[] = [];
		for (const l of order.lines) {
			const slug = l.variant_key.split('+')[0];
			if (!seen.has(slug)) {
				seen.add(slug);
				out.push({ menuId: slug, name: l.name });
			}
		}
		return out;
	}

	async function submitReview(order: Order, e: Event) {
		e.preventDefault();
		reviewError = '';
		reviewSaving = true;
		try {
			const items = uniqueOrderMenus(order);
			const menu_ratings: MenuRatingItem[] = items.map((m) => ({
				menu_id: m.menuId,
				name: m.name,
				rating: menuRatings[m.menuId] ?? rating
			}));

			await apiFetch(`/api/orders/${order.id}/reviews`, {
				method: 'POST',
				body: JSON.stringify({
					rating,
					comment: comment.trim(),
					menu_ratings
				})
			});
			await invalidate(`app:order-${order.id}`);
		} catch (err) {
			reviewError = err instanceof ApiError ? err.message : 'Gagal mengirim ulasan.';
		} finally {
			reviewSaving = false;
		}
	}

	function openDispute(type: DisputeType) {
		disputeType = type;
		disputeReason = type === 'refund' ? 'late' : 'service';
		disputeDesc = '';
		disputeError = '';
		for (const f of disputeFiles) URL.revokeObjectURL(f.preview);
		disputeFiles = [];
		showDisputeForm = true;
	}

	function handleDisputeFileChange(e: Event) {
		disputeError = '';
		const input = e.currentTarget as HTMLInputElement;
		const files = Array.from(input.files ?? []);
		input.value = '';
		if (files.length === 0) return;

		const remaining = 3 - disputeFiles.length;
		if (remaining <= 0) {
			disputeError = 'Maksimal 3 foto bukti.';
			return;
		}

		for (const file of files.slice(0, remaining)) {
			const err = validateUploadFile(file, UPLOAD_RULES.disputeProof);
			if (err) {
				disputeError = err;
				continue;
			}
			disputeFiles = [...disputeFiles, { file, preview: URL.createObjectURL(file) }];
		}
	}

	function removeDisputeFile(idx: number) {
		const target = disputeFiles[idx];
		if (target) URL.revokeObjectURL(target.preview);
		disputeFiles = disputeFiles.filter((_, i) => i !== idx);
	}

	async function submitDispute(order: Order, e: Event) {
		e.preventDefault();
		disputeError = '';
		if (disputeDesc.trim().length < 10) {
			disputeError = 'Jelaskan kendala minimal 10 karakter.';
			return;
		}
		if (disputeFiles.length === 0) {
			disputeError = 'Lampirkan minimal 1 foto bukti.';
			return;
		}

		disputeSaving = true;
		try {
			const uploadedKeys: string[] = [];
			for (const item of disputeFiles) {
				const targetMime = item.file.type === 'image/png' ? 'image/png' : 'image/jpeg';
				const { blob, contentType } = await prepareUploadImage(item.file, {
					maxDim: 1600,
					targetMime
				});
				const prepErr = validateUploadFile(
					new Blob([blob], { type: contentType }),
					UPLOAD_RULES.disputeProof
				);
				if (prepErr) {
					disputeError = prepErr;
					return;
				}
				const presigned = await apiFetch<{ upload_url: string; object_key: string }>(
					`/api/orders/${order.id}/disputes/proof/upload-url`,
					{
						method: 'POST',
						body: JSON.stringify({ content_type: contentType, file_size_bytes: blob.size })
					}
				);
				await uploadFileToPresignedUrl(presigned.upload_url, blob, contentType);
				uploadedKeys.push(presigned.object_key);
			}

			const reasons = disputeType === 'refund' ? REFUND_REASONS : COMPLAIN_REASONS;
			const reasonLabel = reasons.find((r) => r.id === disputeReason)?.label ?? disputeReason;

			await apiFetch(`/api/orders/${order.id}/disputes`, {
				method: 'POST',
				body: JSON.stringify({
					type: disputeType,
					reason: disputeReason,
					reason_label: reasonLabel,
					description: disputeDesc.trim(),
					proof_object_keys: uploadedKeys
				})
			});
			showDisputeForm = false;
			for (const f of disputeFiles) URL.revokeObjectURL(f.preview);
			disputeFiles = [];
			await invalidate(`app:order-${order.id}`);
		} catch (err) {
			disputeError = err instanceof Error ? err.message : 'Gagal mengirim laporan.';
		} finally {
			disputeSaving = false;
		}
	}

	async function confirmReceived(orderId: string, dispute: OrderDispute) {
		confirmingId = dispute.id;
		try {
			await apiFetch(`/api/orders/${orderId}/disputes/${dispute.id}/confirm-received`, {
				method: 'POST'
			});
			await invalidate(`app:order-${orderId}`);
		} finally {
			confirmingId = null;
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

	function doneHint(fulfillment: string, tableId: string): string {
		if (fulfillment === 'delivery' && tableId) return `Sedang diantar ke ${tableLabel(tableId)}.`;
		if (fulfillment === 'pickup') return 'Silakan ambil di konter kasir.';
		return 'Pesanan bungkus siap diambil di konter.';
	}

	function canRequestRefund(order: Order, prepMinutes: number): boolean {
		if (order.status === 'cancelled' || order.payment_status !== 'paid') return false;
		if (order.status === 'done') return true;
		const deadline = order.eta_at ?? order.created_at + prepMinutes * 60_000;
		return order.status === 'cooking' && nowMs > deadline;
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/history"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke riwayat"
		>
			<ArrowLeft class="size-5" />
		</a>
		<h1 class="flex-1 font-display text-xl font-semibold">Pantau Pesanan</h1>
		<a href="/history" class="rounded-xl px-3 py-1.5 text-sm font-bold text-primary hover:bg-primary/10">
			Riwayat
		</a>
	</header>

	<main class="flex-1 px-4 py-5 pb-12">
		{#if orderRes.loading}
			<Skeleton variant="detail" />
		{:else if orderRes.error}
			<div class="rounded-2xl border border-primary/30 bg-card p-5 text-center">
				<p class="font-bold text-primary-strong">
					{orderRes.error instanceof Error ? orderRes.error.message : 'Pesanan tidak ditemukan'}
				</p>
				<a href="/" class="mt-3 inline-block text-sm font-bold text-primary underline">Kembali ke Beranda</a>
			</div>
		{:else if orderRes.data}
			{@const order = orderRes.data}
			<div class="flex flex-col gap-5">
				<!-- Queue Hero -->
				<section class="rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
					<div class="flex items-center justify-between">
						<span class="font-mono text-xs font-bold text-muted-foreground">#{order.ref}</span>
						<StatusPill status={order.status} />
					</div>

					<p class="mt-4 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
						Nomor Antrean
					</p>
					<p class="font-display text-6xl font-bold tracking-tight text-primary-strong tabular-nums">
						#{queueLabel(order.queue_number)}
					</p>
					<p class="mt-1 text-sm font-bold">
						{order.customer_name}
						{#if order.table_id}
							· {tableLabel(order.table_id)}
						{/if}
					</p>

					{#if order.status === 'waiting' && order.payment_status === 'claimed'}
						<p class="mt-2 text-sm font-semibold text-muted-foreground">
							Pesanan masuk! Kasir sedang memverifikasi pembayaranmu.
						</p>
					{:else if order.status === 'cooking' && order.eta_at}
						<div class="mt-4 inline-flex items-center gap-2 rounded-2xl bg-cooking-soft px-4 py-2 text-sm font-extrabold text-cooking">
							<Clock3 class="size-4" />
							<span>
								Estimasi selesai pukul {timeOf(order.eta_at)} ({countdownLabel(order.eta_at, nowMs)})
							</span>
						</div>
					{/if}

					{#if order.status === 'cancelled' && order.cancel_reason}
						<div class="mt-4 rounded-2xl bg-primary/10 p-3 text-sm font-bold text-primary-strong">
							Alasan dibatalkan: {order.cancel_reason}
						</div>
					{/if}
				</section>

				<!-- Payment Rejected / Unpaid Alert -->
				{#if order.payment_status === 'rejected' && order.status !== 'cancelled'}
					<div class="flex flex-col gap-3 rounded-2xl border-2 border-primary/40 bg-primary/10 p-4 text-primary-strong">
						<div class="flex items-start gap-2.5">
							<AlertTriangle class="mt-0.5 size-5 shrink-0" />
							<div>
								<p class="font-bold">Bukti pembayaran ditolak kasir</p>
								<p class="text-sm">{order.proof_reject_reason || 'Silakan unggah ulang bukti transfer.'}</p>
							</div>
						</div>
						<a
							href="/pay/{order.id}"
							class="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary"
						>
							Upload Ulang Bukti Bayar
						</a>
					</div>
				{:else if order.payment_status === 'unpaid' && order.status === 'waiting'}
					<div class="flex items-center justify-between gap-3 rounded-2xl border border-waiting/40 bg-waiting-soft p-4">
						<p class="text-sm font-bold text-waiting">Pembayaran belum diunggah.</p>
						<a
							href="/pay/{order.id}"
							class="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary"
						>
							Bayar Sekarang
						</a>
					</div>
				{/if}

				<!-- Cancel / Class Notice Banner -->
				{#await data.config then cfg}
					{#if order.status === 'waiting' && order.payment_status === 'claimed' && cfg.wa_number}
						<div class="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 shadow-sm">
							<p class="text-xs text-muted-foreground">
								Pesanan belum dimasak. Jika berubah pikiran sebelum kasir verifikasi:
							</p>
							<a
								href={waHref(
									cfg.wa_number,
									`Halo ${cfg.store_name}, saya ${order.customer_name} (Kode Order #${order.ref}, total ${rupiah(order.total_cents)}). Apakah pesanan belum dimasak? Saya ingin mengajukan pembatalan/refund.`
								)}
								target="_blank"
								rel="noreferrer"
								class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-primary/30 bg-primary/5 px-4 text-sm font-bold text-primary-strong hover:bg-primary/10"
							>
								<MessageCircle class="size-4" />
								Batalkan Pesanan via WhatsApp
							</a>
						</div>
					{:else if order.status === 'cooking' || order.status === 'done'}
						<div class="flex items-start gap-2.5 rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
							<Info class="mt-0.5 size-4 shrink-0 text-primary" />
							<p>
								<strong class="text-foreground">Harus masuk kelas?</strong> Pesanan yang sudah dimasak tidak dapat dibatalkan, namun bisa dibungkus atau dialihkan. Hubungi kasir jika ingin menitipkan/mengubah pengambilan.
							</p>
						</div>
					{/if}
				{/await}

				<!-- Opt-in Web Push -->
				{#if pushSupported && order.status !== 'done' && order.status !== 'cancelled'}
					<div class="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
						<div class="flex items-center gap-3">
							{#if pushEnabled}
								<BellRing class="size-5 text-done" />
							{:else}
								<Bell class="size-5 text-primary" />
							{/if}
							<div>
								<p class="text-sm font-bold">
									{pushEnabled ? 'Notifikasi Aktif' : 'Aktifkan Notifikasi Status'}
								</p>
								<p class="text-xs text-muted-foreground">
									Dapatkan info langsung saat pesanan dimasak & selesai.
								</p>
							</div>
						</div>
						{#if !pushEnabled}
							<button
								type="button"
								disabled={pushLoading}
								onclick={() => enablePush(order.id)}
								class="shrink-0 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-on-primary hover:bg-primary-strong"
							>
								{pushLoading ? 'Memproses...' : 'Aktifkan'}
							</button>
						{/if}
					</div>
				{/if}

				<!-- Progress Steps -->
				<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
					<h2 class="mb-4 font-display text-lg font-bold">Progres Pesanan</h2>
					<ProgressSteps
						status={order.status}
						doneHint={doneHint(order.fulfillment, order.table_id)}
					/>
				</section>

				<!-- Order Summary -->
				<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
					<h2 class="font-display text-lg font-bold">Ringkasan Pesanan</h2>
					{#if order.proof_url}
						<details class="mt-3 rounded-xl bg-background px-3 py-2 text-sm">
							<summary class="cursor-pointer font-bold">Lihat bukti pembayaran yang dikirim</summary>
							<img
								src={order.proof_url}
								alt="Bukti pembayaran"
								class="mx-auto mt-2 max-h-72 w-auto rounded-lg object-contain"
							/>
						</details>
					{/if}
					<div class="mt-3 divide-y divide-border/70">
						{#each order.lines as line}
							<div class="flex items-start justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
								<div>
									<p class="font-bold">{line.qty}× {line.name}</p>
									{#if line.addons.length > 0}
										<p class="text-xs text-muted-foreground">
											+ {line.addons.map((a) => a.name).join(', ')}
										</p>
									{/if}
								</div>
								<span class="font-bold tabular-nums">{rupiah(line.price_cents * line.qty)}</span>
							</div>
						{/each}
					</div>
					{#if order.note}
						<p class="mt-3 rounded-xl bg-background px-3 py-2 text-xs text-muted-foreground">
							Catatan: <strong class="text-foreground">{order.note}</strong>
						</p>
					{/if}
					<div class="mt-3 flex items-center justify-between border-t border-border pt-3">
						<span class="font-bold text-muted-foreground">Total</span>
						<span class="font-display text-lg font-bold text-primary-strong tabular-nums">
							{rupiah(order.total_cents)}
						</span>
					</div>
				</section>

				<!-- Save Receipt PNG -->
				{#await data.config then cfg}
					<div>
						<button
							type="button"
							onclick={() => downloadReceiptPng(order, cfg.store_name)}
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-border bg-card px-5 font-display text-base font-semibold text-foreground hover:border-primary/40 hover:bg-background"
						>
							<Download class="size-5" />
							Simpan Struk (PNG)
						</button>
						<p class="mt-1.5 text-center text-xs text-muted-foreground">
							Simpan struk ini ke galeri sebagai bukti pengambilan atau klaim refund.
						</p>
					</div>
				{/await}

				<!-- Review Card (after done) -->
				{#if order.status === 'done'}
					{@const orderMenus = uniqueOrderMenus(order)}
					<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
						{#if order.review}
							<div class="flex items-center justify-between gap-2">
								<h2 class="font-display text-lg font-bold">Ulasan Kamu</h2>
								<span class="inline-flex items-center gap-0.5 text-amber-500">
									{#each Array(order.review.rating) as _}
										<Star class="size-4 fill-current" />
									{/each}
								</span>
							</div>
							{#if order.review.comment}
								<p class="mt-2 text-sm text-foreground">"{order.review.comment}"</p>
							{/if}
							{#if order.review.menu_ratings && order.review.menu_ratings.length > 0}
								<div class="mt-2 flex flex-wrap gap-1.5">
									{#each order.review.menu_ratings as mr}
										<span class="inline-flex items-center gap-1 rounded-lg bg-background px-2.5 py-1 text-xs font-semibold ring-1 ring-border">
											{mr.name}: {mr.rating}★
										</span>
									{/each}
								</div>
							{/if}
							<p class="mt-2 text-xs text-muted-foreground">
								{order.review.status === 'published'
									? 'Testimoni kamu sudah tayang di halaman utama.'
									: order.review.status === 'hidden'
										? 'Ulasan disimpan untuk evaluasi internal kedai.'
										: 'Terima kasih! Testimonimu menunggu ditinjau kasir sebelum tayang.'}
							</p>
							{#if order.review.reply}
								<div class="mt-3 rounded-xl bg-amber-50/80 px-3 py-2.5 text-sm">
									<p class="font-bold text-amber-900">Balasan kedai</p>
									<p class="text-foreground">{order.review.reply}</p>
								</div>
							{/if}
						{:else}
							<h2 class="font-display text-lg font-bold">Beri Ulasan Pesanan</h2>
							<form onsubmit={(e) => submitReview(order, e)} class="mt-3 flex flex-col gap-3">
								<div>
									<p class="mb-1.5 text-xs font-bold text-muted-foreground">Rating Kedai Keseluruhan</p>
									<div class="flex gap-2">
										{#each [1, 2, 3, 4, 5] as star}
											<button
												type="button"
												onclick={() => (rating = star)}
												class="grid size-10 place-items-center rounded-xl border transition-colors {rating >= star
													? 'border-amber-400 bg-amber-50 text-amber-500'
													: 'border-border bg-background text-muted-foreground'}"
												aria-label="{star} bintang"
											>
												<Star class="size-5 {rating >= star ? 'fill-current' : ''}" />
											</button>
										{/each}
									</div>
								</div>

								{#if orderMenus.length > 0}
									<div class="rounded-xl bg-background p-3">
										<p class="mb-2 text-xs font-bold text-muted-foreground">Rating per Menu</p>
										<div class="space-y-2">
											{#each orderMenus as om}
												{@const mVal = menuRatings[om.menuId] ?? rating}
												<div class="flex items-center justify-between gap-2">
													<span class="truncate text-xs font-bold">{om.name}</span>
													<div class="flex gap-1">
														{#each [1, 2, 3, 4, 5] as s}
															<button
																type="button"
																onclick={() => (menuRatings = { ...menuRatings, [om.menuId]: s })}
																class="p-0.5 {mVal >= s ? 'text-amber-500' : 'text-muted-foreground/40'}"
																aria-label="{om.name} {s} bintang"
															>
																<Star class="size-4 {mVal >= s ? 'fill-current' : ''}" />
															</button>
														{/each}
													</div>
												</div>
											{/each}
										</div>
									</div>
								{/if}

								<textarea
									rows="2"
									bind:value={comment}
									placeholder="Bagaimana rasa makanannya?"
									class="w-full rounded-xl border-2 border-border bg-background px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none"
								></textarea>
								{#if reviewError}
									<p class="text-xs font-bold text-primary-strong">{reviewError}</p>
								{/if}
								<button
									type="submit"
									disabled={reviewSaving}
									class="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-strong"
								>
									{reviewSaving ? 'Mengirim...' : 'Kirim Ulasan'}
								</button>
							</form>
						{/if}
					</section>
				{/if}

				<!-- Existing Disputes -->
				{#if order.disputes && order.disputes.length > 0}
					{#each order.disputes as d}
						{@const st = DISPUTE_STATUS_META[d.status]}
						{@const autoAt = d.sent_at ? d.sent_at + REFUND_AUTO_CONFIRM_MS : 0}
						<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
							<div class="flex items-start justify-between gap-3">
								<div class="flex items-center gap-2">
									{#if d.type === 'refund'}
										<ReceiptText class="size-5 text-primary" />
									{:else}
										<Flag class="size-5 text-primary" />
									{/if}
									<h2 class="font-display text-lg font-bold">
										{d.type === 'refund' ? 'Pengajuan Refund' : 'Komplain'}
									</h2>
								</div>
								<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold {st.tone}">
									{st.label}
								</span>
							</div>

							<p class="mt-2 text-sm font-bold">{d.reason_label}</p>
							<p class="mt-1 text-sm text-muted-foreground">{d.description}</p>

							{#if d.photo_urls && d.photo_urls.length > 0}
								<div class="mt-3 grid grid-cols-3 gap-2">
									{#each d.photo_urls as purl, idx}
										<a href={purl} target="_blank" rel="noreferrer" class="overflow-hidden rounded-xl border border-border">
											<img src={purl} alt="Bukti {idx + 1}" class="aspect-square w-full object-cover" />
										</a>
									{/each}
								</div>
							{/if}

							{#if d.type === 'refund'}
								<p class="mt-2 font-display text-base font-bold tabular-nums">
									Nominal refund: {rupiah(d.refund_amount_cents || d.amount_cents)}
								</p>
							{/if}
							<p class="mt-1 text-xs text-muted-foreground">Dikirim {dateTimeOf(d.created_at)}</p>

							{#if d.status === 'approved'}
								<div class="mt-3 rounded-xl bg-background p-3 text-sm">
									<p class="font-bold">Refund disetujui: {rupiah(d.refund_amount_cents || d.amount_cents)}</p>
									{#if d.resolution_note}
										<p class="mt-0.5 text-muted-foreground">{d.resolution_note}</p>
									{/if}
									{#if d.sent_at}
										<p class="mt-2 flex items-start gap-2 font-semibold text-done">
											<CheckCircle2 class="mt-0.5 size-4 shrink-0" />
											<span>
												Kasir sudah mengirim dana pada {timeOf(d.sent_at)}. Cek rekening atau e-wallet-mu.
											</span>
										</p>
										<button
											type="button"
											disabled={confirmingId === d.id}
											onclick={() => confirmReceived(order.id, d)}
											class="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-strong"
										>
											{confirmingId === d.id ? 'Mengonfirmasi...' : 'Dana Sudah Diterima'}
										</button>
										<p class="mt-1.5 text-center text-xs text-muted-foreground tabular-nums">
											Otomatis dikonfirmasi dalam {countdownLabel(autoAt, nowMs)}
										</p>
									{:else}
										<p class="mt-2 text-xs text-muted-foreground">
											Kasir sedang memproses pengiriman dana ke rekening/e-wallet kamu.
										</p>
									{/if}
								</div>
							{:else if (d.status === 'resolved' || d.status === 'rejected') && d.resolution_note}
								<div class="mt-3 rounded-xl bg-background p-3 text-sm">
									<p class="text-xs font-bold text-muted-foreground">Tanggapan Kedai</p>
									<p class="mt-0.5">{d.resolution_note}</p>
								</div>
							{/if}
						</section>
					{/each}
				{/if}

				<!-- Dispute Trigger / Form -->
				{#await data.config then cfg}
					{@const refundEligible = canRequestRefund(order, cfg.prep_minutes)}
					{@const hasActiveRefund = order.disputes?.some(
						(d) => d.type === 'refund' && ['open', 'reviewing', 'approved', 'resolved'].includes(d.status)
					)}
					{@const hasActiveComplain = order.disputes?.some(
						(d) => d.type === 'complain' && ['open', 'reviewing'].includes(d.status)
					)}
					{#if order.payment_status === 'paid' && (!hasActiveRefund || !hasActiveComplain)}
						<section class="rounded-3xl border border-border bg-card p-5 shadow-sm">
							{#if !showDisputeForm}
								<div class="flex flex-col gap-3">
									<div>
										<p class="text-sm font-bold">Ada kendala pada pesanan ini?</p>
										<p class="text-xs text-muted-foreground">
											Komplain atau ajukan refund seluruh pesanan langsung ke owner.
										</p>
									</div>
									<div class="grid grid-cols-2 gap-2">
										<button
											type="button"
											disabled={hasActiveComplain}
											onclick={() => openDispute('complain')}
											class="min-h-11 rounded-xl border border-border bg-background px-3 text-xs font-bold hover:border-primary disabled:opacity-50"
										>
											Ajukan Komplain
										</button>
										<button
											type="button"
											disabled={!refundEligible || hasActiveRefund}
											onclick={() => openDispute('refund')}
											class="min-h-11 rounded-xl border border-border bg-background px-3 text-xs font-bold hover:border-primary disabled:opacity-50"
										>
											Minta Refund
										</button>
									</div>
									{#if !refundEligible && !hasActiveRefund}
										<p class="text-xs text-muted-foreground">
											Tombol refund aktif setelah pesanan selesai atau melewati estimasi waktu masak.
										</p>
									{/if}
								</div>
							{:else}
								{@const reasons = disputeType === 'refund' ? REFUND_REASONS : COMPLAIN_REASONS}
								<h2 class="font-display text-lg font-bold">
									{disputeType === 'refund' ? 'Ajukan Refund Pesanan' : 'Ajukan Komplain'}
								</h2>
								<form onsubmit={(e) => submitDispute(order, e)} class="mt-3 flex flex-col gap-3">
									<div class="grid grid-cols-2 gap-2">
										<button
											type="button"
											onclick={() => {
												disputeType = 'complain';
												disputeReason = 'service';
											}}
											class="rounded-xl border-2 py-2 text-sm font-bold {disputeType === 'complain'
												? 'border-primary bg-primary/5 text-primary'
												: 'border-border'}"
										>
											Komplain
										</button>
										<button
											type="button"
											disabled={!refundEligible}
											onclick={() => {
												disputeType = 'refund';
												disputeReason = 'late';
											}}
											class="rounded-xl border-2 py-2 text-sm font-bold disabled:opacity-45 {disputeType === 'refund'
												? 'border-primary bg-primary/5 text-primary'
												: 'border-border'}"
										>
											Minta Refund
										</button>
									</div>

									<fieldset class="space-y-1.5">
										<legend class="text-xs font-bold">Jenis masalah</legend>
										{#each reasons as r}
											<label class="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold">
												<input
													type="radio"
													name="dispute_reason"
													value={r.id}
													bind:group={disputeReason}
													class="accent-primary"
												/>
												<span>{r.label}</span>
											</label>
										{/each}
									</fieldset>

									{#if disputeType === 'refund'}
										<div class="rounded-xl bg-background p-3">
											<div class="flex items-center justify-between">
												<span class="text-xs font-bold text-muted-foreground">Jumlah refund</span>
												<span class="font-display text-lg font-bold tabular-nums">
													{rupiah(order.total_cents)}
												</span>
											</div>
											<p class="mt-0.5 text-xs text-muted-foreground">
												Refund berlaku untuk seluruh pesanan, tidak bisa sebagian.
											</p>
										</div>
									{/if}

									<textarea
										rows="3"
										bind:value={disputeDesc}
										placeholder="Jelaskan kendala secara detail (min. 10 karakter)..."
										class="w-full rounded-xl border-2 border-border bg-background px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none"
									></textarea>

									<div>
										<div class="mb-2 flex items-center justify-between text-xs font-bold">
											<span>Foto bukti (wajib 1–3 foto, maks 5 MB/foto)</span>
											<span>{disputeFiles.length}/3</span>
										</div>
										{#if disputeFiles.length > 0}
											<div class="mb-2 grid grid-cols-3 gap-2">
												{#each disputeFiles as df, idx}
													<div class="relative overflow-hidden rounded-xl border border-border">
														<img src={df.preview} alt="Bukti" class="aspect-square w-full object-cover" />
														<button
															type="button"
															onclick={() => removeDisputeFile(idx)}
															class="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-foreground/80 text-white"
															aria-label="Hapus foto"
														>
															<X class="size-3.5" />
														</button>
													</div>
												{/each}
											</div>
										{/if}
										{#if disputeFiles.length < 3}
											<label class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-3.5 py-3 text-xs font-bold hover:border-primary/50">
												<ImagePlus class="size-4 text-primary" />
												<span>Tambah Foto Bukti</span>
												<input
													type="file"
													accept="image/jpeg,image/png"
													multiple
													onchange={handleDisputeFileChange}
													class="sr-only"
												/>
											</label>
										{/if}
									</div>

									{#if disputeError}
										<p class="text-xs font-bold text-primary-strong">{disputeError}</p>
									{/if}

									<div class="flex gap-2">
										<button
											type="button"
											onclick={() => (showDisputeForm = false)}
											class="min-h-11 flex-1 rounded-xl border border-border text-sm font-bold"
										>
											Batal
										</button>
										<button
											type="submit"
											disabled={disputeSaving}
											class="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-on-primary"
										>
											{#if disputeSaving}
												<Loader2 class="size-4 animate-spin" />
											{/if}
											<span>Kirim</span>
										</button>
									</div>
								</form>
							{/if}
						</section>
					{/if}

					{#if cfg.wa_number}
						<a
							href={waHref(cfg.wa_number, `Halo ${cfg.store_name}, saya ingin menanyakan pesanan ${order.ref} (Antrean #${queueLabel(order.queue_number)}).`)}
							target="_blank"
							rel="noreferrer"
							class="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-done px-4 font-display text-base font-semibold text-white hover:bg-[#166534]"
						>
							<MessageCircle class="size-5" />
							<span>Hubungi Kasir via WhatsApp</span>
						</a>
					{/if}
				{/await}

				<div class="grid grid-cols-2 gap-3">
					<a
						href="/history"
						class="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-border bg-card font-display text-base font-semibold hover:border-primary/40"
					>
						<History class="size-5" />
						Riwayat
					</a>
					<button
						type="button"
						onclick={() => handleReorder(order, data.menu)}
						class="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-border bg-card font-display text-base font-semibold hover:border-primary/40"
					>
						<RotateCcw class="size-5" />
						Pesan Lagi
					</button>
				</div>
			</div>
		{/if}
	</main>
</div>
