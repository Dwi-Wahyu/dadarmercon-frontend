import { get } from 'svelte/store';
import { apiFetch } from './api';
import { guestOrders, myOrderIds, upsertGuestOrder, upsertGuestOrders } from './stores';
import type { Order } from './types';

const inflightById = new Map<string, Promise<Order | null>>();

export async function syncGuestOrderById(
	id: string,
	fetchFn: typeof fetch = fetch
): Promise<Order | null> {
	const existing = inflightById.get(id);
	if (existing) return existing;

	const task = (async () => {
		try {
			const order = await apiFetch<Order>(`/api/orders/${id}`, { fetchFn });
			upsertGuestOrder(order);
			return order;
		} catch {
			return get(guestOrders)[id] ?? null;
		} finally {
			inflightById.delete(id);
		}
	})();

	inflightById.set(id, task);
	return task;
}

export async function syncGuestOrders(
	ids?: string[],
	fetchFn: typeof fetch = fetch
): Promise<Order[]> {
	const targetIds = ids ?? get(myOrderIds);
	if (targetIds.length === 0) return [];

	const cached = get(guestOrders);
	const settled = await Promise.allSettled(
		targetIds.map((id) => apiFetch<Order>(`/api/orders/${id}`, { fetchFn }))
	);

	const freshOrders: Order[] = [];
	const merged: Order[] = [];

	settled.forEach((res, idx) => {
		const id = targetIds[idx];
		if (res.status === 'fulfilled') {
			freshOrders.push(res.value);
			merged.push(res.value);
		} else if (cached[id]) {
			merged.push(cached[id]);
		}
	});

	if (freshOrders.length > 0) {
		upsertGuestOrders(freshOrders);
	}

	return merged.sort((a, b) => b.created_at - a.created_at);
}

export async function syncActiveGuestOrders(fetchFn: typeof fetch = fetch): Promise<Order[]> {
	const ids = get(myOrderIds);
	if (ids.length === 0) return [];
	const cached = get(guestOrders);
	const targetIds = ids.filter((id) => {
		const ord = cached[id];
		if (!ord) return true;
		if (ord.status === 'waiting' || ord.status === 'cooking') return true;
		return ord.disputes.some(
			(d) => d.status === 'open' || d.status === 'reviewing' || d.status === 'approved'
		);
	});
	if (targetIds.length === 0) return [];
	return syncGuestOrders(targetIds, fetchFn);
}
