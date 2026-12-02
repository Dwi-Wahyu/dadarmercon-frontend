import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminOrder, FloorPlan } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:orders');
	if (!browser) {
		return {
			orders: Promise.resolve({ items: [] as AdminOrder[], total: 0 }),
			floorPlan: Promise.resolve([] as FloorPlan[])
		};
	}
	return {
		orders: apiFetch<{ items: AdminOrder[]; total: number }>(
			'/api/admin/orders?status=waiting,cooking,done,cancelled&per_page=200',
			{ auth: true, fetchFn: fetch }
		),
		floorPlan: apiFetch<FloorPlan[]>('/api/floor-plan', { fetchFn: fetch })
	};
};
