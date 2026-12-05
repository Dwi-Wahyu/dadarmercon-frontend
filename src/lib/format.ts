import type { BusinessHour } from './types';

const idrFormatter = new Intl.NumberFormat('id-ID', {
	style: 'currency',
	currency: 'IDR',
	minimumFractionDigits: 0,
	maximumFractionDigits: 0
});

export function rupiah(amount: number): string {
	return idrFormatter.format(amount);
}

export function queueLabel(q: number): string {
	return String(q).padStart(3, '0');
}

export function timeOf(ts: number): string {
	return new Intl.DateTimeFormat('id-ID', {
		hour: '2-digit',
		minute: '2-digit'
	}).format(ts);
}

export function dateTimeOf(ts: number): string {
	return new Intl.DateTimeFormat('id-ID', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	}).format(ts);
}

export function dateOnly(ts: number): string {
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	}).format(ts);
}

export function ago(ts: number, now = Date.now()): string {
	const m = Math.floor((now - ts) / 60000);
	if (m < 1) return 'baru saja';
	if (m < 60) return `${m} mnt lalu`;
	return `${Math.floor(m / 60)} jam lalu`;
}

export function countdownLabel(targetMs: number, now = Date.now()): string {
	const diff = Math.max(0, Math.floor((targetMs - now) / 1000));
	const m = Math.floor(diff / 60);
	const s = diff % 60;
	return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function dayName(dayOfWeek: number): string {
	return DAY_NAMES[dayOfWeek] ?? '';
}

export function getStoreOpenStatus(
	hours: BusinessHour[],
	openMode: 'auto' | 'open' | 'closed' = 'auto',
	closedNote = '',
	nowDate = new Date()
): { open: boolean; label: string; todayRow?: BusinessHour } {
	if (openMode === 'open') {
		return { open: true, label: 'Buka sekarang (manual)' };
	}
	if (openMode === 'closed') {
		return { open: false, label: closedNote.trim() || 'Kedai sedang tutup sementara' };
	}

	// Convert to Asia/Jakarta (UTC+7)
	const utcMs = nowDate.getTime() + nowDate.getTimezoneOffset() * 60_000;
	const wib = new Date(utcMs + 7 * 3600_000);
	const dow = wib.getDay();
	const row = hours.find((h) => h.day_of_week === dow);
	if (!row || row.is_closed || !row.open_time || !row.close_time) {
		return { open: false, label: 'Hari ini tutup', todayRow: row };
	}

	const [oh, om] = row.open_time.split(':').map(Number);
	const [ch, cm] = row.close_time.split(':').map(Number);
	const curMins = wib.getHours() * 60 + wib.getMinutes();
	const openMins = oh * 60 + om;
	const closeMins = ch * 60 + cm;

	if (curMins >= openMins && curMins < closeMins) {
		return {
			open: true,
			label: `Buka s/d ${row.close_time} WIB`,
			todayRow: row
		};
	}
	if (curMins < openMins) {
		return {
			open: false,
			label: `Buka pukul ${row.open_time} WIB`,
			todayRow: row
		};
	}
	return {
		open: false,
		label: `Sudah tutup (${row.close_time} WIB)`,
		todayRow: row
	};
}

export function tableLabel(tableId: string): string {
	if (!tableId) return '';
	const [floor, num] = tableId.split('-');
	if (!floor || !num) return tableId;
	return `Lt.${floor} Meja ${num}`;
}

export function wibYmd(tsMsOrDate: number | Date = new Date()): string {
	const d = typeof tsMsOrDate === 'number' ? new Date(tsMsOrDate) : tsMsOrDate;
	const utcMs = d.getTime() + d.getTimezoneOffset() * 60_000;
	const wib = new Date(utcMs + 7 * 3600_000);
	const y = wib.getFullYear();
	const m = String(wib.getMonth() + 1).padStart(2, '0');
	const day = String(wib.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export function isSameWibDay(tsMs: number, refMs = Date.now()): boolean {
	return wibYmd(tsMs) === wibYmd(refMs);
}

export function waHref(waNumber: string, text: string): string {
	const cleaned = waNumber.replace(/[^0-9]/g, '');
	return `https://wa.me/${cleaned}?text=${encodeURIComponent(text)}`;
}

export interface CommissionDetail {
	qty: number;
	feePerQty: number;
	freeThreshold: number;
	isTrial: boolean;
	isFreeQty: boolean;
	isCancelled: boolean;
	rawFeeCents: number;
	effectiveFeeCents: number;
	customerValueLabel: string;
	ownerValueLabel: string;
}

export function orderCommissionDetail(
	lines: { qty: number }[],
	opts?: {
		status?: string;
		feePerQty?: number;
		freeThreshold?: number;
		isTrial?: boolean;
	}
): CommissionDetail {
	const qty = lines.reduce((s, l) => s + l.qty, 0);
	const feePerQty = opts?.feePerQty ?? 500;
	const freeThreshold = opts?.freeThreshold ?? 5;
	const isTrial = opts?.isTrial ?? false;
	const isCancelled = opts?.status === 'cancelled';
	const isFreeQty = qty > freeThreshold;
	const rawFeeCents = isCancelled || isFreeQty ? 0 : qty * feePerQty;
	const effectiveFeeCents = isTrial ? 0 : rawFeeCents;

	const customerValueLabel = isCancelled
		? 'Rp0 (Dibatalkan)'
		: isFreeQty
			? `Gratis (>${freeThreshold} item)`
			: isTrial
				? `Rp0 (Trial · Sim. ${rupiah(rawFeeCents)})`
				: `Rp0 (Kedai ${rupiah(rawFeeCents)})`;

	const ownerValueLabel = isCancelled
		? 'Rp0 (Dibatalkan)'
		: isFreeQty
			? `Gratis (>${freeThreshold} item)`
			: isTrial
				? `Rp0 (Trial · Sim. ${rupiah(rawFeeCents)})`
				: `${rupiah(rawFeeCents)} (${qty}× ${rupiah(feePerQty)})`;

	return {
		qty,
		feePerQty,
		freeThreshold,
		isTrial,
		isFreeQty,
		isCancelled,
		rawFeeCents,
		effectiveFeeCents,
		customerValueLabel,
		ownerValueLabel
	};
}
