<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { scheduleMenuRefresh } from '$lib/menu-refresh';
	import { ArrowLeft, Check, Flame, ShoppingBag, UtensilsCrossed } from 'lucide-svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { rupiah } from '$lib/format';
	import { computeStockHelper, lowStockLabel } from '$lib/stock';
	import { addToCart, cartCount, cartLines } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { Addon, MenuItem } from '$lib/types';

	let { data } = $props();

	let selectedAddonIds = $state<string[]>([]);
	let qty = $state(1);

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated' || msg.event === 'store.config_updated') {
				scheduleMenuRefresh();
			}
		});
		return () => unsub();
	});

	function toggleAddon(id: string) {
		selectedAddonIds = selectedAddonIds.includes(id)
			? selectedAddonIds.filter((x) => x !== id)
			: [...selectedAddonIds, id];
	}

	function handleAdd(item: MenuItem, allAddons: Addon[], validIds: string[], finalQty: number) {
		const chosen = allAddons.filter((a) => validIds.includes(a.id));
		addToCart(item, chosen, finalQty);
		goto('/menu');
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/menu"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke menu"
		>
			<ArrowLeft class="size-5" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">Detail Menu</h1>
		<a
			href="/cart"
			class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
		>
			<ShoppingBag class="size-4" />
			<span>{$cartCount}</span>
		</a>
	</header>

	<main class="flex-1 px-4 py-5 pb-28">
		{#await data.item}
			<Skeleton variant="detail" />
		{:then item}
			<div class="flex flex-col gap-5">
				<div class="relative aspect-[16/10] overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
					{#if item.image_url}
						<img
							src={item.image_url}
							alt={item.name}
							class="h-full w-full object-cover"
							style="object-position: {item.image_position || '50% 50%'}"
						/>
					{:else}
						<div class="grid h-full w-full place-items-center bg-gradient-to-br from-primary/10 to-amber-500/15 text-primary/50">
							<UtensilsCrossed class="size-12" />
						</div>
					{/if}
					<div class="absolute top-3 left-3 flex gap-1.5">
						<span class="rounded-full bg-card/90 px-3 py-1 text-xs font-extrabold text-foreground backdrop-blur">
							{item.category.label}
						</span>
						{#if item.tag}
							<span class="rounded-full bg-amber-400 px-3 py-1 text-xs font-extrabold text-foreground">
								{item.tag}
							</span>
						{/if}
						{#if item.is_spicy}
							<span class="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-extrabold text-white">
								<Flame class="size-3.5" />
								Pedas
							</span>
						{/if}
					</div>
				</div>

				<div>
					<h2 class="font-display text-2xl font-bold">{item.name}</h2>
					<p class="mt-1 font-display text-xl font-bold text-primary-strong">
						{rupiah(item.price_cents)}
					</p>
					<p class="mt-3 text-sm leading-relaxed text-muted-foreground">
						{item.detail || item.description}
					</p>
				</div>

				{#if item.ingredients.length > 0}
					<section class="rounded-2xl border border-border bg-card p-4">
						<h3 class="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
							Komposisi Bahan
						</h3>
						<div class="mt-2.5 flex flex-wrap gap-2">
							{#each item.ingredients as ing}
								<span class="rounded-xl bg-background px-3 py-1 text-xs font-bold ring-1 ring-border">
									{ing}
								</span>
							{/each}
						</div>
					</section>
				{/if}

				{#await data.menu then menuData}
					{@const stock = computeStockHelper($cartLines, menuData.items, menuData.addons)}
					{@const soldOut = stock.out('menu', item.id)}
					{@const eligibleAddons = item.has_addons
						? menuData.addons.filter((a) =>
								item.eligible_addon_ids.length > 0
									? item.eligible_addon_ids.includes(a.id)
									: true
							)
						: []}
					{@const activeAddonIds = selectedAddonIds.reduce<string[]>(
						(acc, id) => (stock.room(item.id, [...acc, id]) >= 1 ? [...acc, id] : acc),
						[]
					)}
					{@const maxRoom = stock.room(item.id, activeAddonIds)}
					{@const clampedQty = maxRoom <= 0 ? 1 : Math.min(qty, maxRoom)}
					{@const limited = soldOut || (Number.isFinite(maxRoom) && maxRoom <= 0)}
					{@const addonSum = eligibleAddons
						.filter((a) => activeAddonIds.includes(a.id))
						.reduce((s, a) => s + a.price_cents, 0)}

					{#if eligibleAddons.length > 0}
						<section class="rounded-2xl border border-border bg-card p-4">
							<h3 class="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
								Pilih Tambahan (Opsional)
							</h3>
							<div class="mt-3 flex flex-col gap-2">
								{#each eligibleAddons as addon}
									{@const checked = activeAddonIds.includes(addon.id)}
									{@const shared = Boolean(addon.shared_stock_role)}
									{@const addonLeft = stock.left('addon', addon.id)}
									{@const addonOut =
										!checked &&
										(shared
											? stock.room(item.id, [...activeAddonIds, addon.id]) < 1
											: addonLeft <= 0)}
									{@const addonLow = shared ? null : lowStockLabel(addonLeft)}
									<label
										class="flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 transition-colors {addonOut
											? 'cursor-not-allowed border-border bg-muted/60 text-muted-foreground'
											: checked
												? 'cursor-pointer border-primary bg-primary/5'
												: 'cursor-pointer border-border bg-background hover:border-primary/40'}"
									>
										<span class="flex min-w-0 items-center gap-2.5">
											<input
												type="checkbox"
												checked={checked}
												disabled={addonOut}
												onchange={() => toggleAddon(addon.id)}
												class="sr-only"
											/>
											<span
												class="grid size-5 shrink-0 place-items-center rounded-md border-2 {checked
													? 'border-primary bg-primary text-on-primary'
													: 'border-border bg-card'}"
											>
												{#if checked}
													<Check class="size-3.5" strokeWidth={3} />
												{/if}
											</span>
											<span class="truncate text-sm font-bold">{addon.name}</span>
											{#if addonLow !== null && !addonOut}
												<span class="text-xs font-semibold text-waiting tabular-nums">
													Sisa {addonLow}
												</span>
											{/if}
										</span>
										{#if addonOut}
											<span class="rounded-md bg-foreground/85 px-2 py-0.5 text-xs font-bold text-white">
												Habis
											</span>
										{:else}
											<span class="text-sm font-bold text-primary tabular-nums">
												+{rupiah(addon.price_cents)}
											</span>
										{/if}
									</label>
								{/each}
							</div>
						</section>
					{/if}

					<div class="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-2xl border-t border-border bg-card p-4">
						{#if limited}
							<p class="mb-2 text-center text-xs font-bold text-waiting">
								{soldOut ? 'Menu sedang habis hari ini.' : 'Stok pilihan ini sudah habis di keranjangmu.'}
							</p>
						{/if}
						<div class="flex items-center gap-3">
							<QtyStepper
								qty={clampedQty}
								name={item.name}
								disablePlus={limited || (Number.isFinite(maxRoom) && clampedQty >= maxRoom)}
								onChange={(n) => {
									const next = Math.max(1, n);
									qty = Number.isFinite(maxRoom) ? Math.min(next, Math.max(1, maxRoom)) : next;
								}}
							/>
							<button
								type="button"
								disabled={limited}
								onclick={() => handleAdd(item, menuData.addons, activeAddonIds, clampedQty)}
								class="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-primary px-5 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
							>
								{soldOut ? 'Habis' : `Tambah · ${rupiah((item.price_cents + addonSum) * clampedQty)}`}
							</button>
						</div>
					</div>
				{/await}
			</div>
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-5 text-center">
				<p class="font-bold text-primary-strong">
					{err instanceof Error ? err.message : 'Menu tidak ditemukan'}
				</p>
				<a href="/menu" class="mt-3 inline-block text-sm font-bold text-primary underline">
					Kembali ke daftar menu
				</a>
			</div>
		{/await}
	</main>
</div>
