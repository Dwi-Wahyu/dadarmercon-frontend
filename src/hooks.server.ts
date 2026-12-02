import type { HandleFetch } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export const handleFetch: HandleFetch = async ({ request, fetch }) => {
	const url = new URL(request.url);
	if (url.pathname.startsWith('/api/')) {
		const internalBase = env.INTERNAL_API_URL || 'http://127.0.0.1:8080';
		const target = `${internalBase}${url.pathname}${url.search}`;
		return fetch(new Request(target, request));
	}
	return fetch(request);
};
