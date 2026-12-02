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

export const load: PageLoad = async ({ fetch, depends }) => {
	depends('app:reviews');
	if (!browser) {
		return {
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
		reviews: apiFetch<AdminReviewsResponse>('/api/admin/reviews?per_page=200', {
			auth: true,
			fetchFn: fetch
		})
	};
};
