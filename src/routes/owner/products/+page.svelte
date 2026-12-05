<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		Archive,
		ArchiveRestore,
		Calendar,
		ImagePlus,
		Loader2,
		Lock,
		Minus,
		Pencil,
		Plus,
		ReceiptText,
		RotateCcw,
		Search,
		Tags,
		Trash2,
		UtensilsCrossed,
		X
	} from 'lucide-svelte';
	import CustomSelect from '$lib/components/CustomSelect.svelte';
	import DrawerHandle from '$lib/components/DrawerHandle.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { sheetSlide, swipeSheet } from '$lib/drawer';
	import { dateTimeOf, rupiah } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import { isItemTracked, LOW_STOCK } from '$lib/stock';
	import { toast as globalToast } from '$lib/toast.svelte';
	import { authSession } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { AdminAddon, AdminMenuItem, Category } from '$lib/types';

	let { data } = $props();

	const combinedRes = createAsyncResource(
		() => Promise.all([data.menu, data.categories]),
		() => `${data.tab}|${data.cat}`
	);
	const configRes = createAsyncResource(() => data.config);
	const dailyPurchasesRes = createAsyncResource(() => data.dailyPurchases);

	function todayYmd(): string {
		const d = new Date();
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	}

	type Tab = 'stock' | 'menu' | 'addon';
	let tab = $state<Tab>('stock');
	let search = $state('');
	let catFilter = $state('all');
	let busy = $state(false);
	let busyKey = $state<string | null>(null);

	// Daily Stock Edit Mode
	let editingStock = $state(false);
	let stockDraft = $state<Record<string, string>>({});
	let trackPickerOpen = $state(false);
	let purchaseDate = $state(todayYmd());
	let purchaseCostDigits = $state('');
	let purchaseNotes = $state('');

	let profitMode = $derived(configRes.data?.profit_mode ?? 'COGS');

	$effect(() => {
		const td = dailyPurchasesRes.data?.today_date;
		if (td && !editingStock) {
			purchaseDate = td;
		}
	});

	// Category modal
	let manageCats = $state(false);
	let editingCatId = $state<string | null>(null);
	let cLabel = $state('');
	let cSlug = $state('');
	let cOrder = $state(10);

	// Menu delete & archive/restore modals
	let archivedMenuModal = $state(false);
	let deleteMenuTarget = $state<AdminMenuItem | null>(null);
	let deleteMenuMode = $state<'soft' | 'permanent'>('soft');
	let permanentDeleteTarget = $state<AdminMenuItem | null>(null);

	// Menu modal
	let menuModal = $state(false);
	let editingMenuId = $state<string | null>(null);
	let mName = $state('');
	let mSlug = $state('');
	let mDesc = $state('');
	let mDetail = $state('');
	let mPrice = $state(15000);
	let mHpp = $state(7000);
	let mCatId = $state('');
	let mSpicy = $state(false);
	let mTag = $state('');
	let mIngredientsText = $state('');
	let mEligibleAddons = $state<string[]>([]);
	let mTrackStock = $state(true);
	let mStock = $state<number | null>(50);
	let mImageFile = $state<File | null>(null);
	let mImageUrl = $state<string | null>(null);
	let mImagePreviewUrl = $state<string | null>(null);
	let mImageError = $state('');
	let mModalError = $state('');

	// Addon modal
	let addonModal = $state(false);
	let editingAddonId = $state<string | null>(null);
	let aName = $state('');
	let aSlug = $state('');
	let aPrice = $state(5000);
	let aHpp = $state(2500);
	let aDesc = $state('');
	let aSpicy = $state(false);
	let aSharedRole = $state<string | null>(null);
	let aTrackStock = $state(true);
	let aStock = $state<number | null>(20);

	let isOwner = $derived($authSession?.role === 'owner');

	$effect(() => {
		const t = page.url.searchParams.get('tab');
		if (t === 'stock' || t === 'menu' || t === 'addon') {
			tab = t;
		}
		catFilter = data.cat ?? 'all';
		if (page.url.searchParams.get('edit') === '1') {
			tab = 'stock';
			editingStock = true;
		}
	});

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'stock.updated') {
				invalidate('app:admin-menu');
			}
		});
		return () => unsub();
	});

	function showToast(msg: string) {
		globalToast.success(msg);
	}

	function showError(msg: string) {
		globalToast.error(msg);
	}

	function slugify(s: string): string {
		return s
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '');
	}

	function exitStockEdit() {
		editingStock = false;
		stockDraft = {};
		purchaseCostDigits = '';
		purchaseNotes = '';
		purchaseDate = dailyPurchasesRes.data?.today_date || todayYmd();
		if (page.url.searchParams.has('edit')) {
			const u = new URL(page.url);
			u.searchParams.delete('edit');
			goto(u.pathname + u.search, { replaceState: true });
		}
	}

	function stockStatusBadge(stock: number | null, available: boolean) {
		if (stock === null || stock === undefined) {
			return available
				? { label: 'Tersedia', cls: 'bg-done-soft text-done' }
				: { label: 'Habis', cls: 'bg-primary/10 text-primary-strong' };
		}
		if (stock <= 0) return { label: 'Habis', cls: 'bg-primary/10 text-primary-strong' };
		if (stock <= LOW_STOCK) return { label: 'Menipis', cls: 'bg-waiting-soft text-waiting' };
		return { label: 'Tersedia', cls: 'bg-done-soft text-done' };
	}

	function rawStockValue(key: string, current: number | null): string {
		if (stockDraft[key] !== undefined) return stockDraft[key];
		return current === null || current === undefined ? '' : String(current);
	}

	function stepDraftStock(key: string, current: number | null, delta: number) {
		const raw = rawStockValue(key, current).trim();
		const base = raw === '' || !Number.isFinite(Number(raw)) ? 0 : Math.floor(Number(raw));
		stockDraft = { ...stockDraft, [key]: String(Math.max(0, base + delta)) };
	}

	async function saveBulkStock(menus: AdminMenuItem[], addons: AdminAddon[]) {
		const trackedItems = [
			...menus.filter(isItemTracked).map((m) => ({ kind: 'menu' as const, id: m.id, stock: m.stock })),
			...addons.filter(isItemTracked).map((a) => ({ kind: 'addon' as const, id: a.id, stock: a.stock }))
		];

		const entries: { kind: 'menu' | 'addon'; id: string; stock: number }[] = [];
		for (const item of trackedItems) {
			const key = `${item.kind}:${item.id}`;
			const raw = rawStockValue(key, item.stock).trim();
			const n = Number(raw);
			if (raw === '' || !Number.isFinite(n) || n < 0) {
				showError('Semua jumlah stok harian harus berupa angka >= 0.');
				return;
			}
			const nextVal = Math.floor(n);
			if (nextVal !== item.stock) {
				entries.push({ kind: item.kind, id: item.id, stock: nextVal });
			}
		}

		const isDailyPurchase = profitMode === 'DAILY_PURCHASE';
		if (isDailyPurchase) {
			if (!purchaseDate) {
				showError('Tanggal pembukuan belanja modal wajib diisi.');
				return;
			}
			if (purchaseCostDigits.trim() === '' || !Number.isFinite(Number(purchaseCostDigits)) || Number(purchaseCostDigits) < 0) {
				showError('Total Biaya Modal Belanja (Rp) wajib diisi pada mode Belanja Harian.');
				return;
			}
		}

		if (!isDailyPurchase && entries.length === 0) {
			exitStockEdit();
			showToast('Stok harian dikunci.');
			return;
		}

		busy = true;
		try {
			await apiFetch('/api/admin/stock', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					entries,
					...(isDailyPurchase
						? {
								purchase_date: purchaseDate,
								purchase_cost_cents: Math.floor(Number(purchaseCostDigits)),
								purchase_notes: purchaseNotes.trim()
							}
						: {})
				})
			});
			await Promise.all([
				invalidate('app:admin-menu'),
				...(isDailyPurchase ? [invalidate('app:daily-purchases'), invalidate('app:analytics')] : [])
			]);
			exitStockEdit();
			showToast(
				isDailyPurchase
					? 'Stok harian & biaya belanja modal berhasil disimpan.'
					: 'Stok harian disimpan dan dikunci.'
			);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menyimpan stok harian.');
		} finally {
			busy = false;
		}
	}

	async function removeDailyPurchase(id: string) {
		if (!confirm('Hapus catatan belanja modal ini?')) return;
		busyKey = `dp-del:${id}`;
		try {
			await apiFetch(`/api/admin/daily-purchases/${id}`, { method: 'DELETE', auth: true });
			await Promise.all([invalidate('app:daily-purchases'), invalidate('app:analytics')]);
			showToast('Catatan belanja harian dihapus.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus catatan belanja.');
		} finally {
			busyKey = null;
		}
	}

	async function toggleTrackStock(kind: 'menu' | 'addon', id: string, tracked: boolean) {
		busyKey = `track:${kind}:${id}`;
		try {
			await apiFetch('/api/admin/stock/tracking', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ kind, id, tracked })
			});
			await invalidate('app:admin-menu');
			showToast(tracked ? 'Item ditambahkan ke Stok Harian.' : 'Item dilepas dari Stok Harian.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal memperbarui pelacakan stok.');
		} finally {
			busyKey = null;
		}
	}

	function resetMenuImageSelection() {
		if (mImagePreviewUrl) URL.revokeObjectURL(mImagePreviewUrl);
		mImagePreviewUrl = null;
		mImageFile = null;
		mImageError = '';
	}

	function handleMenuImageChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		mImageError = '';
		if (!file) {
			resetMenuImageSelection();
			return;
		}
		const err = validateUploadFile(file, UPLOAD_RULES.menuProduct);
		if (err) {
			resetMenuImageSelection();
			mImageError = err;
			input.value = '';
			return;
		}
		if (mImagePreviewUrl) URL.revokeObjectURL(mImagePreviewUrl);
		mImageFile = file;
		mImagePreviewUrl = URL.createObjectURL(file);
	}

	function openCreateMenu(cats: Category[]) {
		editingMenuId = null;
		mName = '';
		mSlug = '';
		mDesc = '';
		mDetail = '';
		mPrice = 15000;
		mHpp = 7000;
		mCatId = cats[0]?.id ?? '';
		mSpicy = false;
		mTag = '';
		mIngredientsText = '';
		mEligibleAddons = [];
		mTrackStock = true;
		mStock = 20;
		resetMenuImageSelection();
		mImageUrl = null;
		mModalError = '';
		menuModal = true;
	}

	function openEditMenu(item: AdminMenuItem) {
		editingMenuId = item.id;
		mName = item.name;
		mSlug = item.slug;
		mDesc = item.description;
		mDetail = item.detail;
		mPrice = item.price_cents;
		mHpp = item.hpp_cents;
		mCatId = item.category.id;
		mSpicy = item.is_spicy;
		mTag = item.tag ?? '';
		mIngredientsText = item.ingredients.join(', ');
		mEligibleAddons = [...item.eligible_addon_ids];
		mTrackStock = isItemTracked(item);
		mStock = item.stock ?? 0;
		resetMenuImageSelection();
		mImageUrl = item.image_url;
		mModalError = '';
		menuModal = true;
	}

	async function saveMenu(e: Event) {
		e.preventDefault();
		mModalError = '';
		if (mImageError) {
			mModalError = mImageError;
			return;
		}
		if (mTrackStock && (mStock === null || Number(mStock) < 0)) {
			mModalError = 'Jumlah porsi stok minimal 0.';
			return;
		}
		busy = true;
		try {
			let preparedImage: { blob: Blob; contentType: string } | null = null;
			if (mImageFile) {
				preparedImage = await prepareUploadImage(mImageFile, {
					maxDim: 1200,
					targetMime: 'image/webp',
					quality: 0.85
				});
			}

			const ingredients = mIngredientsText
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
			const slug = mSlug.trim() || slugify(mName);
			let targetId = editingMenuId;

			const payload = {
				slug,
				name: mName.trim(),
				description: mDesc.trim(),
				detail: mDetail.trim(),
				price_cents: Number(mPrice),
				hpp_cents: Number(mHpp),
				category_id: mCatId,
				is_spicy: mSpicy,
				tag: mTag.trim() || null,
				ingredients,
				eligible_addon_ids: mEligibleAddons,
				track_daily_stock: mTrackStock,
				stock: mTrackStock ? Math.max(0, Math.floor(Number(mStock ?? 0))) : null
			};

			if (editingMenuId) {
				await apiFetch(`/api/admin/menu/${editingMenuId}`, {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify(payload)
				});
			} else {
				const created = await apiFetch<{ id: string }>('/api/admin/menu', {
					method: 'POST',
					auth: true,
					body: JSON.stringify(payload)
				});
				targetId = created.id;
				editingMenuId = created.id;
			}

			if (preparedImage && targetId) {
				const presigned = await apiFetch<{ upload_url: string; object_key: string }>(
					`/api/admin/menu/${targetId}/image/upload-url`,
					{
						method: 'POST',
						auth: true,
						body: JSON.stringify({
							content_type: preparedImage.contentType,
							file_size_bytes: preparedImage.blob.size
						})
					}
				);
				await uploadFileToPresignedUrl(
					presigned.upload_url,
					preparedImage.blob,
					preparedImage.contentType
				);
				await apiFetch(`/api/admin/menu/${targetId}`, {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify({ image_object_key: presigned.object_key })
				});
			}

			resetMenuImageSelection();
			menuModal = false;
			await invalidate('app:admin-menu');
			showToast('Menu berhasil disimpan.');
		} catch (err) {
			mModalError = err instanceof ApiError ? err.message : 'Gagal menyimpan menu.';
		} finally {
			busy = false;
		}
	}

	async function toggleMenuAvail(item: AdminMenuItem) {
		busyKey = `menu-avail:${item.id}`;
		try {
			await apiFetch(`/api/admin/menu/${item.id}/toggle-availability`, {
				method: 'PATCH',
				auth: true
			});
			await invalidate('app:admin-menu');
			showToast(item.available ? `${item.name} ditandai habis.` : `${item.name} ditandai tersedia.`);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal mengubah status.');
		} finally {
			busyKey = null;
		}
	}

	function openDeleteMenuDialog(item: AdminMenuItem) {
		deleteMenuTarget = item;
		deleteMenuMode = 'soft';
	}

	async function confirmDeleteMenu() {
		const item = deleteMenuTarget;
		if (!item) return;
		const isPermanent = deleteMenuMode === 'permanent';
		busyKey = `menu-del:${item.id}`;
		try {
			await apiFetch(`/api/admin/menu/${item.id}${isPermanent ? '?permanent=true' : ''}`, {
				method: 'DELETE',
				auth: true
			});
			await invalidate('app:admin-menu');
			deleteMenuTarget = null;
			showToast(
				isPermanent
					? `Menu "${item.name}" dihapus permanen.`
					: `Menu "${item.name}" diarsipkan. Anda dapat memulihkannya di Menu Terarsip.`
			);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus menu.');
		} finally {
			busyKey = null;
		}
	}

	async function restoreMenu(item: AdminMenuItem) {
		busyKey = `menu-restore:${item.id}`;
		try {
			await apiFetch(`/api/admin/menu/${item.id}/restore`, {
				method: 'POST',
				auth: true
			});
			await invalidate('app:admin-menu');
			showToast(`Menu "${item.name}" berhasil dipulihkan.`);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal memulihkan menu.');
		} finally {
			busyKey = null;
		}
	}

	async function confirmPermanentDeleteFromArchive() {
		const item = permanentDeleteTarget;
		if (!item) return;
		busyKey = `menu-perm:${item.id}`;
		try {
			await apiFetch(`/api/admin/menu/${item.id}?permanent=true`, {
				method: 'DELETE',
				auth: true
			});
			await invalidate('app:admin-menu');
			permanentDeleteTarget = null;
			showToast(`Menu "${item.name}" dihapus permanen.`);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus menu secara permanen.');
		} finally {
			busyKey = null;
		}
	}

	function openCreateAddon() {
		editingAddonId = null;
		aName = '';
		aSlug = '';
		aPrice = 5000;
		aHpp = 2000;
		aDesc = '';
		aSpicy = false;
		aSharedRole = null;
		aTrackStock = true;
		aStock = 20;
		addonModal = true;
	}

	function openEditAddon(a: AdminAddon) {
		editingAddonId = a.id;
		aName = a.name;
		aSlug = a.slug;
		aPrice = a.price_cents;
		aHpp = a.hpp_cents;
		aDesc = a.description;
		aSpicy = a.is_spicy;
		aSharedRole = a.shared_stock_role;
		aTrackStock = isItemTracked(a);
		aStock = a.stock ?? 0;
		addonModal = true;
	}

	async function saveAddon(e: Event) {
		e.preventDefault();
		busy = true;
		try {
			const slug = aSlug.trim() || slugify(aName);
			const tracking = aTrackStock && !aSharedRole;
			const payload = {
				slug,
				name: aName.trim(),
				price_cents: Number(aPrice),
				hpp_cents: Number(aHpp),
				description: aDesc.trim(),
				is_spicy: aSpicy,
				track_daily_stock: tracking,
				stock: tracking ? Math.max(0, Math.floor(Number(aStock ?? 0))) : null
			};

			if (editingAddonId) {
				await apiFetch(`/api/admin/addons/${editingAddonId}`, {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify(payload)
				});
			} else {
				await apiFetch('/api/admin/addons', {
					method: 'POST',
					auth: true,
					body: JSON.stringify(payload)
				});
			}
			addonModal = false;
			await invalidate('app:admin-menu');
			showToast('Add-on berhasil disimpan.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menyimpan add-on.');
		} finally {
			busy = false;
		}
	}

	async function toggleAddonAvail(addon: AdminAddon) {
		busyKey = `addon-avail:${addon.id}`;
		try {
			await apiFetch(`/api/admin/addons/${addon.id}/toggle-availability`, {
				method: 'PATCH',
				auth: true
			});
			await invalidate('app:admin-menu');
			showToast(addon.available ? `${addon.name} ditandai habis.` : `${addon.name} ditandai tersedia.`);
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal mengubah status add-on.');
		} finally {
			busyKey = null;
		}
	}

	async function removeAddon(id: string) {
		if (!confirm('Hapus add-on ini?')) return;
		busyKey = `addon-del:${id}`;
		try {
			await apiFetch(`/api/admin/addons/${id}`, { method: 'DELETE', auth: true });
			await invalidate('app:admin-menu');
			showToast('Add-on dihapus.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus add-on.');
		} finally {
			busyKey = null;
		}
	}

	async function saveCategory(e: Event) {
		e.preventDefault();
		busy = true;
		try {
			const slug = cSlug.trim() || slugify(cLabel);
			if (editingCatId) {
				await apiFetch(`/api/admin/categories/${editingCatId}`, {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify({
						slug,
						label: cLabel.trim(),
						sort_order: Number(cOrder)
					})
				});
			} else {
				await apiFetch('/api/admin/categories', {
					method: 'POST',
					auth: true,
					body: JSON.stringify({
						slug,
						label: cLabel.trim(),
						sort_order: Number(cOrder)
					})
				});
			}
			editingCatId = null;
			cLabel = '';
			cSlug = '';
			await invalidate('app:admin-menu');
			showToast('Kategori disimpan.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menyimpan kategori.');
		} finally {
			busy = false;
		}
	}

	async function removeCategory(id: string) {
		if (!confirm('Hapus kategori ini?')) return;
		busyKey = `cat-del:${id}`;
		try {
			await apiFetch(`/api/admin/categories/${id}`, { method: 'DELETE', auth: true });
			await invalidate('app:admin-menu');
			showToast('Kategori dihapus.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus kategori.');
		} finally {
			busyKey = null;
		}
	}
