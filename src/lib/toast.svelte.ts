export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export type ToastOptions = {
	title: string;
	description?: string;
	tone?: ToastTone;
	duration?: number;
	onClick?: () => void;
};

export type ToastItem = ToastOptions & {
	id: number;
	tone: ToastTone;
};

const MAX_TOASTS = 3;
let seq = 0;
let items = $state<ToastItem[]>([]);

function dismiss(id: number) {
	items = items.filter((t) => t.id !== id);
}

function push(opts: ToastOptions): number {
	const item: ToastItem = {
		...opts,
		tone: opts.tone ?? 'info',
		id: ++seq
	};
	items = [...items, item].slice(-MAX_TOASTS);
	return item.id;
}

const make =
	(tone: ToastTone) =>
	(title: string, description?: string, opts?: Pick<ToastOptions, 'duration' | 'onClick'>) =>
		push({ title, description, tone, ...opts });

type ToastApi = ((opts: ToastOptions) => number) & {
	success: (
		title: string,
		description?: string,
		opts?: Pick<ToastOptions, 'duration' | 'onClick'>
	) => number;
	error: (
		title: string,
		description?: string,
		opts?: Pick<ToastOptions, 'duration' | 'onClick'>
	) => number;
	warning: (
		title: string,
		description?: string,
		opts?: Pick<ToastOptions, 'duration' | 'onClick'>
	) => number;
	info: (
		title: string,
		description?: string,
		opts?: Pick<ToastOptions, 'duration' | 'onClick'>
	) => number;
	dismiss: (id: number) => void;
	readonly items: ToastItem[];
};

const toastBase = Object.assign((opts: ToastOptions) => push(opts), {
	success: make('success'),
	error: make('error'),
	warning: make('warning'),
	info: make('info'),
	dismiss
});

Object.defineProperty(toastBase, 'items', {
	get() {
		return items;
	},
	enumerable: true
});

export const toast = toastBase as ToastApi;
