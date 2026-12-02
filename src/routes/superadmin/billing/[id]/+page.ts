import { browser } from '$app/environment';
import { apiFetch } from '$lib/api';
import type { BillingLineItem, BillingSummary, PlatformConfig } from '$lib/types';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params }) => {
	if (!browser) {
		return {
			detail: Promise.resolve(null as { billing: BillingSummary; lines: BillingLineItem[] } | null),
			platformConfig: Promise.resolve(null as PlatformConfig | null)
		};
	}
	return {
		detail: apiFetch<{ billing: BillingSummary; lines: BillingLineItem[] }>(
			`/api/superadmin/billing/${params.id}`,
			{ auth: true, fetchFn: fetch }
		),
		platformConfig: apiFetch<PlatformConfig>('/api/superadmin/config', {
			auth: true,
			fetchFn: fetch
		}).catch(() => null)
	};
};
