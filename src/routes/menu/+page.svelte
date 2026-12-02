<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { ArrowLeft, Check, Flame, Plus, Search, ShoppingBag, UtensilsCrossed, X } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import { rupiah } from '$lib/format';
	import { computeStockHelper, lowStockLabel } from '$lib/stock';
	import { addToCart, cartCount, cartLines, cartTotalCents, setCartQty } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { Addon, MenuItem } from '$lib/types';

	let { data } = $props();

	let selectedCat = $state('all');
	let searchQuery = $state('');
	let pickerItem = $state<MenuItem | null>(null);
	let pickerAddonIds = $state<string[]>([]);
	let pickerQty = $state(1);

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated' || msg.event === 'store.config_updated') {
				invalidateAll();
			}
		});
		return () => unsub();
	});

	function itemCartQty(menuItemId: string): number {
		return $cartLines
			.filter((l) => l.menuItem.id === menuItemId)
			.reduce((sum, l) => sum + l.qty, 0);
	}

	function handleSimpleQty(item: MenuItem, nextQty: number) {
		const simpleKey = item.id;
		const existing = $cartLines.find((l) => l.key === simpleKey);
		if (!existing && nextQty > 0) {
			addToCart(item, [], nextQty);
		} else {
			setCartQty(simpleKey, nextQty);
		}
	}

	function openAddonPicker(item: MenuItem) {
		pickerItem = item;
		pickerAddonIds = [];
		pickerQty = 1;
	}

	function togglePickerAddon(id: string) {
		if (pickerAddonIds.includes(id)) {
			pickerAddonIds = pickerAddonIds.filter((x) => x !== id);
		} else {
			pickerAddonIds = [...pickerAddonIds, id];
		}
	}

	function confirmAddonPicker(allAddons: Addon[], validIds: string[]) {
		if (!pickerItem) return;
		const chosen = allAddons.filter((a) => validIds.includes(a.id));
		addToCart(pickerItem, chosen, pickerQty);
		pickerItem = null;
	}
</script>

