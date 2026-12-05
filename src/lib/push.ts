import { browser } from '$app/environment';
import { apiFetch } from './api';

export type PushSubscribeReason =
	| 'unsupported'
	| 'denied'
	| 'vapid_disabled'
	| 'sw_unavailable'
	| 'failed';

export interface PushSubscribeResult {
	ok: boolean;
	reason?: PushSubscribeReason;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
	const rawData = atob(base64);
	const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
	for (let i = 0; i < rawData.length; ++i) {
		outputArray[i] = rawData.charCodeAt(i);
	}
	return outputArray;
}

function sameApplicationServerKey(
	existing: ArrayBuffer | null | undefined,
	expected: Uint8Array<ArrayBuffer>
): boolean {
	if (!existing) return true;
	const a = new Uint8Array(existing);
	if (a.length !== expected.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== expected[i]) return false;
	}
	return true;
}

/** True for iPhone, iPad, iPod, including iPadOS reporting MacIntel with touch points. */
export function isIOSDevice(): boolean {
	if (!browser || typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent || '';
	if (/iPad|iPhone|iPod/.test(ua)) return true;
	return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

/** True on iOS Safari (excludes Chrome/Firefox/Edge/Opera iOS & common in-app WebViews). */
export function isIOSSafari(): boolean {
	if (!isIOSDevice()) return false;
	const ua = navigator.userAgent || '';
	const isThirdPartyOrInApp = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Instagram|FBAN|FBAV|Line|WhatsApp/i.test(
		ua
	);
	return !isThirdPartyOrInApp && /Safari/i.test(ua);
}

/** True when running as an installed Home Screen / standalone PWA. */
export function isStandalonePWA(): boolean {
	if (!browser || typeof window === 'undefined' || typeof navigator === 'undefined') return false;
	try {
		const mq =
			typeof window.matchMedia === 'function'
				? window.matchMedia('(display-mode: standalone)')
				: null;
		return (
			Boolean(mq?.matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true
		);
	} catch {
		return false;
	}
}

export function isPushSupported(): boolean {
	if (!browser) return false;
	return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
	if (!isPushSupported()) return 'unsupported';
	return Notification.permission;
}

export async function getVapidStatus(): Promise<{ public_key: string; enabled: boolean }> {
	return apiFetch<{ public_key: string; enabled: boolean }>('/api/push/vapid-public-key');
}

async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
	if (!browser || !('serviceWorker' in navigator)) return null;
	try {
		let existing = await navigator.serviceWorker.getRegistration();
		if (!existing) {
			existing = await navigator.serviceWorker.register('/service-worker.js');
		}
		const ready = await Promise.race([
			navigator.serviceWorker.ready,
			new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000))
		]);
		return ready ?? existing;
	} catch {
		return null;
	}
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
	if (!isPushSupported()) return null;
	const reg = await getServiceWorkerRegistration();
	if (!reg) return null;
	return reg.pushManager.getSubscription();
}

async function sendSubscriptionToServer(
	sub: PushSubscription,
	opts: { orderId?: string; auth?: boolean }
): Promise<boolean> {
	const json = sub.toJSON();
	if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;

	await apiFetch('/api/push/subscribe', {
		method: 'POST',
		auth: opts.auth ?? false,
		body: JSON.stringify({
			order_id: opts.orderId ?? null,
			subscription: {
				endpoint: json.endpoint,
				keys: {
					p256dh: json.keys.p256dh,
					auth: json.keys.auth
				}
			}
		})
	});
	return true;
}

/**
 * Re-binds an already granted device PushSubscription to the current order_id
 * so repeat orders on the same phone/PWA still receive backend notifications.
 */
export async function syncExistingOrderPush(orderId: string): Promise<boolean> {
	if (!isPushSupported() || Notification.permission !== 'granted') return false;
	try {
		const { public_key, enabled } = await getVapidStatus();
		if (!enabled || !public_key) return false;

		const reg = await getServiceWorkerRegistration();
		if (!reg) return false;

		const expectedKey = urlBase64ToUint8Array(public_key);
		let sub = await reg.pushManager.getSubscription();
		if (!sub) return false;

		if (!sameApplicationServerKey(sub.options?.applicationServerKey, expectedKey)) {
			await sub.unsubscribe().catch(() => {});
			sub = await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: expectedKey
			});
		}

		return await sendSubscriptionToServer(sub, { orderId });
	} catch {
		return false;
	}
}

export async function subscribeWebPushDetailed(opts: {
	orderId?: string;
	auth?: boolean;
}): Promise<PushSubscribeResult> {
	if (!isPushSupported()) return { ok: false, reason: 'unsupported' };

	// Request permission immediately on user gesture before awaiting network/SW calls (required on iOS WebKit).
	const permission =
		Notification.permission === 'granted'
			? 'granted'
			: await Notification.requestPermission();
	if (permission !== 'granted') {
		return { ok: false, reason: 'denied' };
	}

	try {
		const { public_key, enabled } = await getVapidStatus();
		if (!enabled || !public_key) return { ok: false, reason: 'vapid_disabled' };

		const reg = await getServiceWorkerRegistration();
		if (!reg) return { ok: false, reason: 'sw_unavailable' };

		const expectedKey = urlBase64ToUint8Array(public_key);
		let sub = await reg.pushManager.getSubscription();
		if (sub && !sameApplicationServerKey(sub.options?.applicationServerKey, expectedKey)) {
			await sub.unsubscribe().catch(() => {});
			sub = null;
		}
		if (!sub) {
			sub = await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: expectedKey
			});
		}

		const saved = await sendSubscriptionToServer(sub, opts);
		return saved ? { ok: true } : { ok: false, reason: 'failed' };
	} catch {
		return { ok: false, reason: 'failed' };
	}
}

export async function subscribeWebPush(opts: {
	orderId?: string;
	auth?: boolean;
}): Promise<boolean> {
	const res = await subscribeWebPushDetailed(opts);
	return res.ok;
}

export async function unsubscribeWebPush(): Promise<void> {
	const sub = await getCurrentPushSubscription();
	if (!sub) return;
	try {
		await apiFetch('/api/push/unsubscribe', {
			method: 'DELETE',
			body: JSON.stringify({ endpoint: sub.endpoint })
		});
	} finally {
		await sub.unsubscribe().catch(() => {});
	}
}
