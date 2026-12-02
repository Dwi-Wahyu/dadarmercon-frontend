import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminAnalytics, AdminConfig, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:analytics');
	const period = url.searchParams.get('period') || 'today';
	if (!browser) {
		return {
			period,
			analytics: Promise.resolve(null as AdminAnalytics | null),
			menu: Promise.resolve(null as MenuResponse | null),
			adminConfig: Promise.resolve(null as AdminConfig | null)
		};
	}
	return {
		period,
		analytics: apiFetch<AdminAnalytics>(`/api/admin/analytics?period=${period}`, {
			auth: true,
			fetchFn: fetch
		}),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch }),
		adminConfig: apiFetch<AdminConfig>('/api/config', {
			auth: true,
			fetchFn: fetch
		})
	};
};
