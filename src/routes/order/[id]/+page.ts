import { apiFetch } from '$lib/api';
import { upsertGuestOrder } from '$lib/stores';
import type { MenuResponse, Order } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, depends }) => {
	depends(`app:order-${params.id}`);
	const orderPromise = apiFetch<Order>(`/api/orders/${params.id}`, { fetchFn: fetch }).then(
		(ord) => {
			upsertGuestOrder(ord);
			return ord;
		}
	);
	return {
		order: orderPromise,
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
