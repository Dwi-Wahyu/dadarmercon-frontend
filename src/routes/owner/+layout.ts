import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import { wibYmd } from '$lib/format';
import { authSession } from '$lib/stores';
import type { AdminConfig, AdminDispute, AdminOrder, AdminReview } from '$lib/types';
import { get } from 'svelte/store';
import type { LayoutLoad } from './$types';

export const ssr = false;

export type OwnerBadges = {
	ready: boolean;
	verifyCount: number;
	openDisputes: number;
	pendingReviews: number;
	waitingOrders: Pick<
		AdminOrder,
		| 'id'
		| 'queue_number'
		| 'customer_name'
		| 'total_cents'
		| 'payment_status'
		| 'status'
		| 'source'
		| 'created_at'
		| 'updated_at'
		| 'proof_at'
	>[];
	openDisputeItems: Pick<
		AdminDispute,
		| 'id'
		| 'order_id'
		| 'queue_number'
		| 'customer_name'
		| 'type'
		| 'status'
		| 'amount_cents'
		| 'created_at'
		| 'updated_at'
	>[];
};

export const load: LayoutLoad = async ({ fetch, url, depends }) => {
	depends('app:admin-config');
	depends('app:owner-badges');

	const isLogin = url.pathname === '/owner/login';
	const session = browser ? get(authSession) : null;

	if (!browser || isLogin || !session) {
		return {
			adminConfig: Promise.resolve(null as AdminConfig | null),
			badges: Promise.resolve({
				ready: false,
				verifyCount: 0,
				openDisputes: 0,
				pendingReviews: 0,
				waitingOrders: [],
				openDisputeItems: []
			} as OwnerBadges)
		};
	}

	const adminConfig = apiFetch<AdminConfig>('/api/config', { auth: true, fetchFn: fetch }).catch(
		() => null
	);

	const todayYmd = wibYmd();
	const badges = Promise.all([
		apiFetch<{ items: AdminOrder[] }>(
			`/api/admin/orders?status=waiting&payment_status=claimed,paid,rejected&date_from=${todayYmd}&date_to=${todayYmd}&per_page=100`,
			{
				auth: true,
				fetchFn: fetch
			}
		).catch(() => ({ items: [] as AdminOrder[] })),
		apiFetch<{ items: AdminDispute[] }>('/api/admin/disputes?per_page=100', {
			auth: true,
			fetchFn: fetch
		}).catch(() => ({ items: [] as AdminDispute[] })),
		apiFetch<{ items: AdminReview[] }>('/api/admin/reviews?status=pending&per_page=100', {
			auth: true,
			fetchFn: fetch
		}).catch(() => ({ items: [] as AdminReview[] }))
	]).then(([ordRes, dispRes, revRes]) => {
		const waitingOrders = ordRes.items
			.filter((o) => o.status === 'waiting' && o.payment_status !== 'unpaid')
			.map((o) => ({
				id: o.id,
				queue_number: o.queue_number,
				customer_name: o.customer_name,
				total_cents: o.total_cents,
				payment_status: o.payment_status,
				status: o.status,
				source: o.source,
				created_at: o.created_at,
				updated_at: o.updated_at,
				proof_at: o.proof_at
			}));
		const openDisputeItems = dispRes.items
			.filter((d) => d.status === 'open')
			.map((d) => ({
				id: d.id,
				order_id: d.order_id,
				queue_number: d.queue_number,
				customer_name: d.customer_name,
				type: d.type,
				status: d.status,
				amount_cents: d.amount_cents,
				created_at: d.created_at,
				updated_at: d.updated_at
			}));
		return {
			ready: true,
			verifyCount: waitingOrders.length,
			openDisputes: dispRes.items.filter(
				(d) =>
					d.status === 'open' ||
					d.status === 'reviewing' ||
					(d.status === 'approved' && !d.sent_at)
			).length,
			pendingReviews: revRes.items.filter((r) => r.status === 'pending').length,
			waitingOrders,
			openDisputeItems
		};
	});

	return {
		adminConfig,
		badges
	};
};
