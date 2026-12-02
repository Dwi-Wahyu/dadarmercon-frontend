import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import { authSession } from '$lib/stores';
import type { AdminConfig } from '$lib/types';
import { get } from 'svelte/store';
import type { LayoutLoad } from './$types';

export const ssr = false;

export const load: LayoutLoad = async ({ fetch, url }) => {
	const isLogin = url.pathname === '/owner/login';
	const session = browser ? get(authSession) : null;

	if (!browser || isLogin || !session) {
		return {
			adminConfig: Promise.resolve(null as AdminConfig | null)
		};
	}

	return {
		adminConfig: apiFetch<AdminConfig>('/api/config', { auth: true, fetchFn: fetch }).catch(
			() => null
		)
	};
};
