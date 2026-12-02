import { apiFetch } from '$lib/api';
import { syncGuestOrders } from '$lib/guest';
import type { MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:history');
	return {
		orders: syncGuestOrders(undefined, fetch),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
