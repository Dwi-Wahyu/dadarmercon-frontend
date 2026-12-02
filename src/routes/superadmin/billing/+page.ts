import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { BillingSummary } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url }) => {
	const status = url.searchParams.get('status') || '';
	const page = url.searchParams.get('page') || '1';
	const p = new URLSearchParams();
	if (status) p.set('status', status);
	p.set('page', page);
	p.set('per_page', '20');

	if (!browser) {
		return {
			status,
			billing: Promise.resolve({ items: [] as BillingSummary[], total: 0 })
		};
	}

	return {
		status,
		billing: apiFetch<{ items: BillingSummary[]; total: number }>(
			`/api/superadmin/billing?${p.toString()}`,
			{ auth: true, fetchFn: fetch }
		)
	};
};
