import { dateTimeOf, orderCommissionDetail, rupiah } from './format';
import type { Order } from './types';

function lineLabel(line: { name: string; addons: { name: string }[] }): string {
	return line.addons.length > 0
		? `${line.name} (+ ${line.addons.map((a) => a.name).join(', ')})`
		: line.name;
}

/** Menggambar struk ringkas ke canvas lalu mengunduhnya sebagai PNG. */
export function downloadReceiptPng(
	order: Order,
	storeName = 'DADAR MERCON',
	feeOpts?: { feePerQty?: number; freeThreshold?: number; isTrial?: boolean }
) {
	const comm = orderCommissionDetail(order.lines, {
		status: order.status,
		feePerQty: feeOpts?.feePerQty,
		freeThreshold: feeOpts?.freeThreshold,
		isTrial: feeOpts?.isTrial
	});
	const W = 600;
	const pad = 36;
	const rows = order.lines.length;
	const H = 480 + rows * 44 + (order.note ? 40 : 0);
	const dpr = 2;
	const c = document.createElement('canvas');
	c.width = W * dpr;
	c.height = H * dpr;
	const g = c.getContext('2d');
	if (!g) return;

	g.scale(dpr, dpr);
	g.fillStyle = '#ffffff';
	g.fillRect(0, 0, W, H);
	g.fillStyle = '#450a0a';
	g.fillRect(0, 0, W, 96);
	g.fillStyle = '#fbbf24';
	g.font = '700 28px system-ui, sans-serif';
	g.textBaseline = 'middle';
	g.fillText(storeName.toUpperCase().slice(0, 22), pad, 48);
	g.fillStyle = '#ffffff';
	g.font = '600 14px system-ui, sans-serif';
	g.textAlign = 'right';
	g.fillText('Struk Pesanan', W - pad, 48);
	g.textAlign = 'left';

	let y = 148;
	g.fillStyle = '#6b7280';
	g.font = '600 14px system-ui, sans-serif';
	g.fillText('KODE ORDER', pad, y);
	g.fillStyle = '#450a0a';
	g.font = '800 48px system-ui, sans-serif';
	g.fillText(`#${order.ref}`, pad, y + 42);
	y += 96;
	g.fillStyle = '#111827';
	g.font = '600 17px system-ui, sans-serif';
	g.fillText(`${order.customer_name}${order.table_id ? ` · Meja ${order.table_id}` : ''}`, pad, y);
	g.fillStyle = '#6b7280';
	g.font = '500 14px system-ui, sans-serif';
	g.fillText(dateTimeOf(order.created_at), pad, y + 24);
	y += 60;
	g.strokeStyle = '#d1d5db';
	g.setLineDash([6, 5]);
	g.beginPath();
	g.moveTo(pad, y);
	g.lineTo(W - pad, y);
	g.stroke();
	y += 30;
	g.setLineDash([]);

	for (const l of order.lines) {
		g.fillStyle = '#111827';
		g.font = '600 16px system-ui, sans-serif';
		g.textAlign = 'left';
		g.fillText(`${l.qty}× ${lineLabel(l)}`.slice(0, 40), pad, y);
		g.textAlign = 'right';
		g.fillText(rupiah(l.price_cents * l.qty), W - pad, y);
		y += 44;
	}

	g.textAlign = 'left';
	if (order.note) {
		g.fillStyle = '#6b7280';
		g.font = '500 14px system-ui, sans-serif';
		g.fillText(`Catatan: ${order.note}`.slice(0, 60), pad, y - 8);
		y += 32;
	}
	g.setLineDash([6, 5]);
	g.beginPath();
	g.moveTo(pad, y - 12);
	g.lineTo(W - pad, y - 12);
	g.stroke();
	g.setLineDash([]);
	y += 18;
	g.fillStyle = '#4b5563';
	g.font = '600 14px system-ui, sans-serif';
	g.textAlign = 'left';
	g.fillText('Subtotal', pad, y);
	g.textAlign = 'right';
	g.fillText(rupiah(order.total_cents), W - pad, y);
	y += 24;
	g.textAlign = 'left';
	g.fillText('Biaya Komisi', pad, y);
	g.textAlign = 'right';
	g.fillText(comm.customerValueLabel, W - pad, y);
	y += 30;
	g.textAlign = 'left';
	g.fillStyle = '#111827';
	g.font = '800 22px system-ui, sans-serif';
	g.fillText('Total', pad, y);
	g.textAlign = 'right';
	g.fillText(rupiah(order.total_cents), W - pad, y);
	g.textAlign = 'center';
	g.fillStyle = '#6b7280';
	g.font = '500 13px system-ui, sans-serif';
	g.fillText('Simpan struk ini untuk bukti pengambilan & klaim refund.', W / 2, H - 28);

	c.toBlob((b) => {
		if (!b) return;
		const a = document.createElement('a');
		a.href = URL.createObjectURL(b);
		a.download = `struk-${order.ref}.png`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 2000);
	}, 'image/png');
}
