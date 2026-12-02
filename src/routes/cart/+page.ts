import { apiFetch } from '$lib/api';
import type { FloorPlan, MenuResponse } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:menu');
	return {
		floorPlan: apiFetch<FloorPlan[]>('/api/floor-plan', { fetchFn: fetch }),
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch })
	};
};
