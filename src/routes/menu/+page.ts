import { apiFetch } from '$lib/api';
import type { Category, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	return {
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch })
	};
};
