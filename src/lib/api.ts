import { browser } from '$app/environment';
import { authSession, clearAuthSession, setAuthSession } from './stores';
import { get } from 'svelte/store';

export class ApiError extends Error {
	status: number;
	code: string;

	constructor(message: string, status: number, code = 'ERROR') {
		super(message);
		this.status = status;
		this.code = code;
	}
}

async function authorizedFetch(
	path: string,
	options: RequestInit & { auth?: boolean; fetchFn?: typeof fetch } = {}
): Promise<Response> {
	const { auth = false, fetchFn = fetch, headers, ...rest } = options;
	const hdrs = new Headers(headers);

	if (!(rest.body instanceof FormData) && !hdrs.has('Content-Type') && rest.body) {
		hdrs.set('Content-Type', 'application/json');
	}

	if (auth && browser) {
		const session = get(authSession);
		if (session?.access_token) {
			hdrs.set('Authorization', `Bearer ${session.access_token}`);
		}
	}

	let res = await fetchFn(path, { ...rest, headers: hdrs, credentials: 'include' });

	if (res.status === 401 && auth && browser) {
		// Try refreshing session via HttpOnly cookie
		const refreshRes = await fetchFn('/api/auth/refresh', {
			method: 'POST',
			credentials: 'include'
		});
		if (refreshRes.ok) {
			const data = await refreshRes.json();
			setAuthSession(data);
			hdrs.set('Authorization', `Bearer ${data.access_token}`);
			res = await fetchFn(path, { ...rest, headers: hdrs, credentials: 'include' });
		} else {
			clearAuthSession();
		}
	}

	if (!res.ok) {
		let errMsg = `Request failed (${res.status})`;
		let code = 'ERROR';
		try {
			const errJson = await res.json();
			if (errJson?.error) errMsg = errJson.error;
			if (errJson?.code) code = errJson.code;
		} catch {
			// ignore parse error
		}
		throw new ApiError(errMsg, res.status, code);
	}

	return res;
}

export async function apiFetch<T>(
	path: string,
	options: RequestInit & { auth?: boolean; fetchFn?: typeof fetch } = {}
): Promise<T> {
	const res = await authorizedFetch(path, options);
	return res.json() as Promise<T>;
}

/** Downloads a binary file (e.g., Excel export) using authenticated fetch with token refresh. */
export async function apiDownloadBlob(
	path: string,
	options: RequestInit & { auth?: boolean; fetchFn?: typeof fetch } = {}
): Promise<{ blob: Blob; filename?: string }> {
	const res = await authorizedFetch(path, { auth: true, ...options });
	const disposition = res.headers.get('content-disposition') ?? '';
	const match = /filename="?([^";]+)"?/i.exec(disposition);
	return {
		blob: await res.blob(),
		filename: match?.[1]
	};
}

export async function uploadFileToPresignedUrl(
	uploadUrl: string,
	file: File | Blob,
	contentType: string
): Promise<void> {
	let res: Response;
	try {
		res = await fetch(uploadUrl, {
			method: 'PUT',
			headers: {
				'Content-Type': contentType
			},
			body: file
		});
	} catch {
		throw new Error(
			'Gagal mengunggah file ke Cloudflare R2 (diblokir CORS atau kredensial/izin R2 ditolak). Periksa R2 API Token (Object Read & Write) dan CORS bucket.'
		);
	}
	if (!res.ok) {
		throw new Error(`Gagal mengunggah file ke bucket (${res.status})`);
	}
}
