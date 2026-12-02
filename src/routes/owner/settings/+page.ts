import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminConfig, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:admin-config');
	if (!browser) {
		return {
			config: Promise.resolve(null as AdminConfig | null),
			menu: Promise.resolve(null as MenuResponse | null)
		};
	}
	return {
		config: apiFetch<AdminConfig>('/api/config', { auth: true, fetchFn: fetch }),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
