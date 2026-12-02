import { apiFetch } from '$lib/api';
import type { MenuResponse, PublicReview } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url }) => {
	const tableParam = url.searchParams.get('table') ?? '';
	return {
		tableParam,
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch }),
		reviews: apiFetch<PublicReview[]>('/api/reviews/public', { fetchFn: fetch })
	};
};
