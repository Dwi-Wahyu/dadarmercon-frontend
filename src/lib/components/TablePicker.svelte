<script lang="ts">
	import type { FloorPlan } from '$lib/types';
	import PinchZoomMap from './PinchZoomMap.svelte';
	import { exitLandscape, isPortrait } from '$lib/landscape';
	import { Check, ChevronRight, MapPin, X } from 'lucide-svelte';

	let {
		floors,
		value = '',
		onChange,
		id = 'meja',
		invalid = false,
		open = $bindable(false),
		onOpenClick
	}: {
		floors: FloorPlan[];
		value: string;
		onChange: (tableId: string) => void;
		id?: string;
		invalid?: boolean;
		open?: boolean;
		onOpenClick?: () => void;
	} = $props();

	let activeFloorId = $state(2);
	let pickedFloor = $state<number | null>(null);
	let pickedNum = $state<number | null>(null);

	function parseVal(v: string): { floor: number; n: number } | null {
		const m = /^(\d+)-(\d+)$/.exec(v.trim());
		if (!m) return null;
		return { floor: Number(m[1]), n: Number(m[2]) };
	}

	const parsedValue = $derived(parseVal(value));
	const activeFloor = $derived(floors.find((f) => f.id === activeFloorId) ?? floors[0]);

	$effect(() => {
		if (open) {
			const p = parseVal(value);
			activeFloorId = p?.floor ?? 2;
			pickedFloor = p?.floor ?? null;
			pickedNum = p?.n ?? null;
		}
	});

	$effect(() => {
		if (!open) return;
		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') close();
		};
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('keydown', onKey);
			document.body.style.overflow = prevOverflow;
			exitLandscape();
		};
	});

	function handleTriggerClick() {
		if (onOpenClick) {
			onOpenClick();
		} else {
			open = true;
		}
	}

	function close() {
		open = false;
	}

	function confirmSelection() {
		if (pickedFloor !== null && pickedNum !== null) {
			onChange(`${pickedFloor}-${pickedNum}`);
			open = false;
		}
	}
</script>

<button
	{id}
	type="button"
	onclick={handleTriggerClick}
	aria-invalid={invalid}
	aria-describedby="{id}-msg"
	class="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 bg-card px-3 text-left transition-colors duration-150 hover:border-primary/50 {invalid
		? 'border-[#DC2626]'
		: value
			? 'border-primary'
			: 'border-border'}"
>
	<span
		class="grid size-10 shrink-0 place-items-center rounded-lg {value
			? 'bg-primary text-on-primary'
			: 'bg-primary/10 text-primary'}"
	>
		<MapPin class="size-5" aria-hidden="true" />
	</span>
	<span class="min-w-0 flex-1">
		{#if value}
			<span class="block font-display text-lg font-semibold">
				{parsedValue ? `Lantai ${parsedValue.floor} · Meja ${parsedValue.n}` : `Meja ${value}`}
			</span>
		{:else}
			<span class="block font-semibold text-muted-foreground">Pilih meja di denah</span>
		{/if}
	</span>
	<span class="inline-flex shrink-0 items-center gap-0.5 text-sm font-bold text-primary">
		{value ? 'Ganti' : 'Buka denah'}
		<ChevronRight class="size-4" aria-hidden="true" />
	</span>
</button>

{#if open && activeFloor}
	<div
		style={$isPortrait
			? 'position: fixed; top: 0; left: 100%; width: 100dvh; height: 100dvw; transform: rotate(90deg); transform-origin: top left;'
			: 'position: fixed; inset: 0;'}
		class="z-[60] flex bg-background"
		role="dialog"
		aria-modal="true"
		aria-labelledby="picker-title"
	>
		<div class="relative min-w-0 flex-1 overflow-hidden p-2">
			{#key activeFloor.id}
				<PinchZoomMap
					floor={activeFloor}
					rotated90={$isPortrait}
					selected={pickedFloor === activeFloor.id ? pickedNum : null}
					onSelect={(n) => {
						pickedFloor = activeFloor.id;
						pickedNum = n;
					}}
				/>
			{/key}
		</div>

		<aside
			class="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:w-64"
		>
			<div class="flex items-start justify-between gap-2">
				<div>
					<h2 id="picker-title" class="text-xl font-bold">Pilih Meja</h2>
					<p class="text-sm text-muted-foreground">Ketuk nomor meja di denah.</p>
				</div>
				<button
					type="button"
					onclick={close}
					class="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-primary/10"
					aria-label="Tutup denah"
				>
					<X class="size-5" aria-hidden="true" />
				</button>
			</div>

			<div
				class="grid grid-cols-2 gap-1 rounded-2xl bg-background p-1"
				role="tablist"
				aria-label="Pilih lantai"
			>
				{#each floors as f (f.id)}
					<button
						type="button"
						role="tab"
						aria-selected={activeFloorId === f.id}
						onclick={() => (activeFloorId = f.id)}
						class="min-h-11 rounded-xl px-2 font-display font-semibold whitespace-nowrap transition-colors {activeFloorId ===
						f.id
							? 'bg-foreground text-white'
							: 'text-foreground hover:bg-primary/10'}"
					>
						{f.label}
					</button>
				{/each}
			</div>

			<div
				class="rounded-2xl p-3 {pickedFloor !== null && pickedNum !== null
					? 'bg-primary text-on-primary'
					: 'border-2 border-dashed border-border'}"
				aria-live="polite"
			>
				<p
					class="text-xs font-bold {pickedFloor !== null && pickedNum !== null
						? 'text-on-primary/80'
						: 'text-muted-foreground'}"
				>
					Meja dipilih
				</p>
				{#if pickedFloor !== null && pickedNum !== null}
					<p class="font-display text-2xl leading-tight font-bold">
						Lt {pickedFloor} · Meja {pickedNum}
					</p>
				{:else}
					<p class="font-display text-lg font-semibold text-muted-foreground">Belum ada</p>
				{/if}
			</div>

			<ul class="space-y-2 text-xs font-semibold text-muted-foreground [@media(max-height:400px)]:hidden">
				<li class="flex items-center gap-2">
					<span class="h-3 w-5 rounded-sm border border-foreground bg-white" aria-hidden="true"></span>
					Meja
				</li>
				<li class="flex items-center gap-2">
					<span class="h-3 w-5 rounded-sm bg-primary" aria-hidden="true"></span>
					Meja dipilih
				</li>
				<li class="flex items-center gap-2">
					<MapPin class="size-4 text-primary" aria-hidden="true" />
					Stan Dadar Mercon di Lantai 2
				</li>
			</ul>

			<button
				type="button"
				disabled={pickedFloor === null || pickedNum === null}
				onclick={confirmSelection}
				class="mt-auto inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
			>
				<Check class="size-5" strokeWidth={3} aria-hidden="true" />
				Pilih Meja Ini
			</button>
		</aside>
	</div>
{/if}
