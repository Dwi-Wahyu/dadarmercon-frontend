import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminDispute } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:disputes');
	const status = url.searchParams.get('status') ?? 'all';
	if (!browser) {
		return {
			status,
			disputes: Promise.resolve({ items: [] as AdminDispute[], total: 0 })
		};
	}
	return {
		status,
		disputes: apiFetch<{ items: AdminDispute[]; total: number }>(
			'/api/admin/disputes?per_page=100',
			{ auth: true, fetchFn: fetch }
		)
	};
};
