import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminMenuResponse, Category } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	if (!browser) {
		return {
			menu: Promise.resolve({ items: [], addons: [] } as AdminMenuResponse),
			categories: Promise.resolve([] as Category[])
		};
	}
	return {
		menu: apiFetch<AdminMenuResponse>('/api/admin/menu', { auth: true, fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch })
	};
};
