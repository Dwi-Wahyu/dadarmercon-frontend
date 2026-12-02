import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminMenuResponse, Category } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:admin-menu');
	const t = url.searchParams.get('tab');
	const tab = t === 'menu' || t === 'addon' || t === 'stock' ? t : 'stock';
	const cat = url.searchParams.get('cat') ?? 'all';
	if (!browser) {
		return {
			tab,
			cat,
			menu: Promise.resolve({ items: [], addons: [] } as AdminMenuResponse),
			categories: Promise.resolve([] as Category[])
		};
	}
	return {
		tab,
		cat,
		menu: apiFetch<AdminMenuResponse>('/api/admin/menu', { auth: true, fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch })
	};
};
