<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { goto, invalidate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		Ban,
		Bell,
		BellRing,
		Bike,
		Calculator,
		Check,
		ChefHat,
		ChevronDown,
		ClipboardList,
		Clock3,
		Flame,
		Hand,
		ImageOff,
		Loader2,
		MapPin,
		Maximize2,
		MessageSquareText,
		Minimize2,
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
	import DrawerHandle from '$lib/components/DrawerHandle.svelte';
	import PinchZoomMap from '$lib/components/PinchZoomMap.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { hasOpenDropdown, sheetSlide, swipeSheet } from '$lib/drawer';
	import { ago, dateTimeOf, isSameWibDay, queueLabel, rupiah, tableLabel, timeOf } from '$lib/format';
	import { getCurrentPushSubscription, isPushSupported, subscribeWebPush } from '$lib/push';
	import { ownerFocusMode } from '$lib/stores';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type { AdminOrder, Fulfillment } from '$lib/types';

	let { data } = $props();

	const ordersRes = createAsyncResource(() => data.orders);
	const adminCfgRes = createAsyncResource(() => data.adminConfig);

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
	const TAB_ORDER: BoardColumn[] = ['waiting', 'cooking', 'cancelled'];
	const activeTabIdx = $derived(Math.max(0, TAB_ORDER.indexOf(activeTab)));
	let mobileSwipeTrackEl: HTMLDivElement | undefined = $state();
	let isTabSwiping = $state(false);
	let kasirPullPx = $state(0);
	let selectedOrderId = $state<string | null>(null);
	let mapOrder = $state<AdminOrder | null>(null);
	let deliveryMapOpen = $state(false);
	let focusedDeliveryOrderId = $state<string | null>(null);
	let deliveryCustomerMenuOpen = $state(false);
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

	// Sound, Push, Toolbar dropdowns, & Busy Mode
	let soundActive = $state(true);
	let pushSupported = $state(false);
	let pushEnabled = $state(false);
	let pushBusy = $state(false);
	let busyModeSaving = $state(false);
	let summaryMenuOpen = $state(false);
	let notifMenuOpen = $state(false);
	let summaryWrapEl: HTMLDivElement | undefined = $state();
	let notifWrapEl: HTMLDivElement | undefined = $state();

	const isBusyMode = $derived(Boolean(adminCfgRes.data?.busy_mode));

	$effect(() => {
		if (!summaryMenuOpen && !notifMenuOpen) return;
		const onDown = (e: MouseEvent | TouchEvent) => {
			const t = e.target as Node;
			if (summaryMenuOpen && summaryWrapEl && !summaryWrapEl.contains(t)) {
				summaryMenuOpen = false;
			}
			if (notifMenuOpen && notifWrapEl && !notifWrapEl.contains(t)) {
				notifMenuOpen = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				summaryMenuOpen = false;
				notifMenuOpen = false;
			}
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('touchstart', onDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('touchstart', onDown);
			document.removeEventListener('keydown', onKey);
		};
	});

	async function toggleBusyMode() {
		if (busyModeSaving) return;
		const prevCfg = adminCfgRes.data;
		const next = !isBusyMode;
		busyModeSaving = true;
		adminCfgRes.mutate((c) => (c ? { ...c, busy_mode: next } : c));
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ busy_mode: next })
			});
			toast.success(
				next
					? 'Mode Sibuk diaktifkan — pelanggan akan melihat pemberitahuan kedai sibuk.'
					: 'Mode Sibuk dimatikan.'
			);
		} catch (err) {
			if (prevCfg) adminCfgRes.mutate(() => prevCfg);
			toast.error(err instanceof ApiError ? err.message : 'Gagal mengubah Mode Sibuk.');
		} finally {
			busyModeSaving = false;
		}
	}

	const recentlyMutatedUntil = new Map<string, number>();

	function markLocalMutation(orderId: string, ttlMs = 4500) {
		recentlyMutatedUntil.set(orderId, Date.now() + ttlMs);
	}

	function isLocallyMutated(orderId: unknown): boolean {
		if (typeof orderId !== 'string') return false;
		const until = recentlyMutatedUntil.get(orderId);
		if (!until) return false;
		if (Date.now() > until) {
			recentlyMutatedUntil.delete(orderId);
			return false;
		}
		return true;
	}

	$effect(() => {
		const openId = page.url.searchParams.get('open');
		const items = ordersRes.data?.items;
		if (!openId || !items) return;
		const target = items.find((o) => o.id === openId);
		if (target) {
			toast.dismissByTag(`incoming-order:${target.id}`);
			openDrawer(target);
			activeTab =
				target.status === 'cooking'
					? 'cooking'
					: target.status === 'cancelled'
						? 'cancelled'
						: 'waiting';
			replaceState('/owner/orders', page.state);
		}
	});

	onMount(() => {
		try {
			soundActive = localStorage.getItem('dm_owner_sound') !== '0';
		} catch {
			// ignore
		}

		const tick = setInterval(() => (nowMs = Date.now()), 1000);
		const unsub = wsClient.subscribe((msg) => {
			const payload = msg.payload ?? {};
			const oid = typeof payload.order_id === 'string' ? payload.order_id : null;

			if (oid && isLocallyMutated(oid)) {
				return;
			}

			if (
				msg.event === 'order.status_changed' ||
				msg.event === 'order.cancelled' ||
				msg.event === 'payment.verified' ||
				msg.event === 'payment.rejected'
			) {
				const existing = oid ? ordersRes.data?.items.find((o) => o.id === oid) : undefined;
				if (existing && oid) {
					ordersRes.mutate((prev) => ({
						...prev,
						items: prev.items.map((o) => {
							if (o.id !== oid) return o;
							if (msg.event === 'payment.verified') {
								return {
									...o,
									payment_status: 'paid',
									proof_reject_reason: null,
									updated_at: Date.now()
								};
							}
							if (msg.event === 'payment.rejected') {
								return {
									...o,
									payment_status: 'rejected',
									proof_reject_reason:
										typeof payload.reject_reason === 'string'
											? payload.reject_reason
											: o.proof_reject_reason,
									updated_at: Date.now()
								};
							}
							if (msg.event === 'order.cancelled') {
								return {
									...o,
									status: 'cancelled',
									cancel_reason:
										typeof payload.cancel_reason === 'string'
											? payload.cancel_reason
											: o.cancel_reason,
									updated_at: Date.now()
								};
							}
							const nextStatus =
								typeof payload.status === 'string'
									? (payload.status as AdminOrder['status'])
									: o.status;
							return {
								...o,
								status: nextStatus,
								eta_at: typeof payload.eta_at === 'number' ? payload.eta_at : o.eta_at,
								updated_at:
									typeof payload.updated_at === 'number' ? payload.updated_at : Date.now()
							};
						})
					}));
					return;
				}
				invalidate('app:orders');
				return;
			}

			if (
				msg.event === 'payment.claimed' ||
				msg.event === 'dispute.updated' ||
				(msg.event === 'order.created' &&
					(payload.payment_status === 'paid' || payload.payment_status === 'claimed'))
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

		const unsubReconnect = wsClient.onReconnect(() => {
			invalidate('app:orders');
		});

		let hiddenAt = 0;
		const onVisible = () => {
			if (document.visibilityState === 'hidden') {
				hiddenAt = Date.now();
				return;
			}
			if (document.visibilityState === 'visible') {
				wsClient.ensureConnected();
				if (hiddenAt > 0 && Date.now() - hiddenAt > 2500) {
					invalidate('app:orders');
				}
			}
		};
		document.addEventListener('visibilitychange', onVisible);

		return () => {
			clearInterval(tick);
			unsub();
			unsubReconnect();
			document.removeEventListener('visibilitychange', onVisible);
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
		deliveryMapOpen = false;
		mapOrder = order;
		const p = parseTableFloor(order.table_id);
		mapFloorId = p?.floor ?? 2;
	}

	function openDeliveryMap(deliveryOrders: AdminOrder[]) {
		mapOrder = null;
		deliveryMapOpen = true;
		deliveryCustomerMenuOpen = false;
		if (deliveryOrders.length > 0) {
			const floor2Order = deliveryOrders.find((o) => parseTableFloor(o.table_id)?.floor === 2);
			const chosen = floor2Order ?? deliveryOrders[0];
			focusedDeliveryOrderId = chosen.id;
			mapFloorId = parseTableFloor(chosen.table_id)?.floor ?? 2;
		} else {
			focusedDeliveryOrderId = null;
			mapFloorId = 2;
		}
	}

	function buildFloorHighlights(orders: AdminOrder[], floorId: number) {
		const onFloor = orders.filter((o) => parseTableFloor(o.table_id)?.floor === floorId);
		const byTable = new Map<number, AdminOrder[]>();
		for (const o of onFloor) {
			const p = parseTableFloor(o.table_id);
			if (!p) continue;
			const list = byTable.get(p.n) ?? [];
			list.push(o);
			byTable.set(p.n, list);
		}
		const highlightedTables = [...byTable.keys()];
		const tableBadges: Record<number, string> = {};
		for (const [tableNum, list] of byTable.entries()) {
			tableBadges[tableNum] =
				list.length > 1 ? `${list.length}×` : `#${queueLabel(list[0].queue_number)}`;
		}
		return { onFloor, highlightedTables, tableBadges };
	}

	async function runStatusAction(
		orderId: string,
		action: string,
		extra: Record<string, unknown> = {},
		successMsg = 'Status pesanan diperbarui.'
	) {
		const prevItem = ordersRes.data?.items.find((x) => x.id === orderId);
		const prepMinutes = adminCfgRes.data?.prep_minutes ?? 15;
		const now = Date.now();
		markLocalMutation(orderId);
		toast.dismissByTag(`incoming-order:${orderId}`);

		// Instant client-side update (no full-list refetch delay)
		ordersRes.mutate((prev) => ({
			...prev,
			items: prev.items.map((item) => {
				if (item.id !== orderId) return item;
				if (action === 'verify_payment') {
					return { ...item, payment_status: 'paid', proof_reject_reason: null, updated_at: now };
				}
				if (action === 'reject_payment') {
					return {
						...item,
						payment_status: 'rejected',
						proof_reject_reason: String(extra.reject_reason ?? item.proof_reject_reason ?? ''),
						updated_at: now
					};
				}
				if (action === 'start_cooking') {
					return {
						...item,
						status: 'cooking',
						eta_at: now + prepMinutes * 60_000,
						updated_at: now
					};
				}
				if (action === 'mark_done') {
					return { ...item, status: 'done', updated_at: now };
				}
				if (action === 'cancel') {
					return {
						...item,
						status: 'cancelled',
						cancel_reason: String(extra.cancel_reason ?? item.cancel_reason ?? ''),
						updated_at: now
					};
				}
				return item;
			})
		}));

		if (selectedOrderId === orderId) {
			selectedOrderId = null;
			drawerMode = 'default';
		}

		busyKey = `${orderId}:${action}`;
		try {
			const updated = await apiFetch<Partial<AdminOrder>>(`/api/admin/orders/${orderId}/status`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ action, ...extra })
			});
			ordersRes.mutate((prev) => ({
				...prev,
				items: prev.items.map((item) => (item.id === orderId ? { ...item, ...updated } : item))
			}));
			if (!$ownerFocusMode) toast.success(successMsg);
		} catch (err) {
			if (prevItem) {
				ordersRes.mutate((prev) => ({
					...prev,
					items: prev.items.map((item) => (item.id === orderId ? prevItem : item))
				}));
			}
			if (err instanceof ApiError && err.status === 400) {
				invalidate('app:orders');
			}
			toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui status.');
		} finally {
			busyKey = null;
		}
	}

	function swipeMobileTabs(viewport: HTMLElement) {
		let startX = 0;
		let startY = 0;
		let lastX = 0;
		let startT = 0;
		let viewportW = 360;
		let activeGesture = false;
		let locked: 'none' | 'h' | 'v' = 'none';
		let startIdx = 0;
		let settleTimer: number | undefined;

		function isBlocked(target: EventTarget | null): boolean {
			if (
				selectedOrderId !== null ||
				mapOrder !== null ||
				deliveryMapOpen ||
				zoomOpen ||
				summaryMenuOpen ||
				notifMenuOpen ||
				deliveryCustomerMenuOpen ||
				hasOpenDropdown()
			) {
				return true;
			}
			if (
				target instanceof Element &&
				target.closest('input, textarea, select, [role="menu"], [role="listbox"]')
			) {
				return true;
			}
			return false;
		}

		function onTouchStart(e: TouchEvent) {
			if (e.touches.length !== 1 || isBlocked(e.target)) {
				activeGesture = false;
				locked = 'none';
				kasirPullPx = 0;
				return;
			}
			const t = e.touches[0];
			startX = t.clientX;
			lastX = t.clientX;
			startY = t.clientY;
			startT = performance.now();
			viewportW = viewport.clientWidth || window.innerWidth || 360;
			activeGesture = true;
			locked = 'none';
			kasirPullPx = 0;
			startIdx = activeTabIdx;
		}

		function onTouchMove(e: TouchEvent) {
			if (!activeGesture || e.touches.length !== 1 || !mobileSwipeTrackEl) return;
			const t = e.touches[0];
			const dx = t.clientX - startX;
			const dy = t.clientY - startY;
			lastX = t.clientX;

			if (locked === 'none') {
				if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
					locked = 'v';
					activeGesture = false;
					return;
				}
				if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
					locked = 'h';
					if (settleTimer) clearTimeout(settleTimer);
					isTabSwiping = true;
					mobileSwipeTrackEl.style.transition = 'none';
				} else {
					return;
				}
			}

			if (locked !== 'h') return;
			if (e.cancelable) e.preventDefault();

			let dampedDx = dx;
			if (startIdx === 0 && dx > 0) {
				dampedDx = dx * 0.28;
			} else if (startIdx === TAB_ORDER.length - 1 && dx < 0) {
				dampedDx = Math.max(-viewportW * 0.55, dx * 0.72);
				kasirPullPx = Math.abs(dampedDx);
			} else {
				kasirPullPx = 0;
			}
			const basePx = -startIdx * viewportW;
			mobileSwipeTrackEl.style.transform = `translate3d(${(basePx + dampedDx).toFixed(1)}px, 0, 0)`;
		}

		function onTouchEnd() {
			if (!activeGesture || locked !== 'h' || !mobileSwipeTrackEl) {
				activeGesture = false;
				locked = 'none';
				kasirPullPx = 0;
				return;
			}
			activeGesture = false;
			locked = 'none';
			kasirPullPx = 0;
			const dx = lastX - startX;
			const dt = Math.max(1, performance.now() - startT);
			const vx = dx / dt;
			const threshold = viewportW * 0.2;

			if (startIdx === TAB_ORDER.length - 1 && (dx < -threshold || vx < -0.35)) {
				isTabSwiping = false;
				mobileSwipeTrackEl.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)';
				mobileSwipeTrackEl.style.transform = `translate3d(${-(startIdx * 100) / 3}%, 0, 0)`;
				goto('/owner/pos');
				return;
			}

			let nextIdx = startIdx;
			if ((dx < -threshold || vx < -0.35) && startIdx < TAB_ORDER.length - 1) {
				nextIdx = startIdx + 1;
			} else if ((dx > threshold || vx > 0.35) && startIdx > 0) {
				nextIdx = startIdx - 1;
			}

			mobileSwipeTrackEl.style.transition = 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)';
			mobileSwipeTrackEl.style.transform = `translate3d(${-(nextIdx * 100) / 3}%, 0, 0)`;
			activeTab = TAB_ORDER[nextIdx];

			settleTimer = window.setTimeout(() => {
				isTabSwiping = false;
				if (mobileSwipeTrackEl) {
					mobileSwipeTrackEl.style.transform = `translate3d(${-(nextIdx * 100) / 3}%, 0, 0)`;
				}
			}, 220);
		}

		viewport.addEventListener('touchstart', onTouchStart, { passive: true });
		viewport.addEventListener('touchmove', onTouchMove, { passive: false });
		viewport.addEventListener('touchend', onTouchEnd, { passive: true });
		viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });

		return {
			destroy() {
				if (settleTimer) clearTimeout(settleTimer);
				viewport.removeEventListener('touchstart', onTouchStart);
				viewport.removeEventListener('touchmove', onTouchMove);
				viewport.removeEventListener('touchend', onTouchEnd);
				viewport.removeEventListener('touchcancel', onTouchEnd);
			}
		};
	}

	async function extendEta(orderId: string, extraMinutes = 5) {
		const prevItem = ordersRes.data?.items.find((x) => x.id === orderId);
		markLocalMutation(orderId);

		ordersRes.mutate((prev) => ({
			...prev,
			items: prev.items.map((item) => {
				if (item.id !== orderId) return item;
				const baseEta = item.eta_at ?? item.created_at + 15 * 60_000;
				return { ...item, eta_at: baseEta + extraMinutes * 60_000 };
			})
		}));

		busyKey = `${orderId}:eta:${extraMinutes}`;
		try {
			const updated = await apiFetch<Partial<AdminOrder>>(`/api/admin/orders/${orderId}/eta`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ extra_minutes: extraMinutes })
			});
			ordersRes.mutate((prev) => ({
				...prev,
				items: prev.items.map((item) => (item.id === orderId ? { ...item, ...updated } : item))
			}));
			if (!$ownerFocusMode) toast.success(`ETA ditambah +${extraMinutes} menit.`);
		} catch (err) {
			if (prevItem) {
				ordersRes.mutate((prev) => ({
					...prev,
					items: prev.items.map((item) => (item.id === orderId ? prevItem : item))
				}));
			}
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
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<li
		onclick={() => openDrawer(o)}
		tabindex="0"
		onkeydown={(e) => {
			if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
				e.preventDefault();
				openDrawer(o);
			}
		}}
		aria-label="Buka rincian pesanan nomor {queueLabel(o.queue_number)} atas nama {o.customer_name}"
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
		{@const todayItems = allItems.filter(
			(o) => isSameWibDay(o.created_at, nowMs) && o.payment_status !== 'unpaid'
		)}
		{@const doneTodayCount = todayItems.filter((o) => o.status === 'done').length}
		{@const waitingOrders = todayItems
			.filter((o) => o.status === 'waiting')
			.sort((a, b) => a.created_at - b.created_at)}
		{@const cookingOrders = todayItems
			.filter((o) => o.status === 'cooking')
			.sort((a, b) => (a.eta_at ?? a.created_at) - (b.eta_at ?? b.created_at))}
		{@const deliveryCookingOrders = cookingOrders.filter(
			(o) => o.fulfillment === 'delivery' && Boolean(parseTableFloor(o.table_id))
		)}
		{@const cancelledOrders = todayItems
			.filter((o) => o.status === 'cancelled')
			.sort((a, b) => b.updated_at - a.updated_at)}
		{@const byCol: Record<BoardColumn, AdminOrder[]> = {
			waiting: waitingOrders,
			cooking: cookingOrders,
			cancelled: cancelledOrders
		}}
		{@const selectedOrder = todayItems.find((o) => o.id === selectedOrderId) ?? null}
		{@const activeColConfig = COLUMNS.find((c) => c.id === activeTab) ?? COLUMNS[0]}

		<!-- TOOLBAR ATAS RINGKAS (Mobile: 2 kolom rapi penuh setiap baris) -->
		<div class="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
			<!-- Dropdown Ringkasan Hari Ini -->
			<div class="relative" bind:this={summaryWrapEl}>
				<button
					type="button"
					aria-expanded={summaryMenuOpen}
					aria-haspopup="menu"
					onclick={() => {
						summaryMenuOpen = !summaryMenuOpen;
						if (summaryMenuOpen) notifMenuOpen = false;
					}}
					class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-bold whitespace-nowrap text-foreground transition-colors hover:border-primary/40 sm:w-auto"
				>
					<ClipboardList class="size-4 shrink-0 text-primary" aria-hidden="true" />
					<span>Ringkasan</span>
				</button>

				{#if summaryMenuOpen}
					<div
						role="menu"
						aria-label="Ringkasan pesanan hari ini"
						class="absolute left-0 z-30 mt-2 w-64 rounded-2xl border border-border bg-card p-2 shadow-xl sm:right-0 sm:left-auto"
					>
						<p class="px-2.5 py-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
							Ringkasan Hari Ini
						</p>
						<div class="mt-1 space-y-1">
							<button
								type="button"
								role="menuitem"
								onclick={() => {
									summaryMenuOpen = false;
								}}
								class="flex w-full items-center justify-between gap-2 rounded-xl bg-done-soft/75 px-3 py-2 text-left text-sm font-bold text-done transition-colors hover:bg-done-soft"
							>
								<span>selesai hari ini</span>
								<span class="font-display text-base font-bold tabular-nums">{doneTodayCount}</span>
							</button>
							<button
								type="button"
								role="menuitem"
								onclick={() => {
									activeTab = 'waiting';
									summaryMenuOpen = false;
								}}
								class="flex w-full items-center justify-between gap-2 rounded-xl bg-waiting-soft/80 px-3 py-2 text-left text-sm font-bold text-waiting transition-colors hover:bg-waiting-soft"
							>
								<span>menunggu verifikasi</span>
								<span class="font-display text-base font-bold tabular-nums">{waitingOrders.length}</span>
							</button>
							<button
								type="button"
								role="menuitem"
								onclick={() => {
									activeTab = 'cooking';
									summaryMenuOpen = false;
								}}
								class="flex w-full items-center justify-between gap-2 rounded-xl bg-cooking-soft/80 px-3 py-2 text-left text-sm font-bold text-cooking transition-colors hover:bg-cooking-soft"
							>
								<span>sedang dikerjakan</span>
								<span class="font-display text-base font-bold tabular-nums">{cookingOrders.length}</span>
							</button>
						</div>
					</div>
				{/if}
			</div>

			<!-- Dropdown Pengaturan Push & Suara Notifikasi -->
			<div class="relative" bind:this={notifWrapEl}>
				<button
					type="button"
					aria-expanded={notifMenuOpen}
					aria-haspopup="menu"
					onclick={() => {
						notifMenuOpen = !notifMenuOpen;
						if (notifMenuOpen) summaryMenuOpen = false;
					}}
					class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-bold whitespace-nowrap text-foreground transition-colors hover:border-primary/40 sm:w-auto"
				>
					{#if soundActive}
						<BellRing class="size-4 shrink-0 text-done" aria-hidden="true" />
					{:else}
						<VolumeX class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					{/if}
					<span>Notifikasi</span>
				</button>

				{#if notifMenuOpen}
					<div
						role="menu"
						aria-label="Pengaturan notifikasi kasir"
						class="absolute right-0 z-30 mt-2 w-64 space-y-1.5 rounded-2xl border border-border bg-card p-2 shadow-xl"
					>
						<p class="px-2.5 py-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
							Pengaturan Notifikasi
						</p>

						{#if pushSupported && !pushEnabled}
							<button
								type="button"
								role="menuitem"
								disabled={pushBusy}
								onclick={async () => {
									await enableStaffPush();
									notifMenuOpen = false;
								}}
								class="flex min-h-11 w-full items-center gap-2.5 rounded-xl bg-primary px-3 text-left text-sm font-bold text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-60"
							>
								{#if pushBusy}
									<Loader2 class="size-4 shrink-0 animate-spin" aria-hidden="true" />
								{:else}
									<Bell class="size-4 shrink-0" aria-hidden="true" />
								{/if}
								<span>Aktifkan Push</span>
							</button>
						{:else if pushEnabled}
							<div
								role="menuitem"
								class="flex min-h-11 items-center gap-2.5 rounded-xl border border-done/35 bg-done-soft px-3 text-sm font-bold text-done"
							>
								<BellRing class="size-4 shrink-0" aria-hidden="true" />
								<span>Push Aktif</span>
							</div>
						{:else}
							<div
								role="menuitem"
								class="flex min-h-11 items-center gap-2.5 rounded-xl border border-border bg-muted/60 px-3 text-xs font-semibold text-muted-foreground"
							>
								<Bell class="size-4 shrink-0" aria-hidden="true" />
								<span>Web Push tidak didukung browser ini</span>
							</div>
						{/if}

						<button
							type="button"
							role="menuitemcheckbox"
							aria-checked={soundActive}
							onclick={toggleSound}
							class="flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 text-left text-sm font-bold transition-colors {soundActive
								? 'border-done/35 bg-done-soft text-done hover:bg-done/15'
								: 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'}"
						>
							{#if soundActive}
								<Volume2 class="size-4 shrink-0" aria-hidden="true" />
								<span>Suara Notifikasi Aktif</span>
							{:else}
								<VolumeX class="size-4 shrink-0" aria-hidden="true" />
								<span>Suara Notifikasi Mati</span>
							{/if}
						</button>
					</div>
				{/if}
			</div>

			<!-- Tombol Mode Sibuk -->
			<button
				type="button"
				disabled={busyModeSaving}
				aria-pressed={isBusyMode}
				onclick={toggleBusyMode}
				class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3.5 text-sm font-bold whitespace-nowrap transition-colors disabled:opacity-60 sm:w-auto {isBusyMode
					? 'border-waiting bg-waiting text-white shadow-[0_2px_0_0_#92400e]'
					: 'border-border bg-card text-foreground hover:border-waiting/50 hover:bg-waiting-soft/40'}"
			>
				{#if busyModeSaving}
					<Loader2 class="size-4 shrink-0 animate-spin" aria-hidden="true" />
				{:else}
					<Flame class="size-4 shrink-0 {isBusyMode ? 'text-white' : 'text-waiting'}" aria-hidden="true" />
				{/if}
				<span>Mode Sibuk</span>
				{#if isBusyMode}
					<span class="rounded-md bg-white/20 px-1.5 py-0.5 text-[11px] font-extrabold uppercase">
						Aktif
					</span>
				{/if}
			</button>

			<!-- Tombol Mode Fokus (Sembunyikan Header & Bottom Bar) -->
			<button
				type="button"
				aria-pressed={$ownerFocusMode}
				onclick={() => ownerFocusMode.update((v) => !v)}
				class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3.5 text-sm font-bold whitespace-nowrap transition-colors sm:w-auto {$ownerFocusMode
					? 'border-foreground bg-foreground text-white'
					: 'border-border bg-card text-foreground hover:border-primary/40'}"
			>
				{#if $ownerFocusMode}
					<Minimize2 class="size-4 shrink-0" aria-hidden="true" />
					<span>Keluar Fokus</span>
				{:else}
					<Maximize2 class="size-4 shrink-0 text-primary" aria-hidden="true" />
					<span>Mode Fokus</span>
				{/if}
			</button>

			<!-- Tombol Kasir (Desktop >=1024px, khususnya berguna saat Mode Fokus) -->
			<button
				type="button"
				onclick={() => goto('/owner/pos')}
				class="hidden min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3.5 text-sm font-bold whitespace-nowrap text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 lg:inline-flex"
			>
				<Calculator class="size-4 shrink-0 text-primary" aria-hidden="true" />
				<span>Kasir</span>
			</button>

			<!-- Tombol Peta Pengantaran (Full width di mobile baris terakhir, inline di desktop) -->
			<button
				type="button"
				onclick={() => openDeliveryMap(deliveryCookingOrders)}
				class="col-span-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3.5 text-sm font-bold whitespace-nowrap transition-colors sm:col-span-1 sm:w-auto {deliveryCookingOrders.length >
				0
					? 'border-primary/45 bg-primary/10 text-primary hover:border-primary hover:bg-primary/15'
					: 'border-border bg-card text-foreground hover:border-primary/40'}"
			>
				<MapPin class="size-4 shrink-0 text-primary" aria-hidden="true" />
				<span>Peta Pengantaran</span>
				{#if deliveryCookingOrders.length > 0}
					<span class="rounded-md bg-primary px-1.5 py-0.5 text-xs font-extrabold text-on-primary tabular-nums">
						{deliveryCookingOrders.length}
					</span>
				{/if}
			</button>
		</div>

		<!-- MOBILE & TABLET (<1024px): Segmented Status Tabs + Tombol Kasir -->
		<div
			class="sticky top-0 z-20 -mx-4 mt-3 shrink-0 border-y border-border bg-background/95 px-4 py-2 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:px-0 md:py-0 lg:hidden"
		>
			<div class="flex items-stretch gap-1 rounded-lg border border-border bg-card p-1">
				<div class="grid flex-1 grid-cols-3 gap-1" role="tablist" aria-label="Kolom status pesanan">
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
				<button
					type="button"
					onclick={() => goto('/owner/pos')}
					aria-label="Buka Kasir"
					title="Buka Kasir"
					class="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-md border border-border/80 bg-background text-primary transition-colors hover:border-primary/40 hover:bg-primary/10"
				>
					<Calculator class="size-5" aria-hidden="true" />
				</button>
			</div>
		</div>

		<!-- MOBILE & TABLET LIST (Swipe kanan/kiri antar status + slide ke Kasir, GPU translate3d) -->
		<div
			use:swipeMobileTabs
			class="relative mt-3 flex-1 touch-pan-y overflow-x-hidden md:min-h-0 lg:hidden"
		>
			{#if kasirPullPx > 24}
				<div
					class="pointer-events-none fixed top-1/2 right-3 z-30 flex -translate-y-1/2 items-center gap-2 rounded-full bg-primary px-3.5 py-2 font-display text-xs font-bold text-on-primary shadow-lg"
				>
					<Calculator class="size-4" aria-hidden="true" />
					<span>Buka Kasir</span>
				</div>
			{/if}
			<div
				bind:this={mobileSwipeTrackEl}
				style="transform: translate3d({-(activeTabIdx * 100) / 3}%, 0, 0); transition: transform 210ms cubic-bezier(0.22, 1, 0.36, 1);"
				class="flex w-[300%] items-start will-change-transform"
			>
				{#each COLUMNS as col (col.id)}
					{@const list = byCol[col.id]}
					{@const isCurrent = activeTab === col.id}
					<section
						aria-label="Daftar pesanan {col.label}"
						aria-hidden={!isCurrent}
						class="w-1/3 shrink-0 px-0.5 {isCurrent || isTabSwiping ? '' : 'max-h-[70dvh] overflow-hidden'}"
					>
						{#if list.length === 0}
							<div class="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm font-semibold text-muted-foreground">
								{col.emptyText}
							</div>
						{:else}
							<ul class="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
								{#each list as ord (ord.id)}
									{@render orderCard(ord, col.id)}
								{/each}
							</ul>
						{/if}
					</section>
				{/each}
			</div>
		</div>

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
			{@const proofFirst =
				o.pay_method === 'qris' && o.status === 'waiting' && o.payment_status !== 'paid'}
			<div
				transition:fade={{ duration: 170 }}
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
					transition:sheetSlide={{ variant: 'responsive-right' }}
					use:swipeSheet={{ onClose: () => (selectedOrderId = null), variant: 'responsive-right' }}
					class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t-2 border-border bg-card md:h-full md:max-h-none md:max-w-lg md:rounded-none md:border-t-0 md:border-l-2"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<DrawerHandle />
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
						{#snippet payerSummaryBox()}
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
						{/snippet}

						{#snippet qrisProofBox()}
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
						{/snippet}

						{#if proofFirst}
							{@render qrisProofBox()}
							{@render payerSummaryBox()}
						{:else}
							{@render payerSummaryBox()}
							{#if o.pay_method === 'qris'}
								{@render qrisProofBox()}
							{/if}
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

		<!-- MODAL DENAH PENGANTARAN MEJA (Mobile: Bottom Drawer, Desktop: Dialog) -->
		{#if mapOrder || deliveryMapOpen}
			{@const isOverview = deliveryMapOpen && !mapOrder}
			{@const singleParsed = mapOrder ? parseTableFloor(mapOrder.table_id) : null}
			{@const singleTargetFloor = singleParsed?.floor ?? 2}
			<div
				transition:fade={{ duration: 170 }}
				class="fixed inset-0 z-[60] flex flex-col justify-end bg-foreground/65 md:items-center md:justify-center md:p-5"
				role="dialog"
				aria-modal="true"
				aria-labelledby="delivery-map-title"
				tabindex="-1"
				onkeydown={(e) => {
					if (e.key === 'Escape') {
						mapOrder = null;
						deliveryMapOpen = false;
						deliveryCustomerMenuOpen = false;
					}
				}}
				onclick={() => {
					mapOrder = null;
					deliveryMapOpen = false;
					deliveryCustomerMenuOpen = false;
				}}
			>
				<div
					transition:sheetSlide={{ variant: 'responsive-center' }}
					use:swipeSheet={{
						variant: 'responsive-center',
						onClose: () => {
							mapOrder = null;
							deliveryMapOpen = false;
							deliveryCustomerMenuOpen = false;
						}
					}}
					class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t-2 border-border bg-card shadow-[0_6px_0_0_var(--color-border)] md:max-w-4xl md:flex-row md:rounded-3xl md:border-2"
					role="presentation"
					onclick={(e) => e.stopPropagation()}
				>
					<DrawerHandle />

					{#await data.floorPlan then floors}
						{@const floorObj = floors.find((f) => f.id === mapFloorId) ?? floors[1] ?? floors[0]}
						{#if isOverview}
							{@const floorHighlights = floorObj
								? buildFloorHighlights(deliveryCookingOrders, floorObj.id)
								: { onFloor: [], highlightedTables: [], tableBadges: {} }}
							{@const focusedOrd =
								deliveryCookingOrders.find((o) => o.id === focusedDeliveryOrderId) ??
								floorHighlights.onFloor[0] ??
								deliveryCookingOrders[0] ??
								null}
							{@const focusedParsed = focusedOrd ? parseTableFloor(focusedOrd.table_id) : null}
							{#if floorObj}
								<div class="relative h-[44dvh] min-h-64 min-w-0 flex-1 bg-background p-2 sm:h-96 md:h-[540px]">
									<PinchZoomMap
										floor={floorObj}
										selected={focusedParsed && focusedParsed.floor === floorObj.id
											? focusedParsed.n
											: null}
										highlightedTables={floorHighlights.highlightedTables}
										tableBadges={floorHighlights.tableBadges}
										onSelect={(tableNum) => {
											const matched = floorHighlights.onFloor.find(
												(ord) => parseTableFloor(ord.table_id)?.n === tableNum
											);
											if (matched) focusedDeliveryOrderId = matched.id;
										}}
									/>
								</div>
							{/if}

							<aside class="flex min-h-0 shrink-0 flex-col gap-3 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:w-80 md:border-t-0 md:border-l md:p-5">
								<div class="flex items-start justify-between gap-2">
									<div>
										<h2 id="delivery-map-title" class="text-lg font-bold md:text-xl">
											Peta Pengantaran
										</h2>
									</div>
									<button
										type="button"
										onclick={() => {
											deliveryMapOpen = false;
											deliveryCustomerMenuOpen = false;
										}}
										class="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10 md:size-11"
										aria-label="Tutup peta pengantaran"
									>
										<X class="size-5" aria-hidden="true" />
									</button>
								</div>

								<div>
									<p class="mb-1.5 text-xs font-bold text-muted-foreground">Tampilan Lantai</p>
									<div class="grid grid-cols-2 gap-1 rounded-2xl bg-background p-1" role="tablist">
										{#each floors as f (f.id)}
											{@const floorCount = deliveryCookingOrders.filter(
												(ord) => parseTableFloor(ord.table_id)?.floor === f.id
											).length}
											<button
												type="button"
												role="tab"
												aria-selected={mapFloorId === f.id}
												onclick={() => (mapFloorId = f.id)}
												class="min-h-10 rounded-xl px-2 font-display text-xs font-semibold tabular-nums transition-colors md:min-h-11 {mapFloorId ===
												f.id
													? 'bg-foreground text-white'
													: 'text-foreground hover:bg-primary/10'}"
											>
												{f.label} ({floorCount})
											</button>
										{/each}
									</div>
								</div>

								<!-- Mobile: Dropdown Daftar Pelanggan agar area map pinch lebih lega -->
								<div class="relative md:hidden">
									<p class="mb-1.5 text-xs font-bold text-muted-foreground">
										Pelanggan Dikerjakan ({deliveryCookingOrders.length})
									</p>
									{#if deliveryCookingOrders.length === 0}
										<div class="rounded-2xl border border-dashed border-border bg-background/60 px-4 py-3 text-center text-xs font-semibold text-muted-foreground">
											Belum ada pesanan antar meja yang sedang dikerjakan.
										</div>
									{:else if focusedOrd}
										<button
											type="button"
											aria-expanded={deliveryCustomerMenuOpen}
											aria-haspopup="listbox"
											onclick={() => (deliveryCustomerMenuOpen = !deliveryCustomerMenuOpen)}
											class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 text-left text-sm font-bold text-foreground"
										>
											<span class="min-w-0 truncate">
												#{queueLabel(focusedOrd.queue_number)} · {focusedOrd.customer_name} ({focusedParsed
													? `Lt.${focusedParsed.floor} Meja ${focusedParsed.n}`
													: tableLabel(focusedOrd.table_id)})
											</span>
											<ChevronDown
												class="size-4 shrink-0 text-muted-foreground transition-transform {deliveryCustomerMenuOpen
													? 'rotate-180'
													: ''}"
												aria-hidden="true"
											/>
										</button>

										{#if deliveryCustomerMenuOpen}
											<ul
												role="listbox"
												aria-label="Pilih pelanggan pengantaran"
												class="absolute right-0 bottom-full left-0 z-20 mb-1.5 max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-xl"
											>
												{#each deliveryCookingOrders as ord (ord.id)}
													{@const ordParsed = parseTableFloor(ord.table_id)}
													{@const isFocused = focusedOrd.id === ord.id}
													<li>
														<button
															type="button"
															role="option"
															aria-selected={isFocused}
															onclick={() => {
																focusedDeliveryOrderId = ord.id;
																if (ordParsed) mapFloorId = ordParsed.floor;
																deliveryCustomerMenuOpen = false;
															}}
															class="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold transition-colors {isFocused
																? 'bg-primary text-on-primary'
																: 'text-foreground hover:bg-muted'}"
														>
															<span class="truncate">
																#{queueLabel(ord.queue_number)} · {ord.customer_name}
															</span>
															<span class="shrink-0 tabular-nums opacity-90">
																{ordParsed
																	? `Lt.${ordParsed.floor} M.${ordParsed.n}`
																	: tableLabel(ord.table_id)}
															</span>
														</button>
													</li>
												{/each}
											</ul>
										{/if}

										<div class="mt-2 flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2">
											<span class="min-w-0 truncate text-xs font-semibold text-muted-foreground">
												{focusedOrd.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}
											</span>
											<button
												type="button"
												onclick={() => {
													deliveryMapOpen = false;
													deliveryCustomerMenuOpen = false;
													openDrawer(focusedOrd);
												}}
												class="shrink-0 text-xs font-bold text-primary underline"
											>
												Buka Rincian
											</button>
										</div>
									{/if}
								</div>

								<!-- Desktop: List Lengkap Pelanggan -->
								<div class="hidden min-h-0 flex-1 flex-col gap-2 md:flex">
									<p class="text-xs font-bold text-muted-foreground">
										Daftar Pelanggan ({deliveryCookingOrders.length})
									</p>
									{#if deliveryCookingOrders.length === 0}
										<div class="rounded-2xl border border-dashed border-border bg-background/60 px-4 py-6 text-center text-xs font-semibold text-muted-foreground">
											Belum ada pesanan antar meja yang sedang dikerjakan.
										</div>
									{:else}
										<ul class="flex-1 space-y-2 overflow-y-auto pr-1">
											{#each deliveryCookingOrders as ord (ord.id)}
												{@const ordParsed = parseTableFloor(ord.table_id)}
												{@const ordEta = cookEta(ord)}
												{@const isFocused = focusedOrd?.id === ord.id}
												<li>
													<button
														type="button"
														onclick={() => {
															focusedDeliveryOrderId = ord.id;
															if (ordParsed) mapFloorId = ordParsed.floor;
														}}
														class="w-full rounded-xl border p-3 text-left transition-colors {isFocused
															? 'border-primary bg-primary/10 ring-1 ring-primary'
															: 'border-border bg-background/70 hover:border-primary/40'}"
													>
														<div class="flex items-center justify-between gap-2">
															<span class="font-display text-sm font-bold text-foreground">
																#{queueLabel(ord.queue_number)} · {ord.customer_name}
															</span>
															<span class="shrink-0 rounded-md bg-waiting-soft px-2 py-0.5 text-[11px] font-extrabold text-waiting tabular-nums">
																{ordParsed
																	? `Lt.${ordParsed.floor} Meja ${ordParsed.n}`
																	: tableLabel(ord.table_id)}
															</span>
														</div>
														<p class="mt-1 line-clamp-1 text-xs font-semibold text-muted-foreground">
															{ord.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}
														</p>
														<div class="mt-2 flex items-center justify-between gap-2">
															<span
																class="text-[11px] font-bold tabular-nums {ordEta.level === 'late'
																	? 'text-primary-strong'
																	: ordEta.level === 'warn'
																		? 'text-waiting'
																		: 'text-done'}"
															>
																{ordEta.label}
															</span>
															<span
																role="button"
																tabindex="0"
																onclick={(e) => {
																	e.stopPropagation();
																	deliveryMapOpen = false;
																	openDrawer(ord);
																}}
																onkeydown={(e) => {
																	if (e.key === 'Enter' || e.key === ' ') {
																		e.preventDefault();
																		e.stopPropagation();
																		deliveryMapOpen = false;
																		openDrawer(ord);
																	}
																}}
																class="text-xs font-bold text-primary underline hover:text-primary-strong"
															>
																Buka Rincian
															</span>
														</div>
													</button>
												</li>
											{/each}
										</ul>
									{/if}
								</div>

								<ul class="hidden space-y-1.5 rounded-2xl border border-border/80 bg-background/60 p-3 text-xs font-semibold text-foreground md:block">
									<li class="flex items-center gap-2">
										<span class="size-3 shrink-0 rounded-sm bg-primary" aria-hidden="true"></span>
										<span>Meja dipilih &amp; Stan Dadar Mercon (Lantai 2)</span>
									</li>
									<li class="flex items-center gap-2">
										<span class="size-3 shrink-0 rounded-sm border border-waiting bg-waiting-soft" aria-hidden="true"></span>
										<span>Meja lain menunggu pengantaran</span>
									</li>
								</ul>

								<button
									type="button"
									onclick={() => {
										deliveryMapOpen = false;
										deliveryCustomerMenuOpen = false;
									}}
									class="inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-base font-semibold text-foreground hover:border-primary/40 hover:bg-background"
								>
									Tutup Peta
								</button>
							</aside>
						{:else if mapOrder}
							{#if floorObj}
								<div class="relative h-[44dvh] min-h-64 min-w-0 flex-1 bg-background p-2 sm:h-96 md:h-[520px]">
									<PinchZoomMap
										floor={floorObj}
										selected={singleParsed && singleParsed.floor === floorObj.id
											? singleParsed.n
											: null}
									/>
								</div>
							{/if}

							<aside class="flex shrink-0 flex-col gap-3 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:w-72 md:gap-4 md:border-t-0 md:border-l md:p-5">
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
										{singleParsed
											? `Lantai ${singleParsed.floor} · Meja ${singleParsed.n}`
											: tableLabel(mapOrder.table_id)}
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
												{f.label}{singleParsed?.floor === f.id ? ' (Tujuan)' : ''}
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
										{singleTargetFloor === 2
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
						{/if}
					{/await}
				</div>
			</div>
		{/if}
	{/if}
</main>
