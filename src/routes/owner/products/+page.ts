import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminConfig, AdminMenuResponse, Category, DailyPurchaseLog } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:admin-menu');
	depends('app:admin-config');
	depends('app:daily-purchases');
	const t = url.searchParams.get('tab');
	const tab = t === 'menu' || t === 'addon' || t === 'stock' ? t : 'stock';
	const cat = url.searchParams.get('cat') ?? 'all';
	if (!browser) {
		return {
			tab,
			cat,
			menu: Promise.resolve({ items: [], archived_items: [], addons: [] } as AdminMenuResponse),
			categories: Promise.resolve([] as Category[]),
			config: Promise.resolve(null as AdminConfig | null),
			dailyPurchases: Promise.resolve({
				items: [] as DailyPurchaseLog[],
				today_total_cents: 0,
				today_date: ''
			})
		};
	}
	return {
		tab,
		cat,
		menu: apiFetch<AdminMenuResponse>('/api/admin/menu', { auth: true, fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch }),
		config: apiFetch<AdminConfig>('/api/config', { auth: true, fetchFn: fetch }).catch(() => null),
		dailyPurchases: apiFetch<{
			items: DailyPurchaseLog[];
			today_total_cents: number;
			today_date: string;
		}>('/api/admin/daily-purchases?limit=15', { auth: true, fetchFn: fetch }).catch(() => ({
			items: [] as DailyPurchaseLog[],
			today_total_cents: 0,
			today_date: ''
		}))
	};
};
