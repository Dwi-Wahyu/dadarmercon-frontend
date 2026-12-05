import { browser } from '$app/environment';
import { writable, derived, get } from 'svelte/store';
import type { Addon, Fulfillment, MenuItem, Order, UserRole } from './types';

export interface CartLine {
	key: string; // menu_item_id + sorted addon_ids
	menuItem: MenuItem;
	addons: Addon[];
	qty: number;
}

export interface DraftOrder {
	customerName: string;
	tableId: string;
	fulfillment: Fulfillment;
	note: string;
}

export interface AuthSession {
	access_token: string;
	role: UserRole;
	username: string;
	expires_in: number;
}

function loadJson<T>(key: string, fallback: T): T {
	if (!browser) return fallback;
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function saveJson<T>(key: string, value: T) {
	if (!browser) return;
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// ignore quota errors
	}
}

// Cart
const CART_KEY = 'dm_cart_v1';
export const cartLines = writable<CartLine[]>(loadJson<CartLine[]>(CART_KEY, []));
cartLines.subscribe((v) => saveJson(CART_KEY, v));

export const cartCount = derived(cartLines, ($lines) =>
	$lines.reduce((sum, l) => sum + l.qty, 0)
);

export const cartTotalCents = derived(cartLines, ($lines) =>
	$lines.reduce((sum, l) => {
		const unit = l.menuItem.price_cents + l.addons.reduce((a, x) => a + x.price_cents, 0);
		return sum + unit * l.qty;
	}, 0)
);

export function buildCartKey(menuItemId: string, addonIds: string[]): string {
	const sorted = [...addonIds].sort();
	return sorted.length ? `${menuItemId}+${sorted.join(',')}` : menuItemId;
}

export function addToCart(menuItem: MenuItem, addons: Addon[], qty = 1) {
	const key = buildCartKey(
		menuItem.id,
		addons.map((a) => a.id)
	);
	cartLines.update((lines) => {
		const idx = lines.findIndex((l) => l.key === key);
		if (idx >= 0) {
			const updated = [...lines];
			updated[idx] = { ...updated[idx], qty: updated[idx].qty + qty };
			return updated;
		}
		return [...lines, { key, menuItem, addons, qty }];
	});
}

export function setCartQty(key: string, qty: number) {
	cartLines.update((lines) => {
		if (qty <= 0) return lines.filter((l) => l.key !== key);
		return lines.map((l) => (l.key === key ? { ...l, qty } : l));
	});
}

export function clearCart() {
	cartLines.set([]);
}

export function reorderFromOrder(
	order: {
		lines: { variant_key: string; qty: number }[];
		customer_name?: string;
		table_id?: string;
		fulfillment?: Fulfillment;
	},
	menus: MenuItem[],
	addons: Addon[]
) {
	const next: CartLine[] = [];
	for (const line of order.lines) {
		const [menuSlug, ...addonSlugs] = line.variant_key.split('+');
		const menuItem = menus.find((m) => m.slug === menuSlug);
		if (!menuItem || !menuItem.available) continue;
		const lineAddons = addonSlugs
			.map((s) => addons.find((a) => a.slug === s))
			.filter((a): a is Addon => Boolean(a && a.available));
		const key = buildCartKey(
			menuItem.id,
			lineAddons.map((a) => a.id)
		);
		const existing = next.find((x) => x.key === key);
		if (existing) {
			existing.qty += line.qty;
		} else {
			next.push({ key, menuItem, addons: lineAddons, qty: line.qty });
		}
	}
	if (next.length > 0) {
		cartLines.set(next);
	}
	if (order.customer_name || order.table_id || order.fulfillment) {
		draftOrder.update((d) => ({
			...d,
			customerName: order.customer_name || d.customerName,
			tableId: order.table_id ?? d.tableId,
			fulfillment: order.fulfillment || d.fulfillment
		}));
	}
}

// Draft Order / Temporary Customer Profile (persisted in localStorage across guest sessions)
const DRAFT_KEY = 'dm_draft_v1';
const DEFAULT_DRAFT: DraftOrder = {
	customerName: '',
	tableId: '',
	fulfillment: 'delivery',
	note: ''
};
export const draftOrder = writable<DraftOrder>(loadJson<DraftOrder>(DRAFT_KEY, DEFAULT_DRAFT));
draftOrder.subscribe((v) => saveJson(DRAFT_KEY, v));

