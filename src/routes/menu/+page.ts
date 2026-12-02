import { apiFetch } from '$lib/api';
import type { Category, MenuResponse, PublicReview } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:menu');
	const cat = url.searchParams.get('cat') ?? 'all';
	const q = url.searchParams.get('q') ?? '';
	return {
		cat,
		q,
		menu: apiFetch<MenuResponse>('/api/menu', { fetchFn: fetch }),
		categories: apiFetch<Category[]>('/api/categories', { fetchFn: fetch }),
		reviews: apiFetch<PublicReview[]>('/api/reviews/public', { fetchFn: fetch }).catch(
			() => [] as PublicReview[]
		)
	};
};
