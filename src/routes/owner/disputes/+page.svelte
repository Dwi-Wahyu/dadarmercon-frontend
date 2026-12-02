<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { CheckCircle2, Eye, ImageOff, Loader2, Send, X } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { dateTimeOf, queueLabel, rupiah } from '$lib/format';
	import { toast as globalToast } from '$lib/toast.svelte';
	import { authSession } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { AdminDispute, DisputeStatus } from '$lib/types';

	let { data } = $props();

	const disputesRes = createAsyncResource(() => data.disputes);

	const REFUND_AUTO_CONFIRM_MS = 15 * 60 * 1000;

	type Tab = 'open' | 'reviewing' | 'payout' | 'closed';
	let tab = $state<Tab>('open');
	let typeFilter = $state<'all' | 'complain' | 'refund'>('all');
	let selected = $state<AdminDispute | null>(null);
	let refundAmt = $state(0);
	let resNote = $state('');
	let confirmSend = $state(false);
	let zoomUrl = $state<string | null>(null);
	let busy = $state(false);
	let toast = $state('');

	let isOwner = $derived($authSession?.role === 'owner');

	const STATUS_BADGE: Record<DisputeStatus, { label: string; cls: string }> = {
		open: { label: 'Baru', cls: 'bg-waiting-soft text-waiting' },
		reviewing: { label: 'Ditinjau', cls: 'bg-cooking-soft text-cooking' },
		approved: { label: 'Kirim Dana', cls: 'bg-waiting-soft text-waiting' },
		resolved: { label: 'Selesai', cls: 'bg-done-soft text-done' },
		rejected: { label: 'Ditolak', cls: 'bg-primary/10 text-primary-strong' }
	};

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'dispute.updated') {
				invalidate('app:disputes');
			}
		});
		return () => unsub();
	});

	function showToast(msg: string, isError = false) {
		if (isError) globalToast.error(msg);
		else globalToast.success(msg);
	}

	function inTab(d: AdminDispute, t: Tab): boolean {
		if (t === 'closed') return d.status === 'resolved' || d.status === 'rejected';
		if (t === 'payout') return d.status === 'approved';
		return d.status === t;
	}

	async function updateDispute(id: string, status: 'reviewing' | 'approved' | 'resolved' | 'rejected') {
		if (selected && (status === 'rejected' || (status === 'resolved' && selected.type === 'complain')) && resNote.trim().length < 5) {
			showToast('Tulis catatan/tanggapan minimal 5 karakter untuk pelanggan.');
			return;
		}
		busy = true;
		try {
			await apiFetch(`/api/admin/disputes/${id}`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					status,
					refund_amount_cents: status === 'approved' || status === 'resolved' ? Number(refundAmt) : 0,
					resolution_note: resNote.trim() || null
				})
			});
			selected = null;
			await Promise.all([invalidate('app:disputes'), invalidate('app:owner-badges')]);
			showToast(
				status === 'approved'
					? 'Refund disetujui. Kirim dana lalu konfirmasi di tab Kirim Dana.'
					: 'Status sengketa diperbarui.'
			);
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal memperbarui sengketa.');
		} finally {
			busy = false;
		}
	}

	async function markSent(id: string) {
		busy = true;
		try {
			await apiFetch(`/api/admin/disputes/${id}/mark-sent`, {
				method: 'POST',
				auth: true
			});
			selected = null;
			confirmSend = false;
			await Promise.all([invalidate('app:disputes'), invalidate('app:owner-badges')]);
			showToast('Dana ditandai terkirim. Menunggu konfirmasi pelanggan (otomatis 15 menit).');
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal menandai pengiriman dana.');
		} finally {
			busy = false;
		}
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-4">
		<div>
			<h1 class="font-display text-2xl font-bold">Komplain & Refund</h1>
			<p class="text-sm text-muted-foreground">
				Kelola sengketa pelanggan. Refund disetujui otomatis membatalkan pesanan &amp; membalik komisi saat selesai.
			</p>
		</div>

		{#if disputesRes.loading}
			<Skeleton variant="kpi" count={4} />
			<Skeleton variant="table" count={4} />
		{:else if disputesRes.error}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat sengketa: {disputesRes.error instanceof Error
					? disputesRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if disputesRes.data}
			{@const res = disputesRes.data}
			{@const active = res.items.filter((d) => ['open', 'reviewing', 'approved'].includes(d.status))}
			{@const complains = active.filter((d) => d.type === 'complain').length}
			{@const refunds = active.filter((d) => d.type === 'refund').length}
			{@const activeAmt = active.reduce((s, d) => s + d.amount_cents, 0)}
			{@const totalRefunded = res.items
				.filter((d) => d.status === 'resolved' || d.status === 'approved')
				.reduce((s, d) => s + (d.refund_amount_cents || 0), 0)}
			{@const byType = res.items.filter((d) => typeFilter === 'all' || d.type === typeFilter)}

			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<div class="rounded-2xl border border-border bg-card p-3.5">
					<p class="text-xs font-bold text-muted-foreground">Komplain Aktif</p>
					<p class="mt-1 font-display text-xl font-bold text-waiting">{complains}</p>
				</div>
				<div class="rounded-2xl border border-border bg-card p-3.5">
					<p class="text-xs font-bold text-muted-foreground">Refund Aktif</p>
					<p class="mt-1 font-display text-xl font-bold text-cooking">{refunds}</p>
				</div>
				<div class="rounded-2xl border border-border bg-card p-3.5">
					<p class="text-xs font-bold text-muted-foreground">Nominal Refund Aktif</p>
					<p class="mt-1 font-display text-xl font-bold tabular-nums">{rupiah(activeAmt)}</p>
				</div>
				<div class="rounded-2xl border border-border bg-card p-3.5">
					<p class="text-xs font-bold text-muted-foreground">Total Refund Disetujui</p>
					<p class="mt-1 font-display text-xl font-bold text-primary-strong tabular-nums">{rupiah(totalRefunded)}</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="grid grid-cols-4 rounded-xl border border-border bg-card p-1">
					{#each [
						{ id: 'open', label: 'Baru' },
						{ id: 'reviewing', label: 'Ditinjau' },
						{ id: 'payout', label: 'Kirim Dana' },
						{ id: 'closed', label: 'Selesai' }
					] as t}
						{@const cnt = byType.filter((d) => inTab(d, t.id as Tab)).length}
						<button
							type="button"
							onclick={() => (tab = t.id as Tab)}
							class="rounded-lg px-3 py-1.5 text-xs font-extrabold whitespace-nowrap {tab === t.id
								? 'bg-primary text-on-primary'
								: 'text-muted-foreground'}"
						>
							{t.label} ({cnt})
						</button>
					{/each}
				</div>

				<div class="inline-flex rounded-xl border border-border bg-card p-1">
					{#each [
						{ id: 'all', label: 'Semua' },
						{ id: 'complain', label: 'Komplain' },
						{ id: 'refund', label: 'Refund' }
					] as tf}
						<button
							type="button"
							onclick={() => (typeFilter = tf.id as 'all' | 'complain' | 'refund')}
							class="rounded-lg px-3 py-1.5 text-xs font-extrabold {typeFilter === tf.id
								? 'bg-foreground text-white'
								: 'text-muted-foreground'}"
						>
							{tf.label}
						</button>
					{/each}
				</div>
			</div>

			{@const list = byType.filter((d) => inTab(d, tab))}

			{#if list.length === 0}
				<p class="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
					Tidak ada data sengketa pada filter ini.
				</p>
			{:else}
				<div class="flex flex-col gap-3">
					{#each list as d}
						{@const st = STATUS_BADGE[d.status]}
						<article class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-foreground px-2 py-0.5 text-xs font-extrabold uppercase text-white">
										{d.type === 'refund' ? 'Refund' : 'Komplain'}
									</span>
									<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold {st.cls}">
										{st.label}
									</span>
									<span class="font-bold">
										#{queueLabel(d.queue_number)} · {d.customer_name} ({d.order_ref})
									</span>
									<span class="text-xs text-muted-foreground">{dateTimeOf(d.created_at)}</span>
								</div>
								{#if d.reason_label}
									<p class="mt-1.5 text-xs font-bold text-primary-strong">{d.reason_label}</p>
								{/if}
								<p class="mt-1 text-sm text-foreground">{d.description}</p>
								{#if d.amount_cents > 0}
									<p class="mt-1 text-xs font-bold text-primary-strong tabular-nums">
										Nominal: {rupiah(d.refund_amount_cents || d.amount_cents)}
										{#if d.status === 'approved' && d.sent_at}
											· Dana terkirim {dateTimeOf(d.sent_at)}
										{/if}
									</p>
								{/if}
							</div>

							<button
								type="button"
								onclick={() => {
									selected = d;
									refundAmt = d.refund_amount_cents || d.amount_cents;
									resNote = d.resolution_note ?? '';
									confirmSend = false;
								}}
								class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-extrabold hover:border-primary"
							>
								<Eye class="size-4" /> Detail
							</button>
						</article>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</main>

{#if selected}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onclick={() => (selected = null)}>
		<div class="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-card shadow-2xl" onclick={(e) => e.stopPropagation()}>
			<div class="flex items-center justify-between border-b border-border px-5 py-3.5">
				<div>
					<h2 class="font-display text-lg font-bold">
						{selected.type === 'refund' ? 'Pengajuan Refund' : 'Komplain'} · {selected.order_ref}
					</h2>
					<p class="text-xs text-muted-foreground">
						#{queueLabel(selected.queue_number)} · {selected.customer_name} · Total {rupiah(selected.order_total_cents)} ({selected.pay_method === 'cash' ? 'Tunai' : 'QRIS'})
					</p>
				</div>
				<button type="button" onclick={() => (selected = null)}><X class="size-5" /></button>
			</div>

			<div class="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
				<div>
					{#if selected.reason_label}
						<p class="mb-1 text-xs font-bold text-primary-strong">{selected.reason_label}</p>
					{/if}
					<p class="rounded-2xl bg-background p-3.5">{selected.description}</p>
				</div>

				<div>
					<p class="mb-2 text-xs font-bold text-muted-foreground">Foto Bukti</p>
					{#if selected.photo_urls && selected.photo_urls.length > 0}
						<div class="grid grid-cols-3 gap-2">
							{#each selected.photo_urls as purl, idx}
								<button
									type="button"
									onclick={() => (zoomUrl = purl)}
									class="overflow-hidden rounded-xl border border-border"
								>
									<img src={purl} alt="Bukti {idx + 1}" class="aspect-square w-full object-cover" />
								</button>
							{/each}
						</div>
					{:else}
						<p class="flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
							<ImageOff class="size-4" /> Tidak ada foto terlampir
						</p>
					{/if}
				</div>

				{#if selected.status === 'approved'}
					<div class="rounded-2xl border border-waiting/40 bg-waiting-soft p-3.5 text-sm">
						<p class="font-bold">Refund disetujui: {rupiah(selected.refund_amount_cents || selected.amount_cents)}</p>
						{#if selected.resolution_note}
							<p class="mt-1 text-xs">{selected.resolution_note}</p>
						{/if}
						<p class="mt-2 text-xs font-semibold">
							{#if selected.sent_at}
								Dana ditandai terkirim {dateTimeOf(selected.sent_at)}. Menunggu pelanggan mengonfirmasi, otomatis selesai pada {dateTimeOf(selected.sent_at + REFUND_AUTO_CONFIRM_MS)}.
							{:else}
								Kirim dana ke pelanggan (transfer atau tunai), lalu konfirmasi di bawah agar pelanggan dapat memverifikasi penerimaan.
							{/if}
						</p>
					</div>
				{:else if isOwner && (selected.status === 'open' || selected.status === 'reviewing')}
					{#if selected.type === 'refund'}
						<div>
							<label for="res-amt" class="text-xs font-bold">Nominal Refund Disetujui (Rp)</label>
							<input
								id="res-amt"
								type="number"
								min="0"
								max={selected.order_total_cents}
								bind:value={refundAmt}
								class="mt-1 min-h-10 w-full rounded-xl border border-border px-3"
							/>
						</div>
					{/if}
					<div>
						<label for="res-note" class="text-xs font-bold">
							{selected.type === 'refund' ? 'Catatan (wajib jika ditolak)' : 'Tanggapan untuk pelanggan (wajib)'}
						</label>
						<textarea
							id="res-note"
							rows="2"
							bind:value={resNote}
							placeholder="Tulis catatan penyelesaian..."
							class="mt-1 w-full rounded-xl border border-border px-3 py-2"
						></textarea>
					</div>
				{:else}
					<div class="rounded-2xl bg-background p-3.5">
						{#if selected.resolution_note}
							<p class="text-xs font-bold text-muted-foreground">Catatan Resolusi</p>
							<p class="mt-0.5">{selected.resolution_note}</p>
						{/if}
						{#if selected.received_at}
							<p class="mt-2 flex items-center gap-1.5 text-xs font-bold text-done">
								<CheckCircle2 class="size-4" />
								Dana diterima pelanggan {dateTimeOf(selected.received_at)}
								{selected.received_auto ? ' (otomatis setelah 15 menit)' : ''}
							</p>
						{/if}
					</div>
				{/if}
			</div>

			{#if isOwner && selected.status === 'approved' && !selected.sent_at}
				<div class="flex flex-wrap items-center justify-end gap-2 border-t border-border p-4">
					{#if confirmSend}
						<p class="mr-auto text-xs font-bold">
							Yakin dana {rupiah(selected.refund_amount_cents || selected.amount_cents)} sudah dikirim?
						</p>
						<button
							type="button"
							onclick={() => (confirmSend = false)}
							class="h-10 rounded-xl border border-border px-4 text-xs font-bold"
						>
							Belum
						</button>
						<button
							type="button"
							disabled={busy}
							onclick={() => markSent(selected!.id)}
							class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-done px-4 text-xs font-bold text-white"
						>
							<CheckCircle2 class="size-4" /> Ya, Sudah Dikirim
						</button>
					{:else}
						<button
							type="button"
							onclick={() => (confirmSend = true)}
							class="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary sm:w-auto"
						>
							<Send class="size-4" /> Tandai Dana Terkirim
						</button>
					{/if}
				</div>
			{:else if isOwner && (selected.status === 'open' || selected.status === 'reviewing')}
				<div class="flex flex-wrap gap-2 border-t border-border p-4">
					{#if selected.status === 'open'}
						<button
							type="button"
							disabled={busy}
							onclick={() => updateDispute(selected!.id, 'reviewing')}
							class="min-h-10 flex-1 rounded-xl border border-border text-xs font-extrabold"
						>
							Tandai Ditinjau
						</button>
					{/if}
					<button
						type="button"
						disabled={busy}
						onclick={() => updateDispute(selected!.id, 'rejected')}
						class="min-h-10 flex-1 rounded-xl border border-primary/40 text-xs font-extrabold text-primary-strong"
					>
						Tolak
					</button>
					<button
						type="button"
						disabled={busy}
						onclick={() =>
							updateDispute(
								selected!.id,
								selected!.type === 'refund' ? 'approved' : 'resolved'
							)}
						class="min-h-10 flex-1 rounded-xl bg-done text-xs font-extrabold text-white"
					>
						{selected.type === 'refund' ? 'Setujui Refund' : 'Selesaikan'}
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}

{#if zoomUrl}
	<div class="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" onclick={() => (zoomUrl = null)}>
		<img src={zoomUrl} alt="Bukti diperbesar" class="max-h-[90vh] max-w-full rounded-xl object-contain" />
	</div>
{/if}