export function setTableFromQr(tableId: string) {
	if (!tableId) return;
	draftOrder.update((d) => ({
		...d,
		tableId,
		fulfillment: 'delivery'
	}));
}

export function clearDraftNote() {
	draftOrder.update((d) => ({ ...d, note: '' }));
}

// Guest Order History & Cached Snapshots on this device
const HISTORY_KEY = 'dm_my_orders_v1';
const GUEST_ORDERS_KEY = 'dm_guest_orders_v1';

export const myOrderIds = writable<string[]>(loadJson<string[]>(HISTORY_KEY, []));
myOrderIds.subscribe((v) => saveJson(HISTORY_KEY, v));

export const guestOrders = writable<Record<string, Order>>(
	loadJson<Record<string, Order>>(GUEST_ORDERS_KEY, {})
);
guestOrders.subscribe((v) => saveJson(GUEST_ORDERS_KEY, v));

export function pushMyOrderId(id: string) {
	myOrderIds.update((ids) => {
		const next = [id, ...ids.filter((x) => x !== id)].slice(0, 50);
		return next;
	});
}

function pruneGuestOrders(map: Record<string, Order>, ids: string[]): Record<string, Order> {
	const allowed = new Set(ids);
	const next: Record<string, Order> = {};
	for (const id of ids) {
		if (map[id]) next[id] = map[id];
	}
	for (const [k, v] of Object.entries(map)) {
		if (allowed.has(k)) next[k] = v;
	}
	return next;
}

export function upsertGuestOrder(order: Order) {
	pushMyOrderId(order.id);
	const ids = get(myOrderIds);
	guestOrders.update((prev) => pruneGuestOrders({ ...prev, [order.id]: order }, ids));
}

export function upsertGuestOrders(orders: Order[]) {
	if (orders.length === 0) return;
	myOrderIds.update((ids) => {
		const seen = new Set(ids);
		const added = orders.map((o) => o.id).filter((id) => !seen.has(id));
		return [...added, ...ids].slice(0, 50);
	});
	const ids = get(myOrderIds);
	guestOrders.update((prev) => {
		const merged = { ...prev };
		for (const ord of orders) {
			merged[ord.id] = ord;
		}
		return pruneGuestOrders(merged, ids);
	});
}

export function clearGuestSession() {
	cartLines.set([]);
	draftOrder.set({ ...DEFAULT_DRAFT });
	myOrderIds.set([]);
	guestOrders.set({});
}

export const historyGuestOrders = derived([myOrderIds, guestOrders], ([$ids, $map]) =>
	$ids
		.map((id) => $map[id])
		.filter((o): o is Order => Boolean(o))
		.sort((a, b) => b.created_at - a.created_at)
);

export const activeGuestOrders = derived(historyGuestOrders, ($orders) =>
	$orders.filter((o) => o.status === 'waiting' || o.status === 'cooking')
);

// Cross-tab guest storage synchronization
if (browser) {
	window.addEventListener('storage', (ev) => {
		if (!ev.key) return;
		if (ev.key === CART_KEY) cartLines.set(loadJson<CartLine[]>(CART_KEY, []));
		if (ev.key === DRAFT_KEY) draftOrder.set(loadJson<DraftOrder>(DRAFT_KEY, DEFAULT_DRAFT));
		if (ev.key === HISTORY_KEY) myOrderIds.set(loadJson<string[]>(HISTORY_KEY, []));
		if (ev.key === GUEST_ORDERS_KEY) {
			guestOrders.set(loadJson<Record<string, Order>>(GUEST_ORDERS_KEY, {}));
		}
	});
}

// Auth Session (Owner / Kasir / Superadmin)
const AUTH_KEY = 'dm_auth_v1';
export const authSession = writable<AuthSession | null>(loadJson<AuthSession | null>(AUTH_KEY, null));

export function setAuthSession(session: AuthSession) {
	authSession.set(session);
	saveJson(AUTH_KEY, session);
}

export function clearAuthSession() {
	authSession.set(null);
	if (browser) localStorage.removeItem(AUTH_KEY);
}

// UI state for Owner Manajemen Order Focus Mode (hides top header + mobile bottom bar)
export const ownerFocusMode = writable<boolean>(false);
