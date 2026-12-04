<script lang="ts">
	import { onMount } from 'svelte';
	import { Loader2, PackageCheck } from 'lucide-svelte';
	import { isItemTracked } from '$lib/stock';
	import type { Addon, MenuItem, ProfitMode } from '$lib/types';

	let {
		open = false,
		menus = [],
		addons = [],
		profitMode = 'COGS',
		busy = false,
		onClose,
		onUseCurrentStock,
		onGoToDailyStock
	}: {
		open: boolean;
		menus: MenuItem[];
		addons: Addon[];
		profitMode?: ProfitMode;
		busy?: boolean;
		onClose: () => void;
		onUseCurrentStock: () => void;
		onGoToDailyStock: () => void;
	} = $props();

	let outCount = $derived(
		[...menus, ...addons]
			.filter(isItemTracked)
			.filter((i) => i.stock !== null && i.stock !== undefined && i.stock <= 0).length
	);
	let lowCount = $derived(
		[...menus, ...addons]
			.filter(isItemTracked)
			.filter((i) => i.stock !== null && i.stock !== undefined && i.stock > 0 && i.stock <= 5).length
	);

	let trackedMenuNames = $derived(
		menus
			.filter(isItemTracked)
			.map((m) => m.name)
			.join(', ') || 'menu utama'
	);

	onMount(() => {
		const onKey = (e: KeyboardEvent) => {
			if (open && e.key === 'Escape') onClose();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="open-store-title"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && onClose()}
		onclick={onClose}
	>
		<div
			class="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="flex items-start gap-3">
				<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
					<PackageCheck class="size-5" />
				</span>
				<h2 id="open-store-title" class="pt-1 font-display text-xl font-bold leading-snug">
					Atur Stok Harian Sebelum Buka?
				</h2>
			</div>
			<p class="mt-2 text-sm text-muted-foreground">
				Perbarui jumlah porsi {trackedMenuNames} dan lauk utama agar stok di aplikasi sesuai kesiapan dapur hari ini.
				{#if profitMode === 'DAILY_PURCHASE'}
					<span class="mt-1 block font-semibold text-foreground">
						Mode Belanja Harian aktif: Anda juga dapat mencatat total biaya modal belanja hari ini saat input stok.
					</span>
				{/if}
			</p>
			<p
				class="mt-3 rounded-xl px-3 py-2 text-sm font-semibold tabular-nums {outCount > 0 || lowCount > 0
					? 'bg-waiting-soft text-waiting'
					: 'bg-done-soft text-done'}"
			>
				{#if outCount > 0 || lowCount > 0}
					Saat ini {[
						outCount > 0 ? `${outCount} item habis` : '',
						lowCount > 0 ? `${lowCount} item menipis` : ''
					]
						.filter(Boolean)
						.join(' · ')}
				{:else}
					Saat ini semua stok tersedia
				{/if}
			</p>
			<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<button
					type="button"
					disabled={busy}
					onclick={onUseCurrentStock}
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted disabled:opacity-50"
				>
					{#if busy}<Loader2 class="size-4 animate-spin" aria-hidden="true" />{/if}
					Pakai Stok Saat Ini
				</button>
				<button
					type="button"
					disabled={busy}
					onclick={onGoToDailyStock}
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-strong disabled:opacity-50"
				>
					{#if busy}<Loader2 class="size-4 animate-spin" aria-hidden="true" />{/if}
					Input Stok Hari Ini
				</button>
			</div>
		</div>
	</div>
{/if}
