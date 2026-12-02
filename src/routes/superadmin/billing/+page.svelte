<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { Check, ExternalLink, Eye, ImagePlus, Loader2, RefreshCw, X } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { apiFetch, ApiError, uploadFileToPresignedUrl } from '$lib/api';
	import { dateOnly, rupiah } from '$lib/format';
	import { UPLOAD_RULES, validateUploadFile } from '$lib/image';
	import type { BillingSummary } from '$lib/types';

	let { data } = $props();

	let payModal = $state<BillingSummary | null>(null);
	let proofFile = $state<File | null>(null);
	let modalError = $state('');
	let notes = $state('');
	let busy = $state(false);
	let syncing = $state(false);
	let toast = $state('');

	function showToast(msg: string) {
		toast = msg;
		setTimeout(() => {
			if (toast === msg) toast = '';
		}, 3000);
	}

	async function syncBilling() {
		syncing = true;
		try {
			await apiFetch('/api/superadmin/billing/sync', { method: 'POST', auth: true });
			await invalidateAll();
			showToast('Sinkronisasi tagihan harian selesai.');
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal sinkronisasi.');
		} finally {
			syncing = false;
		}
	}

	function handleProofFileChange(e: Event) {
		modalError = '';
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0] ?? null;
		if (!file) {
			proofFile = null;
			return;
		}
		const err = validateUploadFile(file, UPLOAD_RULES.billingProof);
		if (err) {
			proofFile = null;
			modalError = err;
			input.value = '';
			return;
		}
		proofFile = file;
	}

	async function markPaid(e: Event) {
		e.preventDefault();
		if (!payModal) return;
		modalError = '';
		busy = true;
		try {
			let proofKey: string | null = null;
			if (proofFile) {
				const err = validateUploadFile(proofFile, UPLOAD_RULES.billingProof);
				if (err) {
					modalError = err;
					return;
				}
				const presigned = await apiFetch<{ upload_url: string; object_key: string }>(
					`/api/superadmin/billing/${payModal.id}/proof/upload-url`,
					{
						method: 'POST',
						auth: true,
						body: JSON.stringify({
							content_type: proofFile.type,
							file_size_bytes: proofFile.size
						})
					}
				);
				await uploadFileToPresignedUrl(presigned.upload_url, proofFile, proofFile.type);
				proofKey = presigned.object_key;
			}

			await apiFetch(`/api/superadmin/billing/${payModal.id}/mark-paid`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					proof_object_key: proofKey,
					notes: notes.trim() || null
				})
			});
			payModal = null;
			proofFile = null;
			notes = '';
			await invalidateAll();
			showToast('Tagihan ditandai lunas.');
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Gagal menandai lunas.';
			modalError = msg;
			showToast(msg);
		} finally {
			busy = false;
		}
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="font-display text-2xl font-bold">Tagihan Harian</h1>
				<p class="text-sm text-muted-foreground">Riwayat tagihan komisi platform harian dan konfirmasi pelunasan.</p>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<div class="inline-flex rounded-xl border border-border bg-card p-1">
					{#each [
						{ id: '', label: 'Semua' },
						{ id: 'pending', label: 'Pending' },
						{ id: 'overdue', label: 'Overdue' },
						{ id: 'paid', label: 'Lunas' }
					] as st}
						<button
							type="button"
							onclick={() => goto(st.id ? `/superadmin/billing?status=${st.id}` : '/superadmin/billing')}
							class="rounded-lg px-3 py-1.5 text-xs font-extrabold {data.status === st.id
								? 'bg-primary text-on-primary'
								: 'text-muted-foreground'}"
						>
							{st.label}
						</button>
					{/each}
				</div>

				<button
					type="button"
					disabled={syncing}
					onclick={syncBilling}
					class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-extrabold"
				>
					<RefreshCw class="size-3.5 {syncing ? 'animate-spin' : ''}" />
					<span>Sync Tagihan Harian</span>
				</button>
			</div>
		</div>

		{#if toast}
			<div class="rounded-xl bg-foreground px-4 py-2.5 text-sm font-bold text-white">{toast}</div>
		{/if}

		{#await data.billing}
			<Skeleton variant="table" count={5} />
		{:then res}
			{#if res.items.length === 0}
				<div class="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
					Belum ada tagihan harian yang terbentuk.
				</div>
			{:else}
				<div class="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
					<table class="w-full text-left text-sm">
						<thead class="border-b border-border bg-background text-xs font-extrabold text-muted-foreground">
							<tr>
								<th class="p-3">Periode</th>
								<th class="p-3 text-right">Order Tertagih</th>
								<th class="p-3 text-right">Qty Tertagih</th>
								<th class="p-3 text-right">Qty Gratis</th>
								<th class="p-3 text-right">Bruto</th>
								<th class="p-3 text-right">Reversal</th>
								<th class="p-3 text-right">Net</th>
								<th class="p-3">Status</th>
								<th class="p-3">Lunas / Bukti</th>
								<th class="p-3 text-right">Aksi</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border/60">
							{#each res.items as b}
								<tr>
									<td class="p-3 font-bold whitespace-nowrap">
										{b.period_start === b.period_end ? b.period_start : `${b.period_start} s/d ${b.period_end}`}
										{#if b.is_trial_waived}
											<span class="ml-1.5 inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
												Uji Coba Gratis
											</span>
										{/if}
									</td>
									<td class="p-3 text-right tabular-nums">{b.total_billed_orders}</td>
									<td class="p-3 text-right tabular-nums">{b.total_billed_qty}</td>
									<td class="p-3 text-right tabular-nums text-done">{b.total_free_qty}</td>
									<td class="p-3 text-right tabular-nums">{rupiah(b.gross_fee_cents)}</td>
									<td class="p-3 text-right tabular-nums text-primary-strong">-{rupiah(b.reversal_cents)}</td>
									<td class="p-3 text-right font-extrabold tabular-nums">
										{rupiah(b.net_fee_cents)}
										{#if b.is_trial_waived && b.simulated_fee_cents > 0}
											<span class="block text-[10px] font-bold text-amber-700">
												Simulasi {rupiah(b.simulated_fee_cents)}
											</span>
										{/if}
									</td>
									<td class="p-3 whitespace-nowrap">
										<span
											class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase {b.status ===
											'paid'
												? 'bg-done-soft text-done'
												: b.status === 'overdue'
													? 'bg-primary/15 text-primary-strong'
													: 'bg-waiting-soft text-waiting'}"
										>
											{b.status}
										</span>
									</td>
									<td class="p-3 text-xs">
										{#if b.paid_at}
											<p>{dateOnly(b.paid_at)}</p>
										{/if}
										{#if b.proof_url}
											<a
												href={b.proof_url}
												target="_blank"
												rel="noreferrer"
												class="inline-flex items-center gap-1 font-bold text-primary underline"
											>
												Bukti <ExternalLink class="size-3" />
											</a>
										{/if}
									</td>
									<td class="p-3 text-right whitespace-nowrap">
										<a
											href="/superadmin/billing/{b.id}"
											class="mr-1.5 inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold hover:border-primary"
										>
											<Eye class="size-3.5" /> Rincian
										</a>
										{#if b.status !== 'paid'}
											<button
												type="button"
												onclick={() => {
													payModal = b;
													proofFile = null;
													modalError = '';
													notes = '';
												}}
												class="inline-flex h-8 items-center gap-1 rounded-lg bg-done px-2.5 text-xs font-bold text-white"
											>
												<Check class="size-3.5" /> Tandai Lunas
											</button>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{:catch err}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat tagihan: {err instanceof Error ? err.message : 'Terjadi kesalahan'}
			</div>
		{/await}
	</div>
</main>

{#if payModal}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
		<div class="w-full max-w-md rounded-3xl bg-card p-5 shadow-2xl">
			<div class="flex items-center justify-between">
				<h2 class="font-display text-lg font-bold">Tandai Tagihan Lunas</h2>
				<button type="button" onclick={() => (payModal = null)}><X class="size-5" /></button>
			</div>
			<p class="mt-1 text-xs text-muted-foreground">
				Periode {payModal.period_start === payModal.period_end ? payModal.period_start : `${payModal.period_start} s/d ${payModal.period_end}`} · Net {rupiah(payModal.net_fee_cents)}
			</p>

			<form onsubmit={markPaid} class="mt-4 flex flex-col gap-3 text-sm">
				<label class="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-background px-3.5 py-3 text-xs font-bold">
					<ImagePlus class="size-4 text-primary" />
					<span>{proofFile ? proofFile.name : 'Upload bukti transfer (JPG/PNG/PDF, maks 3 MB, opsional)'}</span>
					<input
						type="file"
						accept="image/jpeg,image/png,application/pdf"
						onchange={handleProofFileChange}
						class="sr-only"
					/>
				</label>

				{#if modalError}
					<p role="alert" class="rounded-xl bg-primary/10 px-3 py-2 text-xs font-bold text-primary-strong">
						{modalError}
					</p>
				{/if}

				<textarea
					rows="2"
					bind:value={notes}
					placeholder="Catatan pelunasan (misal: Transfer BCA dikonfirmasi)..."
					class="w-full rounded-xl border border-border bg-background px-3 py-2"
				></textarea>

				<button
					type="submit"
					disabled={busy}
					class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-done font-bold text-white"
				>
					{#if busy}<Loader2 class="size-4 animate-spin" />{/if}
					<span>Konfirmasi Lunas</span>
				</button>
			</form>
		</div>
	</div>
{/if}
