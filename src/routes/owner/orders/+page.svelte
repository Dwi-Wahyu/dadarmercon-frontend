<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import {
		AlertTriangle,
		Ban,
		Bell,
		BellRing,
		Bike,
		Check,
		ChefHat,
		Clock3,
		Eye,
		Hand,
		ImageOff,
		Loader2,
		MapPin,
		MessageSquareText,
		Package,
		QrCode,
		ReceiptText,
		Store,
		Volume2,
		VolumeX,
		X,
		XCircle,
		ZoomIn,
		ZoomOut
	} from 'lucide-svelte';
	import FloorPlanSvg from '$lib/components/FloorPlan.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { ago, dateTimeOf, queueLabel, rupiah, tableLabel, timeOf } from '$lib/format';
	import { getCurrentPushSubscription, isPushSupported, subscribeWebPush } from '$lib/push';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type { AdminOrder, Fulfillment } from '$lib/types';

	let { data } = $props();

	const ordersRes = createAsyncResource(() => data.orders);

	type BoardColumn = 'waiting' | 'cooking' | 'cancelled';

	const COLUMNS: {
		id: BoardColumn;
		label: string;
		tone: string;
		Icon: typeof Clock3;
		emptyText: string;
	}[] = [
		{
			id: 'waiting',
			label: 'Baru',
			tone: 'bg-waiting-soft text-waiting',
			Icon: Clock3,
			emptyText: 'Tidak ada pesanan baru yang menunggu verifikasi.'
		},
		{
			id: 'cooking',
			label: 'Dikerjakan',
			tone: 'bg-cooking-soft text-cooking',
			Icon: ChefHat,
			emptyText: 'Dapur sedang kosong, belum ada pesanan dimasak.'
		},
		{
			id: 'cancelled',
			label: 'Dibatalkan',
			tone: 'bg-primary/10 text-primary-strong',
			Icon: Ban,
			emptyText: 'Tidak ada pesanan yang dibatalkan hari ini.'
		}
	];

	const FULFILLMENT_LABEL: Record<Fulfillment, string> = {
		delivery: 'Antar ke Meja',
		pickup: 'Pick Up',
		takeaway: 'Bungkus'
	};

	const REJECT_REASONS = [
		'Nominal tidak sesuai',
		'Foto buram/terpotong',
		'Bukan transaksi ke Dadar Mercon'
	];

	const CANCEL_REASONS = [
		'Melewati batas waktu pembayaran',
		'Stok menu habis',
		'Permintaan pembatalan pelanggan'
	];

	let nowMs = $state(Date.now());
	let activeTab = $state<BoardColumn>('waiting');
	let selectedOrderId = $state<string | null>(null);
	let mapOrder = $state<AdminOrder | null>(null);
	let mapFloorId = $state(2);
	let busyKey = $state<string | null>(null);

	// Drawer modes
	let drawerMode = $state<'default' | 'reject' | 'cancel'>('default');
	let selectedRejectChip = $state(REJECT_REASONS[0]);
	let customReject = $state('');
	let selectedCancelChip = $state(CANCEL_REASONS[0]);
	let customCancel = $state('');
	let zoomOpen = $state(false);
	let zoomScale = $state<1 | 1.75 | 2.5>(1.75);

	// Sound & Push
	let soundActive = $state(true);
	let pushSupported = $state(false);
	let pushEnabled = $state(false);
	let pushBusy = $state(false);

	onMount(() => {
		try {
			soundActive = localStorage.getItem('dm_owner_sound') !== '0';
		} catch {
			// ignore
		}

		const tick = setInterval(() => (nowMs = Date.now()), 1000);
		const unsub = wsClient.subscribe((msg) => {
			if (
				[
					'order.created',
					'order.status_changed',
					'payment.claimed',
					'payment.verified',
					'payment.rejected',
					'order.cancelled',
					'dispute.updated'
				].includes(msg.event)
			) {
				invalidate('app:orders');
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
		};
	});

	function toggleSound() {
		soundActive = !soundActive;
		try {
			localStorage.setItem('dm_owner_sound', soundActive ? '1' : '0');
		} catch {
			// ignore
		}
		toast.success(soundActive ? 'Suara notifikasi diaktifkan.' : 'Suara notifikasi dimatikan.');
	}

	async function enableStaffPush() {
		pushBusy = true;
		try {
			const ok = await subscribeWebPush({ auth: true });
			if (ok) {
				pushEnabled = true;
				toast.success('Notifikasi Web Push aktif untuk kasir.');
			} else {
				toast.error('Izin notifikasi ditolak atau gagal mengaktifkan push.');
			}
		} catch {
			toast.error('Gagal mengaktifkan Web Push.');
		} finally {
			pushBusy = false;
		}
	}

	function parseTableFloor(t: string): { floor: number; n: number } | null {
		const m = /^(\d+)-(\d+)$/.exec(t.trim());
		return m ? { floor: Number(m[1]), n: Number(m[2]) } : null;
	}

	function formatPayCountdown(payBy: number): string {
		const diff = Math.max(0, payBy - nowMs);
		if (diff <= 0) return 'Waktu bayar habis';
		const mins = String(Math.floor(diff / 60000)).padStart(2, '0');
		const secs = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
		return `Sisa ${mins}:${secs}`;
	}

	function slaOf(createdAt: number) {
		const mins = Math.max(0, Math.floor((nowMs - createdAt) / 60000));
		const label = mins >= 60 ? `${Math.floor(mins / 60)}j ${mins % 60}m` : `${mins} mnt`;
		const tone =
			mins < 5
				? 'bg-done-soft text-done'
				: mins <= 10
					? 'bg-waiting-soft text-waiting'
					: 'bg-primary text-on-primary';
		return { label, tone };
	}

	function cookEta(o: AdminOrder) {
		const deadline = o.eta_at ?? o.created_at + 15 * 60_000;
		const total = Math.max(60_000, deadline - o.created_at);
		const remaining = deadline - nowMs;
		const abs = Math.abs(remaining);
		const mm = String(Math.floor(abs / 60_000)).padStart(2, '0');
		const ss = String(Math.floor((abs % 60_000) / 1000)).padStart(2, '0');
		const pct = Math.min(100, Math.max(0, Math.round(((total - remaining) / total) * 100)));
		const level: 'ok' | 'warn' | 'late' =
			remaining <= 0 ? 'late' : remaining <= Math.max(120_000, total * 0.3) ? 'warn' : 'ok';
		const label = level === 'late' ? `Terlambat ${mm}:${ss}` : `Sisa ${mm}:${ss}`;
		return { level, label, pct, deadline };
	}

	function getWaitingPaymentBadge(o: AdminOrder) {
		if (o.payment_status === 'claimed') {
			return {
				label: 'Bukti Masuk · Perlu Cek',
				tone: 'bg-waiting-soft text-waiting',
				timer: null
			};
		}
		if (o.payment_status === 'rejected') {
			return {
				label: 'Minta Upload Ulang',
				tone: 'bg-primary/10 text-primary-strong',
				timer: null
			};
		}
		if (o.payment_status === 'unpaid') {
			return {
				label: 'Belum Upload Bukti',
				tone: 'bg-muted text-muted-foreground',
				timer: formatPayCountdown(o.pay_by)
			};
		}
		return {
			label: 'Lunas',
			tone: 'bg-done-soft text-done',
			timer: null
		};
	}

	function openDrawer(order: AdminOrder) {
		selectedOrderId = order.id;
		drawerMode = 'default';
		selectedRejectChip = REJECT_REASONS[0];
		customReject = '';
		selectedCancelChip = CANCEL_REASONS[0];
		customCancel = '';
		zoomOpen = false;
	}

	function openMapModal(order: AdminOrder) {
		mapOrder = order;
		const p = parseTableFloor(order.table_id);
		mapFloorId = p?.floor ?? 2;
	}

	async function runStatusAction(
		orderId: string,
		action: string,
		extra: Record<string, unknown> = {},
		successMsg = 'Status pesanan diperbarui.'
	) {
		busyKey = `${orderId}:${action}`;
		try {
			await apiFetch(`/api/admin/orders/${orderId}/status`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ action, ...extra })
			});
			selectedOrderId = null;
			drawerMode = 'default';
			toast.success(successMsg);
			await Promise.all([invalidate('app:orders'), invalidate('app:owner-badges')]);
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui status.');
		} finally {
			busyKey = null;
		}
	}

	async function extendEta(orderId: string, extraMinutes = 5) {
		busyKey = `${orderId}:eta:${extraMinutes}`;
		try {
			await apiFetch(`/api/admin/orders/${orderId}/eta`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ extra_minutes: extraMinutes })
			});
			toast.success(`ETA ditambah +${extraMinutes} menit.`);
			await invalidate('app:orders');
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal menambah ETA.');
		} finally {
			busyKey = null;
		}
	}
