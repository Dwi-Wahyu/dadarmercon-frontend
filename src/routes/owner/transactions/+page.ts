import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminOrder, AdminOrdersSummary } from '$lib/types';
import type { PageLoad } from './$types';

export function formatYmd(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export interface AdminOrdersPageData {
	items: AdminOrder[];
	total: number;
	page: number;
	per_page: number;
	summary?: AdminOrdersSummary;
}

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:transactions');
	const q = url.searchParams.get('q') ?? '';
	const status = url.searchParams.get('status') ?? 'all';
	const source = url.searchParams.get('source') ?? 'all';
	const dateRange = url.searchParams.get('date_range') ?? '30d';
	const dateFrom = url.searchParams.get('date_from') ?? '';
	const dateTo = url.searchParams.get('date_to') ?? '';
	const page = url.searchParams.get('page') ?? '1';

	const params = new URLSearchParams();
	if (q.trim()) params.set('q', q.trim());
	if (status === 'done' || status === 'cancelled') {
		params.set('status', status);
	} else {
		params.set('status', 'done,cancelled');
	}
	if (source === 'qr' || source === 'pos') {
		params.set('source', source);
	}
	const todayIso = formatYmd(new Date());
	if (dateRange === 'today') {
		params.set('date_from', todayIso);
		params.set('date_to', todayIso);
	} else if (dateRange === '7d') {
		params.set('date_from', formatYmd(new Date(Date.now() - 6 * 86_400_000)));
		params.set('date_to', todayIso);
	} else if (dateRange === '30d') {
		params.set('date_from', formatYmd(new Date(Date.now() - 29 * 86_400_000)));
		params.set('date_to', todayIso);
	} else if (dateRange === 'custom') {
		if (dateFrom) params.set('date_from', dateFrom);
		if (dateTo) params.set('date_to', dateTo);
	}
	params.set('page', page);
	params.set('per_page', '8');

	const filters = {
		q,
		status,
		source,
		date_range: dateRange,
		date_from: dateFrom,
		date_to: dateTo,
		page
	};

	if (!browser) {
		return {
			orders: Promise.resolve({
				items: [] as AdminOrder[],
				total: 0,
				page: 1,
				per_page: 8
			} as AdminOrdersPageData),
			filters
		};
	}

	return {
		orders: apiFetch<AdminOrdersPageData>(`/api/admin/orders?${params.toString()}`, {
			auth: true,
			fetchFn: fetch
		}),
		filters
	};
};
