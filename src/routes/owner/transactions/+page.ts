import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminOrder } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:transactions');
	const params = new URLSearchParams();
	for (const key of ['status', 'source', 'date_from', 'date_to', 'q', 'page']) {
		const v = url.searchParams.get(key);
		if (v) params.set(key, v);
	}
	if (!params.has('per_page')) params.set('per_page', '20');

	if (!browser) {
		return {
			orders: Promise.resolve({ items: [] as AdminOrder[], total: 0, page: 1, per_page: 20 }),
			filters: Object.fromEntries(params.entries())
		};
	}

	return {
		orders: apiFetch<{ items: AdminOrder[]; total: number; page: number; per_page: number }>(
			`/api/admin/orders?${params.toString()}`,
			{ auth: true, fetchFn: fetch }
		),
		filters: Object.fromEntries(params.entries())
	};
};
