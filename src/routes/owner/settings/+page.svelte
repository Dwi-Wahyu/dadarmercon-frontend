<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import {
		AlertTriangle,
		Bell,
		Calculator,
		Check,
		Clock3,
		ImagePlus,
		Loader2,
		Lock,
		Minus,
		Plus,
		QrCode,
		RotateCcw,
		Store,
		Timer,
		Volume2
	} from 'lucide-svelte';
	import OpenStoreStockModal from '$lib/components/OpenStoreStockModal.svelte';
	import QrisCanvas from '$lib/components/QrisCanvas.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { dayName, getStoreOpenStatus } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import { playNotificationChime } from '$lib/sound';
	import { toast as globalToast } from '$lib/toast.svelte';
	import type { BusinessHour, OpenMode, ProfitMode } from '$lib/types';

	let { data } = $props();

	const configRes = createAsyncResource(() => data.config);
	const menuRes = createAsyncResource(() => data.menu);

	// Display Mon -> Sun (same order as reference)
	const WEEK_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

	const INPUT_CLS =
		'min-h-12 w-full rounded-xl border-2 border-border bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus:border-primary focus:outline-none';
	const FOOT_BTN_SECONDARY =
		'inline-flex h-11 items-center justify-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-background disabled:opacity-50';
	const TIME_INPUT_CLS =
		'min-h-11 w-[4.5rem] rounded-lg border border-border bg-background px-2 text-center text-base font-bold text-foreground tabular-nums focus:border-primary focus:outline-none';

	let initialized = $state(false);
	let storeName = $state('');
	let location = $state('');
	let waNumber = $state('');
	let waError = $state('');
	let qrisNmid = $state('');
	let openMode = $state<OpenMode>('auto');
	let closedNote = $state('');
	let payWindowMinutes = $state(10);
	let prepMinutes = $state(15);
	let prepStr = $state('15');
	let receiptFooter = $state('');
	let soundOrder = $state(true);
	let soundProof = $state(true);
	let profitMode = $state<ProfitMode>('COGS');
	let hours = $state<BusinessHour[]>([]);

	// Lock states (locked by default matching Settings.tsx)
	let prepLocked = $state(true);
	let scheduleLocked = $state(true);
	let qrisLocked = $state(true);
	let profileLocked = $state(true);
	let confirmSave = $state<'profile' | 'qris' | null>(null);

	let savingPrep = $state(false);
	let savingHours = $state(false);
	let savingQris = $state(false);
	let savingProfile = $state(false);
	let savingProfitMode = $state(false);
	let uploadingQr = $state(false);
	let resettingQr = $state(false);
	let qrisError = $state('');
	let qrisFileInput: HTMLInputElement | undefined = $state();
	let openModal = $state(false);
	let togglingStore = $state(false);
	let pendingProfitMode = $state<ProfitMode | null>(null);

	$effect(() => {
		const cfg = configRes.data;
		if (!cfg) return;
		if (!initialized) {
			initialized = true;
			storeName = cfg.store_name;
			location = cfg.location;
			waNumber = cfg.wa_number;
			qrisNmid = cfg.qris_nmid;
			openMode = cfg.open_mode;
			closedNote = cfg.closed_note;
			payWindowMinutes = cfg.pay_window_minutes;
			prepMinutes = cfg.prep_minutes;
			prepStr = String(cfg.prep_minutes);
			receiptFooter = cfg.receipt_footer;
			soundOrder = cfg.sound_order;
			soundProof = cfg.sound_proof;
			profitMode = cfg.profit_mode ?? 'COGS';
			hours = cfg.business_hours.map((h) => ({ ...h }));
			return;
		}
		// Keep live fields synced on WS/invalidation when sections are locked
		openMode = cfg.open_mode;
		soundOrder = cfg.sound_order;
		soundProof = cfg.sound_proof;
		profitMode = cfg.profit_mode ?? 'COGS';
		if (prepLocked) {
			prepMinutes = cfg.prep_minutes;
			prepStr = String(cfg.prep_minutes);
		}
		if (scheduleLocked) {
			hours = cfg.business_hours.map((h) => ({ ...h }));
		}
		if (qrisLocked) {
			qrisNmid = cfg.qris_nmid;
			payWindowMinutes = cfg.pay_window_minutes;
		}
		if (profileLocked) {
			storeName = cfg.store_name;
			location = cfg.location;
			waNumber = cfg.wa_number;
			closedNote = cfg.closed_note;
			receiptFooter = cfg.receipt_footer;
		}
	});

	async function setStoreMode(mode: OpenMode): Promise<boolean> {
		if (togglingStore) return false;
		togglingStore = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ open_mode: mode })
			});
			openMode = mode;
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			return true;
		} catch (err) {
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal mengubah status toko.');
			return false;
		} finally {
			togglingStore = false;
		}
	}

	function clampPrep(raw: number): number {
		return Math.min(120, Math.max(1, Math.round(raw) || 1));
	}

	function cancelPrep() {
		prepStr = String(prepMinutes);
		prepLocked = true;
	}

	async function savePrep() {
		const n = clampPrep(Number(prepStr));
		prepStr = String(n);
		if (n === prepMinutes) {
			prepLocked = true;
			globalToast.info('Estimasi pengerjaan tidak berubah.');
			return;
		}
		savingPrep = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ prep_minutes: n })
			});
			prepMinutes = n;
			prepLocked = true;
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			globalToast.success(`Estimasi pengerjaan diatur ${n} menit.`);
		} catch (err) {
			prepStr = String(prepMinutes);
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan estimasi.');
		} finally {
			savingPrep = false;
		}
	}

	function cancelSchedule() {
		if (configRes.data) {
			hours = configRes.data.business_hours.map((h) => ({ ...h }));
		}
		scheduleLocked = true;
	}

	async function saveHours(e: Event) {
		e.preventDefault();
		savingHours = true;
		try {
			await apiFetch('/api/config/hours', {
				method: 'PUT',
				auth: true,
				body: JSON.stringify({ business_hours: hours })
			});
			scheduleLocked = true;
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			globalToast.success('Jadwal jam operasional mingguan berhasil disimpan.');
		} catch (err) {
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan jam operasional.');
		} finally {
			savingHours = false;
		}
	}

	async function uploadQrisImage(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		const err = validateUploadFile(file, UPLOAD_RULES.storeQris);
		if (err) {
			qrisError = err;
			globalToast.error(err);
			return;
		}
		qrisError = '';
		uploadingQr = true;
		try {
			const targetMime =
				file.type === 'image/png'
					? 'image/png'
					: file.type === 'image/webp'
						? 'image/webp'
						: 'image/jpeg';
			const { blob, contentType } = await prepareUploadImage(file, {
				maxDim: 1200,
				targetMime,
				quality: 0.9
			});
			const presigned = await apiFetch<{ upload_url: string; object_key: string }>(
				'/api/config/qris/upload-url',
				{
					method: 'POST',
					auth: true,
					body: JSON.stringify({ content_type: contentType, file_size_bytes: blob.size })
				}
			);
			await uploadFileToPresignedUrl(presigned.upload_url, blob, contentType);
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ qris_image_key: presigned.object_key })
			});
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			globalToast.success('Gambar kode QRIS berhasil diperbarui.');
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Gagal mengunggah gambar QRIS.';
			qrisError = msg;
			globalToast.error(msg);
		} finally {
			uploadingQr = false;
		}
	}

	async function resetQrisImage() {
		resettingQr = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ qris_image_key: '' })
			});
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			globalToast.success('QRIS dikembalikan ke tampilan standar.');
		} catch (err) {
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal menghapus gambar QRIS.');
		} finally {
			resettingQr = false;
		}
	}

	function cancelQris() {
		if (configRes.data) {
			qrisNmid = configRes.data.qris_nmid;
			payWindowMinutes = configRes.data.pay_window_minutes;
		}
		qrisError = '';
		qrisLocked = true;
	}

	function requestSaveQris(e: Event) {
		e.preventDefault();
		confirmSave = 'qris';
	}

	function cancelProfile() {
		if (configRes.data) {
			storeName = configRes.data.store_name;
			location = configRes.data.location;
			waNumber = configRes.data.wa_number;
			closedNote = configRes.data.closed_note;
			receiptFooter = configRes.data.receipt_footer;
		}
		waError = '';
		profileLocked = true;
	}

	function requestSaveProfile(e: Event) {
		e.preventDefault();
		const cleaned = waNumber.replace(/\D/g, '');
		if (!cleaned) {
			waError = 'Nomor WhatsApp kasir wajib diisi.';
			return;
		}
		waError = '';
		confirmSave = 'profile';
	}

	async function commitConfirmedSave() {
		if (confirmSave === 'qris') {
			savingQris = true;
			try {
				await apiFetch('/api/config', {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify({
						qris_nmid: qrisNmid.trim(),
						pay_window_minutes: Number(payWindowMinutes)
					})
				});
				qrisLocked = true;
				confirmSave = null;
				await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
				globalToast.success('Pengaturan QRIS & NMID berhasil disimpan dan dikunci.');
			} catch (err) {
				globalToast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan QRIS.');
			} finally {
				savingQris = false;
			}
		} else if (confirmSave === 'profile') {
			const cleanedWa = waNumber.replace(/\D/g, '') || waNumber.trim();
			waNumber = cleanedWa;
			savingProfile = true;
			try {
				await apiFetch('/api/config', {
					method: 'PATCH',
					auth: true,
					body: JSON.stringify({
						store_name: storeName.trim(),
						location: location.trim(),
						wa_number: cleanedWa,
						closed_note: closedNote.trim(),
						receipt_footer: receiptFooter.trim()
					})
				});
				profileLocked = true;
				confirmSave = null;
				await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
				globalToast.success('Profil Kedai & WhatsApp berhasil disimpan dan dikunci.');
			} catch (err) {
				globalToast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan profil kedai.');
			} finally {
				savingProfile = false;
			}
		}
	}

	async function toggleSoundPref(kind: 'order' | 'proof') {
		const nextOrder = kind === 'order' ? !soundOrder : soundOrder;
		const nextProof = kind === 'proof' ? !soundProof : soundProof;
		soundOrder = nextOrder;
		soundProof = nextProof;
		if ((kind === 'order' && nextOrder) || (kind === 'proof' && nextProof)) {
			playNotificationChime(kind);
		}
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify(kind === 'order' ? { sound_order: nextOrder } : { sound_proof: nextProof })
			});
			await invalidate('app:admin-config');
			globalToast.success(
				kind === 'order'
					? `Suara pesanan masuk ${nextOrder ? 'diaktifkan' : 'dimatikan'}.`
					: `Suara bukti bayar ${nextProof ? 'diaktifkan' : 'dimatikan'}.`
			);
		} catch (err) {
			if (kind === 'order') soundOrder = !nextOrder;
			else soundProof = !nextProof;
			globalToast.error(err instanceof ApiError ? err.message : 'Gagal mengubah preferensi suara.');
		}
	}

	function requestProfitModeChange(target: ProfitMode, storeIsOpen: boolean) {
		if (target === profitMode) return;
		if (storeIsOpen) {
			globalToast.warning(
				'Kedai masih buka / dalam jam operasional',
				'Tutup kedai terlebih dahulu sebelum mengganti mode perhitungan laba.'
			);
			return;
		}
		pendingProfitMode = target;
	}

	async function confirmProfitModeChange() {
		if (!pendingProfitMode) return;
		const nextMode = pendingProfitMode;
		savingProfitMode = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ profit_mode: nextMode })
			});
			profitMode = nextMode;
			pendingProfitMode = null;
			await Promise.all([
				invalidate('app:admin-config'),
				invalidate('app:config'),
				invalidate('app:analytics')
			]);
			globalToast.success(
				nextMode === 'DAILY_PURCHASE'
					? 'Mode Belanja Harian diaktifkan.'
					: 'Mode HPP (COGS) diaktifkan.'
			);
		} catch (err) {
			globalToast.error(
				err instanceof ApiError ? err.message : 'Gagal mengubah mode perhitungan laba.'
			);
		} finally {
			savingProfitMode = false;
		}
	}
