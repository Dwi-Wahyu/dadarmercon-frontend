import { browser } from '$app/environment';
import { apiFetch } from './api';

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

export async function isPushSupported(): Promise<boolean> {
	if (!browser) return false;
	return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function getVapidStatus(): Promise<{ public_key: string; enabled: boolean }> {
	return apiFetch<{ public_key: string; enabled: boolean }>('/api/push/vapid-public-key');
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
	if (!(await isPushSupported())) return null;
	const reg = await navigator.serviceWorker.ready;
	return reg.pushManager.getSubscription();
}

export async function subscribeWebPush(opts: {
	orderId?: string;
	auth?: boolean;
}): Promise<boolean> {
	if (!(await isPushSupported())) return false;

	const permission = await Notification.requestPermission();
	if (permission !== 'granted') return false;

	const { public_key, enabled } = await getVapidStatus();
	if (!enabled || !public_key) return false;

	const reg = await navigator.serviceWorker.ready;
	let sub = await reg.pushManager.getSubscription();
	if (!sub) {
		sub = await reg.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: urlBase64ToUint8Array(public_key)
		});
	}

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

export async function unsubscribeWebPush(): Promise<void> {
	const sub = await getCurrentPushSubscription();
	if (!sub) return;
	await apiFetch('/api/push/unsubscribe', {
		method: 'DELETE',
		body: JSON.stringify({ endpoint: sub.endpoint })
	});
	await sub.unsubscribe();
}