<div class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]">
	<header class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/95 px-3 backdrop-blur">
		<a
			href="/"
			class="grid size-11 place-items-center rounded-xl hover:bg-primary/10"
			aria-label="Kembali ke beranda"
		>
			<ArrowLeft class="size-5" />
		</a>
		<div class="min-w-0 flex-1">
			<h1 class="truncate font-display text-xl font-semibold">Menu Kantin</h1>
		</div>
		<a
			href="/cart"
			class="relative inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-bold text-on-primary"
		>
			<ShoppingBag class="size-4" />
			<span>{$cartCount}</span>
		</a>
	</header>

	<main class="flex flex-1 flex-col gap-4 px-4 py-4 pb-28">
		<!-- Search -->
		<div class="relative">
			<Search class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Cari menu dadar, lauk, atau minuman..."
				class="h-11 w-full rounded-xl border border-border bg-card pr-4 pl-10 text-sm focus:border-primary focus:outline-none"
			/>
		</div>

		<!-- Category Tabs -->
		{#await data.categories}
			<div class="flex gap-2 overflow-x-auto pb-1">
				{#each Array(4) as _}
					<div class="h-9 w-24 shrink-0 animate-pulse rounded-full bg-muted"></div>
				{/each}
			</div>
		{:then categories}
			<div class="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={selectedCat === 'all'}
					onclick={() => (selectedCat = 'all')}
					class="shrink-0 rounded-full px-4 py-1.5 text-sm font-bold transition-colors {selectedCat === 'all'
						? 'bg-primary text-on-primary'
						: 'bg-card text-foreground ring-1 ring-border hover:border-primary/40'}"
				>
					Semua
				</button>
				{#each categories as cat}
					<button
						type="button"
						role="tab"
						aria-selected={selectedCat === cat.slug}
						onclick={() => (selectedCat = cat.slug)}
						class="shrink-0 rounded-full px-4 py-1.5 text-sm font-bold transition-colors {selectedCat === cat.slug
							? 'bg-primary text-on-primary'
							: 'bg-card text-foreground ring-1 ring-border hover:border-primary/40'}"
					>
						{cat.label}
					</button>
				{/each}
			</div>
		{:catch}
			<!-- ignore -->
		{/await}

		<!-- Menu Grid -->
		{#await data.menu}
			<Skeleton variant="menu" count={6} />
		{:then menu}
			{@const stock = computeStockHelper($cartLines, menu.items, menu.addons)}
			{@const q = searchQuery.trim().toLowerCase()}
			{@const filtered = menu.items.filter(
				(i) =>
					(selectedCat === 'all' || i.category.slug === selectedCat) &&
					(!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
			)}

			{#if filtered.length === 0}
				<div class="rounded-2xl border border-border bg-card p-8 text-center">
					<p class="font-display text-lg font-bold">Menu tidak ditemukan</p>
					<p class="mt-1 text-sm text-muted-foreground">Coba ubah kata kunci atau pilih kategori lain.</p>
				</div>
			{:else}
				<div class="grid grid-cols-2 gap-3">
					{#each filtered as item}
						{@const qty = itemCartQty(item.id)}
						{@const soldOut = stock.out('menu', item.id)}
						{@const left = stock.left('menu', item.id)}
						{@const low = lowStockLabel(left)}
						{@const atLimit = !soldOut && left <= 0}
						<article
							class="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm {qty > 0
								? 'border-primary ring-1 ring-primary'
								: 'border-border'}"
						>
							<a href="/menu/{item.slug}" class="relative block aspect-[4/3] overflow-hidden bg-muted">
								{#if item.image_url}
									<img
										src={item.image_url}
										alt={item.name}
										loading="lazy"
										class="h-full w-full object-cover transition-transform duration-300 hover:scale-105 {soldOut ? 'grayscale' : ''}"
										style="object-position: {item.image_position || '50% 50%'}"
									/>
								{:else}
									<div class="grid h-full w-full place-items-center bg-gradient-to-br from-primary/10 to-amber-500/15 text-primary/50">
										<UtensilsCrossed class="size-8" />
									</div>
								{/if}

								{#if soldOut}
									<span class="absolute bottom-2 left-2 rounded-md bg-foreground/85 px-2 py-0.5 text-xs font-bold text-white">
										Habis
									</span>
								{/if}

								<div class="absolute top-2 left-2 flex flex-wrap gap-1">
									{#if item.tag}
										<span class="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-foreground shadow-sm">
											{item.tag}
										</span>
									{/if}
									{#if item.is_spicy}
										<span class="inline-flex items-center gap-0.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
											<Flame class="size-2.5" />
											Pedas
										</span>
									{/if}
								</div>
							</a>

							<div class="flex flex-1 flex-col p-3">
								<a href="/menu/{item.slug}" class="font-display text-base font-bold leading-snug hover:text-primary">
									{item.name}
								</a>
								<p class="mt-1 line-clamp-2 flex-1 text-xs text-muted-foreground">
									{item.description}
								</p>

								{#if low !== null && !soldOut}
									<p class="mt-1.5 text-xs font-semibold text-waiting tabular-nums">
										Sisa {low} porsi
									</p>
								{/if}

								<div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
									<span class="font-display text-base font-bold text-primary-strong tabular-nums">
										{rupiah(item.price_cents)}
									</span>

									{#if soldOut}
										<button
											type="button"
											disabled
											class="inline-flex h-10 cursor-not-allowed items-center rounded-xl bg-muted px-3 font-display text-sm font-semibold text-muted-foreground"
										>
											Habis
										</button>
									{:else if item.has_addons}
										<div class="flex flex-col items-end">
											<button
												type="button"
												disabled={atLimit}
												onclick={() => openAddonPicker(item)}
												class="inline-flex h-10 items-center gap-1 rounded-xl bg-primary px-3 font-display text-sm font-semibold text-on-primary transition-colors hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
											>
												<Plus class="size-4" strokeWidth={3} />
												<span>{qty > 0 ? `Tambah (${qty})` : 'Pilih'}</span>
											</button>
											{#if atLimit}
												<span class="mt-0.5 text-[10px] font-bold text-waiting">Maks stok</span>
											{/if}
										</div>
									{:else}
										<QtyStepper
											{qty}
											name={item.name}
											size="sm"
											disablePlus={atLimit}
											onChange={(next) => handleSimpleQty(item, next)}
										/>
									{/if}
								</div>
							</div>
						</article>
					{/each}
				</div>
			{/if}

			<!-- Addon Picker Bottom Sheet -->
			{#if pickerItem}
				{@const currentPickerItem = pickerItem}
				{@const eligibleAddons = menu.addons.filter((a) =>
					currentPickerItem.eligible_addon_ids.length > 0
						? currentPickerItem.eligible_addon_ids.includes(a.id)
						: true
				)}
				{@const activeAddonIds = pickerAddonIds.reduce<string[]>(
					(acc, id) => (stock.room(currentPickerItem.id, [...acc, id]) >= 1 ? [...acc, id] : acc),
					[]
				)}
				{@const maxRoom = stock.room(currentPickerItem.id, activeAddonIds)}
				{@const clampedQty = maxRoom <= 0 ? 1 : Math.min(pickerQty, maxRoom)}
				{@const limited = Number.isFinite(maxRoom) && maxRoom <= 0}
				{@const addonSum = eligibleAddons
					.filter((a) => activeAddonIds.includes(a.id))
					.reduce((s, a) => s + a.price_cents, 0)}
				<div
					class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
					role="dialog"
					aria-modal="true"
					aria-label="Pilih Tambahan untuk {currentPickerItem.name}"
				>
					<div class="w-full max-w-lg rounded-t-3xl bg-card p-5 shadow-2xl sm:rounded-3xl">
						<div class="flex items-start justify-between gap-3">
							<div>
								<h2 class="font-display text-xl font-bold">{currentPickerItem.name}</h2>
								<p class="text-sm font-bold text-primary">{rupiah(currentPickerItem.price_cents)}</p>
							</div>
							<button
								type="button"
								onclick={() => (pickerItem = null)}
								class="grid size-10 place-items-center rounded-xl hover:bg-muted"
								aria-label="Tutup"
							>
								<X class="size-5" />
							</button>
						</div>

						{#if eligibleAddons.length > 0}
							<div class="mt-4">
								<p class="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
									Menu Tambahan · Opsional (bisa pilih lebih dari satu)
								</p>
								<div class="mt-2 flex max-h-64 flex-col gap-2 overflow-y-auto">
									{#each eligibleAddons as addon}
										{@const checked = activeAddonIds.includes(addon.id)}
										{@const shared = Boolean(addon.shared_stock_role)}
										{@const addonLeft = stock.left('addon', addon.id)}
										{@const addonOut =
											!checked &&
											(shared
												? stock.room(currentPickerItem.id, [...activeAddonIds, addon.id]) < 1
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
													onchange={() => togglePickerAddon(addon.id)}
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
							</div>
						{/if}

						{#if limited}
							<p class="mt-3 text-xs font-semibold text-waiting" role="status">
								Stok pilihan ini sudah habis di keranjangmu. Pilih kombinasi lain.
							</p>
						{/if}

						<div class="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
							<QtyStepper
								qty={clampedQty}
								name="porsi"
								disablePlus={Number.isFinite(maxRoom) && clampedQty >= maxRoom}
								onChange={(n) => {
									const next = Math.max(1, n);
									pickerQty = Number.isFinite(maxRoom) ? Math.min(next, Math.max(1, maxRoom)) : next;
								}}
							/>
							<button
								type="button"
								disabled={limited}
								onclick={() => {
									pickerQty = clampedQty;
									confirmAddonPicker(menu.addons, activeAddonIds);
								}}
								class="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-primary px-4 font-display text-base font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
							>
								Tambah · {rupiah((currentPickerItem.price_cents + addonSum) * clampedQty)}
							</button>
						</div>
					</div>
				</div>
			{/if}
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat menu: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</main>

	<!-- Sticky Cart Bar -->
	{#if $cartCount > 0}
		<div class="fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-2xl p-4">
			<a
				href="/cart"
				class="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-primary px-5 text-on-primary shadow-xl ring-2 ring-white/20 transition-transform hover:bg-primary-strong active:scale-[0.99]"
			>
				<div class="flex items-center gap-2.5">
					<span class="grid size-8 place-items-center rounded-xl bg-white/20 font-display text-sm font-bold">
						{$cartCount}
					</span>
					<span class="font-display text-base font-semibold">Lihat Keranjang</span>
				</div>
				<span class="font-display text-lg font-bold tabular-nums">{rupiah($cartTotalCents)}</span>
			</a>
		</div>
	{/if}
</div>