</script>

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-4">
		{#if combinedRes.loading}
			<Skeleton variant="products" />
		{:else if combinedRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat produk: {combinedRes.error instanceof Error
					? combinedRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if combinedRes.data}
			{@const [menuData, categories] = combinedRes.data}
			{@const archivedMenus = menuData.archived_items ?? []}
			{@const trackedMenus = menuData.items.filter(isItemTracked)}
			{@const trackedAddons = menuData.addons.filter(isItemTracked)}
			{@const trackedAll = [...trackedMenus, ...trackedAddons]}

			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="inline-flex rounded-xl border border-border bg-card p-1" role="tablist">
					{#each [
						{ id: 'stock', label: `Stok Harian (${trackedAll.length})` },
						{ id: 'menu', label: `Menu Utama (${menuData.items.length})` },
						{ id: 'addon', label: `Add-on (${menuData.addons.length})` }
					] as t}
						<button
							type="button"
							role="tab"
							aria-selected={tab === t.id}
							onclick={() => {
								tab = t.id as Tab;
								goto(`/owner/products?tab=${t.id}`, {
									keepFocus: true,
									noScroll: true,
									replaceState: true
								});
							}}
							class="min-h-10 rounded-lg px-3.5 text-xs font-extrabold whitespace-nowrap transition-colors {tab === t.id
								? 'bg-foreground text-white'
								: 'text-foreground hover:bg-primary/10'}"
						>
							{t.label}
						</button>
					{/each}
				</div>

				{#if tab === 'stock'}
					<div class="flex flex-wrap items-center gap-2">
						{#if isOwner}
							<button
								type="button"
								onclick={() => (trackPickerOpen = true)}
								class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold hover:bg-muted"
							>
								<Plus class="size-4" />
								Tambah ke Stok Harian
							</button>
						{/if}
						{#if editingStock}
							<button
								type="button"
								onclick={exitStockEdit}
								class="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-muted px-3.5 text-xs font-bold"
							>
								<span class="size-2 rounded-full bg-primary"></span>
								Mode Edit · Batal
							</button>
						{:else}
							<button
								type="button"
								onclick={() => (editingStock = true)}
								class="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-strong"
							>
								<Pencil class="size-3.5" />
								Edit Stok
							</button>
						{/if}
					</div>
				{:else if isOwner}
					<button
						type="button"
						onclick={() => (tab === 'menu' ? openCreateMenu(categories) : openCreateAddon())}
						class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-extrabold text-on-primary"
					>
						<Plus class="size-4" />
						{tab === 'menu' ? 'Tambah Menu' : 'Tambah Add-on'}
					</button>
				{/if}
			</div>

			{#if tab === 'stock'}
				{@const okCount = trackedAll.filter((i) => stockStatusBadge(i.stock, i.available).label === 'Tersedia').length}
				{@const lowCount = trackedAll.filter((i) => stockStatusBadge(i.stock, i.available).label === 'Menipis').length}
				{@const outCount = trackedAll.filter((i) => stockStatusBadge(i.stock, i.available).label === 'Habis').length}

				<dl class="grid grid-cols-3 gap-3">
					<div class="rounded-2xl border border-border bg-card px-4 py-3">
						<dt class="text-xs font-bold text-muted-foreground">Tersedia</dt>
						<dd class="font-display text-xl font-bold text-done tabular-nums">{okCount}</dd>
					</div>
					<div class="rounded-2xl border border-border bg-card px-4 py-3">
						<dt class="text-xs font-bold text-muted-foreground">Menipis (1–5)</dt>
						<dd class="font-display text-xl font-bold text-waiting tabular-nums">{lowCount}</dd>
					</div>
					<div class="rounded-2xl border border-border bg-card px-4 py-3">
						<dt class="text-xs font-bold text-muted-foreground">Habis</dt>
						<dd class="font-display text-xl font-bold text-primary-strong tabular-nums">{outCount}</dd>
					</div>
				</dl>

				<div class="overflow-hidden rounded-2xl border border-border bg-card">
					{#if !editingStock}
						<p class="flex items-center gap-1.5 border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
							<Lock class="size-3.5 opacity-70" />
							Terkunci · klik Edit Stok untuk mengubah
						</p>
					{/if}

					<p class="px-4 pt-3 pb-1 text-xs font-extrabold tracking-wide text-muted-foreground uppercase">
						Menu Utama
					</p>
					<ul class="divide-y divide-border">
						{#each trackedMenus as m}
							{@const key = `menu:${m.id}`}
							{@const val = rawStockValue(key, m.stock)}
							{@const effective = val === '' || !Number.isFinite(Number(val)) ? m.stock : Math.floor(Number(val))}
							{@const st = stockStatusBadge(effective, m.available)}
							<li class="flex items-center justify-between gap-3 px-4 py-3">
								<div class="min-w-0">
									<p class="truncate text-sm font-bold">{m.name}</p>
									{#if m.slug === 'nastel'}
										<p class="text-xs text-muted-foreground">
											Termasuk stok ekstra Nasi Putih, Telur Dadar &amp; Ceplok
										</p>
									{/if}
									<div class="mt-1 flex items-center gap-2">
										<span class="text-xs font-semibold text-muted-foreground tabular-nums">{rupiah(m.price_cents)}</span>
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold {st.cls}">{st.label}</span>
									</div>
								</div>

								{#if editingStock}
									<div class="flex shrink-0 items-center gap-1">
										<button
											type="button"
											onclick={() => stepDraftStock(key, m.stock, -1)}
											class="grid size-10 place-items-center rounded-lg border border-border bg-card hover:bg-primary/10"
										>
											<Minus class="size-4" />
										</button>
										<input
											type="number"
											min="0"
											value={val}
											oninput={(e) => (stockDraft = { ...stockDraft, [key]: (e.currentTarget as HTMLInputElement).value })}
											class="h-10 w-16 rounded-lg border border-border bg-card text-center text-sm font-bold tabular-nums"
										/>
										<button
											type="button"
											onclick={() => stepDraftStock(key, m.stock, 1)}
											class="grid size-10 place-items-center rounded-lg border border-border bg-card hover:bg-primary/10"
										>
											<Plus class="size-4" />
										</button>
									</div>
								{:else}
									<span class="shrink-0 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-sm font-bold tabular-nums">
										{m.stock === null ? '–' : m.stock <= 0 ? 'Habis' : `${m.stock} porsi`}
									</span>
								{/if}
							</li>
						{/each}
					</ul>

					<div class="border-t border-border"></div>
					<p class="px-4 pt-3 pb-1 text-xs font-extrabold tracking-wide text-muted-foreground uppercase">
						Add-on
					</p>
					<ul class="divide-y divide-border">
						{#each trackedAddons as a}
							{@const key = `addon:${a.id}`}
							{@const val = rawStockValue(key, a.stock)}
							{@const effective = val === '' || !Number.isFinite(Number(val)) ? a.stock : Math.floor(Number(val))}
							{@const st = stockStatusBadge(effective, a.available)}
							<li class="flex items-center justify-between gap-3 px-4 py-3">
								<div class="min-w-0">
									<p class="truncate text-sm font-bold">{a.name}</p>
									<div class="mt-1 flex items-center gap-2">
										<span class="text-xs font-semibold text-muted-foreground tabular-nums">{rupiah(a.price_cents)}</span>
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold {st.cls}">{st.label}</span>
									</div>
								</div>

								{#if editingStock}
									<div class="flex shrink-0 items-center gap-1">
										<button
											type="button"
											onclick={() => stepDraftStock(key, a.stock, -1)}
											class="grid size-10 place-items-center rounded-lg border border-border bg-card hover:bg-primary/10"
										>
											<Minus class="size-4" />
										</button>
										<input
											type="number"
											min="0"
											value={val}
											oninput={(e) => (stockDraft = { ...stockDraft, [key]: (e.currentTarget as HTMLInputElement).value })}
											class="h-10 w-16 rounded-lg border border-border bg-card text-center text-sm font-bold tabular-nums"
										/>
										<button
											type="button"
											onclick={() => stepDraftStock(key, a.stock, 1)}
											class="grid size-10 place-items-center rounded-lg border border-border bg-card hover:bg-primary/10"
										>
											<Plus class="size-4" />
										</button>
									</div>
								{:else}
									<span class="shrink-0 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-sm font-bold tabular-nums">
										{a.stock === null ? '–' : a.stock <= 0 ? 'Habis' : `${a.stock} porsi`}
									</span>
								{/if}
							</li>
						{/each}
					</ul>
				</div>

				{#if editingStock && profitMode === 'DAILY_PURCHASE'}
					<section
						aria-label="Pencatatan biaya belanja modal harian"
						class="rounded-2xl border-2 border-primary/35 bg-card p-4 shadow-sm"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<ReceiptText class="size-5 text-primary" aria-hidden="true" />
								<h2 class="font-display text-base font-bold">
									Biaya Modal Belanja Harian <span class="text-primary">*</span>
								</h2>
							</div>
							<span class="rounded-full bg-waiting-soft px-2.5 py-0.5 text-xs font-extrabold text-waiting">
								Wajib (Mode Belanja Harian)
							</span>
						</div>
						<p class="mt-1 text-xs font-semibold text-muted-foreground">
							Catat total pengeluaran belanja bahan pada sesi stok ini untuk menghitung laba kotor harian. Isi 0 jika hanya menyesuaikan angka stok tanpa belanja baru.
						</p>
						<div class="mt-3 grid gap-3 sm:grid-cols-3">
							<div>
								<label for="dp-cost" class="text-xs font-bold">
									Total Biaya Modal Belanja (Rp) <span class="text-primary">*</span>
								</label>
								<div class="relative mt-1 flex items-center rounded-xl border border-border bg-background focus-within:border-primary">
									<span class="pl-3 text-sm font-bold text-muted-foreground">Rp</span>
									<input
										id="dp-cost"
										type="text"
										inputMode="numeric"
										required
										value={purchaseCostDigits ? Number(purchaseCostDigits).toLocaleString('id-ID') : ''}
										oninput={(e) => {
											purchaseCostDigits = e.currentTarget.value.replace(/\D/g, '');
										}}
										placeholder="Contoh: 350.000"
										class="min-h-10 w-full bg-transparent px-2.5 text-sm font-bold tabular-nums focus:outline-none"
									/>
								</div>
							</div>
							<div>
								<label for="dp-date" class="text-xs font-bold">
									Tanggal Pembukuan <span class="text-primary">*</span>
								</label>
								<div class="relative mt-1">
									<Calendar class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
									<input
										id="dp-date"
										type="date"
										required
										bind:value={purchaseDate}
										class="min-h-10 w-full rounded-xl border border-border bg-background pr-3 pl-9 text-sm font-bold tabular-nums focus:border-primary focus:outline-none"
									/>
								</div>
							</div>
							<div>
								<label for="dp-notes" class="text-xs font-bold">Catatan Belanja (opsional)</label>
								<input
									id="dp-notes"
									bind:value={purchaseNotes}
									placeholder="Misal: Belanja pasar pagi"
									class="mt-1 min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
								/>
							</div>
						</div>
					</section>
				{/if}

				{#if editingStock}
					<div class="sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-lg">
						<p class="text-xs font-bold text-muted-foreground">
							{Object.keys(stockDraft).length} item diubah
							{#if profitMode === 'DAILY_PURCHASE' && purchaseCostDigits !== ''}
								· Belanja {rupiah(Number(purchaseCostDigits))}
							{/if}
						</p>
						<div class="flex gap-2">
							<button
								type="button"
								onclick={exitStockEdit}
								class="inline-flex h-10 items-center rounded-xl border border-border px-4 text-xs font-bold"
							>
								Batal
							</button>
							<button
								type="button"
								disabled={busy}
								onclick={() => saveBulkStock(menuData.items, menuData.addons)}
								class="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-strong disabled:opacity-50"
							>
								{#if busy}<Loader2 class="size-4 animate-spin" />{/if}
								Simpan &amp; Kunci
							</button>
						</div>
					</div>
				{/if}

				{#if profitMode === 'DAILY_PURCHASE' && dailyPurchasesRes.data}
					{@const dpData = dailyPurchasesRes.data}
					<section aria-label="Riwayat belanja modal harian" class="overflow-hidden rounded-2xl border border-border bg-card">
						<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
							<div>
								<h2 class="font-display text-base font-bold">Riwayat Belanja Modal Harian</h2>
								<p class="text-xs text-muted-foreground">
									Total belanja modal tercatat hari ini ({dpData.today_date}):
									<strong class="text-foreground tabular-nums">{rupiah(dpData.today_total_cents)}</strong>
								</p>
							</div>
						</div>
						{#if dpData.items.length === 0}
							<p class="px-4 py-6 text-center text-xs font-semibold text-muted-foreground">
								Belum ada catatan belanja modal harian. Klik "Edit Stok" untuk mencatat stok beserta biaya belanja modal hari ini.
							</p>
						{:else}
							<ul class="divide-y divide-border">
								{#each dpData.items as log (log.id)}
									<li class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
										<div class="min-w-0">
											<div class="flex flex-wrap items-center gap-2">
												<span class="rounded-md bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">
													{log.purchase_date}
												</span>
												<span class="font-display text-base font-bold text-primary-strong tabular-nums">
													{rupiah(log.total_cost_cents)}
												</span>
											</div>
											<p class="mt-0.5 truncate text-xs text-muted-foreground">
												{log.notes || 'Belanja stok harian'} · {dateTimeOf(log.created_at)}
												{#if log.created_by_username}· oleh {log.created_by_username}{/if}
											</p>
										</div>
										{#if isOwner}
											<button
												type="button"
												disabled={busyKey === `dp-del:${log.id}`}
												onclick={() => removeDailyPurchase(log.id)}
												class="grid size-9 shrink-0 place-items-center rounded-lg border border-border text-primary-strong hover:bg-primary/10 disabled:opacity-50"
												title="Hapus catatan belanja"
												aria-label="Hapus catatan belanja {log.purchase_date}"
											>
												{#if busyKey === `dp-del:${log.id}`}
													<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
												{:else}
													<Trash2 class="size-3.5" aria-hidden="true" />
												{/if}
											</button>
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
					</section>
				{/if}
			{:else if tab === 'menu'}
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="flex flex-wrap items-center gap-2">
						<div class="relative w-56">
							<Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
							<input
								type="search"
								bind:value={search}
								placeholder="Cari menu..."
								class="h-10 w-full rounded-xl border border-border bg-card pr-3 pl-9 text-sm"
							/>
						</div>
						<div class="w-48 [&>button]:h-10 [&>button]:min-h-10! [&>button]:rounded-xl [&>button]:border [&>button]:border-border [&>button]:bg-card [&>button]:px-3 [&>button]:text-sm">
							<CustomSelect
								id="prod-cat-filter"
								ariaLabel="Filter kategori produk"
								bind:value={catFilter}
								options={[
									{ value: 'all', label: 'Semua Kategori' },
									...categories.map((c) => ({ value: c.slug, label: c.label }))
								]}
								onchange={(nextCat) => {
									const p = new URLSearchParams();
									p.set('tab', tab);
									if (nextCat && nextCat !== 'all') p.set('cat', nextCat);
									goto(`/owner/products?${p.toString()}`, {
										keepFocus: true,
										noScroll: true,
										replaceState: true
									});
								}}
							/>
						</div>
						{#if isOwner}
							<button
								type="button"
								onclick={() => (manageCats = true)}
								class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold hover:border-primary/40"
							>
								<Tags class="size-4 text-primary" />
								Kelola Kategori
							</button>
							<button
								type="button"
								onclick={() => (archivedMenuModal = true)}
								class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold hover:border-primary/40"
							>
								<ArchiveRestore class="size-4 text-primary" />
								<span>Menu Terarsip</span>
								{#if archivedMenus.length > 0}
									<span class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-extrabold text-primary-strong tabular-nums">
										{archivedMenus.length}
									</span>
								{/if}
							</button>
						{/if}
					</div>
				</div>

				{@const q = search.trim().toLowerCase()}
				{@const items = menuData.items.filter(
					(i) =>
						(catFilter === 'all' || i.category.slug === catFilter) &&
						(!q || i.name.toLowerCase().includes(q))
				)}

				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{#each items as item}
						{@const profit = item.price_cents - item.hpp_cents}
						{@const marginPct = item.price_cents > 0 ? Math.round((profit / item.price_cents) * 100) : 0}
						<article class="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
							<div class="flex gap-3">
								<div class="size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
									{#if item.image_url}
										<img src={item.image_url} alt={item.name} class="h-full w-full object-cover" />
									{:else}
										<div class="grid h-full w-full place-items-center text-primary/40">
											<UtensilsCrossed class="size-6" />
										</div>
									{/if}
								</div>
								<div class="min-w-0 flex-1">
									<p class="truncate font-display text-base font-bold">{item.name}</p>
									<p class="text-xs text-muted-foreground">{item.category.label}</p>
									<p class="mt-1 text-sm font-extrabold text-primary-strong">
										{rupiah(item.price_cents)}
										<span class="text-xs font-bold text-done">({marginPct}%)</span>
									</p>
									<p class="text-xs text-muted-foreground tabular-nums">
										Stok: {item.stock ?? '–'} · HPP {rupiah(item.hpp_cents)}
									</p>
								</div>
							</div>

							<div class="flex items-center justify-between border-t border-border/60 pt-2.5">
								<button
									type="button"
									disabled={busyKey === `menu-avail:${item.id}`}
									onclick={() => toggleMenuAvail(item)}
									class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-extrabold disabled:opacity-60 {item.available
										? 'bg-done-soft text-done'
										: 'bg-muted text-muted-foreground'}"
								>
									{#if busyKey === `menu-avail:${item.id}`}
										<Loader2 class="size-3 animate-spin" />
									{/if}
									{item.available ? 'Tersedia' : 'Habis'}
								</button>

								{#if isOwner}
									<div class="flex items-center gap-1">
										<button
											type="button"
											onclick={() => openEditMenu(item)}
											class="grid size-8 place-items-center rounded-lg border border-border hover:border-primary"
											title="Edit"
										>
											<Pencil class="size-3.5" />
										</button>
										<button
											type="button"
											disabled={busyKey === `menu-del:${item.id}`}
											onclick={() => openDeleteMenuDialog(item)}
											class="grid size-8 place-items-center rounded-lg border border-border text-primary-strong hover:bg-primary/10 disabled:opacity-60"
											title="Hapus / Arsipkan"
											aria-label="Hapus atau arsipkan {item.name}"
										>
											{#if busyKey === `menu-del:${item.id}`}
												<Loader2 class="size-3.5 animate-spin" />
											{:else}
												<Trash2 class="size-3.5" />
											{/if}
										</button>
									</div>
								{/if}
							</div>
						</article>
					{/each}
				</div>
			{:else}
				<div class="overflow-x-auto rounded-2xl border border-border bg-card">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground">
							<tr>
								<th class="p-3">Nama Add-on</th>
								<th class="p-3 text-right">Harga</th>
								<th class="p-3 text-right">HPP</th>
								<th class="p-3 text-center">Stok</th>
								<th class="p-3 text-center">Status</th>
								{#if isOwner}
									<th class="p-3 text-right">Aksi</th>
								{/if}
							</tr>
						</thead>
						<tbody class="divide-y divide-border/60">
							{#each menuData.addons as a}
								<tr>
									<td class="p-3 font-bold">{a.name}</td>
									<td class="p-3 text-right font-bold">{rupiah(a.price_cents)}</td>
									<td class="p-3 text-right text-muted-foreground">{rupiah(a.hpp_cents)}</td>
									<td class="p-3 text-center text-xs font-bold whitespace-nowrap">
										{#if a.shared_stock_role}
											<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-muted-foreground">Ikut Stok Nastel</span>
										{:else}
											{a.stock ?? '–'}
										{/if}
									</td>
									<td class="p-3 text-center whitespace-nowrap">
										<button
											type="button"
											disabled={busyKey === `addon-avail:${a.id}`}
											onclick={() => toggleAddonAvail(a)}
											class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-extrabold disabled:opacity-60 {a.available
												? 'bg-done-soft text-done'
												: 'bg-muted text-muted-foreground'}"
										>
											{#if busyKey === `addon-avail:${a.id}`}
												<Loader2 class="size-3 animate-spin" />
											{/if}
											{a.available ? 'Tersedia' : 'Habis'}
										</button>
									</td>
									{#if isOwner}
										<td class="p-3 text-right">
											<button
												type="button"
												onclick={() => openEditAddon(a)}
												class="mr-1 rounded-lg border border-border p-1.5 hover:border-primary"
											>
												<Pencil class="size-3.5" />
											</button>
											<button
												type="button"
												disabled={busyKey === `addon-del:${a.id}`}
												onclick={() => removeAddon(a.id)}
												class="rounded-lg border border-border p-1.5 text-primary-strong disabled:opacity-60"
											>
												{#if busyKey === `addon-del:${a.id}`}
													<Loader2 class="size-3.5 animate-spin" />
												{:else}
													<Trash2 class="size-3.5" />
												{/if}
											</button>
										</td>
									{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}

			<!-- Track Picker Modal -->
			{#if trackPickerOpen}
				<div class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onclick={() => (trackPickerOpen = false)}>
					<div class="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-card shadow-2xl" onclick={(e) => e.stopPropagation()}>
						<div class="border-b border-border px-4 py-3">
							<h2 class="font-display text-lg font-bold">Item di Stok Harian</h2>
							<p class="text-xs text-muted-foreground">Centang untuk memantau stok. Item yang dilepas dianggap selalu tersedia.</p>
						</div>
						<div class="flex-1 overflow-y-auto pb-2">
							<p class="px-4 pt-3 pb-1 text-xs font-bold text-muted-foreground uppercase">Menu Utama</p>
							<ul class="divide-y divide-border">
								{#each menuData.items as m}
									<li>
										<label class="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-primary/5">
											<input
												type="checkbox"
												checked={isItemTracked(m)}
												onchange={(e) => toggleTrackStock('menu', m.id, (e.currentTarget as HTMLInputElement).checked)}
												class="size-5 accent-primary"
											/>
											<span class="min-w-0 flex-1">
												<span class="block truncate text-sm font-bold">{m.name}</span>
												<span class="block text-xs text-muted-foreground">{rupiah(m.price_cents)}</span>
											</span>
										</label>
									</li>
								{/each}
							</ul>
							<p class="mt-2 border-t border-border px-4 pt-3 pb-1 text-xs font-bold text-muted-foreground uppercase">Add-on</p>
							<ul class="divide-y divide-border">
								{#each menuData.addons as a}
									{@const isShared = Boolean(a.shared_stock_role)}
									<li>
										<label class="flex min-h-12 items-center gap-3 px-4 py-2 {isShared ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-primary/5'}">
											<input
												type="checkbox"
												checked={isItemTracked(a)}
												disabled={isShared}
												onchange={(e) => toggleTrackStock('addon', a.id, (e.currentTarget as HTMLInputElement).checked)}
												class="size-5 accent-primary"
											/>
											<span class="min-w-0 flex-1">
												<span class="block truncate text-sm font-bold">{a.name}</span>
												<span class="block text-xs text-muted-foreground">{rupiah(a.price_cents)}</span>
											</span>
											{#if isShared}
												<span class="rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
													Ikut Stok Nastel
												</span>
											{/if}
										</label>
									</li>
								{/each}
							</ul>
						</div>
						<div class="border-t border-border p-3">
							<button
								type="button"
								onclick={() => (trackPickerOpen = false)}
								class="h-10 w-full rounded-xl bg-primary text-sm font-bold text-on-primary"
							>
								Selesai
							</button>
						</div>
					</div>
				</div>
			{/if}

			<!-- Category Manager Modal -->
			{#if manageCats}
				<div class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onclick={() => (manageCats = false)}>
					<div class="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-card shadow-2xl" onclick={(e) => e.stopPropagation()}>
						<div class="flex items-center justify-between border-b border-border px-5 py-3.5">
							<h2 class="font-display text-lg font-bold">Kelola Kategori</h2>
							<button type="button" onclick={() => (manageCats = false)}><X class="size-5" /></button>
						</div>
						<div class="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
							<form onsubmit={saveCategory} class="flex flex-wrap gap-2 rounded-xl border border-border bg-background p-3">
								<input required bind:value={cLabel} placeholder="Nama Kategori" class="min-h-10 min-w-0 flex-1 rounded-lg border border-border bg-card px-3" />
								<input bind:value={cSlug} placeholder="Slug" class="min-h-10 w-28 rounded-lg border border-border bg-card px-3" />
								<input type="number" bind:value={cOrder} class="min-h-10 w-16 rounded-lg border border-border bg-card px-2 text-center" />
								<button type="submit" disabled={busy} class="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-on-primary disabled:opacity-50">
									{#if busy}<Loader2 class="size-3.5 animate-spin" />{/if}
									{editingCatId ? 'Simpan' : 'Tambah'}
								</button>
							</form>
							<ul class="divide-y divide-border rounded-xl border border-border">
								{#each categories as c}
									<li class="flex items-center justify-between px-3 py-2.5">
										<div>
											<p class="font-bold">{c.label}</p>
											<p class="text-xs text-muted-foreground">{c.slug} · urutan {c.sort_order}</p>
										</div>
										<div class="flex gap-1">
											<button
												type="button"
												onclick={() => {
													editingCatId = c.id;
													cLabel = c.label;
													cSlug = c.slug;
													cOrder = c.sort_order;
												}}
												class="rounded-lg border border-border p-1.5"
											>
												<Pencil class="size-3.5" />
											</button>
											{#if !c.is_default}
												<button
													type="button"
													disabled={busyKey === `cat-del:${c.id}`}
													onclick={() => removeCategory(c.id)}
													class="rounded-lg border border-border p-1.5 text-primary-strong disabled:opacity-60"
												>
													{#if busyKey === `cat-del:${c.id}`}
														<Loader2 class="size-3.5 animate-spin" />
													{:else}
														<Trash2 class="size-3.5" />
													{/if}
												</button>
											{/if}
										</div>
									</li>
								{/each}
							</ul>
						</div>
					</div>
				</div>
			{/if}

			<!-- Menu Editor Drawer -->
			{#if menuModal}
				<div
					transition:fade={{ duration: 170 }}
					class="fixed inset-0 z-50 flex flex-col justify-end bg-foreground/60 md:flex-row md:justify-end"
					role="dialog"
					aria-modal="true"
					aria-labelledby="menu-drawer-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && (menuModal = false)}
					onclick={() => (menuModal = false)}
				>
					<div
						transition:sheetSlide={{ variant: 'responsive-right' }}
						use:swipeSheet={{ variant: 'responsive-right', onClose: () => (menuModal = false) }}
						class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card md:h-full md:max-h-none md:max-w-xl md:rounded-none md:border-t-0 md:border-l"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<DrawerHandle />
						<div class="flex shrink-0 items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
							<h2 id="menu-drawer-title" class="font-display text-xl font-bold">
								{editingMenuId ? 'Edit Menu' : 'Tambah Menu Baru'}
							</h2>
							<button
								type="button"
								onclick={() => (menuModal = false)}
								class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
								aria-label="Tutup form produk"
							>
								<X class="size-5" aria-hidden="true" />
							</button>
						</div>

						<form onsubmit={saveMenu} class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5 text-sm">
							<div class="grid gap-3 sm:grid-cols-2">
								<div>
									<label class="text-xs font-bold" for="m-name">Nama Menu</label>
									<input id="m-name" required bind:value={mName} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
								<div>
									<label class="text-xs font-bold" for="m-slug">Slug</label>
									<input id="m-slug" bind:value={mSlug} placeholder="otomatis dari nama" class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
							</div>

							<div class="grid gap-3 sm:grid-cols-3">
								<div>
									<label class="text-xs font-bold" for="m-price">Harga Jual (Rp)</label>
									<input id="m-price" type="number" min="0" required bind:value={mPrice} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
								<div>
									<label class="text-xs font-bold" for="m-hpp">HPP (Rp)</label>
									<input id="m-hpp" type="number" min="0" required bind:value={mHpp} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
								<div>
									<label class="text-xs font-bold" for="m-cat">Kategori</label>
									<div class="mt-1 [&>button]:min-h-10 [&>button]:rounded-xl [&>button]:border [&>button]:border-border [&>button]:px-3 [&>button]:text-sm">
										<CustomSelect
											id="m-cat"
											ariaLabel="Kategori produk"
											bind:value={mCatId}
											options={categories.map((c) => ({ value: c.id, label: c.label }))}
										/>
									</div>
								</div>
							</div>

							<div class="grid gap-3 rounded-xl border border-border bg-background p-3 sm:grid-cols-2">
								<label class="flex cursor-pointer items-center gap-2 text-xs font-bold">
									<input type="checkbox" bind:checked={mTrackStock} class="size-4 accent-primary" />
									Pantau di Stok Harian
								</label>
								{#if mTrackStock}
									<div>
										<label class="text-xs font-bold" for="m-stock">Stok Porsi</label>
										<input id="m-stock" type="number" min="0" bind:value={mStock} class="mt-1 min-h-9 w-full rounded-lg border border-border bg-card px-3" />
									</div>
								{/if}
							</div>

							<div>
								<label class="text-xs font-bold" for="m-desc">Deskripsi Singkat</label>
								<input id="m-desc" bind:value={mDesc} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
							</div>

							<div>
								<label class="text-xs font-bold" for="m-detail">Detail Lengkap</label>
								<textarea id="m-detail" rows="2" bind:value={mDetail} class="mt-1 w-full rounded-xl border border-border px-3 py-2"></textarea>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<div>
									<label class="text-xs font-bold" for="m-tag">Tag (opsional)</label>
									<input id="m-tag" bind:value={mTag} placeholder="Terlaris / Baru / Hemat" class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
								<div class="flex items-end pb-2">
									<label class="flex cursor-pointer items-center gap-2 text-xs font-bold">
										<input type="checkbox" bind:checked={mSpicy} class="size-4 accent-primary" />
										Menu Pedas
									</label>
								</div>
							</div>

							<div>
								<label class="text-xs font-bold" for="m-ing">Bahan (pisahkan dengan koma)</label>
								<input id="m-ing" bind:value={mIngredientsText} placeholder="Telur, Cabai rawit, Nasi putih" class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
							</div>

							<div>
								<p class="text-xs font-bold">Add-on yang Didukung</p>
								<div class="mt-1.5 flex flex-wrap gap-2">
									{#each menuData.addons as a}
										{@const checked = mEligibleAddons.includes(a.id)}
										<label class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold {checked ? 'border-primary bg-primary/5' : 'border-border'}">
											<input
												type="checkbox"
												{checked}
												onchange={() =>
													(mEligibleAddons = checked
														? mEligibleAddons.filter((x) => x !== a.id)
														: [...mEligibleAddons, a.id])}
											/>
											{a.name}
										</label>
									{/each}
								</div>
							</div>

							<div>
								<p class="text-xs font-bold">Foto Produk (JPG/PNG/WebP, maks 2 MB)</p>
								{#if mImagePreviewUrl || mImageUrl}
									<div class="mt-1.5 overflow-hidden rounded-xl border border-border bg-background">
										<img src={mImagePreviewUrl ?? mImageUrl ?? ''} alt="Preview produk" class="h-32 w-full object-cover" />
									</div>
								{/if}
								<label class="mt-1.5 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-background px-3 py-2.5 text-xs font-bold">
									<ImagePlus class="size-4 text-primary" />
									<span>{mImageFile ? mImageFile.name : mImageUrl ? 'Ganti foto produk' : 'Pilih foto (JPG/PNG/WebP)'}</span>
									<input type="file" accept="image/jpeg,image/png,image/webp" onchange={handleMenuImageChange} class="sr-only" />
								</label>
								{#if mImageError}
									<p role="alert" class="mt-1 text-xs font-bold text-primary-strong">{mImageError}</p>
								{/if}
							</div>

							{#if mModalError && mModalError !== mImageError}
								<p role="alert" class="rounded-xl bg-primary/10 px-3 py-2 text-xs font-bold text-primary-strong">
									{mModalError}
								</p>
							{/if}

							<button
								type="submit"
								disabled={busy}
								class="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-on-primary"
							>
								{#if busy}<Loader2 class="size-4 animate-spin" />{/if}
								<span>Simpan Menu</span>
							</button>
						</form>
					</div>
				</div>
			{/if}

			<!-- Addon Editor Drawer -->
			{#if addonModal}
				<div
					transition:fade={{ duration: 170 }}
					class="fixed inset-0 z-50 flex flex-col justify-end bg-foreground/60 md:flex-row md:justify-end"
					role="dialog"
					aria-modal="true"
					aria-labelledby="addon-drawer-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && (addonModal = false)}
					onclick={() => (addonModal = false)}
				>
					<div
						transition:sheetSlide={{ variant: 'responsive-right' }}
						use:swipeSheet={{ variant: 'responsive-right', onClose: () => (addonModal = false) }}
						class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card md:h-full md:max-h-none md:max-w-xl md:rounded-none md:border-t-0 md:border-l"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<DrawerHandle />
						<div class="flex shrink-0 items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
							<h2 id="addon-drawer-title" class="font-display text-xl font-bold">
								{editingAddonId ? 'Edit Add-on' : 'Tambah Add-on'}
							</h2>
							<button
								type="button"
								onclick={() => (addonModal = false)}
								class="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
								aria-label="Tutup form add-on"
							>
								<X class="size-5" aria-hidden="true" />
							</button>
						</div>
						<form onsubmit={saveAddon} class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5 text-sm">
							<input required bind:value={aName} placeholder="Nama Add-on" class="min-h-10 rounded-xl border border-border px-3" />
							<input bind:value={aSlug} placeholder="Slug (opsional)" class="min-h-10 rounded-xl border border-border px-3" />
							<div class="grid grid-cols-2 gap-3">
								<div>
									<label class="text-xs font-bold" for="a-price">Harga (Rp)</label>
									<input id="a-price" type="number" min="0" required bind:value={aPrice} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
								<div>
									<label class="text-xs font-bold" for="a-hpp">HPP (Rp)</label>
									<input id="a-hpp" type="number" min="0" required bind:value={aHpp} class="mt-1 min-h-10 w-full rounded-xl border border-border px-3" />
								</div>
							</div>
							{#if aSharedRole}
								<p class="rounded-xl bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
									Add-on ini mengikuti stok Nasi Telur secara otomatis.
								</p>
							{:else}
								<div class="grid grid-cols-2 items-center gap-3 rounded-xl border border-border bg-background p-3">
									<label class="flex cursor-pointer items-center gap-2 text-xs font-bold">
										<input type="checkbox" bind:checked={aTrackStock} class="size-4 accent-primary" />
										Pantau Stok
									</label>
									{#if aTrackStock}
										<input type="number" min="0" bind:value={aStock} placeholder="Stok porsi" class="min-h-9 rounded-lg border border-border bg-card px-3" />
									{/if}
								</div>
							{/if}
							<input bind:value={aDesc} placeholder="Deskripsi singkat (opsional)" class="min-h-10 rounded-xl border border-border px-3" />
							<label class="flex cursor-pointer items-center gap-2 text-xs font-bold">
								<input type="checkbox" bind:checked={aSpicy} class="size-4 accent-primary" />
								Pedas
							</label>
							<button type="submit" disabled={busy} class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-on-primary disabled:opacity-50">
								{#if busy}<Loader2 class="size-4 animate-spin" />{/if}
								<span>Simpan Add-on</span>
							</button>
						</form>
					</div>
				</div>
			{/if}

			<!-- Delete Menu Choice Dialog -->
			{#if deleteMenuTarget}
				{@const delBusy = busyKey === `menu-del:${deleteMenuTarget.id}`}
				<div
					class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-[2px]"
					role="alertdialog"
					aria-modal="true"
					aria-labelledby="delete-menu-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && !delBusy && (deleteMenuTarget = null)}
					onclick={() => !delBusy && (deleteMenuTarget = null)}
				>
					<div
						class="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<div class="flex items-start gap-3">
							<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-strong">
								<Trash2 class="size-5" aria-hidden="true" />
							</span>
							<div class="min-w-0 flex-1">
								<h2 id="delete-menu-title" class="font-display text-lg font-bold leading-snug">
									Hapus Menu "{deleteMenuTarget.name}"?
								</h2>
								<p class="mt-0.5 text-xs font-semibold text-muted-foreground">
									{deleteMenuTarget.category.label} · {rupiah(deleteMenuTarget.price_cents)}
								</p>
							</div>
						</div>

						<div class="mt-4 space-y-2.5">
							<button
								type="button"
								disabled={delBusy}
								onclick={() => (deleteMenuMode = 'soft')}
								class="flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors {deleteMenuMode === 'soft'
									? 'border-primary bg-primary/5'
									: 'border-border bg-background hover:border-primary/40'}"
							>
								<span
									class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border {deleteMenuMode === 'soft'
										? 'border-primary bg-primary'
										: 'border-muted-foreground/50'}"
								>
									{#if deleteMenuMode === 'soft'}
										<span class="size-1.5 rounded-full bg-white"></span>
									{/if}
								</span>
								<div class="min-w-0 flex-1">
									<p class="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
										<Archive class="size-3.5 text-primary" aria-hidden="true" />
										Arsipkan (Bisa Restore)
									</p>
									<p class="mt-0.5 text-xs text-muted-foreground">
										Menu disembunyikan dari daftar aktif dan pelanggan, namun dapat dipulihkan kembali lewat <strong>Menu Terarsip</strong>.
									</p>
								</div>
							</button>

							<button
								type="button"
								disabled={delBusy}
								onclick={() => (deleteMenuMode = 'permanent')}
								class="flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors {deleteMenuMode === 'permanent'
									? 'border-primary-strong bg-primary/10'
									: 'border-border bg-background hover:border-primary/40'}"
							>
								<span
									class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border {deleteMenuMode === 'permanent'
										? 'border-primary-strong bg-primary-strong'
										: 'border-muted-foreground/50'}"
								>
									{#if deleteMenuMode === 'permanent'}
										<span class="size-1.5 rounded-full bg-white"></span>
									{/if}
								</span>
								<div class="min-w-0 flex-1">
									<p class="flex items-center gap-1.5 text-xs font-extrabold text-primary-strong">
										<Trash2 class="size-3.5" aria-hidden="true" />
										Hapus Permanen
									</p>
									<p class="mt-0.5 text-xs text-muted-foreground">
										Menghapus menu beserta HPP, bahan, dan foto secara permanen. Tidak dapat dipulihkan dan ditolak jika ada pesanan aktif.
									</p>
								</div>
							</button>
						</div>

						{#if deleteMenuMode === 'permanent'}
							<div class="mt-3 flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-xs font-semibold text-primary-strong">
								<AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
								<span>Tindakan hapus permanen tidak dapat dibatalkan.</span>
							</div>
						{/if}

						<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
							<button
								type="button"
								disabled={delBusy}
								onclick={() => (deleteMenuTarget = null)}
								class="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted disabled:opacity-50"
							>
								Batal
							</button>
							<button
								type="button"
								disabled={delBusy}
								onclick={confirmDeleteMenu}
								class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-on-primary disabled:opacity-50 {deleteMenuMode === 'permanent'
									? 'bg-primary-strong hover:bg-primary'
									: 'bg-primary hover:bg-primary-strong'}"
							>
								{#if delBusy}
									<Loader2 class="size-4 animate-spin" aria-hidden="true" />
								{/if}
								{deleteMenuMode === 'permanent' ? 'Hapus Permanen' : 'Arsipkan Menu'}
							</button>
						</div>
					</div>
				</div>
			{/if}

			<!-- Archived Menus Dialog (Restore & Hapus Permanen) -->
			{#if archivedMenuModal}
				<div
					class="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
					role="dialog"
					aria-modal="true"
					aria-labelledby="archived-menu-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && !permanentDeleteTarget && (archivedMenuModal = false)}
					onclick={() => (archivedMenuModal = false)}
				>
					<div
						class="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<div class="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
							<div>
								<h2 id="archived-menu-title" class="flex items-center gap-2 font-display text-lg font-bold">
									<ArchiveRestore class="size-5 text-primary" aria-hidden="true" />
									Menu Terarsip ({archivedMenus.length})
								</h2>
								<p class="mt-0.5 text-xs text-muted-foreground">
									Menu yang diarsipkan disembunyikan dari pelanggan. Anda dapat memulihkan (Restore) atau menghapus secara permanen.
								</p>
							</div>
							<button
								type="button"
								onclick={() => (archivedMenuModal = false)}
								class="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-background hover:bg-primary/10"
								aria-label="Tutup dialog menu terarsip"
							>
								<X class="size-4" aria-hidden="true" />
							</button>
						</div>

						<div class="flex-1 overflow-y-auto p-5">
							{#if archivedMenus.length === 0}
								<div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background px-4 py-10 text-center">
									<Archive class="size-8 text-muted-foreground/60" aria-hidden="true" />
									<p class="mt-2 text-sm font-bold text-foreground">Belum ada menu terarsip</p>
									<p class="mt-0.5 text-xs text-muted-foreground">
										Menu yang Anda arsipkan akan muncul di sini untuk dipulihkan atau dihapus permanen.
									</p>
								</div>
							{:else}
								<ul class="divide-y divide-border rounded-2xl border border-border bg-background">
									{#each archivedMenus as item (item.id)}
										{@const restoring = busyKey === `menu-restore:${item.id}`}
										{@const deleting = busyKey === `menu-perm:${item.id}`}
										<li class="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
											<div class="flex min-w-0 items-center gap-3">
												<div class="size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
													{#if item.image_url}
														<img src={item.image_url} alt={item.name} class="h-full w-full object-cover opacity-80" />
													{:else}
														<div class="grid h-full w-full place-items-center text-primary/40">
															<UtensilsCrossed class="size-5" aria-hidden="true" />
														</div>
													{/if}
												</div>
												<div class="min-w-0 flex-1">
													<p class="truncate font-display text-sm font-bold text-foreground">{item.name}</p>
													<p class="text-xs text-muted-foreground">
														{item.category.label} · {rupiah(item.price_cents)} · HPP {rupiah(item.hpp_cents)}
													</p>
													<span class="mt-1 inline-flex items-center rounded-md bg-waiting-soft px-2 py-0.5 text-[11px] font-bold text-waiting">
														Diarsipkan
													</span>
												</div>
											</div>

											<div class="flex shrink-0 items-center justify-end gap-2">
												<button
													type="button"
													disabled={restoring || deleting}
													onclick={() => restoreMenu(item)}
													class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-done-soft px-3 text-xs font-extrabold text-done hover:opacity-90 disabled:opacity-50"
												>
													{#if restoring}
														<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
													{:else}
														<RotateCcw class="size-3.5" aria-hidden="true" />
													{/if}
													Restore
												</button>
												<button
													type="button"
													disabled={restoring || deleting}
													onclick={() => (permanentDeleteTarget = item)}
													class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-card px-3 text-xs font-extrabold text-primary-strong hover:bg-primary/10 disabled:opacity-50"
												>
													{#if deleting}
														<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
													{:else}
														<Trash2 class="size-3.5" aria-hidden="true" />
													{/if}
													Hapus Permanen
												</button>
											</div>
										</li>
									{/each}
								</ul>
							{/if}
						</div>

						<div class="flex justify-end border-t border-border px-5 py-3">
							<button
								type="button"
								onclick={() => (archivedMenuModal = false)}
								class="inline-flex h-10 items-center rounded-xl border border-border bg-background px-4 text-xs font-bold hover:bg-muted"
							>
								Tutup
							</button>
						</div>
					</div>
				</div>
			{/if}

			<!-- Confirm Permanent Delete From Archive Dialog -->
			{#if permanentDeleteTarget}
				{@const permBusy = busyKey === `menu-perm:${permanentDeleteTarget.id}`}
				<div
					class="fixed inset-0 z-[60] grid place-items-center bg-black/55 p-4 backdrop-blur-[2px]"
					role="alertdialog"
					aria-modal="true"
					aria-labelledby="perm-delete-menu-title"
					tabindex="-1"
					onkeydown={(e) => e.key === 'Escape' && !permBusy && (permanentDeleteTarget = null)}
					onclick={() => !permBusy && (permanentDeleteTarget = null)}
				>
					<div
						class="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<div class="flex items-start gap-3">
							<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary-strong">
								<AlertTriangle class="size-5" aria-hidden="true" />
							</span>
							<div>
								<h2 id="perm-delete-menu-title" class="font-display text-lg font-bold leading-snug">
									Hapus Permanen "{permanentDeleteTarget.name}"?
								</h2>
								<p class="mt-1 text-xs font-semibold text-muted-foreground">
									{permanentDeleteTarget.category.label} · {rupiah(permanentDeleteTarget.price_cents)}
								</p>
							</div>
						</div>

						<p class="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs font-semibold text-primary-strong">
							Menu beserta riwayat HPP, komposisi bahan, dan fotonya akan dihapus permanen dan tidak dapat di-restore kembali. Aksi akan ditolak jika masih ada pesanan aktif.
						</p>

						<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
							<button
								type="button"
								disabled={permBusy}
								onclick={() => (permanentDeleteTarget = null)}
								class="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold hover:bg-muted disabled:opacity-50"
							>
								Batal
							</button>
							<button
								type="button"
								disabled={permBusy}
								onclick={confirmPermanentDeleteFromArchive}
								class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary-strong px-4 text-sm font-bold text-on-primary hover:bg-primary disabled:opacity-50"
							>
								{#if permBusy}
									<Loader2 class="size-4 animate-spin" aria-hidden="true" />
								{/if}
								Ya, Hapus Permanen
							</button>
						</div>
					</div>
				</div>
			{/if}
		{/if}
	</div>
</main>
