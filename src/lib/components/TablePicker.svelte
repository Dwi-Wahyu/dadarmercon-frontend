<script lang="ts">
	import type { FloorPlan } from '$lib/types';
	import FloorPlanSvg from './FloorPlan.svelte';
	import { tableLabel } from '$lib/format';
	import { MapPin, X } from 'lucide-svelte';

	let {
		floors,
		value = '',
		onChange
	}: {
		floors: FloorPlan[];
		value: string;
		onChange: (tableId: string) => void;
	} = $props();

	let openModal = $state(false);
	let activeFloorId = $state(1);

	$effect(() => {
		if (value.startsWith('2-')) activeFloorId = 2;
		else if (value.startsWith('1-')) activeFloorId = 1;
	});

	let activeFloor = $derived(floors.find((f) => f.id === activeFloorId) ?? floors[0]);
	let selectedNum = $derived(
		value && value.startsWith(`${activeFloorId}-`) ? Number(value.split('-')[1]) : null
	);

	function selectTable(num: number) {
		onChange(`${activeFloorId}-${num}`);
		openModal = false;
	}
</script>

<div class="flex flex-col gap-2">
	<button
		type="button"
		onclick={() => (openModal = true)}
		class="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border-2 border-border bg-card px-4 text-left transition-colors hover:border-primary/50"
	>
		<span class="flex items-center gap-2">
			<MapPin class="size-4 text-primary" />
			<span class="font-semibold {value ? 'text-foreground' : 'text-muted-foreground'}">
				{value ? tableLabel(value) : 'Pilih meja di denah kantin'}
			</span>
		</span>
		<span class="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
			{value ? 'Ganti' : 'Buka Denah'}
		</span>
	</button>
</div>

{#if openModal && activeFloor}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Pilih Meja di Denah Kantin"
	>
		<div
			class="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl"
		>
			<div class="flex items-center justify-between border-b border-border px-4 py-3">
				<div>
					<h2 class="font-display text-lg font-bold">Pilih Meja Kantin</h2>
					<p class="text-xs text-muted-foreground">Ketuk nomor meja tempat kamu duduk</p>
				</div>
				<button
					type="button"
					onclick={() => (openModal = false)}
					class="grid size-10 place-items-center rounded-xl hover:bg-muted"
					aria-label="Tutup denah"
				>
					<X class="size-5" />
				</button>
			</div>

			<div class="flex gap-2 border-b border-border bg-background px-4 py-2">
				{#each floors as fl}
					<button
						type="button"
						onclick={() => (activeFloorId = fl.id)}
						class="rounded-xl px-4 py-1.5 text-sm font-bold transition-colors {activeFloorId ===
						fl.id
							? 'bg-primary text-on-primary'
							: 'bg-card text-foreground ring-1 ring-border'}"
					>
						{fl.label}
					</button>
				{/each}
			</div>

			<div class="flex-1 overflow-auto bg-[#fbf7f6] p-3">
				<div class="mx-auto aspect-[4/3] w-full max-w-xl">
					<FloorPlanSvg floor={activeFloor} selected={selectedNum} onSelect={selectTable} />
				</div>
			</div>

			<div class="flex flex-wrap gap-1.5 border-t border-border bg-card px-4 py-3">
				{#each activeFloor.tables as t}
					{@const isSel = selectedNum === t.n}
					<button
						type="button"
						onclick={() => selectTable(t.n)}
						class="h-8 min-w-9 rounded-lg px-2 text-xs font-extrabold transition-colors {isSel
							? 'bg-primary text-on-primary'
							: 'bg-background text-foreground ring-1 ring-border hover:border-primary'}"
					>
						{t.n}
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}
