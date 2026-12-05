import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import { wibYmd } from '$lib/format';
import type { AdminOrder, FloorPlan } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:orders');
	if (!browser) {
		return {
			orders: Promise.resolve({ items: [] as AdminOrder[], total: 0 }),
			floorPlan: Promise.resolve([] as FloorPlan[]),
			todayYmd: ''
		};
	}

	const todayYmd = wibYmd();
	const scope = url.searchParams.get('scope');
	const params = new URLSearchParams({
		status: 'waiting,cooking,done,cancelled',
		payment_status: 'claimed,paid,rejected',
		per_page: '200'
	});
	if (scope !== 'all') {
		params.set('date_from', url.searchParams.get('date_from') || todayYmd);
		params.set('date_to', url.searchParams.get('date_to') || todayYmd);
	}

	return {
		orders: apiFetch<{ items: AdminOrder[]; total: number }>(
			`/api/admin/orders?${params.toString()}`,
			{ auth: true, fetchFn: fetch }
		),
		floorPlan: apiFetch<FloorPlan[]>('/api/floor-plan', { fetchFn: fetch }),
		todayYmd
	};
};
