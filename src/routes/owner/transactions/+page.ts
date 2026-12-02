import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminOrder } from '$lib/types';
import type { PageLoad } from './$types';

function formatYmd(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:transactions');
	const q = url.searchParams.get('q') ?? '';
	const status = url.searchParams.get('status') ?? 'all';
	const source = url.searchParams.get('source') ?? 'all';
	const dateRange = url.searchParams.get('date_range') ?? '30d';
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
	if (dateRange === 'today') {
		params.set('date_from', formatYmd(new Date()));
	} else if (dateRange === '7d') {
		params.set('date_from', formatYmd(new Date(Date.now() - 6 * 86_400_000)));
	} else if (dateRange === '30d') {
		params.set('date_from', formatYmd(new Date(Date.now() - 29 * 86_400_000)));
	}
	params.set('page', page);
	params.set('per_page', '8');

	const filters = { q, status, source, date_range: dateRange, page };

	if (!browser) {
		return {
			orders: Promise.resolve({ items: [] as AdminOrder[], total: 0, page: 1, per_page: 8 }),
			filters
		};
	}

	return {
		orders: apiFetch<{ items: AdminOrder[]; total: number; page: number; per_page: number }>(
			`/api/admin/orders?${params.toString()}`,
			{ auth: true, fetchFn: fetch }
		),
		filters
	};
};
