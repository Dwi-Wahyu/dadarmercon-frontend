import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminDispute } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch }) => {
	if (!browser) {
		return {
			disputes: Promise.resolve({ items: [] as AdminDispute[], total: 0 })
		};
	}
	return {
		disputes: apiFetch<{ items: AdminDispute[]; total: number }>(
			'/api/admin/disputes?per_page=100',
			{ auth: true, fetchFn: fetch }
		)
	};
};
