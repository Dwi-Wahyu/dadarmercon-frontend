<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import {
		ArrowLeft,
		Check,
		ChevronDown,
		Flame,
		Plus,
		Search,
		ShoppingBag,
		UtensilsCrossed,
		X
	} from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import QtyStepper from '$lib/components/QtyStepper.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { rupiah } from '$lib/format';
	import { computeStockHelper, lowStockLabel } from '$lib/stock';
	import { addToCart, cartCount, cartLines, cartTotalCents, setCartQty } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { Addon, MenuItem } from '$lib/types';

	let { data } = $props();

	let selectedCat = $state('all');
	let searchInput = $state('');
	let searchQuery = $state('');
	let searchTimer: number | undefined;
	let expandedId = $state<string | null>(null);
	let pickedAddonsByItem = $state<Record<string, string[]>>({});

	$effect(() => {
		selectedCat = data.cat ?? 'all';
		const urlQ = data.q ?? '';
		if (urlQ !== searchQuery) {
			searchQuery = urlQ;
			searchInput = urlQ;
		}
	});

	const menuRes = createAsyncResource(
		() => data.menu,
		() => `cat:${data.cat}`
	);
	const categoriesRes = createAsyncResource(() => data.categories);

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated' || msg.event === 'store.config_updated') {
				invalidate('app:menu');
			}
		});
		return () => {
			unsub();
			if (searchTimer !== undefined) window.clearTimeout(searchTimer);
		};
	});

	function updateFilterUrl(nextCat: string, nextQ: string) {
		const p = new URLSearchParams();
		if (nextCat && nextCat !== 'all') p.set('cat', nextCat);
		if (nextQ.trim()) p.set('q', nextQ.trim());
		const qs = p.toString();
		goto(`/menu${qs ? `?${qs}` : ''}`, { keepFocus: true, noScroll: true, replaceState: true });
	}

	function handleSearchInput(val: string) {
		searchInput = val;
		if (searchTimer !== undefined) window.clearTimeout(searchTimer);
		searchTimer = window.setTimeout(() => {
			searchQuery = val;
			updateFilterUrl(selectedCat, val);
		}, 250);
	}

	function clearSearch() {
		if (searchTimer !== undefined) window.clearTimeout(searchTimer);
		searchInput = '';
		searchQuery = '';
		updateFilterUrl(selectedCat, '');
	}

	function selectCategory(catSlug: string) {
		selectedCat = catSlug;
		updateFilterUrl(catSlug, searchInput);
	}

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

	function toggleItemAddon(itemId: string, addonId: string) {
		const cur = pickedAddonsByItem[itemId] ?? [];
		const next = cur.includes(addonId) ? cur.filter((x) => x !== addonId) : [...cur, addonId];
		pickedAddonsByItem = { ...pickedAddonsByItem, [itemId]: next };
	}

	function addInlineAddons(item: MenuItem, allAddons: Addon[], validIds: string[]) {
		const chosen = allAddons.filter((a) => validIds.includes(a.id));
		addToCart(item, chosen, 1);
		pickedAddonsByItem = { ...pickedAddonsByItem, [item.id]: [] };
		expandedId = null;
	}
</script>

<div
	class="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-background shadow-[0_0_0_1px_var(--color-border)]"