</script>

{#snippet orderCard(o: AdminOrder, colId: BoardColumn)}
	{@const isFresh = colId === 'waiting' && nowMs - o.created_at < 90_000}
	{@const FIcon = o.fulfillment === 'delivery' ? Bike : o.fulfillment === 'pickup' ? Hand : Package}
	{@const waitingPay = colId === 'waiting' ? getWaitingPaymentBadge(o) : null}
	{@const sla = colId === 'waiting' ? slaOf(o.created_at) : null}
	{@const eta = colId === 'cooking' ? cookEta(o) : null}
	{@const refundReq = o.disputes?.find(
		(d) => d.type === 'refund' && (d.status === 'open' || d.status === 'reviewing')
	)}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<li
		onclick={() => openDrawer(o)}
		class="group flex shrink-0 cursor-pointer flex-col rounded-xl border bg-card p-4 transition-colors duration-150 {colId ===
		'cancelled'
			? 'border-border opacity-85 hover:border-primary/40'
			: refundReq
				? 'border-primary bg-primary/5 ring-2 ring-primary'
				: eta?.level === 'late'
					? 'border-primary bg-primary/5 ring-2 ring-primary'
					: eta?.level === 'warn'
						? 'border-waiting bg-waiting-soft/50 ring-1 ring-waiting'
						: isFresh
							? 'border-primary ring-1 ring-primary'
							: 'border-border hover:border-primary/50'}"
	>
		<!-- Baris 1 -->
		<div class="flex items-center justify-between gap-2">
			<div class="flex min-w-0 items-center gap-2">
				<span class="shrink-0 font-display text-2xl leading-none font-bold text-foreground tabular-nums">
					#{queueLabel(o.queue_number)}
				</span>
				<p class="min-w-0 truncate font-display text-lg leading-tight font-bold text-foreground">
					{o.customer_name}
				</p>
			</div>

			<button
				type="button"
				onclick={(e) => {
					e.stopPropagation();
					openDrawer(o);
				}}
				class="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-bold whitespace-nowrap text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10"
			>
				<Eye class="size-3.5 text-primary" aria-hidden="true" />
				Rincian
			</button>
		</div>

		<!-- Baris 2 -->
		<div class="mt-2 flex items-center justify-between gap-2">
			<p class="min-w-0 truncate font-mono text-xs font-semibold text-muted-foreground tabular-nums">
				{o.ref} · {timeOf(o.created_at)}
			</p>
			{#if eta}
				<span
					class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-extrabold whitespace-nowrap tabular-nums {eta.level ===
					'late'
						? 'animate-pulse bg-primary text-on-primary'
						: eta.level === 'warn'
							? 'bg-waiting text-white'
							: 'bg-done-soft text-done'}"
					title="Target selesai {timeOf(eta.deadline)}"
				>
					<Clock3 class="size-3.5" aria-hidden="true" />
					{eta.label}
				</span>
			{/if}
			{#if sla}
				<span
					class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-extrabold whitespace-nowrap tabular-nums {sla.tone}"
					title="Menunggu {ago(o.created_at, nowMs)}"
				>
					<Clock3 class="size-3.5" aria-hidden="true" />
					{sla.label}
				</span>
			{/if}
		</div>

		{#if refundReq}
			<a
				href="/owner/disputes"
				onclick={(e) => e.stopPropagation()}
				class="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-left transition-colors hover:bg-primary/15"
			>
				<span class="flex min-w-0 items-center gap-2 text-sm font-extrabold text-primary-strong">
					<ReceiptText class="size-4 shrink-0" aria-hidden="true" />
					<span class="truncate">Refund diminta</span>
				</span>
				<span class="shrink-0 font-display text-sm font-bold text-primary-strong tabular-nums">
					{rupiah(refundReq.amount_cents)} · Tinjau
				</span>
			</a>
		{/if}

		{#if eta}
			<div
				class="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
				role="progressbar"
				aria-label="Progres waktu pengerjaan"
				aria-valuenow={eta.pct}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				<div
					class="h-full rounded-full transition-[width] duration-1000 {eta.level === 'late'
						? 'bg-primary'
						: eta.level === 'warn'
							? 'bg-waiting'
							: 'bg-done'}"
					style="width: {eta.pct}%"
				></div>
			</div>
			<div class="mt-2 flex items-center justify-between gap-2">
				<span class="text-xs font-semibold text-muted-foreground tabular-nums">
					Target selesai {timeOf(eta.deadline)}
				</span>
				<button
					type="button"
					disabled={busyKey?.startsWith(o.id)}
					onclick={(e) => {
						e.stopPropagation();
						extendEta(o.id, 5);
					}}
					class="inline-flex h-11 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-bold text-foreground tabular-nums transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60"
				>
					{#if busyKey === `${o.id}:eta:5`}
						<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
					{/if}
					+5 mnt
				</button>
			</div>
		{/if}

		<!-- Baris 3: Sumber & Tipe/Meja -->
		<div class="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold">
			<span class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-muted px-3 py-1 whitespace-nowrap text-foreground">
				{#if o.source === 'qr'}
					<QrCode class="size-3.5 text-primary" aria-hidden="true" />
					Online QR
				{:else}
					<Store class="size-3.5 text-foreground" aria-hidden="true" />
					Kasir POS
				{/if}
			</span>

			{#if o.fulfillment === 'delivery' && o.table_id}
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						openMapModal(o);
					}}
					class="inline-flex min-h-11 items-center gap-1 rounded-lg border-2 border-primary/40 bg-primary/10 px-3 py-1 text-xs font-extrabold whitespace-nowrap text-primary transition-colors hover:border-primary hover:bg-primary hover:text-on-primary"
				>
					<MapPin class="size-3.5 shrink-0" aria-hidden="true" />
					{tableLabel(o.table_id)}
				</button>
			{:else}
				<span class="inline-flex min-h-8 items-center gap-1 rounded-lg bg-foreground px-3 py-1 whitespace-nowrap text-white">
					<FIcon class="size-3.5 shrink-0" aria-hidden="true" />
					{FULFILLMENT_LABEL[o.fulfillment]}
				</span>
			{/if}
		</div>

		{#if colId === 'waiting' && waitingPay}
			<div class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/70 px-3 py-2">
				<span class="inline-flex items-center rounded-full px-3 py-0.5 text-xs font-extrabold whitespace-nowrap {waitingPay.tone}">
					{waitingPay.label}
				</span>
				{#if waitingPay.timer}
					<span class="text-xs font-bold whitespace-nowrap text-muted-foreground tabular-nums">
						{waitingPay.timer}
					</span>
				{/if}
			</div>
		{/if}

		{#if colId === 'waiting' && o.payment_status === 'rejected' && o.proof_reject_reason}
			<p class="mt-2 rounded-xl bg-primary/10 px-3 py-2 text-xs font-bold text-primary-strong">
				Alasan ditolak: {o.proof_reject_reason}
			</p>
		{/if}

		{#if colId === 'cancelled'}
			<p class="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-xs font-bold text-primary-strong">
				Dibatalkan: {o.cancel_reason || 'Dibatalkan oleh kasir'}
			</p>
		{/if}

		<!-- Baris 4: Item -->
		<ul class="mt-3 space-y-2 border-t border-border pt-3 text-sm">
			{#each o.lines as l (l.id)}
				<li class="grid grid-cols-[28px_1fr] items-baseline gap-2">
					<span class="font-display text-base font-bold text-primary tabular-nums">{l.qty}×</span>
					<span class="min-w-0">
						<span class="leading-snug font-bold text-foreground">{l.name}</span>
						{#if l.addons.length > 0}
							<span class="mt-0.5 block text-sm font-bold text-primary">
								+ {l.addons.map((a) => a.name).join(', ')}
							</span>
						{/if}
					</span>
				</li>
			{/each}
		</ul>

		{#if o.note}
			<p class="mt-3 flex items-start gap-2 rounded-xl bg-accent-soft px-3 py-2 text-xs font-bold text-foreground">
				<MessageSquareText class="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
				<span>{o.note}</span>
			</p>
		{/if}

		<!-- Baris 5: Footer -->
		<div class="mt-auto pt-4">
			<div class="border-t border-border/70 pt-3">
				<div class="flex items-baseline justify-between gap-2">
					<span class="text-xs font-bold text-muted-foreground">Total</span>
					<span class="font-display text-lg font-bold text-foreground tabular-nums">
						{rupiah(o.total_cents)}
					</span>
				</div>

				{#if colId === 'waiting'}
					<button
						type="button"
						disabled={busyKey?.startsWith(o.id)}
						onclick={(e) => {
							e.stopPropagation();
							if (o.payment_status === 'paid') {
								runStatusAction(
									o.id,
									'start_cooking',
									{},
									`Pesanan #${queueLabel(o.queue_number)} mulai dimasak.`
								);
							} else {
								openDrawer(o);
							}
						}}
						class="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-display text-base font-semibold transition-colors disabled:opacity-60 {o.payment_status ===
						'claimed'
							? 'bg-waiting text-white hover:bg-[#854d0e]'
							: o.payment_status === 'paid'
								? 'bg-cooking text-white hover:opacity-95'
								: 'border-2 border-border bg-background text-foreground hover:border-primary/50'}"
					>
						{#if busyKey === `${o.id}:start_cooking`}
							<Loader2 class="size-4 animate-spin" aria-hidden="true" />
						{/if}
						{o.payment_status === 'paid' ? 'Mulai Masak' : 'Cek Bukti Bayar'}
					</button>
				{:else if colId === 'cooking'}
					<button
						type="button"
						disabled={busyKey?.startsWith(o.id)}
						onclick={(e) => {
							e.stopPropagation();
							runStatusAction(
								o.id,
								'mark_done',
								{},
								`Pesanan #${queueLabel(o.queue_number)} (${o.customer_name}) selesai — status pelanggan diperbarui.`
							);
						}}
						class="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-done px-4 font-display text-base font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
					>
						{#if busyKey === `${o.id}:mark_done`}
							<Loader2 class="size-4 animate-spin" aria-hidden="true" />
						{:else}
							<Check class="size-4" strokeWidth={3} aria-hidden="true" />
						{/if}
						Selesaikan Pesanan
					</button>
				{:else}
					<p class="mt-2 text-right text-xs font-bold text-muted-foreground tabular-nums">
						Dibatalkan {timeOf(o.updated_at)}
					</p>
				{/if}
			</div>
		</div>
	</li>
{/snippet}

<main class="flex min-h-0 flex-1 flex-col bg-background px-4 py-3 md:overflow-hidden lg:px-6">
	{#if ordersRes.loading}
		<Skeleton variant="orders" />
	{:else if ordersRes.error}
		<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
			Gagal memuat pesanan: {ordersRes.error instanceof Error
				? ordersRes.error.message
				: 'Terjadi kesalahan'}
		</div>
	{:else if ordersRes.data}
		{@const allItems = ordersRes.data.items}
		{@const todayStr = new Date(nowMs).toDateString()}
		{@const doneTodayCount = allItems.filter(
			(o) => o.status === 'done' && new Date(o.created_at).toDateString() === todayStr
		).length}
		{@const waitingOrders = allItems
			.filter((o) => o.status === 'waiting')
			.sort((a, b) => a.created_at - b.created_at)}
		{@const cookingOrders = allItems
			.filter((o) => o.status === 'cooking')
			.sort((a, b) => (a.eta_at ?? a.created_at) - (b.eta_at ?? b.created_at))}
		{@const cancelledOrders = allItems
			.filter((o) => o.status === 'cancelled' && new Date(o.created_at).toDateString() === todayStr)
			.sort((a, b) => b.updated_at - a.updated_at)}
		{@const byCol: Record<BoardColumn, AdminOrder[]> = {
			waiting: waitingOrders,
			cooking: cookingOrders,
			cancelled: cancelledOrders
		}}
		{@const selectedOrder = allItems.find((o) => o.id === selectedOrderId) ?? null}
		{@const activeColConfig = COLUMNS.find((c) => c.id === activeTab) ?? COLUMNS[0]}

		<!-- TOOLBAR ATAS RINGKAS -->
		<div class="flex shrink-0 flex-wrap items-center justify-end gap-2">
			<span class="inline-flex min-h-10 items-center rounded-lg bg-done-soft px-3 text-sm font-bold whitespace-nowrap text-done tabular-nums">
				{doneTodayCount} selesai hari ini
			</span>

			{#if pushSupported && !pushEnabled}
				<button
					type="button"
					disabled={pushBusy}
					onclick={enableStaffPush}
					class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-60"
				>
					{#if pushBusy}
						<Loader2 class="size-4 shrink-0 animate-spin" aria-hidden="true" />
					{:else}
						<Bell class="size-4 shrink-0" aria-hidden="true" />
					{/if}
					<span>Aktifkan Push</span>
				</button>
			{:else if pushEnabled}
				<span class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-done/35 bg-done-soft px-3 text-sm font-bold text-done">
					<BellRing class="size-4 shrink-0" aria-hidden="true" />
					<span class="hidden sm:inline">Push Aktif</span>
				</span>
			{/if}

			<button
				type="button"
				aria-pressed={soundActive}
				onclick={toggleSound}
				class="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-bold whitespace-nowrap transition-colors {soundActive
					? 'border-done/35 bg-done-soft text-done hover:bg-done/15'
					: 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'}"
			>
				{#if soundActive}
					<Volume2 class="size-4 shrink-0" aria-hidden="true" />
				{:else}
					<VolumeX class="size-4 shrink-0" aria-hidden="true" />
				{/if}
				<span class="sm:hidden">Suara</span>
				<span class="hidden sm:inline">
					Suara Notifikasi {soundActive ? 'Aktif' : 'Mati'}
				</span>
			</button>
		</div>

		<!-- MOBILE & TABLET (<1024px): Segmented Status Tabs -->
		<div
			class="sticky top-0 z-20 -mx-4 mt-3 shrink-0 border-y border-border bg-background/95 px-4 py-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:py-0 lg:hidden"
			role="tablist"
			aria-label="Kolom status pesanan"
		>
			<div class="grid grid-cols-3 gap-1 rounded-lg border border-border bg-card p-1">
				{#each COLUMNS as col (col.id)}
					{@const active = activeTab === col.id}
					<button
						type="button"
						role="tab"
						aria-selected={active}
						onclick={() => (activeTab = col.id)}
						class="min-h-11 rounded-md px-2 font-display text-sm font-semibold whitespace-nowrap tabular-nums transition-colors {active
							? col.tone
							: 'text-muted-foreground hover:text-foreground'}"
					>
						{col.label} <span class="tabular-nums">{byCol[col.id].length}</span>
					</button>
				{/each}
			</div>
		</div>

		<!-- MOBILE & TABLET LIST -->
		<section
			aria-label="Daftar pesanan {activeColConfig.label}"
			class="mt-3 flex-1 md:min-h-0 md:overflow-y-auto md:overscroll-contain md:pb-3 lg:hidden"
		>
			{#if byCol[activeTab].length === 0}
				<div class="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm font-semibold text-muted-foreground">
					{activeColConfig.emptyText}
				</div>
			{:else}
				<ul class="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
					{#each byCol[activeTab] as ord (ord.id)}
						{@render orderCard(ord, activeTab)}
					{/each}
				</ul>
			{/if}
		</section>

		<!-- DESKTOP (>=1024px): 3 Kolom Kanban Berdampingan -->
		<div class="mt-4 hidden lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-3 lg:gap-4 lg:overflow-x-auto">
			{#each COLUMNS as col (col.id)}
				{@const list = byCol[col.id]}
				{@const Icon = col.Icon}
				<section aria-labelledby="kanban-col-{col.id}" class="flex min-h-0 min-w-0 flex-col">
					<div class="flex items-center gap-2 border-b-2 border-border pb-2">
						<span class="grid size-8 shrink-0 place-items-center rounded-lg {col.tone}">
							<Icon class="size-4" strokeWidth={2.5} aria-hidden="true" />
						</span>
						<h2 id="kanban-col-{col.id}" class="text-base font-bold whitespace-nowrap lg:text-lg">
							{col.label}
						</h2>
						<span class="ml-auto shrink-0 rounded-md px-3 py-0.5 font-display text-sm font-bold whitespace-nowrap tabular-nums {col.tone}">
							{list.length}
						</span>
					</div>

					<ul class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pt-3 pb-2">
						{#if list.length === 0}
							<li class="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm font-semibold text-muted-foreground">
								{col.emptyText}
							</li>
						{:else}
							{#each list as ord (ord.id)}
								{@render orderCard(ord, col.id)}
							{/each}
						{/if}
					</ul>
				</section>
			{/each}
		</div>

		<!-- SLIDE-OVER DRAWER / BOTTOM SHEET -->
		{#if selectedOrder}
			{@const o = selectedOrder}
			{@const cancelled = o.status === 'cancelled'}
			{@const waitingBadge = getWaitingPaymentBadge(o)}
			<div
				class="fixed inset-0 z-50 flex flex-col justify-end bg-foreground/60 md:flex-row md:justify-end"
				role="dialog"
				aria-modal="true"
				aria-labelledby="order-drawer-title"
				tabindex="-1"
				onkeydown={(e) => {
					if (e.key === 'Escape' && !zoomOpen) selectedOrderId = null;
				}}
				onclick={() => (selectedOrderId = null)}
			>
				<div
					class="flex max-h-[92dvh] w-full animate-[sheet-up_180ms_ease-out] flex-col overflow-hidden rounded-t-3xl border-t-2 border-border bg-card md:h-full md:max-h-none md:max-w-lg md:animate-none md:rounded-none md:border-t-0 md:border-l-2"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<!-- Header Drawer -->
					<div class="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<span class="rounded-lg bg-foreground px-3 py-0.5 font-display text-base font-bold text-white tabular-nums">
									#{queueLabel(o.queue_number)}
								</span>
								<span class="text-xs font-bold text-muted-foreground tabular-nums">{o.ref}</span>
							</div>
							<h2 id="order-drawer-title" class="mt-1 truncate text-xl font-bold">
								{o.customer_name}
							</h2>
							<p class="text-xs font-semibold text-muted-foreground">
								{dateTimeOf(o.created_at)} · {o.source === 'qr' ? 'Online QR' : 'Kasir POS'}
							</p>
						</div>
						<button
							type="button"
							onclick={() => (selectedOrderId = null)}
							class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
							aria-label="Tutup rincian pesanan"
						>
							<X class="size-5" aria-hidden="true" />
						</button>
					</div>

					<!-- Isi Scrollable -->
					<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
						<div class="rounded-2xl border border-border bg-background/75 p-4">
							<div class="flex items-baseline justify-between gap-2">
								<span class="text-xs font-bold text-muted-foreground uppercase">Total Tagihan</span>
								<span class="font-display text-2xl font-bold text-foreground tabular-nums">
									{rupiah(o.total_cents)}
								</span>
							</div>

							<dl class="mt-3 grid grid-cols-2 gap-3 border-t border-border/70 pt-3 text-xs">
								<div>
									<dt class="font-semibold text-muted-foreground">Tipe Pengambilan</dt>
									<dd class="mt-0.5 font-bold text-foreground">
										{FULFILLMENT_LABEL[o.fulfillment]}
									</dd>
								</div>
								<div>
									<dt class="font-semibold text-muted-foreground">Status Pembayaran</dt>
									<dd class="mt-0.5">
										<span
											class="inline-block rounded-full px-3 py-0.5 font-extrabold {o.status === 'waiting' && !cancelled
												? waitingBadge.tone
												: 'bg-done-soft text-done'}"
										>
											{o.status === 'waiting' && !cancelled
												? waitingBadge.label
												: `${o.pay_method === 'cash' ? 'Tunai' : 'QRIS'} · Lunas`}
										</span>
									</dd>
								</div>
							</dl>

							{#if o.fulfillment === 'delivery' && o.table_id}
								<button
									type="button"
									onclick={() => openMapModal(o)}
									class="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border-2 border-primary/40 bg-card px-4 text-left text-xs font-bold text-primary transition-colors hover:border-primary hover:bg-primary/5"
								>
									<span class="flex items-center gap-2">
										<MapPin class="size-4 shrink-0" aria-hidden="true" />
										Lokasi Pengantaran: {tableLabel(o.table_id)}
									</span>
									<span class="underline">Buka Denah</span>
								</button>
							{/if}
						</div>

						{#if o.pay_method === 'qris'}
							<section aria-label="Bukti pembayaran QRIS">
								<div class="mb-2 flex items-center justify-between gap-2">
									<h3 class="text-sm font-bold text-foreground">Bukti Pembayaran QRIS</h3>
									{#if o.proof_url}
										<button
											type="button"
											onclick={() => (zoomOpen = true)}
											class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-bold text-primary hover:border-primary/50"
										>
											<ZoomIn class="size-3.5" aria-hidden="true" />
											Perbesar (Zoom)
										</button>
									{/if}
								</div>

								{#if o.proof_url}
									<div class="overflow-hidden rounded-2xl border-2 border-border bg-[#2a0a0a]">
										<button
											type="button"
											onclick={() => (zoomOpen = true)}
											class="group relative block w-full p-3 text-center"
											aria-label="Perbesar foto bukti pembayaran"
										>
											<img
												src={o.proof_url}
												alt="Bukti pembayaran {o.customer_name}"
												class="mx-auto max-h-64 w-auto rounded-lg object-contain"
											/>
											<span class="mt-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">
												<ZoomIn class="size-3.5" aria-hidden="true" />
												{o.proof_at
													? `Dikirim ${timeOf(o.proof_at)} · Ketuk untuk zoom`
													: 'Ketuk untuk perbesar'}
											</span>
										</button>
									</div>
								{:else}
									<div class="flex items-center gap-3 rounded-2xl border-2 border-dashed border-border bg-background/60 p-4">
										<span class="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
											<ImageOff class="size-5" aria-hidden="true" />
										</span>
										<div class="text-xs">
											<p class="font-bold text-foreground">
												{o.source === 'pos'
													? 'Transaksi QRIS langsung di konter kasir'
													: 'Pelanggan belum mengunggah foto bukti bayar'}
											</p>
											{#if o.payment_status === 'unpaid'}
												<p class="mt-0.5 font-semibold text-muted-foreground tabular-nums">
													{formatPayCountdown(o.pay_by)}
												</p>
											{/if}
										</div>
									</div>
								{/if}

								{#if o.payment_status === 'rejected' && o.proof_reject_reason}
									<div class="mt-2 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs font-semibold text-primary-strong">
										<AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
										<span>
											Bukti sebelumnya ditolak ({o.proof_reject_reason}). Menunggu pelanggan
											mengunggah ulang di halaman pembayaran.
										</span>
									</div>
								{/if}
							</section>
						{/if}

						<section aria-label="Daftar menu dipesan">
							<h3 class="mb-2 text-sm font-bold text-foreground">Rincian Menu</h3>
							<ul class="divide-y divide-border/70 rounded-2xl border border-border/80 bg-background/50 px-4">
								{#each o.lines as l (l.id)}
									<li class="flex items-start justify-between gap-3 py-3 text-sm">
										<div>
											<p class="font-bold text-foreground">
												<span class="font-display text-primary tabular-nums">{l.qty}×</span>
												{l.name}
											</p>
											{#if l.addons.length > 0}
												<p class="text-xs font-bold text-primary">
													+ {l.addons.map((a) => a.name).join(', ')}
												</p>
											{/if}
										</div>
										<span class="font-display font-bold text-foreground tabular-nums">
											{rupiah(l.price_cents * l.qty)}
										</span>
									</li>
								{/each}
							</ul>
							{#if o.note}
								<p class="mt-3 flex items-start gap-2 rounded-xl bg-accent-soft px-4 py-3 text-xs font-bold text-foreground">
									<MessageSquareText class="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
									<span>Catatan: {o.note}</span>
								</p>
							{/if}
						</section>

						{#if drawerMode === 'reject'}
							<fieldset class="rounded-2xl border-2 border-primary/35 bg-primary/5 p-4">
								<legend class="px-1 text-sm font-bold text-primary-strong">
									Alasan Tolak Bukti (Minta Upload Ulang)
								</legend>
								<div class="mt-2 flex flex-wrap gap-2">
									{#each REJECT_REASONS as r (r)}
										{@const active = !customReject.trim() && selectedRejectChip === r}
										<button
											type="button"
											aria-pressed={active}
											onclick={() => {
												selectedRejectChip = r;
												customReject = '';
											}}
											class="min-h-11 rounded-md border-2 px-3 text-xs font-bold transition-colors {active
												? 'border-primary bg-primary text-on-primary'
												: 'border-border bg-card text-foreground hover:border-primary/40'}"
										>
											{r}
										</button>
									{/each}
								</div>
								<div class="mt-3">
									<label for="reject-custom" class="mb-1 block text-xs font-bold text-foreground">
										Atau ketik alasan manual:
									</label>
									<input
										id="reject-custom"
										bind:value={customReject}
										placeholder="Contoh: Tanggal transaksi kemarin"
										class="min-h-11 w-full rounded-xl border-2 border-border bg-card px-4 text-sm text-foreground focus:border-primary focus:outline-none"
									/>
								</div>
								<div class="mt-3 grid grid-cols-2 gap-2">
									<button
										type="button"
										onclick={() => (drawerMode = 'default')}
										class="min-h-11 rounded-xl border-2 border-foreground/10 bg-card px-4 font-display text-sm font-semibold text-foreground hover:bg-background"
									>
										Kembali
									</button>
									<button
										type="button"
										disabled={busyKey?.startsWith(o.id)}
										onclick={() =>
											runStatusAction(
												o.id,
												'reject_payment',
												{ reject_reason: customReject.trim() || selectedRejectChip },
												`Bukti #${queueLabel(o.queue_number)} ditolak — pelanggan diminta upload ulang.`
											)}
										class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-display text-sm font-semibold text-on-primary shadow-[0_3px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:opacity-60"
									>
										{#if busyKey === `${o.id}:reject_payment`}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{/if}
										Kirim Penolakan
									</button>
								</div>
							</fieldset>
						{/if}

						{#if drawerMode === 'cancel'}
							<fieldset class="rounded-2xl border-2 border-primary/40 bg-primary/8 p-4">
								<legend class="px-1 text-sm font-bold text-primary-strong">
									Konfirmasi Batalkan Pesanan #{queueLabel(o.queue_number)}
								</legend>
								<p class="mt-1 text-xs text-muted-foreground">
									Pesanan akan dipindahkan ke kolom Dibatalkan dan tidak dihitung ke omzet.
								</p>
								<div class="mt-3 flex flex-wrap gap-2">
									{#each CANCEL_REASONS as r (r)}
										{@const active = !customCancel.trim() && selectedCancelChip === r}
										<button
											type="button"
											aria-pressed={active}
											onclick={() => {
												selectedCancelChip = r;
												customCancel = '';
											}}
											class="min-h-11 rounded-md border-2 px-3 text-xs font-bold transition-colors {active
												? 'border-primary bg-primary text-on-primary'
												: 'border-border bg-card text-foreground hover:border-primary/40'}"
										>
											{r}
										</button>
									{/each}
								</div>
								<div class="mt-3">
									<label for="cancel-custom" class="mb-1 block text-xs font-bold text-foreground">
										Catatan pembatalan (opsional):
									</label>
									<input
										id="cancel-custom"
										bind:value={customCancel}
										placeholder="Ketik alasan pembatalan..."
										class="min-h-11 w-full rounded-xl border-2 border-border bg-card px-4 text-sm text-foreground focus:border-primary focus:outline-none"
									/>
								</div>
								<div class="mt-3 grid grid-cols-2 gap-2">
									<button
										type="button"
										onclick={() => (drawerMode = 'default')}
										class="min-h-11 rounded-xl border-2 border-foreground/10 bg-card px-4 font-display text-sm font-semibold text-foreground hover:bg-background"
									>
										Jangan Batalkan
									</button>
									<button
										type="button"
										disabled={busyKey?.startsWith(o.id)}
										onclick={() =>
											runStatusAction(
												o.id,
												'cancel',
												{ cancel_reason: customCancel.trim() || selectedCancelChip },
												`Pesanan #${queueLabel(o.queue_number)} dipindahkan ke kolom Dibatalkan.`
											)}
										class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-display text-sm font-semibold text-on-primary shadow-[0_3px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:opacity-60"
									>
										{#if busyKey === `${o.id}:cancel`}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{/if}
										Ya, Batalkan
									</button>
								</div>
							</fieldset>
						{/if}
					</div>

					<!-- Footer Drawer -->
					{#if drawerMode === 'default' && !cancelled && o.status === 'waiting'}
						<div class="shrink-0 space-y-2 border-t border-border/80 bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
							<button
								type="button"
								disabled={busyKey?.startsWith(o.id)}
								onclick={() =>
									runStatusAction(
										o.id,
										o.payment_status === 'paid' ? 'start_cooking' : 'verify_payment',
										{},
										o.payment_status === 'paid'
											? `Pesanan #${queueLabel(o.queue_number)} mulai dimasak.`
											: `Pembayaran #${queueLabel(o.queue_number)} terverifikasi — pesanan masuk Sedang Dikerjakan.`
									)}
								class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-done px-5 font-display text-base font-semibold text-white shadow-[0_4px_0_0_#14532d] transition-[transform,box-shadow,background-color] duration-150 hover:bg-[#166534] active:translate-y-[3px] active:shadow-[0_1px_0_0_#14532d] disabled:opacity-60 sm:text-lg"
							>
								{#if busyKey === `${o.id}:verify_payment` || busyKey === `${o.id}:start_cooking`}
									<Loader2 class="size-5 animate-spin" aria-hidden="true" />
								{:else}
									<Check class="size-5" strokeWidth={3} aria-hidden="true" />
								{/if}
								{o.payment_status === 'paid' ? 'Mulai Masak' : 'Verifikasi & Kerjakan'}
							</button>

							{#if o.pay_method === 'qris' && o.payment_status !== 'paid'}
								<button
									type="button"
									onclick={() => (drawerMode = 'reject')}
									class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-waiting/45 bg-waiting-soft/65 px-4 font-display text-sm font-semibold text-waiting transition-colors hover:border-waiting hover:bg-waiting-soft sm:text-base"
								>
									<XCircle class="size-4 shrink-0" aria-hidden="true" />
									Tolak Bukti (Minta Upload Ulang)
								</button>
							{/if}

							<button
								type="button"
								onclick={() => (drawerMode = 'cancel')}
								class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-4 text-sm font-bold text-primary-strong transition-colors hover:border-primary hover:bg-primary/10"
							>
								<Ban class="size-4 shrink-0" aria-hidden="true" />
								Batalkan Pesanan
							</button>
						</div>
					{:else if drawerMode === 'default' && !cancelled && o.status === 'cooking'}
						<div class="shrink-0 space-y-2 border-t border-border/80 bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
							<button
								type="button"
								disabled={busyKey?.startsWith(o.id)}
								onclick={() =>
									runStatusAction(
										o.id,
										'mark_done',
										{},
										`Pesanan #${queueLabel(o.queue_number)} (${o.customer_name}) selesai — status pelanggan diperbarui.`
									)}
								class="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-done px-5 font-display text-base font-semibold text-white shadow-[0_4px_0_0_#14532d] transition-[transform,box-shadow,background-color] duration-150 hover:bg-[#166534] active:translate-y-[3px] active:shadow-[0_1px_0_0_#14532d] disabled:opacity-60 sm:text-lg"
							>
								{#if busyKey === `${o.id}:mark_done`}
									<Loader2 class="size-5 animate-spin" aria-hidden="true" />
								{:else}
									<Check class="size-5" strokeWidth={3} aria-hidden="true" />
								{/if}
								Selesaikan Pesanan
							</button>
							<button
								type="button"
								onclick={() => (drawerMode = 'cancel')}
								class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-3 text-sm font-bold text-primary-strong transition-colors hover:bg-primary/10"
							>
								<Ban class="size-4" aria-hidden="true" />
								Batalkan Pesanan
							</button>
						</div>
					{/if}
				</div>
			</div>

			{#if zoomOpen && o.proof_url}
				<div
					class="fixed inset-0 z-[60] flex flex-col bg-black/90"
					role="dialog"
					aria-modal="true"
					aria-label="Perbesar bukti bayar {o.customer_name}"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && (zoomOpen = false)}
				>
					<div class="flex shrink-0 items-center justify-between gap-3 border-b border-white/15 px-4 py-3 text-white">
						<div>
							<p class="font-display text-base font-bold">
								Bukti Bayar #{queueLabel(o.queue_number)} · {rupiah(o.total_cents)}
							</p>
							<p class="text-xs text-white/85 tabular-nums">{o.ref}</p>
						</div>
						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={() => (zoomScale = zoomScale === 1 ? 1.75 : zoomScale === 1.75 ? 2.5 : 1)}
								class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20"
							>
								{#if zoomScale > 1}
									<ZoomOut class="size-4" aria-hidden="true" />
								{:else}
									<ZoomIn class="size-4" aria-hidden="true" />
								{/if}
								<span class="tabular-nums">{Math.round(zoomScale * 100)}%</span>
							</button>
							<button
								type="button"
								onclick={() => (zoomOpen = false)}
								class="grid size-11 place-items-center rounded-xl bg-white/15 text-white hover:bg-white/25"
								aria-label="Tutup perbesaran foto"
							>
								<X class="size-5" aria-hidden="true" />
							</button>
						</div>
					</div>
					<div class="flex-1 overflow-auto p-4">
						<div class="grid min-h-full place-items-center">
							<img
								src={o.proof_url}
								alt="Bukti pembayaran {o.customer_name}"
								style="width: {Math.round(340 * zoomScale)}px; max-width: none;"
								class="rounded-xl bg-white shadow-2xl transition-[width] duration-150"
							/>
						</div>
					</div>
				</div>
			{/if}
		{/if}

		<!-- MODAL DENAH PENGANTARAN MEJA -->
		{#if mapOrder}
			{@const parsed = parseTableFloor(mapOrder.table_id)}
			{@const targetFloor = parsed?.floor ?? 2}
			<div
				class="fixed inset-0 z-[60] grid place-items-center bg-foreground/65 p-3 sm:p-5"
				role="dialog"
				aria-modal="true"
				aria-labelledby="delivery-map-title"
				tabindex="-1"
				onkeydown={(e) => e.key === 'Escape' && (mapOrder = null)}
				onclick={() => (mapOrder = null)}
			>
				<div
					class="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border-2 border-border bg-card shadow-[0_6px_0_0_var(--color-border)] md:flex-row"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					{#await data.floorPlan then floors}
						{@const floorObj = floors.find((f) => f.id === mapFloorId) ?? floors[1] ?? floors[0]}
						{#if floorObj}
							<div class="relative h-72 min-w-0 flex-1 bg-background p-2 sm:h-96 md:h-[520px]">
								<FloorPlanSvg
									floor={floorObj}
									selected={parsed && parsed.floor === floorObj.id ? parsed.n : null}
								/>
							</div>
						{/if}

						<aside class="flex shrink-0 flex-col gap-4 border-t border-border bg-card p-5 md:w-72 md:border-t-0 md:border-l">
							<div class="flex items-start justify-between gap-2">
								<div>
									<p class="text-xs font-bold text-primary uppercase">Lokasi Pengantaran</p>
									<h2 id="delivery-map-title" class="mt-0.5 text-xl font-bold">
										#{queueLabel(mapOrder.queue_number)} · {mapOrder.customer_name}
									</h2>
								</div>
								<button
									type="button"
									onclick={() => (mapOrder = null)}
									class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
									aria-label="Tutup denah pengantaran"
								>
									<X class="size-5" aria-hidden="true" />
								</button>
							</div>

							<div class="rounded-2xl bg-primary p-4 text-on-primary">
								<p class="text-xs font-bold text-on-primary/80">Meja Tujuan Pelanggan</p>
								<p class="mt-0.5 font-display text-2xl font-bold tabular-nums">
									{parsed ? `Lantai ${parsed.floor} · Meja ${parsed.n}` : tableLabel(mapOrder.table_id)}
								</p>
							</div>

							<div>
								<p class="mb-2 text-xs font-bold text-muted-foreground">Tampilan Lantai</p>
								<div class="grid grid-cols-2 gap-1 rounded-2xl bg-background p-1" role="tablist">
									{#each floors as f (f.id)}
										<button
											type="button"
											role="tab"
											aria-selected={mapFloorId === f.id}
											onclick={() => (mapFloorId = f.id)}
											class="min-h-11 rounded-xl px-2 font-display text-xs font-semibold transition-colors {mapFloorId ===
											f.id
												? 'bg-foreground text-white'
												: 'text-foreground hover:bg-primary/10'}"
										>
											{f.label}{parsed?.floor === f.id ? ' (Tujuan)' : ''}
										</button>
									{/each}
								</div>
							</div>

							<ul class="space-y-2 rounded-2xl border border-border/80 bg-background/60 p-3 text-xs font-semibold text-foreground">
								<li class="flex items-center gap-2">
									<span class="size-3.5 shrink-0 rounded-sm bg-primary" aria-hidden="true"></span>
									<span>Meja pelanggan &amp; Stan Dadar Mercon (Lantai 2)</span>
								</li>
								<li class="text-muted-foreground">
									{targetFloor === 2
										? 'Pelanggan berada di lantai yang sama dengan Stan Dadar Mercon (Lantai 2 kanan bawah).'
										: 'Ambil pesanan di Stan Dadar Mercon (Lantai 2), lalu turun melalui tangga menuju Lantai 1.'}
								</li>
							</ul>

							<button
								type="button"
								onclick={() => (mapOrder = null)}
								class="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-base font-semibold text-foreground hover:border-primary/40 hover:bg-background"
							>
								Tutup Denah
							</button>
						</aside>
					{/await}
				</div>
			</div>
		{/if}
	{/if}
</main>
