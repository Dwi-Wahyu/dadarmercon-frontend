import type { Addon, MenuItem } from './types';

export const LOW_STOCK = 5;

export type StockUsage = {
	menu: Record<string, number>;
	addon: Record<string, number>;
};

export type StockShortage = {
	id: string;
	kind: 'menu' | 'addon';
	name: string;
	needed: number;
	available: number;
};

export interface StockLineInput {
	menuItem: Pick<MenuItem, 'id' | 'name' | 'available' | 'stock' | 'track_daily_stock'>;
	addons: Pick<Addon, 'id' | 'name' | 'available' | 'stock' | 'track_daily_stock' | 'shared_stock_role'>[];
	qty: number;
}

export const isItemTracked = (it: { track_daily_stock?: boolean; stock?: number | null }) =>
	it.track_daily_stock ?? (it.stock !== null && it.stock !== undefined);

export const isItemSoldOut = (it: {
	available: boolean;
	track_daily_stock?: boolean;
	stock?: number | null;
}) => !it.available || (isItemTracked(it) && (it.stock ?? 0) <= 0);

export const lowStockLabel = (n: number): number | null =>
	Number.isFinite(n) && n >= 1 && n <= LOW_STOCK ? n : null;

/**
 * Hitung pemakaian stok seluruh baris pesanan/keranjang.
 * Add-on Nasi/Telur (shared_stock_role: 'rice' | 'egg') memotong stok Menu Utama (Nastel):
 * porsi per baris = max(1 + jumlahNasi, 1 + jumlahTelur) * qty.
 */
export function calculateLinesStockUsage(lines: StockLineInput[]): StockUsage {
	const usage: StockUsage = { menu: {}, addon: {} };
	for (const line of lines) {
		if (line.qty <= 0) continue;
		let rice = 0;
		let egg = 0;
		for (const addon of line.addons) {
			if (addon.shared_stock_role === 'rice') rice += 1;
			else if (addon.shared_stock_role === 'egg') egg += 1;
			else if (isItemTracked(addon)) {
				usage.addon[addon.id] = (usage.addon[addon.id] ?? 0) + line.qty;
			}
		}
		if (isItemTracked(line.menuItem)) {
			const portions = Math.max(1 + rice, 1 + egg) * line.qty;
			usage.menu[line.menuItem.id] = (usage.menu[line.menuItem.id] ?? 0) + portions;
		}
	}
	return usage;
}

export function computeStockHelper(
	lines: StockLineInput[],
	menus: MenuItem[],
	addons: Addon[]
) {
	const usage = calculateLinesStockUsage(lines);
	const findMenu = (id: string) => menus.find((m) => m.id === id);
	const findAddon = (id: string) => addons.find((a) => a.id === id);

	const out = (kind: 'menu' | 'addon', id: string): boolean => {
		const it = kind === 'menu' ? findMenu(id) : findAddon(id);
		return it ? isItemSoldOut(it) : false;
	};

	const left = (kind: 'menu' | 'addon', id: string): number => {
		const it = kind === 'menu' ? findMenu(id) : findAddon(id);
		if (!it) return Infinity;
		if (isItemSoldOut(it)) return 0;
		if (!isItemTracked(it) || it.stock === null || it.stock === undefined) return Infinity;
		return Math.max(0, it.stock - (usage[kind][id] ?? 0));
	};

	const room = (menuId: string, addonIds: string[]): number => {
		const menuItem = findMenu(menuId);
		if (!menuItem || out('menu', menuId)) return 0;
		const chosenAddons: Addon[] = [];
		for (const aid of addonIds) {
			const a = findAddon(aid);
			if (!a || out('addon', aid)) return 0;
			chosenAddons.push(a);
		}
		const perUnit = calculateLinesStockUsage([{ menuItem, addons: chosenAddons, qty: 1 }]);
		let maxQty = Infinity;
		for (const [id, need] of Object.entries(perUnit.menu)) {
			if (need > 0) maxQty = Math.min(maxQty, Math.floor(left('menu', id) / need));
		}
		for (const [id, need] of Object.entries(perUnit.addon)) {
			if (need > 0) maxQty = Math.min(maxQty, Math.floor(left('addon', id) / need));
		}
		return maxQty;
	};

	return { out, left, room, usage };
}

export function validateLinesStock(
	lines: StockLineInput[],
	menus: MenuItem[],
	addons: Addon[]
): { valid: boolean; shortages: StockShortage[] } {
	const needs = calculateLinesStockUsage(lines);
	const shortages: StockShortage[] = [];

	for (const [id, needed] of Object.entries(needs.menu)) {
		const m = menus.find((x) => x.id === id);
		if (m && isItemTracked(m) && m.stock !== null && m.stock !== undefined && m.stock < needed) {
			shortages.push({
				id,
				kind: 'menu',
				name: m.name,
				needed,
				available: Math.max(0, m.stock)
			});
		}
	}

	for (const [id, needed] of Object.entries(needs.addon)) {
		const a = addons.find((x) => x.id === id);
		if (a && isItemTracked(a) && a.stock !== null && a.stock !== undefined && a.stock < needed) {
			shortages.push({
				id,
				kind: 'addon',
				name: a.name,
				needed,
				available: Math.max(0, a.stock)
			});
		}
	}

	return { valid: shortages.length === 0, shortages };
}
