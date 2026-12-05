import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminAnalytics, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:analytics');
	depends('app:menu');
	const period = url.searchParams.get('period') || 'today';
	if (!browser) {
		return {
			period,
			analytics: Promise.resolve(null as AdminAnalytics | null),
			menu: Promise.resolve(null as MenuResponse | null)
		};
	}
	return {
		period,
		analytics: apiFetch<AdminAnalytics>(`/api/admin/analytics?period=${period}`, {
			auth: true,
			fetchFn: fetch
		}),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
