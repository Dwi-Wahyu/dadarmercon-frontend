<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ArrowLeft,
		Bell,
		BellRing,
		Check,
		CheckCircle2,
		Clock3,
		Copy,
		Download,
		Flag,
		Flame,
		History,
		ImagePlus,
		Info,
		Loader2,
		MessageCircle,
		MessageSquareHeart,
		PlusSquare,
		ReceiptText,
		RotateCcw,
		Send,
		Share,
		Star,
		Upload,
		Wallet,
		Wifi,
		X
	} from 'lucide-svelte';
	import ProgressSteps from '$lib/components/ProgressSteps.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import WhatsAppLink from '$lib/components/WhatsAppLink.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { countdownLabel, dateTimeOf, orderCommissionDetail, queueLabel, rupiah, tableLabel, timeOf, waHref } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import {
		getNotificationPermission,
		isIOSDevice,
		isIOSSafari,
		isPushSupported,
		isStandalonePWA,
		subscribeWebPushDetailed,
		syncExistingOrderPush,
		unsubscribeWebPush
	} from '$lib/push';
	import { downloadReceiptPng } from '$lib/receipt';
	import { reorderFromOrder } from '$lib/stores';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type {
		DisputeStatus,
		DisputeType,
		Fulfillment,
		MenuRatingItem,
		MenuResponse,
		Order,
		OrderDispute,
		PaymentStatus
	} from '$lib/types';

	let { data } = $props();

	const orderRes = createAsyncResource(
		() => data.order,
		() => page.params.id ?? ''
	);
	const cfgRes = createAsyncResource(() => data.config);

	const REFUND_AUTO_CONFIRM_MS = 15 * 60 * 1000;
	const RATING_WORDS = ['', 'Kurang', 'Cukup', 'Baik', 'Enak', 'Luar biasa'];

	const FULFILLMENT_LABEL: Record<Fulfillment, string> = {
		delivery: 'Antar ke Meja',
		pickup: 'Pick Up',
		takeaway: 'Bungkus'
	};

	const PAYMENT_META: Record<PaymentStatus, { label: string; tone: string }> = {
		unpaid: { label: 'Belum bayar', tone: 'bg-muted text-muted-foreground' },
		claimed: { label: 'Menunggu verifikasi', tone: 'bg-waiting-soft text-waiting' },
		paid: { label: 'Lunas', tone: 'bg-done-soft text-done' },
		rejected: { label: 'Bukti ditolak', tone: 'bg-primary/10 text-primary-strong' }
	};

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

	const NOTIF_OPT_OUT_KEY = 'dm:customer-notif-optout';

	let nowMs = $state(Date.now());
	let pushSupported = $state(false);
	let isIOS = $state(false);
	let isIOSSafariBrowser = $state(false);
	let isStandalone = $state(false);
	let pushPermission = $state<NotificationPermission | 'unsupported'>('unsupported');
	let pushEnabled = $state(false);
	let pushLoading = $state(false);
	let pushFeedback = $state('');
	let notifDialogOpen = $state(false);
	let busyDialogOpen = $state(false);
	let busyDialogDismissedFor = $state<string | null>(null);
	let lastBusyMode = $state<boolean | null>(null);
	let refCopied = $state(false);

	function dismissBusyDialog() {
		busyDialogOpen = false;
		if (orderRes.data?.id) {
			busyDialogDismissedFor = orderRes.data.id;
		}
	}

	$effect(() => {
		const cfg = cfgRes.data;
		const ord = orderRes.data;
		if (!cfg || !ord) return;
		const isActiveIncoming = ord.status === 'waiting' || ord.status === 'cooking';
		if (cfg.busy_mode && lastBusyMode === false) {
			busyDialogDismissedFor = null;
		}
		lastBusyMode = cfg.busy_mode;
		if (cfg.busy_mode && isActiveIncoming && busyDialogDismissedFor !== ord.id) {
			busyDialogOpen = true;
		} else if (!cfg.busy_mode || !isActiveIncoming) {
			busyDialogOpen = false;
		}
	});

	const needsIOSInstall = $derived(isIOS && !isStandalone && !pushSupported);

	// Review state
	let rating = $state(0);
	let menuRatings = $state<Record<string, number>>({});
	let comment = $state('');
	let reviewSaving = $state(false);
	let reviewError = $state('');

	// Dispute state
	let disputeMode = $state<'idle' | 'choose' | DisputeType>('idle');
	let disputeReason = $state('');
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
			isIOS = isIOSDevice();
			isIOSSafariBrowser = isIOSSafari();
			isStandalone = isStandalonePWA();
			pushSupported = isPushSupported();
			pushPermission = getNotificationPermission();

			let optedOut = false;
			try {
				optedOut = localStorage.getItem(NOTIF_OPT_OUT_KEY) === '1';
			} catch {
				optedOut = false;
			}

			if (pushSupported && pushPermission === 'granted' && !optedOut && orderId) {
				pushEnabled = await syncExistingOrderPush(orderId);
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
		pushFeedback = '';
		try {
			localStorage.removeItem(NOTIF_OPT_OUT_KEY);
		} catch {
			// ignore
		}
		try {
			const res = await subscribeWebPushDetailed({ orderId });
			pushPermission = getNotificationPermission();
			if (res.ok) {
				pushEnabled = true;
				notifDialogOpen = false;
			} else if (res.reason === 'denied') {
				pushFeedback = isIOS
					? 'Izin notifikasi belum diberikan. Buka Pengaturan > Notifikasi > Dadar Mercon di perangkatmu, lalu aktifkan Izinkan Notifikasi.'
					: 'Izin notifikasi browser diblokir. Buka pengaturan situs (ikon gembok di kolom alamat), ubah Notifikasi menjadi Izinkan, lalu muat ulang.';
			} else if (res.reason === 'vapid_disabled') {
				pushFeedback = 'Layanan notifikasi push server belum aktif saat ini.';
				notifDialogOpen = false;
			} else {
				pushFeedback = 'Gagal mengaktifkan notifikasi push. Pastikan koneksi stabil dan coba lagi.';
			}
		} finally {
			pushLoading = false;
		}
	}

	async function disablePush() {
		pushLoading = true;
		pushFeedback = '';
		try {
			try {
				localStorage.setItem(NOTIF_OPT_OUT_KEY, '1');
			} catch {
				// ignore
			}
			await unsubscribeWebPush();
			pushEnabled = false;
		} finally {
			pushLoading = false;
		}
	}

	async function copyOrderRef(refCode: string, notifyToast = false) {
		try {
			await navigator.clipboard?.writeText(refCode);
			refCopied = true;
			if (notifyToast) toast.success('Kode order disalin.');
			setTimeout(() => (refCopied = false), 1800);
		} catch {
			// ignore clipboard errors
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
		if (rating <= 0) return;
		reviewError = '';
		reviewSaving = true;
		try {
			const items = uniqueOrderMenus(order);
			const menu_ratings: MenuRatingItem[] = items
				.filter((m) => (menuRatings[m.menuId] ?? 0) > 0)
				.map((m) => ({
					menu_id: m.menuId,
					name: m.name,
					rating: menuRatings[m.menuId]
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

	function resetDisputeForm() {
		disputeMode = 'idle';
		disputeReason = '';
		disputeDesc = '';
		disputeError = '';
		for (const f of disputeFiles) URL.revokeObjectURL(f.preview);
		disputeFiles = [];
	}

	function openDisputeForm(type: DisputeType, defaultReason?: string) {
		disputeMode = type;
		disputeReason = defaultReason ?? (type === 'refund' ? 'damaged' : 'service');
		disputeDesc = '';
		disputeError = '';
		for (const f of disputeFiles) URL.revokeObjectURL(f.preview);
		disputeFiles = [];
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
		if (disputeMode !== 'complain' && disputeMode !== 'refund') return;
		disputeError = '';
		if (!disputeReason) {
			disputeError = 'Pilih jenis masalah terlebih dahulu.';
			return;
		}
		if (disputeDesc.trim().length < 10) {
			disputeError = 'Jelaskan kendala minimal 10 karakter.';
			return;
		}
		if (disputeFiles.length === 0) {
			disputeError = 'Lampirkan minimal 1 foto bukti.';
			return;
		}

		const currentType = disputeMode;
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

			const reasons = currentType === 'refund' ? REFUND_REASONS : COMPLAIN_REASONS;
			const reasonLabel = reasons.find((r) => r.id === disputeReason)?.label ?? disputeReason;

			await apiFetch(`/api/orders/${order.id}/disputes`, {
				method: 'POST',
				body: JSON.stringify({
					type: currentType,
					reason: disputeReason,
					reason_label: reasonLabel,
					description: disputeDesc.trim(),
					proof_object_keys: uploadedKeys
				})
			});
			resetDisputeForm();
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
		if (fulfillment === 'delivery' && tableId) return `Segera diantar ke ${tableLabel(tableId)}.`;
		return 'Silakan ambil di konter kasir.';
	}

	function isOrderLate(order: Order, prepMinutes: number): boolean {
		const deadline = order.eta_at ?? order.created_at + prepMinutes * 60_000;
		return (
			(order.status === 'cooking' && nowMs > deadline) ||
			(order.status === 'done' && order.updated_at > deadline)
		);
	}

	function heroContent(order: Order, prepMinutes: number) {
		const rejected = order.payment_status === 'rejected';
		const readyDesc =
			order.fulfillment === 'delivery' && order.table_id
				? `Pesanan siap! Pelayan sedang mengantar ke ${tableLabel(order.table_id)}.`
				: `Pesanan siap! Silakan ambil di kasir dengan menunjukkan kode #${order.ref}.`;
		const headline =
			order.status === 'cancelled'
				? 'Pesanan dibatalkan'
				: order.status === 'waiting'
					? rejected
						? 'Bukti bayar perlu dicek ulang'
						: order.payment_status === 'unpaid'
							? 'Menunggu pembayaran'
							: 'Bukti bayar sedang dicek'
					: order.status === 'cooking'
						? 'Dadarmu sedang digoreng'
						: order.fulfillment === 'delivery'
							? 'Siap diantar ke mejamu'
							: 'Siap diambil di kasir';
		const statusDesc =
			order.status === 'cancelled'
				? order.cancel_reason
					? `Alasan: ${order.cancel_reason}`
					: 'Pesanan ini telah dibatalkan oleh kasir.'
				: order.status === 'waiting' && order.payment_status === 'claimed'
					? 'Pesanan masuk! Kasir sedang memverifikasi pembayaranmu.'
					: order.status === 'cooking'
						? `Dapur sedang memasak pesananmu. Estimasi siap ${Math.max(5, prepMinutes - 5)}–${Math.max(10, prepMinutes)} menit.`
						: order.status === 'done'
							? readyDesc
							: 'Pesanan masuk, kasir sedang memverifikasi pembayaran.';

		let etaText = '';
		if (order.status === 'cooking') {
			const deadline = order.eta_at ?? order.created_at + prepMinutes * 60_000;
			etaText =
				nowMs <= deadline
					? `Estimasi selesai pukul ${timeOf(deadline)}`
					: 'Pesananmu hampir selesai, mohon tunggu sebentar';
		} else if (order.status === 'waiting' && order.payment_status === 'claimed') {
			etaText = `Estimasi selesai sekitar pukul ${timeOf(nowMs + prepMinutes * 60_000)} setelah pembayaran dikonfirmasi`;
		}

		return { headline, statusDesc, etaText };
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			if (notifDialogOpen) notifDialogOpen = false;
			if (busyDialogOpen) dismissBusyDialog();
		}
	}}
/>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur">
		<a
			href="/history"
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">Status Pesanan</h1>
		<a href="/history" class="rounded-xl px-3 py-1.5 text-sm font-bold text-primary hover:bg-primary/10">
			Riwayat
		</a>
	</header>

	<main class="flex-1 px-4 pt-4 pb-10">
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
			{@const comm = orderCommissionDetail(order.lines, {
				status: order.status,
				feePerQty: cfgRes.data?.platform_fee_per_qty_cents,
				freeThreshold: cfgRes.data?.platform_free_threshold_qty,
				isTrial: cfgRes.data?.platform_is_trial
			})}
			<div class="flex flex-col gap-4">
				<!-- Colored Hero Card -->
				{#await data.config}
					{@const hero = heroContent(order, 15)}
					<section
						class="relative overflow-hidden rounded-3xl p-5 text-white transition-colors duration-500 {order.status ===
						'done'
							? 'bg-done'
							: order.status === 'cooking'
								? 'bg-cooking'
								: 'bg-primary'}"
					>
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="text-sm font-semibold text-white/80">Kode order</p>
								<p class="font-display text-5xl leading-none font-bold tabular-nums">#{order.ref}</p>
								<p class="mt-2 text-sm font-semibold text-white/85">
									{order.customer_name} · {rupiah(order.total_cents)} · Antrean {queueLabel(order.queue_number)}
								</p>
							</div>
							<span class="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
								<Wifi class="size-3.5" aria-hidden="true" />
								Langsung
							</span>
						</div>
						<p class="mt-4 font-display text-2xl font-semibold" aria-live="polite">{hero.headline}</p>
						<p class="text-sm text-white/85">{hero.statusDesc}</p>
						{#if hero.etaText}
							<p class="mt-3 flex items-start gap-2 rounded-xl bg-white/15 px-3 py-3 text-sm font-bold tabular-nums" aria-live="polite">
								<Clock3 class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
								<span>{hero.etaText}</span>
							</p>
						{/if}
					</section>
				{:then cfg}
					{@const hero = heroContent(order, cfg.prep_minutes)}
					<section
						class="relative overflow-hidden rounded-3xl p-5 text-white transition-colors duration-500 {order.status ===
						'done'
							? 'bg-done'
							: order.status === 'cooking'
								? 'bg-cooking'
								: 'bg-primary'}"
					>
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="text-sm font-semibold text-white/80">Kode order</p>
								<p class="font-display text-5xl leading-none font-bold tabular-nums">#{order.ref}</p>
								<p class="mt-2 text-sm font-semibold text-white/85">
									{order.customer_name} · {rupiah(order.total_cents)} · Antrean {queueLabel(order.queue_number)}
								</p>
							</div>
							<span class="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
								<Wifi class="size-3.5" aria-hidden="true" />
								Langsung
							</span>
						</div>
						<p class="mt-4 font-display text-2xl font-semibold" aria-live="polite">{hero.headline}</p>
						<p class="text-sm text-white/85">{hero.statusDesc}</p>
						{#if hero.etaText}
							<p class="mt-3 flex items-start gap-2 rounded-xl bg-white/15 px-3 py-3 text-sm font-bold tabular-nums" aria-live="polite">
								<Clock3 class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
								<span>{hero.etaText}</span>
							</p>
						{/if}
					</section>
				{/await}

				<!-- Notice Mode Sibuk -->
				{#if cfgRes.data?.busy_mode && (order.status === 'waiting' || order.status === 'cooking')}
					<section
						role="status"
						aria-label="Informasi kedai sedang sibuk"
						class="flex items-start gap-3 rounded-2xl border border-waiting/40 bg-waiting-soft px-4 py-3 text-sm text-waiting"
					>
						<Flame class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
						<div class="min-w-0">
							<p class="font-bold">Kedai sedang sibuk</p>
							<p class="mt-0.5 text-xs font-semibold text-waiting/90">
								Antrean sedang padat, sehingga proses konfirmasi atau penyiapan makanan mungkin sedikit lebih lama.
							</p>
						</div>
					</section>
				{/if}

				<!-- Opt-in Web Push -->
				{#if (pushSupported || isIOS) && order.status !== 'done' && order.status !== 'cancelled'}
					<div class="flex flex-col gap-2">
						<section
							aria-label="Notifikasi pesanan"
							class="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-[0_6px_18px_-10px_rgba(69,10,10,0.25)]"
						>
							<span
								class="grid size-10 shrink-0 place-items-center rounded-full {pushEnabled
									? 'bg-done-soft text-done'
									: 'bg-muted text-muted-foreground'}"
							>
								{#if pushEnabled}
									<BellRing class="size-5" aria-hidden="true" />
								{:else}
									<Bell class="size-5" aria-hidden="true" />
								{/if}
							</span>
							<div class="min-w-0 flex-1">
								<p class="text-[15px] leading-tight font-bold text-foreground">
									{pushEnabled ? 'Notifikasi Aktif' : 'Aktifkan Notifikasi'}
								</p>
								<p class="mt-0.5 text-sm text-muted-foreground">
									Dapatkan info langsung saat pesanan dimasak &amp; selesai.
								</p>
							</div>
							{#if pushEnabled}
								<button
									type="button"
									disabled={pushLoading}
									onclick={disablePush}
									class="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"
								>
									Matikan
								</button>
							{:else}
								<button
									type="button"
									disabled={pushLoading}
									onclick={() => {
										pushFeedback = '';
										notifDialogOpen = true;
									}}
									class="inline-flex h-11 shrink-0 items-center rounded-lg bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-60"
								>
									{pushLoading ? 'Memproses...' : 'Aktifkan'}
								</button>
							{/if}
						</section>
						{#if pushFeedback}
							<p
								class="rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs text-muted-foreground"
								role="status"
							>
								{pushFeedback}
							</p>
						{/if}
					</div>
				{/if}

				{#if notifDialogOpen}
					<div
						class="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 backdrop-blur-[2px] sm:items-center"
						role="presentation"
						onclick={() => (notifDialogOpen = false)}
					>
						<div
							role="dialog"
							aria-modal="true"
							aria-labelledby="notif-ask-title"
							tabindex="-1"
							onclick={(e) => e.stopPropagation()}
							onkeydown={(e) => {
								if (e.key === 'Escape') notifDialogOpen = false;
							}}
							class="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
						>
							<span
								class="grid size-11 place-items-center rounded-full {needsIOSInstall ||
								pushPermission === 'denied'
									? 'bg-primary/10 text-primary'
									: 'bg-done-soft text-done'}"
							>
								<BellRing class="size-5" aria-hidden="true" />
							</span>

							{#if needsIOSInstall}
								<h2 id="notif-ask-title" class="mt-3 text-lg font-bold">
									Pasang Aplikasi untuk Notifikasi
								</h2>
								<p class="mt-1 text-sm text-muted-foreground">
									Di iPhone/iPad, notifikasi pesanan dimasak &amp; selesai aktif setelah aplikasi
									dipasang ke Layar Utama (PWA):
								</p>
								<ol class="mt-3 list-decimal space-y-2 pl-5 text-sm text-foreground">
									<li>
										{#if !isIOSSafariBrowser}
											Buka halaman ini di <strong>Safari</strong>, lalu ketuk
										{:else}
											Ketuk
										{/if}
										ikon <strong>Bagikan</strong>
										<Share class="mx-0.5 inline size-4 align-text-bottom text-primary" aria-hidden="true" />
										di bilah Safari.
									</li>
									<li>
										Pilih <strong>Tambahkan ke Layar Utama</strong>
										<PlusSquare class="mx-0.5 inline size-4 align-text-bottom text-primary" aria-hidden="true" />
										lalu ketuk <strong>Tambah</strong>.
									</li>
									<li>
										Buka <strong>Dadar Mercon</strong> dari Layar Utama, buka menu <strong>Riwayat</strong>
										lalu lacak kode <strong>#{order.ref}</strong>, kemudian ketuk <strong>Aktifkan</strong> dan
										pilih <strong>Izinkan</strong>.
									</li>
								</ol>
								<div class="mt-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2">
									<div class="text-xs">
										<p class="text-muted-foreground">Kode order kamu</p>
										<p class="font-mono text-sm font-bold text-foreground">#{order.ref}</p>
									</div>
									<button
										type="button"
										onclick={() => copyOrderRef(order.ref)}
										class="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-bold text-foreground hover:bg-muted"
									>
										{#if refCopied}
											<Check class="size-3.5 text-done" aria-hidden="true" />
											<span>Tersalin</span>
										{:else}
											<Copy class="size-3.5" aria-hidden="true" />
											<span>Salin Kode</span>
										{/if}
									</button>
								</div>
								<div class="mt-5">
									<button
										type="button"
										onclick={() => (notifDialogOpen = false)}
										class="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
									>
										Mengerti
									</button>
								</div>
							{:else if pushPermission === 'denied'}
								<h2 id="notif-ask-title" class="mt-3 text-lg font-bold">
									Izin Notifikasi Diblokir
								</h2>
								<p class="mt-1 text-sm text-muted-foreground">
									{#if isIOS}
										Buka <strong>Pengaturan &gt; Notifikasi &gt; Dadar Mercon</strong> di iPhone/iPad kamu,
										aktifkan <strong>Izinkan Notifikasi</strong>, lalu muat ulang halaman ini.
									{:else}
										Buka pengaturan situs di browser (ikon gembok di kolom alamat), ubah izin
										<strong>Notifikasi</strong> menjadi <strong>Izinkan</strong>, lalu muat ulang halaman.
									{/if}
								</p>
								<div class="mt-5">
									<button
										type="button"
										onclick={() => (notifDialogOpen = false)}
										class="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong"
									>
										Mengerti
									</button>
								</div>
							{:else}
								<h2 id="notif-ask-title" class="mt-3 text-lg font-bold">
									Izinkan Notifikasi?
								</h2>
								<p class="mt-1 text-sm text-muted-foreground">
									{#if isIOS}
										Kami hanya mengirim info penting: saat pembayaran dicek, pesanan mulai dimasak, dan saat
										siap diambil. Setelah menekan <strong>Lanjutkan</strong>, pilih <strong>Izinkan</strong>
										pada popup iOS agar notifikasi tetap masuk meski aplikasi ditutup.
									{:else}
										Kami hanya mengirim dua info: saat pesananmu mulai dimasak dan saat siap diambil. Setelah
										menekan <strong>Lanjutkan</strong>, browser akan meminta izin. Pilih <strong>Izinkan</strong>.
									{/if}
								</p>
								{#if pushFeedback}
									<p class="mt-2 rounded-lg bg-primary/10 px-3 py-2 text-xs font-semibold text-primary-strong">
										{pushFeedback}
									</p>
								{/if}
								<div class="mt-5 grid grid-cols-2 gap-3">
									<button
										type="button"
										onclick={() => (notifDialogOpen = false)}
										class="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground transition-colors hover:bg-muted"
									>
										Nanti
									</button>
									<button
										type="button"
										disabled={pushLoading}
										onclick={() => enablePush(order.id)}
										class="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-60"
									>
										{pushLoading ? 'Memproses...' : 'Lanjutkan'}
									</button>
								</div>
							{/if}
						</div>
					</div>
				{/if}

				{#if busyDialogOpen && cfgRes.data?.busy_mode && (order.status === 'waiting' || order.status === 'cooking')}
					<div
						class="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 backdrop-blur-[2px] sm:items-center"
						role="presentation"
						onclick={dismissBusyDialog}
					>
						<div
							role="dialog"
							aria-modal="true"
							aria-labelledby="busy-store-dialog-title"
							tabindex="-1"
							onclick={(e) => e.stopPropagation()}
							onkeydown={(e) => {
								if (e.key === 'Escape') dismissBusyDialog();
							}}
							class="w-full max-w-sm rounded-3xl border border-waiting/35 bg-card p-5 shadow-xl"
						>
							<div class="flex items-start justify-between gap-3">
								<span class="grid size-12 place-items-center rounded-2xl bg-waiting-soft text-waiting">
									<Flame class="size-6" aria-hidden="true" />
								</span>
								<button
									type="button"
									onclick={dismissBusyDialog}
									class="grid size-10 place-items-center rounded-xl border border-border bg-background text-muted-foreground hover:text-foreground"
									aria-label="Tutup dialog kedai sibuk"
								>
									<X class="size-4" aria-hidden="true" />
								</button>
							</div>
							<h2 id="busy-store-dialog-title" class="mt-3 font-display text-xl font-bold text-foreground">
								Kedai Sedang Sibuk
							</h2>
							<p class="mt-1.5 text-sm leading-relaxed text-muted-foreground">
								Pesanan <strong class="text-foreground">#{order.ref}</strong> sudah kami terima.
								Saat ini antrean di kedai sedang cukup padat sehingga verifikasi pembayaran maupun penyiapan makanan bisa memakan waktu sedikit lebih lama dari biasanya.
							</p>
							<p class="mt-2.5 rounded-xl bg-waiting-soft/75 px-3 py-2 text-xs font-semibold text-waiting">
								Status pesananmu di halaman ini akan terus diperbarui secara langsung.
							</p>
							<button
								type="button"
								onclick={dismissBusyDialog}
								class="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-waiting px-4 font-display text-base font-semibold text-white transition-colors hover:bg-[#854d0e]"
							>
								Mengerti, Tetap Pantau
							</button>
						</div>
					</div>
				{/if}

				<!-- Cancel / Class Notice Banner -->
				{#await data.config then cfg}
					{#if order.status === 'waiting' && order.payment_status !== 'unpaid' && cfg.wa_number}
						<a
							href={waHref(
								cfg.wa_number,
								`Halo ${cfg.store_name}, saya ${order.customer_name} (Kode Order #${order.ref}, total ${rupiah(order.total_cents)}). Apakah pesanan belum dimasak? Saya ingin mengajukan pembatalan.`
							)}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
						>
							Batalkan Pesanan
						</a>
					{/if}
				{/await}

				{#if order.status === 'cooking' || order.status === 'done'}
					<section class="rounded-3xl bg-accent-soft p-4 text-sm" aria-label="Info jika harus pergi">
						<div class="flex gap-3">
							<Info class="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
							<p>
								<span class="font-bold">Harus masuk kelas?</span> Pesanan bisa diambilkan teman
								pakai struk ini, atau chat kasir untuk dibungkus.
							</p>
						</div>
					</section>
				{/if}

				<!-- Payment Rejected / Unpaid Alert -->
				{#if order.payment_status === 'rejected' && order.status !== 'cancelled'}
					<section class="rounded-3xl border-2 border-primary/30 bg-card p-5" role="alert">
						<div class="flex gap-3">
							<AlertTriangle class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
							<div>
								<p class="font-display text-lg font-semibold">Bukti pembayaran ditolak</p>
								<p class="text-sm text-muted-foreground">
									{order.proof_reject_reason
										? `Alasan: ${order.proof_reject_reason}.`
										: 'Kasir tidak bisa memverifikasi buktimu.'}{' '}
									Upload ulang bukti yang benar agar pesanan bisa diproses.
								</p>
							</div>
						</div>
						<a
							href="/pay/{order.id}"
							class="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
						>
							<Upload class="size-5" aria-hidden="true" />
							Upload Ulang Bukti
						</a>
					</section>
				{:else if order.payment_status === 'unpaid' && order.status === 'waiting'}
					<a
						href="/pay/{order.id}"
						class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
					>
						<Upload class="size-5" aria-hidden="true" />
						Bayar &amp; Upload Bukti
					</a>
				{/if}

				<!-- Progress Steps (hidden if cancelled) -->
				{#if order.status !== 'cancelled'}
					<section
						class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
						aria-label="Progres pesanan"
					>
						<ProgressSteps
							status={order.status}
							doneHint={doneHint(order.fulfillment, order.table_id)}
						/>
					</section>
				{/if}

				<!-- Ringkasan pesanan -->
				<section
					class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
					aria-labelledby="ringkasan"
				>
					<h2 id="ringkasan" class="text-xl font-semibold">Ringkasan pesanan</h2>
					<dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
						<div>
							<dt class="text-muted-foreground">Nama</dt>
							<dd class="font-bold">{order.customer_name}</dd>
						</div>
						{#if order.table_id}
							<div>
								<dt class="text-muted-foreground">Meja</dt>
								<dd class="font-bold">{tableLabel(order.table_id)}</dd>
							</div>
						{/if}
						<div>
							<dt class="text-muted-foreground">Pengambilan</dt>
							<dd class="font-bold">{FULFILLMENT_LABEL[order.fulfillment]}</dd>
						</div>
						<div>
							<dt class="text-muted-foreground">Pembayaran</dt>
							<dd>
								<span class="inline-block rounded-full px-2 py-0.5 text-xs font-bold {PAYMENT_META[order.payment_status].tone}">
									{PAYMENT_META[order.payment_status].label}
								</span>
							</dd>
						</div>
					</dl>

					{#if order.proof_url}
						<details class="mt-3 rounded-xl bg-background px-3 py-2 text-sm">
							<summary class="min-h-11 cursor-pointer content-center font-bold">
								Lihat bukti pembayaran yang dikirim
							</summary>
							<img
								src={order.proof_url}
								alt="Bukti pembayaran yang dikirim"
								class="mx-auto mt-2 max-h-72 w-auto rounded-lg object-contain"
							/>
						</details>
					{/if}

					<ul class="mt-4 divide-y divide-border/70 border-t border-border/70">
						{#each order.lines as line (line.id)}
							<li class="flex justify-between gap-3 py-3">
								<span>
									<span class="font-bold">{line.qty}×</span> {line.name}
									{#if line.addons.length > 0}
										<span class="block text-sm text-muted-foreground">
											+ {line.addons.map((a) => a.name).join(', ')}
										</span>
									{/if}
								</span>
								<span class="tabular-nums">{rupiah(line.price_cents * line.qty)}</span>
							</li>
						{/each}
					</ul>

					{#if order.note}
						<p class="mt-2 rounded-xl bg-accent-soft px-3 py-2 text-sm text-foreground">
							<span class="font-bold">Catatan:</span> {order.note}
						</p>
					{/if}

					<div class="mt-3 space-y-1 border-t border-border/70 pt-3 text-sm text-muted-foreground">
						<div class="flex justify-between">
							<span>Subtotal</span>
							<span class="tabular-nums">{rupiah(order.total_cents)}</span>
						</div>
						<div class="flex justify-between gap-3">
							<span>Biaya Komisi</span>
							<span class="text-right tabular-nums">{comm.customerValueLabel}</span>
						</div>
						{#if !comm.isCancelled && !comm.isFreeQty && comm.rawFeeCents > 0}
							<p class="text-xs text-muted-foreground/85">
								Komisi platform {rupiah(comm.feePerQty)}/item (gratis &gt;{comm.freeThreshold} item) tidak dibebankan ke pembeli.
							</p>
						{/if}
					</div>
					<div class="mt-3 flex justify-between border-t-2 border-dashed border-border pt-3 font-display text-lg font-semibold">
						<span>Total Pembayaran</span>
						<span class="tabular-nums">{rupiah(order.total_cents)}</span>
					</div>
					<p class="mt-2 text-xs text-muted-foreground">
						{order.ref} · {dateTimeOf(order.created_at)}
					</p>
				</section>

				<!-- Save Receipt PNG -->
				{#await data.config then cfg}
					<div>
						<button
							type="button"
							onclick={() =>
								downloadReceiptPng(order, cfg.store_name, {
									feePerQty: cfg.platform_fee_per_qty_cents,
									freeThreshold: cfg.platform_free_threshold_qty,
									isTrial: cfg.platform_is_trial
								})}
							class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
						>
							<Download class="size-5" aria-hidden="true" />
							Simpan Struk
						</button>
						<p class="mt-2 text-center text-xs text-muted-foreground">
							Simpan struk ini ke galeri sebagai bukti pengambilan atau klaim refund.
						</p>
					</div>
				{/await}

				<!-- Review Card (after done) -->
				{#if order.status === 'done'}
					{@const orderMenus = uniqueOrderMenus(order)}
					<section
						class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
						aria-labelledby="ulasan-title"
					>
						{#if order.review}
							<div class="flex items-center gap-2">
								<MessageSquareHeart class="size-5 text-primary" aria-hidden="true" />
								<h2 id="ulasan-title" class="text-xl font-semibold">Penilaianmu</h2>
							</div>
							<div class="mt-2 flex items-center gap-2">
								<span class="inline-flex items-center gap-0.5" role="img" aria-label="{order.review.rating} dari 5 bintang">
									{#each [1, 2, 3, 4, 5] as n (n)}
										<Star
											class="size-5 {n <= order.review.rating ? 'fill-accent text-accent' : 'text-border'}"
											aria-hidden="true"
										/>
									{/each}
								</span>
								<span class="text-sm font-bold text-muted-foreground">Kedai</span>
							</div>
							{#if order.review.comment}
								<p class="mt-2 text-foreground/90">“{order.review.comment}”</p>
							{/if}
							{#if order.review.menu_ratings && order.review.menu_ratings.length > 0}
								<ul class="mt-3 divide-y divide-border/70 border-t border-border/70">
									{#each order.review.menu_ratings as mr (mr.menu_id)}
										<li class="flex items-center justify-between gap-3 py-2 text-sm">
											<span class="font-semibold">{mr.name}</span>
											<span class="inline-flex items-center gap-0.5" role="img" aria-label="{mr.rating} dari 5 bintang">
												{#each [1, 2, 3, 4, 5] as n (n)}
													<Star
														class="size-4 {n <= mr.rating ? 'fill-accent text-accent' : 'text-border'}"
														aria-hidden="true"
													/>
												{/each}
											</span>
										</li>
									{/each}
								</ul>
							{/if}
							<p class="mt-3 rounded-xl bg-background px-3 py-2 text-sm font-semibold text-muted-foreground">
								{order.review.status === 'published'
									? 'Terima kasih! Testimonimu sudah tayang.'
									: order.review.status === 'hidden'
										? 'Terima kasih atas masukanmu.'
										: 'Terima kasih! Testimonimu menunggu ditinjau kasir sebelum tayang.'}
							</p>
							{#if order.review.reply}
								<div class="mt-3 rounded-xl bg-accent-soft px-3 py-3 text-sm">
									<p class="font-bold text-accent">Balasan kedai</p>
									<p class="text-foreground">{order.review.reply}</p>
								</div>
							{/if}
						{:else}
							<div class="flex items-center gap-2">
								<MessageSquareHeart class="size-5 text-primary" aria-hidden="true" />
								<h2 id="ulasan-title" class="text-xl font-semibold">Bagaimana pesananmu?</h2>
							</div>
							<p class="mt-1 text-sm text-muted-foreground">Nilai kedai dan menu yang kamu pesan.</p>

							<form onsubmit={(e) => submitReview(order, e)}>
								<p class="mt-4 font-display text-lg font-semibold">Kedai</p>
								<div class="flex items-center gap-2">
									<div role="radiogroup" aria-label="Penilaian kedai" class="flex items-center">
										{#each [1, 2, 3, 4, 5] as n (n)}
											<button
												type="button"
												role="radio"
												aria-checked={rating === n}
												aria-label="{n} bintang"
												onclick={() => (rating = rating === n ? 0 : n)}
												class="grid size-11 place-items-center rounded-xl transition-transform active:scale-90"
											>
												<Star
													class="size-7 {n <= rating ? 'fill-accent text-accent' : 'text-border'}"
													aria-hidden="true"
												/>
											</button>
										{/each}
									</div>
									<span class="text-sm font-bold text-primary" aria-live="polite">
										{RATING_WORDS[rating] ?? ''}
									</span>
								</div>

								<label for="ulasan-komentar" class="sr-only">Komentar untuk kedai</label>
								<textarea
									id="ulasan-komentar"
									rows="3"
									maxlength="240"
									bind:value={comment}
									placeholder="Ceritakan pengalamanmu (opsional)"
									class="mt-2 w-full rounded-xl border-2 border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
								></textarea>

								{#if orderMenus.length > 0}
									<p class="mt-4 font-display text-lg font-semibold">Menu</p>
									<ul class="divide-y divide-border/70">
										{#each orderMenus as om (om.menuId)}
											{@const mVal = menuRatings[om.menuId] ?? 0}
											<li class="flex flex-wrap items-center justify-between gap-x-3 py-1">
												<span class="font-semibold">{om.name}</span>
												<div role="radiogroup" aria-label="Penilaian {om.name}" class="flex items-center">
													{#each [1, 2, 3, 4, 5] as s (s)}
														<button
															type="button"
															role="radio"
															aria-checked={mVal === s}
															aria-label="{s} bintang"
															onclick={() =>
																(menuRatings = { ...menuRatings, [om.menuId]: mVal === s ? 0 : s })}
															class="grid size-11 place-items-center rounded-xl transition-transform active:scale-90"
														>
															<Star
																class="size-7 {s <= mVal ? 'fill-accent text-accent' : 'text-border'}"
																aria-hidden="true"
															/>
														</button>
													{/each}
												</div>
											</li>
										{/each}
									</ul>
								{/if}

								{#if reviewError}
									<p class="mt-2 text-xs font-bold text-primary-strong" role="alert">{reviewError}</p>
								{/if}

								<button
									type="submit"
									disabled={reviewSaving || rating <= 0}
									class="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
								>
									{#if reviewSaving}
										<Loader2 class="size-5 animate-spin" aria-hidden="true" />
										<span>Mengirim...</span>
									{:else}
										<Send class="size-5" aria-hidden="true" />
										<span>Kirim Testimoni</span>
									{/if}
								</button>
							</form>
						{/if}
					</section>
				{/if}

				<!-- WhatsApp Contact -->
				{#await data.config then cfg}
					{#if cfg.wa_number}
						<WhatsAppLink
							href={waHref(
								cfg.wa_number,
								`Halo ${cfg.store_name}, saya ingin menanyakan pesanan ${order.ref} (Antrean #${queueLabel(order.queue_number)}).`
							)}
							class="w-full"
						>
							Chat Kasir tentang Pesanan Ini
						</WhatsAppLink>
					{/if}
				{/await}

				<!-- Dispute Section -->
				{#await data.config then cfg}
					{@const late = isOrderLate(order, cfg.prep_minutes)}
					{@const deadline = order.eta_at ?? order.created_at + cfg.prep_minutes * 60_000}
					{@const hasActiveRefund = order.disputes?.some(
						(d) =>
							d.type === 'refund' &&
							['open', 'reviewing', 'approved', 'resolved'].includes(d.status)
					)}
					{@const hasActiveComplain = order.disputes?.some(
						(d) => d.type === 'complain' && ['open', 'reviewing'].includes(d.status)
					)}
					{@const canRefund =
						order.status !== 'cancelled' &&
						order.payment_status === 'paid' &&
						(order.status === 'done' || late) &&
						!hasActiveRefund}
					{@const canComplain =
						order.status !== 'cancelled' &&
						order.payment_status === 'paid' &&
						!hasActiveComplain}

					{#if late && canRefund && disputeMode === 'idle'}
						<section class="rounded-3xl border-2 border-primary/40 bg-card p-5" role="status">
							<div class="flex items-start gap-3">
								<Clock3 class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
								<div>
									<p class="font-display text-lg font-semibold">Pesananmu melewati estimasi waktu</p>
									<p class="text-sm text-muted-foreground">
										Target selesai pukul {timeOf(deadline)}. Kamu bisa mengajukan refund untuk seluruh pesanan.
									</p>
								</div>
							</div>
							<button
								type="button"
								onclick={() => openDisputeForm('refund', 'late')}
								class="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px]"
							>
								<ReceiptText class="size-5" aria-hidden="true" />
								Ajukan Refund
							</button>
						</section>
					{/if}

					{#if order.disputes && order.disputes.length > 0}
						{#each order.disputes as d (d.id)}
							{@const st = DISPUTE_STATUS_META[d.status]}
							{@const autoAt = d.sent_at ? d.sent_at + REFUND_AUTO_CONFIRM_MS : 0}
							<section
								class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
								aria-label="{d.type === 'refund' ? 'Refund' : 'Komplain'} pesanan"
								aria-live="polite"
							>
								<div class="flex items-start justify-between gap-3">
									<div class="flex items-center gap-2">
										{#if d.type === 'refund'}
											<ReceiptText class="size-5 text-primary" aria-hidden="true" />
										{:else}
											<Flag class="size-5 text-primary" aria-hidden="true" />
										{/if}
										<h2 class="text-xl font-semibold">
											{d.type === 'refund' ? 'Refund' : 'Komplain'}
										</h2>
									</div>
									<span class="shrink-0 rounded-full px-3 py-1 text-xs font-bold {st.tone}">
										{st.label}
									</span>
								</div>

								<p class="mt-2 text-sm font-bold">{d.reason_label}</p>
								<p class="mt-1 text-sm text-muted-foreground">{d.description}</p>

								{#if d.photo_urls && d.photo_urls.length > 0}
									<ul class="mt-2 flex gap-2">
										{#each d.photo_urls as purl, idx}
											<li>
												<a href={purl} target="_blank" rel="noreferrer">
													<img src={purl} alt="Foto bukti {idx + 1}" class="size-16 rounded-lg border border-border object-cover" />
												</a>
											</li>
										{/each}
									</ul>
								{/if}

								{#if d.type === 'refund'}
									<p class="mt-2 font-display text-lg font-bold tabular-nums">
										Refund diajukan {rupiah(d.refund_amount_cents || d.amount_cents)}
									</p>
								{/if}
								<p class="mt-1 text-xs text-muted-foreground tabular-nums">
									Dikirim {dateTimeOf(d.created_at)}
								</p>

								{#if d.status === 'approved'}
									<div class="mt-3 rounded-xl bg-background px-3 py-3 text-sm">
										<p class="font-bold">Refund disetujui: {rupiah(d.refund_amount_cents || d.amount_cents)}</p>
										{#if d.resolution_note}
											<p class="text-foreground/90">{d.resolution_note}</p>
										{/if}
										{#if !d.sent_at && cfg.wa_number}
											<div class="mt-3 space-y-3 rounded-xl border border-border bg-card p-4">
												<div class="flex items-start gap-3">
													<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
														<Wallet class="size-5" aria-hidden="true" />
													</span>
													<div class="min-w-0">
														<h3 class="text-base font-semibold">Refund Disetujui</h3>
														<p class="text-xs text-muted-foreground">
															Silakan hubungi WhatsApp kasir agar kode order Anda segera dicek untuk pengembalian dana.
														</p>
													</div>
												</div>
												<div class="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-3.5 py-2.5">
													<div class="min-w-0">
														<p class="text-xs text-muted-foreground">Kode Order</p>
														<p class="font-bold tabular-nums">{order.ref}</p>
													</div>
													<button
														type="button"
														onclick={() => copyOrderRef(order.ref, true)}
														class="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium"
													>
														Salin
													</button>
												</div>
												<a
													href={waHref(
														cfg.wa_number,
														`Halo ${cfg.store_name}, refund pesanan #${order.ref} (${order.customer_name}, ${rupiah(d.refund_amount_cents || d.amount_cents)}) sudah disetujui. Mohon info proses pengembalian dananya.`
													)}
													target="_blank"
													rel="noopener noreferrer"
													class="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] text-sm font-medium text-white hover:bg-[#15803D]"
												>
													<MessageCircle class="size-4" aria-hidden="true" />
													Chat WhatsApp Kasir Sekarang
												</a>
											</div>
										{/if}
										{#if d.sent_at}
											<p class="mt-2 flex items-start gap-2 font-semibold">
												<CheckCircle2 class="mt-0.5 size-4 shrink-0 text-done" aria-hidden="true" />
												<span>
													Kasir sudah mengirim dana pada {timeOf(d.sent_at)}. Cek rekening atau e-wallet-mu.
												</span>
											</p>
											<button
												type="button"
												disabled={confirmingId === d.id}
												onclick={() => confirmReceived(order.id, d)}
												class="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] disabled:opacity-60"
											>
												{confirmingId === d.id ? 'Mengonfirmasi...' : 'Dana Sudah Diterima'}
											</button>
											<p class="mt-2 text-center text-xs text-muted-foreground tabular-nums">
												Otomatis dikonfirmasi dalam {countdownLabel(autoAt, nowMs)} jika tidak ada aksi.
											</p>
										{:else}
											<p class="mt-2 text-muted-foreground">
												Kasir sedang menyiapkan pengiriman dana. Kamu akan diminta konfirmasi setelah dana dikirim.
											</p>
										{/if}
									</div>
								{:else if d.status === 'resolved' || d.status === 'rejected'}
									<div class="mt-3 rounded-xl bg-background px-3 py-3 text-sm">
										<p class="font-bold">
											{d.type === 'refund'
												? d.status === 'resolved'
													? `Refund disetujui: ${rupiah(d.refund_amount_cents || d.amount_cents)}`
													: 'Refund ditolak'
												: d.status === 'resolved'
													? 'Komplain sudah ditanggapi'
													: 'Komplain ditolak'}
										</p>
										{#if d.resolution_note}
											<p class="text-foreground/90">{d.resolution_note}</p>
										{/if}
										{#if d.type === 'refund' && d.status === 'resolved' && d.received_at}
											<p class="mt-1 flex items-center gap-2 font-semibold text-done">
												<CheckCircle2 class="size-4 shrink-0" aria-hidden="true" />
												Dana diterima {dateTimeOf(d.received_at)}
												{d.received_auto ? ' (terkonfirmasi otomatis)' : ''}
											</p>
										{/if}
									</div>
								{/if}
							</section>
						{/each}
					{/if}

					{#if order.payment_status === 'paid' && (canRefund || canComplain)}
						{#if disputeMode === 'idle'}
							<button
								type="button"
								onclick={() => (disputeMode = 'choose')}
								class="mx-auto flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
							>
								<Flag class="size-4" aria-hidden="true" />
								Ada masalah dengan pesanan?
							</button>
						{:else if disputeMode === 'choose'}
							<section
								class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
								aria-labelledby="sengketa-title"
							>
								<h2 id="sengketa-title" class="text-xl font-semibold">Pilih jenis pengajuan</h2>
								<div class="mt-3 grid gap-2">
									<button
										type="button"
										disabled={!canComplain}
										onclick={() => openDisputeForm('complain')}
										class="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-border p-3 text-left transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
									>
										<Flag class="size-6 shrink-0 text-primary" aria-hidden="true" />
										<span>
											<span class="block font-display text-lg font-semibold">Komplain</span>
											<span class="block text-sm text-muted-foreground">
												Pelayanan, rasa, atau pembayaran. Tanpa pengembalian dana.
											</span>
										</span>
									</button>
									<button
										type="button"
										disabled={!canRefund}
										onclick={() => openDisputeForm('refund', late ? 'late' : 'damaged')}
										class="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-border p-3 text-left transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50"
									>
										<ReceiptText class="size-6 shrink-0 text-primary" aria-hidden="true" />
										<span>
											<span class="block font-display text-lg font-semibold">Refund</span>
											<span class="block text-sm text-muted-foreground">
												{late && order.status === 'cooking'
													? 'Pesananmu melewati estimasi waktu. Refund untuk seluruh pesanan.'
													: order.status === 'done'
														? 'Pesanan rusak, tidak sesuai, atau terlambat. Refund untuk seluruh pesanan.'
														: 'Tersedia setelah pesanan selesai atau melewati estimasi waktu.'}
											</span>
										</span>
									</button>
								</div>
								<button
									type="button"
									onclick={resetDisputeForm}
									class="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
								>
									Batal
								</button>
							</section>
						{:else}
							{@const reasons =
								disputeMode === 'refund'
									? REFUND_REASONS.filter((r) => r.id !== 'late' || late)
									: COMPLAIN_REASONS}
							<section
								class="rounded-3xl bg-card p-5 shadow-[0_2px_0_0_var(--color-border)]"
								aria-labelledby="sengketa-title"
							>
								<div class="flex items-center gap-2">
									{#if disputeMode === 'refund'}
										<ReceiptText class="size-5 text-primary" aria-hidden="true" />
									{:else}
										<Flag class="size-5 text-primary" aria-hidden="true" />
									{/if}
									<h2 id="sengketa-title" class="text-xl font-semibold">
										{disputeMode === 'refund' ? 'Ajukan refund' : 'Kirim komplain'}
									</h2>
								</div>

								<form onsubmit={(e) => submitDispute(order, e)}>
									<fieldset class="mt-3">
										<legend class="text-sm font-bold">Jenis masalah</legend>
										<div class="mt-2 grid gap-2">
											{#each reasons as r (r.id)}
												<label
													class="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring {disputeReason ===
													r.id
														? 'border-primary bg-primary/5'
														: 'border-border'}"
												>
													<input
														type="radio"
														name="dispute-reason"
														value={r.id}
														bind:group={disputeReason}
														class="size-4 accent-[var(--color-primary)]"
													/>
													{r.label}
												</label>
											{/each}
										</div>
									</fieldset>

									{#if disputeMode === 'refund'}
										<div class="mt-4 rounded-xl bg-background px-3 py-3" aria-live="polite">
											<div class="flex items-center justify-between">
												<span class="text-sm font-bold text-muted-foreground">Jumlah refund</span>
												<span class="font-display text-xl font-bold tabular-nums">
													{rupiah(order.total_cents)}
												</span>
											</div>
											<p class="mt-1 text-xs text-muted-foreground">
												Refund berlaku untuk seluruh pesanan, tidak bisa sebagian.
											</p>
										</div>
									{/if}

									<label for="sengketa-detail" class="mt-4 block text-sm font-bold">
										Ceritakan masalahnya
									</label>
									<textarea
										id="sengketa-detail"
										rows="3"
										maxlength="300"
										bind:value={disputeDesc}
										placeholder="Minimal 10 karakter"
										class="mt-1 w-full rounded-xl border-2 border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
									></textarea>

									<div class="mt-4">
										<p class="text-sm font-bold">
											Foto bukti <span class="text-primary">*</span>
										</p>
										<ul class="mt-2 flex flex-wrap gap-2">
											{#each disputeFiles as df, idx (df.preview)}
												<li class="relative">
													<img
														src={df.preview}
														alt="Foto bukti {idx + 1}"
														class="size-20 rounded-xl border-2 border-border object-cover"
													/>
													<button
														type="button"
														onclick={() => removeDisputeFile(idx)}
														class="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-foreground text-white"
														aria-label="Hapus foto {idx + 1}"
													>
														<X class="size-4" aria-hidden="true" />
													</button>
												</li>
											{/each}
											{#if disputeFiles.length < 3}
												<li>
													<label class="grid size-20 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-primary/50 bg-background text-center text-xs font-bold text-primary has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring">
														<span class="flex flex-col items-center gap-1">
															<ImagePlus class="size-5" aria-hidden="true" />
															Tambah foto
														</span>
														<input
															type="file"
															accept="image/jpeg,image/png"
															multiple
															onchange={handleDisputeFileChange}
															class="sr-only"
														/>
													</label>
												</li>
											{/if}
										</ul>
										<p class="mt-1 text-xs text-muted-foreground">Wajib minimal 1 foto, maksimal 3.</p>
									</div>

									{#if disputeError}
										<p class="mt-2 text-xs font-bold text-primary-strong" role="alert">
											{disputeError}
										</p>
									{/if}

									<div class="mt-4 grid grid-cols-2 gap-3">
										<button
											type="button"
											onclick={resetDisputeForm}
											class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
										>
											Batal
										</button>
										<button
											type="submit"
											disabled={disputeSaving || !disputeReason || disputeDesc.trim().length < 10 || disputeFiles.length === 0}
											class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
										>
											{#if disputeSaving}
												<Loader2 class="size-4 animate-spin" aria-hidden="true" />
											{/if}
											<span>Kirim</span>
										</button>
									</div>
								</form>
							</section>
						{/if}
					{/if}
				{/await}

				<div class="grid grid-cols-2 gap-3">
					<a
						href="/history"
						class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
					>
						<History class="size-5" aria-hidden="true" />
						Riwayat
					</a>
					<button
						type="button"
						onclick={() => handleReorder(order, data.menu)}
						class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
					>
						<RotateCcw class="size-5" aria-hidden="true" />
						Pesan lagi
					</button>
				</div>
			</div>
		{/if}
	</main>
</div>