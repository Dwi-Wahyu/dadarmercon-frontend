import { invalidate } from '$app/navigation';

let timer: ReturnType<typeof setTimeout> | undefined;

// Gabungkan banyak event stok menjadi satu refetch, dengan jeda acak agar klien tidak serentak.
export function scheduleMenuRefresh() {
	if (timer !== undefined) return;
	const delay = 500 + Math.random() * 2500;
	timer = setTimeout(() => {
		timer = undefined;
		invalidate('app:menu');
	}, delay);
}
