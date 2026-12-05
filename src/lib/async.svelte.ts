import { untrack } from 'svelte';

export type AsyncResource<T> = {
	readonly data: T | undefined;
	readonly error: unknown;
	readonly loading: boolean;
	readonly refreshing: boolean;
	mutate: (updater: (prev: T) => T) => void;
};

/**
 * Wraps a streamed SvelteKit Promise from `load()` so that:
 * - Initial load or filter change (`filterKey` changes) sets `loading = true` (shows skeleton).
 * - Targeted `invalidate(...)` from action buttons or WebSocket events keeps existing `data`
 *   rendered (`loading = false`, `refreshing = true`) and swaps in fresh data silently.
 */
export function createAsyncResource<T>(
	getPromise: () => Promise<T>,
	getFilterKey: () => string = () => ''
): AsyncResource<T> {
	let data = $state<T | undefined>(undefined);
	let error = $state<unknown>(undefined);
	let loading = $state(true);
	let refreshing = $state(false);
	let lastFilterKey: string | undefined = undefined;
	let lastPromise: Promise<T> | undefined = undefined;
	let seq = 0;

	$effect(() => {
		const promise = getPromise();
		const filterKey = getFilterKey();

		untrack(() => {
			if (promise === lastPromise && lastFilterKey === filterKey) {
				return;
			}
			lastPromise = promise;
			const isFilterOrInitial = data === undefined || lastFilterKey !== filterKey;
			lastFilterKey = filterKey;

			if (isFilterOrInitial) {
				loading = true;
				error = undefined;
			} else {
				refreshing = true;
			}

			const mySeq = ++seq;
			promise
				.then((res) => {
					if (mySeq !== seq) return;
					data = res;
					error = undefined;
					loading = false;
					refreshing = false;
				})
				.catch((err) => {
					if (mySeq !== seq) return;
					error = err;
					loading = false;
					refreshing = false;
				});
		});
	});

	return {
		get data() {
			return data;
		},
		get error() {
			return error;
		},
		get loading() {
			return loading;
		},
		get refreshing() {
			return refreshing;
		},
		mutate(updater: (prev: T) => T) {
			if (data === undefined) return;
			seq++;
			data = updater(data);
			error = undefined;
			loading = false;
			refreshing = false;
		}
	};
}