</script>

{#snippet lockHeader(
	Icon: typeof Clock3,
	title: string,
	id: string,
	locked: boolean,
	saving: boolean,
	onUnlock: () => void,
	onCancel: () => void,
	onSave?: () => void
)}
	<div class="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
		<h2 {id} class="flex min-w-0 items-center gap-2 text-base font-bold">
			<Icon class="size-5 shrink-0 text-primary" aria-hidden="true" />
			<span class="truncate">{title}</span>
		</h2>
		{#if locked}
			<button
				type="button"
				onclick={onUnlock}
				class="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium hover:bg-muted"
			>
				<Lock class="size-3.5" aria-hidden="true" />
				Buka Kunci
			</button>
		{:else}
			<div class="flex shrink-0 items-center gap-2">
				<button
					type="button"
					disabled={saving}
					onclick={onCancel}
					class="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
				>
					Batal
				</button>
				<button
					type={onSave ? 'button' : 'submit'}
					disabled={saving}
					onclick={onSave}
					class="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-on-primary hover:bg-primary-strong disabled:opacity-50"
				>
					{#if saving}
						<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
					{:else}
						<Check class="size-3.5" aria-hidden="true" />
					{/if}
					Simpan &amp; Kunci
				</button>
			</div>
		{/if}
	</div>
{/snippet}

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-3 md:gap-4">
		{#if configRes.loading}
			<Skeleton variant="settings" />
		{:else if configRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat konfigurasi: {configRes.error instanceof Error
					? configRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if configRes.data}
			{@const cfg = configRes.data}
			{@const status = getStoreOpenStatus(hours.length ? hours : cfg.business_hours, openMode, closedNote)}

			<!-- STATUS OPERASIONAL -->
			<section aria-label="Status operasional kedai" class="flex flex-col gap-1">
				<div class="flex items-center justify-between gap-4 rounded-lg border border-border bg-card p-4">
					<div class="flex min-w-0 items-center gap-3">
						<span
							class="size-3 shrink-0 rounded-full transition-colors duration-150 {status.open
								? 'bg-done'
								: 'bg-primary/50'}"
							aria-hidden="true"
						></span>
						<div class="min-w-0">
							<p class="font-display text-base font-bold text-foreground">
								{status.open ? 'Kedai Sedang Buka' : 'Kedai Sedang Tutup'}
							</p>
							<p class="text-sm font-semibold text-muted-foreground">
								{status.open
									? 'Menerima pesanan Online QR & Kasir'
									: 'Pemesanan Online QR dijeda sementara'}
							</p>
						</div>
					</div>
					<button
						type="button"
						role="switch"
						disabled={togglingStore}
						aria-checked={status.open}
						aria-label="Ubah status kedai menjadi {status.open ? 'Tutup' : 'Buka'}"
						onclick={async (e) => {
							e.stopPropagation();
							if (togglingStore) return;
							if (status.open) {
								if (await setStoreMode('closed')) globalToast.success('Kedai ditutup sementara.');
							} else {
								openModal = true;
							}
						}}
						class="grid h-11 min-w-11 shrink-0 place-items-center px-1"
					>
						{#if togglingStore}
							<Loader2 class="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
						{:else}
							<span
								class="relative inline-flex h-8 w-14 items-center rounded-full p-0.5 transition-colors duration-150 {status.open
									? 'bg-done'
									: 'bg-muted-foreground/45'}"
								aria-hidden="true"
							>
								<span
									class="size-7 rounded-full bg-white shadow transition-transform duration-150 {status.open
										? 'translate-x-6'
										: 'translate-x-0'}"
								></span>
							</span>
						{/if}
					</button>
				</div>
				{#if openMode !== 'auto'}
					<button
						type="button"
						disabled={togglingStore}
						onclick={async () => {
							if (await setStoreMode('auto')) {
								globalToast.success('Status toko mengikuti jadwal operasional mingguan.');
							}
						}}
						class="inline-flex min-h-11 items-center gap-2 self-start rounded-md px-2 text-sm font-bold text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
					>
						<RotateCcw class="size-4" aria-hidden="true" />
						Ikuti jadwal otomatis
					</button>
				{/if}
			</section>

			<!-- PENGATURAN: grid 2 kolom datar, dipisah garis tipis -->
			<div class="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
				<!-- ESTIMASI PENGERJAAN -->
				<section aria-labelledby="prep-title" class="flex min-w-0 flex-col bg-card md:col-span-2">
					{@render lockHeader(
						Timer,
						'Estimasi Pengerjaan',
						'prep-title',
						prepLocked,
						savingPrep,
						() => {
							prepStr = String(prepMinutes);
							prepLocked = false;
						},
						cancelPrep,
						savePrep
					)}
					<div class="p-4">
						<div class="flex flex-wrap items-center gap-2">
							{#if !prepLocked}
								<button
									type="button"
									disabled={savingPrep}
									onclick={() => (prepStr = String(clampPrep((Number(prepStr) || 0) - 5)))}
									class="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card hover:bg-background disabled:opacity-50"
									aria-label="Kurangi 5 menit"
								>
									<Minus class="size-4" strokeWidth={3} aria-hidden="true" />
								</button>
							{/if}
							<label for="prep-minutes" class="sr-only">
								Estimasi pengerjaan per pesanan (menit)
							</label>
							<input
								id="prep-minutes"
								type="text"
								inputMode="numeric"
								value={prepStr}
								readonly={prepLocked}
								tabindex={prepLocked ? -1 : 0}
								oninput={(e) => (prepStr = e.currentTarget.value.replace(/\D/g, '').slice(0, 3))}
								class="h-10 w-20 rounded-lg border px-2 text-center font-semibold tabular-nums focus:outline-none {prepLocked
									? 'border-border bg-muted/50 text-foreground/75'
									: 'border-border bg-background focus:border-primary'}"
							/>
							{#if !prepLocked}
								<button
									type="button"
									disabled={savingPrep}
									onclick={() => (prepStr = String(clampPrep((Number(prepStr) || 0) + 5)))}
									class="grid h-10 w-10 place-items-center rounded-lg bg-primary text-on-primary hover:bg-primary-strong disabled:opacity-50"
									aria-label="Tambah 5 menit"
								>
									<Plus class="size-4" strokeWidth={3} aria-hidden="true" />
								</button>
							{/if}
							<span class="mr-2 text-sm text-muted-foreground">menit / pesanan</span>
							{#if !prepLocked}
								{#each [10, 15, 20, 30, 45] as m (m)}
									<button
										type="button"
										disabled={savingPrep}
										onclick={() => (prepStr = String(m))}
										aria-pressed={Number(prepStr) === m}
										class="h-10 rounded-lg border px-3.5 text-sm font-medium tabular-nums transition-colors {Number(prepStr) ===
										m
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border bg-card text-foreground hover:bg-background'}"
									>
										{m} mnt
									</button>
								{/each}
							{/if}
						</div>
					</div>
				</section>

				<!-- MODE PERHITUNGAN LABA -->
				<section aria-labelledby="profit-mode-title" class="flex min-w-0 flex-col bg-card md:col-span-2">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
						<h2 id="profit-mode-title" class="flex items-center gap-2 text-base font-bold">
							<Calculator class="size-5 shrink-0 text-primary" aria-hidden="true" />
							Mode Perhitungan Laba
						</h2>
						<span
							class="rounded-full px-3 py-0.5 text-xs font-extrabold {profitMode === 'DAILY_PURCHASE'
								? 'bg-waiting-soft text-waiting'
								: 'bg-done-soft text-done'}"
						>
							Aktif: {profitMode === 'DAILY_PURCHASE' ? 'Belanja Harian' : 'HPP (COGS)'}
						</span>
					</div>

					<div class="flex flex-col gap-3 p-4">
						{#if status.open}
							<div class="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
								<AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
								<p>
									Kedai sedang buka atau berada di dalam jam operasional. Tutup kedai terlebih dahulu sebelum mengganti mode perhitungan laba agar laporan keuangan harian tidak tercampur.
								</p>
							</div>
						{/if}

						<div class="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Pilih mode perhitungan laba">
							<button
								type="button"
								role="radio"
								aria-checked={profitMode === 'COGS'}
								disabled={savingProfitMode}
								onclick={() => requestProfitModeChange('COGS', status.open)}
								class="flex flex-col items-start gap-1.5 rounded-xl border-2 p-4 text-left transition-colors {profitMode ===
								'COGS'
									? 'border-primary bg-primary/5'
									: status.open
										? 'cursor-not-allowed border-border bg-muted/40 opacity-65'
										: 'border-border bg-card hover:border-primary/40 hover:bg-background'}"
							>
								<div class="flex w-full items-center justify-between gap-2">
									<span class="font-display text-base font-bold text-foreground">Mode HPP (COGS)</span>
									{#if profitMode === 'COGS'}
										<span class="rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">Aktif</span>
									{/if}
								</div>
								<p class="text-xs font-semibold text-muted-foreground">
									Laba kotor standar dihitung dari omzet dikurangi HPP per item produk yang terjual.
								</p>
							</button>

							<button
								type="button"
								role="radio"
								aria-checked={profitMode === 'DAILY_PURCHASE'}
								disabled={savingProfitMode}
								onclick={() => requestProfitModeChange('DAILY_PURCHASE', status.open)}
								class="flex flex-col items-start gap-1.5 rounded-xl border-2 p-4 text-left transition-colors {profitMode ===
								'DAILY_PURCHASE'
									? 'border-primary bg-primary/5'
									: status.open
										? 'cursor-not-allowed border-border bg-muted/40 opacity-65'
										: 'border-border bg-card hover:border-primary/40 hover:bg-background'}"
							>
								<div class="flex w-full items-center justify-between gap-2">
									<span class="font-display text-base font-bold text-foreground">Mode Belanja Harian</span>
									{#if profitMode === 'DAILY_PURCHASE'}
										<span class="rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">Aktif</span>
									{/if}
								</div>
								<p class="text-xs font-semibold text-muted-foreground">
									Laba kotor dihitung dari total omzet harian dikurangi total biaya belanja modal yang dicatat saat input stok harian.
								</p>
							</button>
						</div>
					</div>
				</section>

				<!-- JADWAL OPERASIONAL -->
				<form onsubmit={saveHours} class="flex min-w-0 flex-col bg-card">
					{@render lockHeader(
						Clock3,
						'Jam Operasional',
						'schedule-title',
						scheduleLocked,
						savingHours,
						() => (scheduleLocked = false),
						cancelSchedule
					)}
					<fieldset disabled={scheduleLocked} class="m-0 min-w-0 flex-1 border-0 p-0">
						<ul
							class="divide-y divide-border px-4 {scheduleLocked
								? 'pointer-events-none opacity-75 select-none'
								: ''}"
						>
							{#each WEEK_DISPLAY_ORDER as dow (dow)}
								{@const row = hours.find((h) => h.day_of_week === dow)}
								{#if row}
									{@const isOpenDay = !row.is_closed}
									<li class="flex min-h-14 items-center gap-2 py-2">
										<span class="w-16 shrink-0 font-bold text-foreground">{dayName(row.day_of_week)}</span>
										<button
											type="button"
											role="switch"
											aria-checked={isOpenDay}
											aria-label="Hari {dayName(row.day_of_week)} {isOpenDay ? 'Buka' : 'Tutup'}"
											onclick={() => {
												row.is_closed = !row.is_closed;
												if (!row.is_closed && (!row.open_time || !row.close_time)) {
													row.open_time = '07:00';
													row.close_time = '17:00';
												}
											}}
											class="min-h-11 min-w-16 rounded-lg px-3 text-sm font-extrabold transition-colors {isOpenDay
												? 'bg-done-soft text-done'
												: 'bg-muted text-muted-foreground'}"
										>
											{isOpenDay ? 'Buka' : 'Tutup'}
										</button>
										{#if isOpenDay}
											<div class="ml-auto flex items-center gap-1">
												<input
													id="open-{dow}"
													type="time"
													aria-label="Jam buka {dayName(row.day_of_week)}"
													bind:value={row.open_time}
													class={TIME_INPUT_CLS}
												/>
												<span class="font-bold text-muted-foreground">–</span>
												<input
													id="close-{dow}"
													type="time"
													aria-label="Jam tutup {dayName(row.day_of_week)}"
													bind:value={row.close_time}
													class={TIME_INPUT_CLS}
												/>
											</div>
										{:else}
											<span class="ml-auto text-xs font-bold text-muted-foreground">Libur</span>
										{/if}
									</li>
								{/if}
							{/each}
						</ul>
					</fieldset>
				</form>

				<!-- QRIS & NMID -->
				<form onsubmit={requestSaveQris} class="flex min-w-0 flex-col bg-card">
					{@render lockHeader(
						QrCode,
						'QRIS & NMID',
						'qris-title',
						qrisLocked,
						savingQris,
						() => (qrisLocked = false),
						cancelQris
					)}
					<input
						bind:this={qrisFileInput}
						id="qris-upload-file"
						type="file"
						accept="image/jpeg,image/png,image/webp"
						onchange={uploadQrisImage}
						class="sr-only"
					/>
					<fieldset disabled={qrisLocked} class="m-0 flex min-w-0 flex-1 flex-col gap-4 border-0 p-4">
						<div class="flex items-center gap-4">
							<div class="shrink-0 rounded-lg border border-border bg-white p-2">
								{#if cfg.qris_image_url}
									<img
										src={cfg.qris_image_url}
										alt="Gambar QRIS Toko"
										class="size-28 object-contain"
									/>
								{:else}
									<QrisCanvas value={qrisNmid || 'ID1025 3348 1190'} size={112} />
								{/if}
							</div>
							<div class="flex min-w-0 flex-col items-start gap-2">
								{#if qrisLocked}
									<p class="text-xs text-muted-foreground">Tekan Buka Kunci untuk mengganti QRIS</p>
								{:else}
									<button
										type="button"
										disabled={uploadingQr}
										onclick={() => qrisFileInput?.click()}
										class="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/40 bg-card px-3 text-sm font-bold text-primary hover:border-primary hover:bg-primary/10 disabled:opacity-50"
									>
										{#if uploadingQr}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{:else}
											<ImagePlus class="size-4" aria-hidden="true" />
										{/if}
										Unggah QRIS
									</button>
									{#if cfg.qris_image_url}
										<button
											type="button"
											disabled={resettingQr}
											onclick={resetQrisImage}
											class="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-muted-foreground hover:text-foreground disabled:opacity-50"
										>
											{#if resettingQr}<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />{/if}
											Reset
										</button>
									{/if}
								{/if}
								{#if qrisError}
									<p class="text-xs font-bold text-primary-strong" role="alert">{qrisError}</p>
								{/if}
							</div>
						</div>

						<div class="flex flex-col gap-2">
							<label for="settings-nmid" class="text-sm font-bold">NMID QRIS</label>
							<input
								id="settings-nmid"
								bind:value={qrisNmid}
								readonly={qrisLocked}
								placeholder="ID1025 3348 1190"
								class="{INPUT_CLS} font-semibold tabular-nums {qrisLocked
									? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
									: ''}"
							/>
						</div>

						<div class="flex flex-col gap-2">
							<label for="cfg-paywin" class="text-sm font-bold">Batas Waktu Bayar (menit)</label>
							<input
								id="cfg-paywin"
								type="number"
								min="1"
								max="60"
								bind:value={payWindowMinutes}
								readonly={qrisLocked}
								class="{INPUT_CLS} font-semibold tabular-nums {qrisLocked
									? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
									: ''}"
							/>
						</div>
					</fieldset>
				</form>

				<!-- PROFIL KEDAI & WHATSAPP -->
				<form onsubmit={requestSaveProfile} class="flex min-w-0 flex-col bg-card">
					{@render lockHeader(
						Store,
						'Profil Kedai & WhatsApp',
						'profile-title',
						profileLocked,
						savingProfile,
						() => (profileLocked = false),
						cancelProfile
					)}
					<fieldset disabled={profileLocked} class="m-0 flex min-w-0 flex-1 flex-col gap-4 border-0 p-4">
						<div class="flex flex-col gap-2">
							<label for="store-name" class="text-sm font-bold">Nama Kedai</label>
							<input
								id="store-name"
								required
								bind:value={storeName}
								readonly={profileLocked}
								placeholder="Kantin Dadar Mercon"
								class="{INPUT_CLS} {profileLocked
									? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
									: ''}"
							/>
						</div>
						<div class="flex flex-col gap-2">
							<label for="store-location" class="text-sm font-bold">Lokasi</label>
							<input
								id="store-location"
								bind:value={location}
								readonly={profileLocked}
								placeholder="Kantin Pusat, lantai dasar Gedung Student Center"
								class="{INPUT_CLS} {profileLocked
									? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
									: ''}"
							/>
						</div>
						<div class="flex flex-col gap-2">
							<label for="store-wa" class="text-sm font-bold">WhatsApp Kasir</label>
							<input
								id="store-wa"
								type="tel"
								inputMode="numeric"
								required
								value={waNumber}
								readonly={profileLocked}
								oninput={(e) => {
									waNumber = e.currentTarget.value;
									if (waError && waNumber.replace(/\D/g, '')) waError = '';
								}}
								placeholder="6281234567890"
								aria-invalid={Boolean(waError)}
								class="{INPUT_CLS} font-semibold tabular-nums {profileLocked
									? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
									: ''}"
							/>
							{#if waError}
								<p class="text-xs font-semibold text-primary" role="alert">{waError}</p>
							{:else}
								<p class="text-xs text-muted-foreground">Format 62..., tanpa tanda +</p>
							{/if}
						</div>
						<div class="grid gap-3 sm:grid-cols-2">
							<div class="flex flex-col gap-2">
								<label for="cfg-closed-note" class="text-sm font-bold">
									Catatan Tutup <span class="font-medium text-muted-foreground">(opsional)</span>
								</label>
								<input
									id="cfg-closed-note"
									bind:value={closedNote}
									readonly={profileLocked}
									placeholder="Buka lagi jam 13.00"
									class="{INPUT_CLS} {profileLocked
										? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
										: ''}"
								/>
							</div>
							<div class="flex flex-col gap-2">
								<label for="cfg-footer" class="text-sm font-bold">Footer Struk Thermal</label>
								<input
									id="cfg-footer"
									bind:value={receiptFooter}
									readonly={profileLocked}
									class="{INPUT_CLS} {profileLocked
										? 'pointer-events-none bg-muted/50 text-muted-foreground select-none'
										: ''}"
								/>
							</div>
						</div>
					</fieldset>
				</form>

				<!-- SUARA NOTIFIKASI -->
				<section aria-labelledby="notif-title" class="flex min-w-0 flex-col bg-card">
					<h2 id="notif-title" class="flex items-center gap-2 border-b border-border px-4 py-3 text-base font-bold">
						<Bell class="size-5 shrink-0 text-primary" aria-hidden="true" />
						Suara Notifikasi
					</h2>
					<div class="flex-1 divide-y divide-border px-4">
						<button
							type="button"
							role="switch"
							aria-checked={soundOrder}
							onclick={() => toggleSoundPref('order')}
							class="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"
						>
							<span class="text-sm font-bold text-foreground">Pesanan masuk</span>
							<span
								class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 {soundOrder
									? 'bg-done'
									: 'bg-muted-foreground/45'}"
								aria-hidden="true"
							>
								<span
									class="size-6 rounded-full bg-white shadow transition-transform duration-150 {soundOrder
										? 'translate-x-5'
										: 'translate-x-0'}"
								></span>
							</span>
						</button>
						<button
							type="button"
							role="switch"
							aria-checked={soundProof}
							onclick={() => toggleSoundPref('proof')}
							class="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"
						>
							<span class="text-sm font-bold text-foreground">Bukti bayar masuk</span>
							<span
								class="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 {soundProof
									? 'bg-done'
									: 'bg-muted-foreground/45'}"
								aria-hidden="true"
							>
								<span
									class="size-6 rounded-full bg-white shadow transition-transform duration-150 {soundProof
										? 'translate-x-5'
										: 'translate-x-0'}"
								></span>
							</span>
						</button>
					</div>
					<div class="flex justify-end border-t border-border px-4 py-3">
						<button
							type="button"
							onclick={() => {
								playNotificationChime('proof');
								globalToast.success('Suara notifikasi diputar.');
							}}
							class={FOOT_BTN_SECONDARY}
						>
							<Volume2 class="size-5 text-primary" aria-hidden="true" />
							Tes Suara
						</button>
					</div>
				</section>
			</div>
		{/if}
	</div>
</main>

<!-- CONFIRM SAVE PROFILE / QRIS MODAL -->
{#if confirmSave}
	{@const busy = savingProfile || savingQris}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/35 p-4 backdrop-blur-[2px]"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="confirm-save-title"
		aria-describedby="confirm-save-desc"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && !busy && (confirmSave = null)}
		onclick={() => !busy && (confirmSave = null)}
	>
		<div
			class="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-lg"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<h2 id="confirm-save-title" class="text-xl font-bold">
				{confirmSave === 'profile'
					? 'Simpan Perubahan Profil & WhatsApp?'
					: 'Simpan Perubahan QRIS & NMID?'}
			</h2>
			<p id="confirm-save-desc" class="mt-2 text-sm text-muted-foreground">
				{confirmSave === 'profile'
					? 'Apakah Anda yakin ingin menyimpan perubahan ini? Nomor WhatsApp yang disimpan akan langsung digunakan sebagai tujuan chat kasir saat pelanggan mengajukan refund.'
					: 'Apakah Anda yakin ingin menyimpan perubahan ini? NMID QRIS dan batas waktu bayar baru akan langsung diterapkan pada halaman pembayaran pelanggan.'}
			</p>
			<dl class="mt-4 space-y-2 rounded-lg border border-border bg-muted/40 px-3.5 py-3 text-sm">
				{#if confirmSave === 'profile'}
					<div class="flex items-center justify-between gap-3">
						<dt class="text-muted-foreground">Nomor WhatsApp baru</dt>
						<dd class="font-semibold tabular-nums">{waNumber.replace(/\D/g, '')}</dd>
					</div>
				{:else}
					<div class="flex items-center justify-between gap-3">
						<dt class="text-muted-foreground">NMID QRIS baru</dt>
						<dd class="font-semibold tabular-nums">{qrisNmid.trim() || '—'}</dd>
					</div>
					<div class="flex items-center justify-between gap-3">
						<dt class="text-muted-foreground">Batas waktu bayar</dt>
						<dd class="font-semibold tabular-nums">{payWindowMinutes} menit</dd>
					</div>
				{/if}
			</dl>
			<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<button
					type="button"
					disabled={busy}
					onclick={() => (confirmSave = null)}
					class="inline-flex h-10 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
				>
					Periksa Lagi
				</button>
				<button
					type="button"
					disabled={busy}
					onclick={commitConfirmedSave}
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-50"
				>
					{#if busy}<Loader2 class="size-4 animate-spin" aria-hidden="true" />{/if}
					Ya, Simpan &amp; Kunci
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- ALERT DIALOG KONFIRMASI UBAH MODE LABA -->
{#if pendingProfitMode}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="profit-mode-alert-title"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && !savingProfitMode && (pendingProfitMode = null)}
		onclick={() => !savingProfitMode && (pendingProfitMode = null)}
	>
		<div
			class="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<div class="flex items-start gap-3">
				<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
					<AlertTriangle class="size-5" aria-hidden="true" />
				</span>
				<div>
					<h2 id="profit-mode-alert-title" class="font-display text-lg font-bold leading-snug">
						Ubah ke {pendingProfitMode === 'DAILY_PURCHASE' ? 'Mode Belanja Harian' : 'Mode HPP (COGS)'}?
					</h2>
					<p class="mt-1 text-xs font-semibold text-muted-foreground">
						Pastikan tidak ada transaksi berjalan sebelum mengubah pembukuan.
					</p>
				</div>
			</div>

			<div class="mt-4 space-y-2 rounded-xl border border-border bg-background p-3.5 text-xs text-foreground">
				<p class="font-extrabold uppercase text-muted-foreground">Dampak Perubahan Mode:</p>
				{#if pendingProfitMode === 'DAILY_PURCHASE'}
					<ul class="list-disc space-y-1.5 pl-4 font-semibold">
						<li>Setiap transaksi baru akan dicatat dengan snapshot mode <strong>Belanja Harian</strong>.</li>
						<li>Saat mengisi <strong>Input Stok Harian</strong>, Anda wajib memasukkan <strong>Total Biaya Modal Belanja (Rp)</strong> beserta tanggal pembukuannya.</li>
						<li>Laba kotor harian dihitung dari <strong>Total Omzet − Total Belanja Modal</strong> pada tanggal tersebut.</li>
						<li>Transaksi historis yang sebelumnya bermode HPP tetap dihitung menggunakan HPP (tidak berubah).</li>
					</ul>
				{:else}
					<ul class="list-disc space-y-1.5 pl-4 font-semibold">
						<li>Setiap transaksi baru akan dicatat dengan snapshot mode <strong>HPP (COGS)</strong>.</li>
						<li>Laba kotor dihitung per produk dari <strong>Omzet − Total HPP Item Terjual</strong>.</li>
						<li>Halaman Input Stok Harian kembali normal tanpa input wajib biaya belanja modal harian.</li>
						<li>Laporan tanggal historis yang sebelumnya bermode Belanja Harian tetap akurat menggunakan log belanja hariannya.</li>
					</ul>
				{/if}
			</div>

			<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				<button
					type="button"
					disabled={savingProfitMode}
					onclick={() => (pendingProfitMode = null)}
					class="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted disabled:opacity-50"
				>
					Batal
				</button>
				<button
					type="button"
					disabled={savingProfitMode}
					onclick={confirmProfitModeChange}
					class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-strong disabled:opacity-50"
				>
					{#if savingProfitMode}
						<Loader2 class="size-4 animate-spin" aria-hidden="true" />
					{/if}
					Ya, Ubah Mode Laba
				</button>
			</div>
		</div>
	</div>
{/if}

<OpenStoreStockModal
	open={openModal}
	menus={menuRes.data?.items ?? []}
	addons={menuRes.data?.addons ?? []}
	{profitMode}
	busy={togglingStore}
	onClose={() => (openModal = false)}
	onUseCurrentStock={async () => {
		if (await setStoreMode('open')) {
			openModal = false;
			globalToast.success('Kedai sekarang buka dengan stok saat ini.');
		}
	}}
	onGoToDailyStock={async () => {
		if (await setStoreMode('open')) {
			openModal = false;
			await goto('/owner/products?tab=stock&edit=1');
		}
	}}
/>