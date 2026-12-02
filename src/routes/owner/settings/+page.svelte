<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { CheckCircle2, ImagePlus, Loader2, QrCode, RotateCcw, Store } from 'lucide-svelte';
	import OpenStoreStockModal from '$lib/components/OpenStoreStockModal.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { dayName, getStoreOpenStatus } from '$lib/format';
	import { prepareUploadImage, UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import { playNotificationChime } from '$lib/sound';
	import { toast as globalToast } from '$lib/toast.svelte';
	import type { BusinessHour, OpenMode } from '$lib/types';

	let { data } = $props();

	const configRes = createAsyncResource(() => data.config);
	const menuRes = createAsyncResource(() => data.menu);

	let initialized = $state(false);
	let storeName = $state('');
	let location = $state('');
	let waNumber = $state('');
	let qrisNmid = $state('');
	let openMode = $state<OpenMode>('auto');
	let closedNote = $state('');
	let payWindowMinutes = $state(10);
	let prepMinutes = $state(15);
	let receiptFooter = $state('');
	let soundOrder = $state(true);
	let soundProof = $state(true);
	let hours = $state<BusinessHour[]>([]);

	let savingProfile = $state(false);
	let savingHours = $state(false);
	let uploadingQr = $state(false);
	let resettingQr = $state(false);
	let openModal = $state(false);
	let togglingStore = $state(false);
	let errorMsg = $state('');

	$effect(() => {
		const cfg = configRes.data;
		if (cfg && !initialized) {
			initialized = true;
			storeName = cfg.store_name;
			location = cfg.location;
			waNumber = cfg.wa_number;
			qrisNmid = cfg.qris_nmid;
			openMode = cfg.open_mode;
			closedNote = cfg.closed_note;
			payWindowMinutes = cfg.pay_window_minutes;
			prepMinutes = cfg.prep_minutes;
			receiptFooter = cfg.receipt_footer;
			soundOrder = cfg.sound_order;
			soundProof = cfg.sound_proof;
			hours = cfg.business_hours.map((h) => ({ ...h }));
		}
	});

	function showToast(msg: string) {
		globalToast.success(msg);
	}

	function showError(msg: string) {
		errorMsg = msg;
		globalToast.error(msg);
	}

	async function setStoreMode(mode: OpenMode): Promise<boolean> {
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
			showError(err instanceof ApiError ? err.message : 'Gagal mengubah status toko.');
			return false;
		} finally {
			togglingStore = false;
		}
	}

	async function saveConfig(e: Event) {
		e.preventDefault();
		errorMsg = '';
		savingProfile = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					store_name: storeName.trim(),
					location: location.trim(),
					wa_number: waNumber.trim(),
					qris_nmid: qrisNmid.trim(),
					closed_note: closedNote.trim(),
					pay_window_minutes: Number(payWindowMinutes),
					prep_minutes: Number(prepMinutes),
					receipt_footer: receiptFooter.trim(),
					sound_order: soundOrder,
					sound_proof: soundProof
				})
			});
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			showToast('Pengaturan kedai & QRIS disimpan.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan.');
		} finally {
			savingProfile = false;
		}
	}

	async function uploadQrisImage(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		const err = validateUploadFile(file, UPLOAD_RULES.storeQris);
		if (err) {
			showError(err);
			input.value = '';
			return;
		}
		errorMsg = '';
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
			showToast('Gambar QRIS statis berhasil diunggah.');
		} catch (err) {
			showError(err instanceof Error ? err.message : 'Gagal mengunggah gambar QRIS.');
		} finally {
			input.value = '';
			uploadingQr = false;
		}
	}

	async function resetQrisImage() {
		errorMsg = '';
		resettingQr = true;
		try {
			await apiFetch('/api/config', {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ qris_image_key: '' })
			});
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			showToast('Gambar QRIS dihapus.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menghapus gambar QRIS.');
		} finally {
			resettingQr = false;
		}
	}

	async function saveHours(e: Event) {
		e.preventDefault();
		errorMsg = '';
		savingHours = true;
		try {
			await apiFetch('/api/config/hours', {
				method: 'PUT',
				auth: true,
				body: JSON.stringify({ business_hours: hours })
			});
			await Promise.all([invalidate('app:admin-config'), invalidate('app:config')]);
			showToast('Jam operasional berhasil disimpan.');
		} catch (err) {
			showError(err instanceof ApiError ? err.message : 'Gagal menyimpan jam operasional.');
		} finally {
			savingHours = false;
		}
	}
