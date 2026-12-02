import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminMenuResponse, Category, FloorPlan } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:pos-menu');
	if (!browser) {
		return {
			menu: Promise.resolve({ items: [], addons: [] } as AdminMenuResponse),
			categories: Promise.resolve([] as Category[]),
			floorPlan: Promise.resolve([] as FloorPlan[])
		};
	}
	return {
		menu: apiFetch<AdminMenuResponse>('/api/admin/menu', { auth: true, fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch }),
		floorPlan: apiFetch<FloorPlan[]>('/api/floor-plan', { fetchFn: fetch })
	};
};
