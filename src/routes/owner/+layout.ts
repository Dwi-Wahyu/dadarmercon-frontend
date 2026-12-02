import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import { authSession } from '$lib/stores';
import type { AdminConfig, AdminDispute, AdminOrder, AdminReview } from '$lib/types';
import { get } from 'svelte/store';
import type { LayoutLoad } from './$types';

export const ssr = false;

export type OwnerBadges = {
	verifyCount: number;
	openDisputes: number;
	pendingReviews: number;
};

export const load: LayoutLoad = async ({ fetch, url, depends }) => {
	depends('app:admin-config');
	depends('app:owner-badges');

	const isLogin = url.pathname === '/owner/login';
	const session = browser ? get(authSession) : null;

	if (!browser || isLogin || !session) {
		return {
			adminConfig: Promise.resolve(null as AdminConfig | null),
			badges: Promise.resolve({ verifyCount: 0, openDisputes: 0, pendingReviews: 0 } as OwnerBadges)
		};
	}

	const adminConfig = apiFetch<AdminConfig>('/api/config', { auth: true, fetchFn: fetch }).catch(
		() => null
	);

	const badges = Promise.all([
		apiFetch<{ items: AdminOrder[] }>('/api/admin/orders?status=waiting&per_page=100', {
			auth: true,
			fetchFn: fetch
		}).catch(() => ({ items: [] as AdminOrder[] })),
		apiFetch<{ items: AdminDispute[] }>('/api/admin/disputes?per_page=100', {
			auth: true,
			fetchFn: fetch
		}).catch(() => ({ items: [] as AdminDispute[] })),
		apiFetch<{ items: AdminReview[] }>('/api/admin/reviews?status=pending&per_page=100', {
			auth: true,
			fetchFn: fetch
		}).catch(() => ({ items: [] as AdminReview[] }))
	]).then(([ordRes, dispRes, revRes]) => ({
		verifyCount: ordRes.items.filter(
			(o) => o.payment_status === 'claimed' || (o.payment_status === 'unpaid' && o.status === 'waiting')
		).length,
		openDisputes: dispRes.items.filter(
			(d) =>
				d.status === 'open' ||
				d.status === 'reviewing' ||
				(d.status === 'approved' && !d.sent_at)
		).length,
		pendingReviews: revRes.items.filter((r) => r.status === 'pending').length
	}));

	return {
		adminConfig,
		badges
	};
};
