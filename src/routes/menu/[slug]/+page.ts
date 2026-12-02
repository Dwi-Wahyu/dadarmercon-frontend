import { apiFetch } from '$lib/api';
import type { MenuItem, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, depends }) => {
	depends('app:menu');
	return {
		item: apiFetch<MenuItem>(`/api/menu/${params.slug}`, { fetchFn: fetch }),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
