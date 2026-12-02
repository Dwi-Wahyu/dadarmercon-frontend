import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { PlatformConfig, SuperadminAnalytics } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url }) => {
	const period = url.searchParams.get('period') || '30d';
	if (!browser) {
		return {
			period,
			analytics: Promise.resolve(null as SuperadminAnalytics | null),
			platformConfig: Promise.resolve(null as PlatformConfig | null)
		};
	}
	return {
		period,
		analytics: apiFetch<SuperadminAnalytics>(`/api/superadmin/analytics?period=${period}`, {
			auth: true,
			fetchFn: fetch
		}),
		platformConfig: apiFetch<PlatformConfig>('/api/superadmin/config', {
			auth: true,
			fetchFn: fetch
		})
	};
};
