export interface UploadRule {
	allowedMimes: readonly string[];
	maxBytes: number;
	label: string;
}

export const UPLOAD_RULES = {
	menuProduct: {
		allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
		maxBytes: 2 * 1024 * 1024,
		label: 'JPG, PNG, atau WebP (maks 2 MB)'
	},
	storeQris: {
		allowedMimes: ['image/png'],
		maxBytes: 512 * 1024,
		label: 'PNG (maks 512 KB)'
	},
	orderProof: {
		allowedMimes: ['image/jpeg', 'image/png'],
		maxBytes: 5 * 1024 * 1024,
		label: 'JPG atau PNG (maks 5 MB)'
	},
	disputeProof: {
		allowedMimes: ['image/jpeg', 'image/png'],
		maxBytes: 5 * 1024 * 1024,
		label: 'JPG atau PNG (maks 5 MB)'
	},
	billingProof: {
		allowedMimes: ['image/jpeg', 'image/png', 'application/pdf'],
		maxBytes: 3 * 1024 * 1024,
		label: 'JPG, PNG, atau PDF (maks 3 MB)'
	}
} as const satisfies Record<string, UploadRule>;

function formatLimit(maxBytes: number): string {
	return maxBytes >= 1024 * 1024
		? `${Math.round(maxBytes / (1024 * 1024))} MB`
		: `${Math.round(maxBytes / 1024)} KB`;
}

export function validateUploadFile(file: File | Blob, rule: UploadRule): string | null {
	const mime = file.type.trim().toLowerCase();
	if (!mime || !rule.allowedMimes.includes(mime)) {
		return `Format file tidak didukung. Gunakan ${rule.label}.`;
	}
	if (file.size <= 0) {
		return 'File kosong atau rusak.';
	}
	if (file.size > rule.maxBytes) {
		return `Ukuran file maksimal ${formatLimit(rule.maxBytes)}.`;
	}
	return null;
}

export async function prepareUploadImage(
	file: File,
	opts: { maxDim?: number; targetMime?: 'image/webp' | 'image/jpeg' | 'image/png'; quality?: number } = {}
): Promise<{ blob: Blob; contentType: string }> {
	const { maxDim = 1400, targetMime, quality = 0.85 } = opts;

	if (file.size <= 0) {
		throw new Error('File kosong atau rusak.');
	}

	// If PDF or small PNG/already fits and no conversion requested
	if (file.type === 'application/pdf') {
		return { blob: file, contentType: file.type };
	}

	const mime =
		targetMime ??
		(file.type === 'image/png'
			? 'image/png'
			: file.type === 'image/webp'
				? 'image/webp'
				: 'image/jpeg');

	const url = URL.createObjectURL(file);
	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error('Gagal membaca file gambar. Pastikan file tidak rusak.'));
			el.src = url;
		});

		const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
		if (scale === 1 && file.type === mime && file.size <= 1024 * 1024) {
			return { blob: file, contentType: mime };
		}

		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(img.width * scale));
		canvas.height = Math.max(1, Math.round(img.height * scale));
		const ctx = canvas.getContext('2d');
		if (!ctx) return { blob: file, contentType: file.type };
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob((b) => resolve(b), mime, quality)
		);
		if (!blob) return { blob: file, contentType: file.type };
		return { blob, contentType: blob.type || mime };
	} finally {
		URL.revokeObjectURL(url);
	}
}
