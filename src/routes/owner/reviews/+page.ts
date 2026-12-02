import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { AdminReview } from '$lib/types';
import type { PageLoad } from './$types';

export interface AdminReviewsResponse {
	items: AdminReview[];
	total: number;
	published_count: number;
	pending_count: number;
	hidden_count: number;
	avg_rating: number;
	distribution: Record<string, number>;
}

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends('app:reviews');
	const rating = url.searchParams.get('rating') || '';
	const status = url.searchParams.get('status') || '';
	const params = new URLSearchParams();
	if (rating) params.set('rating', rating);
	if (status) params.set('status', status);
	const qs = params.toString() ? `?${params.toString()}` : '';

	if (!browser) {
		return {
			rating,
			status,
			reviews: Promise.resolve({
				items: [] as AdminReview[],
				total: 0,
				published_count: 0,
				pending_count: 0,
				hidden_count: 0,
				avg_rating: 0,
				distribution: {} as Record<string, number>
			} satisfies AdminReviewsResponse)
		};
	}

	return {
		rating,
		status,
		reviews: apiFetch<AdminReviewsResponse>(`/api/admin/reviews${qs}`, {
			auth: true,
			fetchFn: fetch
		})
	};
};