</script>

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-4">
		{#if errorMsg}
			<div class="rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-bold text-primary-strong">
				{errorMsg}
			</div>
		{/if}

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

				<!-- Store Open/Closed Card -->
				<section class="flex flex-col gap-3 rounded-3xl border border-border bg-card p-5 shadow-sm">
					<div class="flex items-center justify-between gap-3">
						<div class="flex items-center gap-3">
							<span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
								<Store class="size-5" />
							</span>
							<div>
								<h2 class="font-display text-lg font-bold">Status Kedai</h2>
								<p class="text-xs font-semibold text-muted-foreground">{status.label}</p>
							</div>
						</div>
						<button
							type="button"
							role="switch"
							disabled={togglingStore}
							aria-checked={status.open}
							aria-label="Toggle status kedai"
							onclick={async () => {
								if (status.open) {
									if (await setStoreMode('closed')) showToast('Kedai ditutup sementara.');
								} else {
									openModal = true;
								}
							}}
							class="grid h-11 place-items-center px-1"
						>
							{#if togglingStore}
								<Loader2 class="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
							{:else}
								<span
									class="relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors {status.open
										? 'bg-done'
										: 'bg-muted-foreground/45'}"
								>
									<span
										class="size-5 rounded-full bg-white shadow transition-transform {status.open
											? 'translate-x-5'
											: 'translate-x-0'}"
									></span>
								</span>
							{/if}
						</button>
					</div>

					<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
						<span class="text-xs text-muted-foreground">
							Mode saat ini: <strong class="text-foreground uppercase">{openMode}</strong>
						</span>
						{#if openMode !== 'auto'}
							<button
								type="button"
								disabled={togglingStore}
								onclick={async () => {
									if (await setStoreMode('auto')) showToast('Status mengikuti jadwal mingguan.');
								}}
								class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
							>
								{#if togglingStore}
									<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
								{:else}
									<RotateCcw class="size-3.5" aria-hidden="true" />
								{/if}
								Ikuti jadwal otomatis
							</button>
						{/if}
					</div>
				</section>

				<form onsubmit={saveConfig} class="flex flex-col gap-5 rounded-3xl border border-border bg-card p-5 shadow-sm">
					<h2 class="font-display text-lg font-bold">Profil Kedai, QRIS Statis & Notifikasi</h2>

					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<label for="cfg-name" class="text-xs font-bold">Nama Kedai</label>
							<input id="cfg-name" required bind:value={storeName} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
						<div>
							<label for="cfg-wa" class="text-xs font-bold">Nomor WhatsApp (628...)</label>
							<input id="cfg-wa" required bind:value={waNumber} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
					</div>

					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<label for="cfg-loc" class="text-xs font-bold">Lokasi Kedai</label>
							<input id="cfg-loc" bind:value={location} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
						<div>
							<label for="cfg-closed-note" class="text-xs font-bold">Catatan Tutup (opsional)</label>
							<input id="cfg-closed-note" bind:value={closedNote} placeholder="Misal: Buka lagi jam 13.00" class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
					</div>

					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<label for="cfg-prep" class="text-xs font-bold">Estimasi Masak (menit)</label>
							<input id="cfg-prep" type="number" min="1" max="120" bind:value={prepMinutes} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
							<div class="mt-2 flex flex-wrap gap-1.5">
								{#each [10, 15, 20, 30, 45] as m}
									<button
										type="button"
										onclick={() => (prepMinutes = m)}
										class="rounded-lg border px-2.5 py-1 text-xs font-bold {prepMinutes === m
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border'}"
									>
										{m} mnt
									</button>
								{/each}
							</div>
						</div>
						<div>
							<label for="cfg-paywin" class="text-xs font-bold">Batas Waktu Bayar (menit)</label>
							<input id="cfg-paywin" type="number" min="1" max="60" bind:value={payWindowMinutes} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
						</div>
					</div>

					<div>
						<label for="cfg-footer" class="text-xs font-bold">Footer Struk Thermal</label>
						<input id="cfg-footer" bind:value={receiptFooter} class="mt-1 min-h-11 w-full rounded-xl border border-border px-3 text-sm" />
					</div>

					<!-- Static QRIS Upload -->
					<div class="grid gap-4 rounded-2xl bg-background p-4 sm:grid-cols-[160px_1fr]">
						<div class="flex flex-col items-center justify-center rounded-xl border border-border bg-white p-2">
							{#if cfg.qris_image_url}
								<img
									src={cfg.qris_image_url}
									alt="QRIS Statis Kedai"
									class="size-32 object-contain"
								/>
							{:else}
								<div class="flex size-32 flex-col items-center justify-center gap-1 text-center text-muted-foreground">
									<QrCode class="size-8 text-primary/50" />
									<span class="text-[11px] font-semibold">Belum ada gambar QRIS</span>
								</div>
							{/if}
						</div>
						<div class="flex flex-col justify-center gap-3">
							<div>
								<label for="cfg-nmid" class="text-xs font-bold">NMID QRIS</label>
								<input id="cfg-nmid" bind:value={qrisNmid} placeholder="ID1025 3348 1190" class="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-semibold tabular-nums" />
							</div>
							<div class="flex flex-wrap items-center gap-2">
								<label class="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/40 bg-card px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/10">
									{#if uploadingQr}<Loader2 class="size-4 animate-spin" />{:else}<ImagePlus class="size-4" />{/if}
									<span>Unggah Gambar QRIS (JPG/PNG/WebP, maks 2 MB)</span>
									<input type="file" accept="image/jpeg,image/png,image/webp" onchange={uploadQrisImage} class="sr-only" />
								</label>
								{#if cfg.qris_image_url}
									<button
										type="button"
										disabled={resettingQr}
										onclick={resetQrisImage}
										class="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-muted-foreground hover:text-foreground disabled:opacity-50"
									>
										{#if resettingQr}<Loader2 class="size-3.5 animate-spin" aria-hidden="true" />{/if}
										Reset
									</button>
								{/if}
							</div>
							<p class="text-[11px] text-muted-foreground">
								Gambar QRIS statis ini langsung ditampilkan ke pelanggan di halaman pembayaran tanpa modifikasi string dinamis.
							</p>
						</div>
					</div>

					<div class="flex flex-wrap items-center gap-4 text-sm font-bold">
						<label class="flex cursor-pointer items-center gap-2">
							<input type="checkbox" bind:checked={soundOrder} class="size-4 accent-primary" />
							Suara pesanan baru
						</label>
						<label class="flex cursor-pointer items-center gap-2">
							<input type="checkbox" bind:checked={soundProof} class="size-4 accent-primary" />
							Suara bukti bayar masuk
						</label>
						<button
							type="button"
							onclick={() => {
								playNotificationChime('proof');
								showToast('Suara notifikasi diputar.');
							}}
							class="rounded-lg border border-border px-3 py-1 text-xs hover:bg-muted"
						>
							Tes Suara
						</button>
					</div>

					<button
						type="submit"
						disabled={savingProfile}
						class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary"
					>
						{#if savingProfile}<Loader2 class="size-4 animate-spin" />{/if}
						<span>Simpan Pengaturan</span>
					</button>
				</form>

				<!-- Business Hours -->
				<form onsubmit={saveHours} class="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm">
					<h2 class="font-display text-lg font-bold">Jam Operasional Mingguan</h2>

					<div class="flex flex-col gap-2">
						{#each hours as row}
							<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-background px-4 py-2.5 text-sm">
								<span class="w-24 font-bold">{dayName(row.day_of_week)}</span>
								<label class="flex cursor-pointer items-center gap-2 text-xs font-bold">
									<input
										type="checkbox"
										checked={!row.is_closed}
										onchange={(e) => {
											const open = (e.currentTarget as HTMLInputElement).checked;
											row.is_closed = !open;
											if (open && (!row.open_time || !row.close_time)) {
												row.open_time = '07:00';
												row.close_time = '17:00';
											}
										}}
										class="size-4 accent-primary"
									/>
									{row.is_closed ? 'Tutup' : 'Buka'}
								</label>

								{#if !row.is_closed}
									<div class="flex items-center gap-2">
										<input
											type="time"
											bind:value={row.open_time}
											class="rounded-lg border border-border bg-card px-2 py-1 text-xs font-bold"
										/>
										<span>–</span>
										<input
											type="time"
											bind:value={row.close_time}
											class="rounded-lg border border-border bg-card px-2 py-1 text-xs font-bold"
										/>
									</div>
								{:else}
									<span class="text-xs font-bold text-primary-strong">Libur / Tutup</span>
								{/if}
							</div>
						{/each}
					</div>

					<button
						type="submit"
						disabled={savingHours}
						class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-sm font-bold text-white"
					>
						{#if savingHours}<Loader2 class="size-4 animate-spin" />{/if}
						<span>Simpan Jam Operasional</span>
					</button>
				</form>
		{/if}
	</div>
</main>

{#if menuRes.data}
	<OpenStoreStockModal
		open={openModal}
		menus={menuRes.data.items}
		addons={menuRes.data.addons}
		busy={togglingStore}
		onClose={() => (openModal = false)}
		onUseCurrentStock={async () => {
			if (await setStoreMode('open')) {
				openModal = false;
				showToast('Kedai sekarang buka dengan stok saat ini.');
			}
		}}
		onGoToDailyStock={async () => {
			if (await setStoreMode('open')) {
				openModal = false;
				await goto('/owner/products?tab=stock&edit=1');
			}
		}}
	/>
{/if}
