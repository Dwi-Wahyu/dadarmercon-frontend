/// <reference lib="webworker" />
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `dadarmercon-${version}`;
const ASSETS = [...build, ...files];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(ASSETS))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			for (const key of keys) {
				if (key !== CACHE) await caches.delete(key);
			}
			await sw.clients.claim();
		})
	);
});

sw.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	const url = new URL(event.request.url);
	if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;

	if (ASSETS.includes(url.pathname)) {
		event.respondWith(
			caches.match(event.request).then((cached) => cached || fetch(event.request))
		);
		return;
	}

	if (event.request.mode === 'navigate') {
		event.respondWith(
			fetch(event.request).catch(async () => {
				const cached = await caches.match('/index.html');
				return cached || Response.error();
			})
		);
	}
});

sw.addEventListener('push', (event) => {
	const data = {
		title: 'Dadar Mercon',
		body: 'Ada pembaruan pesanan.',
		url: '/',
		tag: 'dadarmercon'
	};
	try {
		if (event.data) {
			const parsed = event.data.json() as Partial<typeof data>;
			if (typeof parsed.title === 'string' && parsed.title.trim()) data.title = parsed.title.trim();
			if (typeof parsed.body === 'string' && parsed.body.trim()) data.body = parsed.body.trim();
			if (typeof parsed.url === 'string' && parsed.url.trim()) data.url = parsed.url.trim();
			if (typeof parsed.tag === 'string' && parsed.tag.trim()) data.tag = parsed.tag.trim();
		}
	} catch {
		if (event.data) {
			const text = event.data.text().trim();
			if (text) data.body = text;
		}
	}

	// iOS Safari strictly requires calling showNotification() inside event.waitUntil() on every push.
	event.waitUntil(
		sw.registration
			.showNotification(data.title, {
				body: data.body,
				icon: '/favicon.png',
				badge: '/favicon.png',
				tag: data.tag,
				data: { url: data.url }
			})
			.catch(() =>
				sw.registration.showNotification('Dadar Mercon', {
					body: 'Ada pembaruan pesanan.',
					icon: '/favicon.png',
					tag: 'dadarmercon-fallback'
				})
			)
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const rawUrl = (event.notification.data as { url?: string } | undefined)?.url || '/';
	const targetUrl = new URL(rawUrl, sw.location.origin).href;

	event.waitUntil(
		(async () => {
			const clients = await sw.clients.matchAll({
				type: 'window',
				includeUncontrolled: true
			});
			for (const client of clients) {
				if ('focus' in client) {
					await client.focus().catch(() => {});
					if ('navigate' in client) {
						await client.navigate(targetUrl).catch(() => {});
					}
					return;
				}
			}
			return sw.clients.openWindow(targetUrl);
		})()
	);
});

sw.addEventListener('pushsubscriptionchange', (event) => {
	const swEvent = event as ExtendableEvent & {
		oldSubscription?: PushSubscription;
	};
	const key = swEvent.oldSubscription?.options?.applicationServerKey;
	if (!key) return;
	swEvent.waitUntil(
		sw.registration.pushManager
			.subscribe({
				userVisibleOnly: true,
				applicationServerKey: key
			})
			.catch(() => undefined)
	);
});
