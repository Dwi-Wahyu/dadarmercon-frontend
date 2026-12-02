import { apiFetch } from '$lib/api';
import type { PublicConfig } from '$lib/types';
import type { LayoutLoad } from './$types';

export const ssr = false;
export const prerender = false;

export const load: LayoutLoad = async ({ fetch }) => {
	return {
		config: apiFetch<PublicConfig>('/api/config/public', { fetchFn: fetch })
	};
};
