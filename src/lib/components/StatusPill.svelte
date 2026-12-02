<script lang="ts">
	import type { OrderStatus } from '$lib/types';

	let { status }: { status: OrderStatus } = $props();

	const MAP: Record<OrderStatus, { label: string; tone: string; dot: string }> = {
		waiting: {
			label: 'Tunggu Konfirmasi',
			tone: 'bg-waiting-soft text-waiting',
			dot: 'bg-waiting'
		},
		cooking: {
			label: 'Sedang Dikerjakan',
			tone: 'bg-cooking-soft text-cooking',
			dot: 'bg-cooking'
		},
		done: {
			label: 'Selesai',
			tone: 'bg-done-soft text-done',
			dot: 'bg-done'
		},
		cancelled: {
			label: 'Dibatalkan',
			tone: 'bg-primary/10 text-primary-strong',
			dot: 'bg-primary'
		}
	};

	let s = $derived(MAP[status]);
</script>

<span
	class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap {s.tone}"
>
	<span class="size-1.5 rounded-full {s.dot}" aria-hidden="true"></span>
	{s.label}
</span>