>
	<header
		class="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border/70 bg-background/90 px-3 backdrop-blur"
	>
		<a
			href="/"
			class="inline-flex size-11 items-center justify-center rounded-xl font-semibold text-foreground transition-colors duration-150 hover:bg-primary/10"
			aria-label="Kembali"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<h1 class="flex-1 truncate font-display text-xl font-semibold">Menu</h1>
	</header>

	<div class="sticky top-16 z-20 border-b border-border/70 bg-background/95 pt-3 pb-2 backdrop-blur">
		<div class="relative px-4">
			<Search
				class="pointer-events-none absolute top-1/2 left-8 size-5 -translate-y-1/2 text-muted-foreground"
				aria-hidden="true"
			/>
			<label for="cari" class="sr-only">Cari menu</label>
			<input
				id="cari"
				type="search"
				value={searchInput}
				oninput={(e) => handleSearchInput(e.currentTarget.value)}
				placeholder="Cari menu dadar, lauk, atau minuman..."
				class="min-h-12 w-full rounded-2xl border-2 border-border bg-card pr-12 pl-11 text-base placeholder:text-muted-foreground focus:border-primary focus:outline-none [&::-webkit-search-cancel-button]:hidden"
			/>
			{#if searchInput}
				<button
					type="button"
					onclick={clearSearch}
					class="absolute top-1/2 right-5 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground hover:bg-primary/10"
					aria-label="Hapus pencarian"
				>
					<X class="size-4" aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if categoriesRes.loading}
			<div class="mt-2 flex gap-2 overflow-x-auto px-4 py-1.5">
				{#each Array(4) as _}
					<div class="h-11 w-24 shrink-0 animate-pulse rounded-full bg-muted/70"></div>
				{/each}
			</div>
		{:else if categoriesRes.data}
			<div
				class="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4 py-1.5"
				role="tablist"
				aria-label="Kategori menu"
			>
				<button
					type="button"
					role="tab"
					aria-selected={selectedCat === 'all'}
					onclick={() => selectCategory('all')}
					class="min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold whitespace-nowrap transition-colors duration-150 {selectedCat ===
					'all'
						? 'border-foreground bg-foreground text-white'
						: 'border-border bg-card text-foreground shadow-[0_1px_0_0_var(--color-border)] hover:border-primary/40 hover:bg-primary/10'}"
				>
					Semua
				</button>
				{#each categoriesRes.data as cat (cat.slug)}
					<button
						type="button"
						role="tab"
						aria-selected={selectedCat === cat.slug}
						onclick={() => selectCategory(cat.slug)}
						class="min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold whitespace-nowrap transition-colors duration-150 {selectedCat ===
						cat.slug
							? 'border-foreground bg-foreground text-white'
							: 'border-border bg-card text-foreground shadow-[0_1px_0_0_var(--color-border)] hover:border-primary/40 hover:bg-primary/10'}"
					>
						{cat.label}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<main class="flex-1 px-4 pt-2 pb-32">
		{#if menuRes.loading}
			<div class="mt-4">
				<Skeleton variant="menu-list" count={5} />
			</div>
		{:else if menuRes.error}
			<div class="mt-4 rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat menu: {menuRes.error instanceof Error ? menuRes.error.message : 'Terjadi kesalahan'}
			</div>
		{:else if menuRes.data}
			{@const menu = menuRes.data}
			{@const stock = computeStockHelper($cartLines, menu.items, menu.addons)}
			{@const q = searchQuery.trim().toLowerCase()}
			{@const filtered = menu.items.filter(
				(i) =>
					(selectedCat === 'all' || i.category.slug === selectedCat) &&
					(!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
			)}
			{@const categories = categoriesRes.data ?? []}
			{@const groups = categories
				.map((c) => ({ ...c, items: filtered.filter((m) => m.category.slug === c.slug) }))
				.filter((g) => g.items.length > 0)}

			{#if filtered.length === 0}
				<div class="mt-16 text-center">
					<p class="font-display text-xl font-semibold">Menu tidak ditemukan.</p>
					<p class="mt-1 text-muted-foreground">Coba kata kunci lain seperti ‘Dadar’ atau ‘Es Teh’.</p>
					<button
						type="button"
						onclick={() => {
							clearSearch();
							selectedCat = 'all';
							updateFilterUrl('all', '');
						}}
						class="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-foreground/10 bg-card px-5 font-display text-lg font-semibold text-foreground transition-colors duration-150 hover:border-primary/40 hover:bg-background"
					>
						Tampilkan semua menu
					</button>
				</div>
			{:else}
				{#each groups as g (g.slug)}
					<section class="mt-5" aria-labelledby="cat-{g.slug}">
						<h2 id="cat-{g.slug}" class="mb-3 text-xl font-semibold">
							{g.label}
						</h2>
						<ul class="grid gap-3">
							{#each g.items as item (item.id)}
								{@const qty = itemCartQty(item.id)}
								{@const soldOut = stock.out('menu', item.id)}
								{@const left = stock.left('menu', item.id)}
								{@const low = lowStockLabel(left)}
								{@const atCartLimit = !soldOut && left <= 0}
								{@const isExpanded = expandedId === item.id}
								{@const panelId = `addon-${item.id}`}
								<li
									class="relative rounded-2xl bg-card p-2 transition-shadow duration-200 {qty > 0
										? 'shadow-[0_0_0_2px_var(--color-primary)]'
										: 'shadow-[0_2px_0_0_var(--color-border)]'}"
								>
									<div class="flex gap-3">
										<div class="relative size-28 shrink-0 overflow-hidden rounded-lg bg-muted">
											{#if item.image_url}
												<img
													src={item.image_url}
													alt={item.name}
													loading="lazy"
													width="112"
													height="112"
													class="size-full object-cover {soldOut ? 'grayscale' : ''}"
													style="object-position: {item.image_position || '50% 50%'}"
												/>
											{:else}
												<div
													class="grid size-full place-items-center bg-gradient-to-br from-primary/10 to-amber-500/15 text-primary/50"
												>
													<UtensilsCrossed class="size-7" aria-hidden="true" />
												</div>
											{/if}
											{#if soldOut}
												<span
													class="absolute bottom-1.5 left-1.5 rounded-md bg-foreground/85 px-2 py-0.5 text-xs font-bold text-white"
												>
													Habis
												</span>
											{/if}
											{#if item.tag}
												<span
													class="absolute top-1.5 left-1.5 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-extrabold text-accent uppercase"
												>
													{item.tag}
												</span>
											{/if}
										</div>
										<div class="flex min-w-0 flex-1 flex-col">
											<h3 class="text-lg font-semibold">
												<a
													href="/menu/{item.slug}"
													class="line-clamp-2 text-left after:absolute after:inset-0 after:rounded-2xl"
													aria-label="Lihat detail {item.name}"
												>
													{item.name}
												</a>
											</h3>
											{#if item.is_spicy}
												<span class="mt-1 inline-flex items-center gap-1 text-xs font-bold text-primary">
													<Flame class="size-3.5" aria-hidden="true" /> Pedas
												</span>
											{/if}
											{#if low !== null && !soldOut}
												<span class="mt-1 text-xs font-semibold text-waiting tabular-nums">
													Sisa {low} porsi
												</span>
											{/if}
											<div class="mt-auto flex items-end justify-between gap-2 pt-2">
												<span class="font-display text-lg font-bold tabular-nums">
													{rupiah(item.price_cents)}
												</span>
												<div class="relative z-10 flex flex-col items-end gap-1">
													{#if soldOut}
														<button
															type="button"
															disabled
															class="inline-flex h-11 cursor-not-allowed items-center rounded-xl bg-muted px-4 font-display font-semibold text-muted-foreground"
															aria-label="{item.name} habis"
														>
															Habis
														</button>
													{:else if item.has_addons}
														<button
															type="button"
															onclick={() => (expandedId = isExpanded ? null : item.id)}
															aria-expanded={isExpanded}
															aria-controls={panelId}
															disabled={atCartLimit}
															class="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-4 font-display font-semibold text-on-primary transition-colors duration-150 hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
															aria-label="Tambah {item.name}, pilih menu tambahan"
														>
															<Plus class="size-4" strokeWidth={3} aria-hidden="true" />
															Tambah
															<ChevronDown
																class="size-4 transition-transform duration-200 {isExpanded
																	? 'rotate-180'
																	: ''}"
																strokeWidth={3}
																aria-hidden="true"
															/>
														</button>
														{#if qty > 0}
															<span class="text-xs font-bold text-primary">
																{qty} di keranjang{atCartLimit ? ' · batas stok' : ''}
															</span>
														{/if}
													{:else}
														<QtyStepper
															{qty}
															name={item.name}
															size="sm"
															disablePlus={atCartLimit}
															onChange={(n) =>
																handleSimpleQty(
																	item,
																	n > qty ? Math.min(n, qty + left) : n
																)}
														/>
													{/if}
												</div>
											</div>
										</div>
									</div>

									{#if item.has_addons && isExpanded && !soldOut}
										{@const eligibleAddons = menu.addons.filter((a) =>
											item.eligible_addon_ids.length > 0
												? item.eligible_addon_ids.includes(a.id)
												: true
										)}
										{@const picked = pickedAddonsByItem[item.id] ?? []}
										{@const activeAddonIds = picked.reduce<string[]>(
											(acc, id) =>
												stock.room(item.id, [...acc, id]) >= 1 ? [...acc, id] : acc,
											[]
										)}
										{@const extraSum = eligibleAddons
											.filter((a) => activeAddonIds.includes(a.id))
											.reduce((s, a) => s + a.price_cents, 0)}
										{@const room = stock.room(item.id, activeAddonIds)}
										{@const limited = Number.isFinite(room) && room <= 0}
										<div id={panelId} class="relative z-10 mt-3">
											<fieldset class="rounded-2xl bg-background p-2">
												<legend class="sr-only">Menu tambahan untuk {item.name}</legend>
												<p class="px-1 text-sm font-bold">Menu Tambahan</p>
												<p class="px-1 pb-2 text-xs text-muted-foreground">
													Opsional · Bisa pilih lebih dari satu
												</p>
												<ul class="grid gap-2">
													{#each eligibleAddons as a (a.id)}
														{@const on = activeAddonIds.includes(a.id)}
														{@const shared = Boolean(a.shared_stock_role)}
														{@const addonLeft = stock.left('addon', a.id)}
														{@const addonOut =
															!on &&
															(shared
																? stock.room(item.id, [...activeAddonIds, a.id]) < 1
																: addonLeft <= 0)}
														{@const addonLow = shared ? null : lowStockLabel(addonLeft)}
														<li>
															<label
																class="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 transition-colors duration-150 {addonOut
																	? 'cursor-not-allowed border-border bg-muted/60 text-muted-foreground'
																	: on
																		? 'border-primary bg-primary/5'
																		: 'border-border bg-card hover:border-primary/40'}"
															>
																<input
																	type="checkbox"
																	checked={on}
																	disabled={addonOut}
																	onchange={() => toggleItemAddon(item.id, a.id)}
																	class="sr-only"
																/>
																<span
																	class="grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors {on
																		? 'border-primary bg-primary text-on-primary'
																		: 'border-border bg-card'}"
																	aria-hidden="true"
																>
																	{#if on}
																		<Check class="size-4" strokeWidth={3} />
																	{/if}
																</span>
																<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
																	<span class="font-semibold">{a.name}</span>
																	{#if addonLow !== null && !addonOut}
																		<span class="text-xs font-semibold text-waiting tabular-nums">
																			Sisa {addonLow}
																		</span>
																	{/if}
																</span>
																{#if addonOut}
																	<span
																		class="rounded-md bg-foreground/85 px-2 py-0.5 text-xs font-bold text-white"
																	>
																		Habis
																	</span>
																{:else}
																	<span class="font-display font-semibold text-primary tabular-nums">
																		+ {rupiah(a.price_cents)}
																	</span>
																{/if}
															</label>
														</li>
													{/each}
												</ul>
												{#if limited}
													<p class="mt-2 px-1 text-xs font-semibold text-waiting" role="status">
														Stok pilihan ini sudah habis di keranjangmu. Pilih kombinasi lain.
													</p>
												{/if}
												<button
													type="button"
													disabled={limited}
													onclick={() => addInlineAddons(item, menu.addons, activeAddonIds)}
													class="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-display text-lg font-semibold text-on-primary shadow-[0_4px_0_0_var(--color-primary-strong)] transition-[transform,box-shadow,background-color] duration-150 hover:bg-primary-strong active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--color-primary-strong)] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
												>
													Tambah ke Keranjang · <span class="tabular-nums">
														{rupiah(item.price_cents + extraSum)}
													</span>
												</button>
											</fieldset>
										</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			{/if}
		{/if}
	</main>

	{#if $cartCount > 0}
		<div
			class="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
		>
			<a
				href="/cart"
				class="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-foreground px-4 text-left text-white shadow-[0_8px_24px_-6px_rgb(69_10_10/0.5)] transition-transform duration-150 active:scale-[0.99]"
			>
				<span class="relative grid size-11 place-items-center rounded-xl bg-primary">
					<ShoppingBag class="size-5" aria-hidden="true" />
					<span
						class="absolute -top-1.5 -right-1.5 grid min-w-6 place-items-center rounded-full bg-accent-soft px-1 font-display text-sm font-bold text-foreground"
					>
						{$cartCount}
					</span>
				</span>
				<span class="flex-1">
					<span class="block text-sm text-white/85">{$cartCount} item dipilih</span>
					<span class="block font-display text-lg font-semibold tabular-nums">
						{rupiah($cartTotalCents)}
					</span>
				</span>
				<span class="rounded-xl bg-primary px-4 py-3 font-display font-semibold">Checkout</span>
			</a>
		</div>
	{/if}
</div>
