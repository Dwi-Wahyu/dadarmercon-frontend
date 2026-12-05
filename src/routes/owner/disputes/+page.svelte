<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { invalidate } from '$app/navigation';
	import { ImageOff, Loader2, Scale, Search, X } from 'lucide-svelte';
	import DrawerHandle from '$lib/components/DrawerHandle.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { sheetSlide, swipeSheet } from '$lib/drawer';
	import { dateTimeOf, queueLabel, rupiah } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import { authSession } from '$lib/stores';
	import { wsClient } from '$lib/ws';
	import type { AdminDispute, DisputeStatus, DisputeType, Order } from '$lib/types';

	let { data } = $props();

	const disputesRes = createAsyncResource(() => data.disputes);

	const REFUND_AUTO_CONFIRM_MS = 15 * 60 * 1000;

	type Tab = 'open' | 'reviewing' | 'payout' | 'closed';
	type TypeFilter = 'all' | DisputeType;

	const TABS: { id: Tab; label: string }[] = [
		{ id: 'open', label: 'Baru' },
		{ id: 'reviewing', label: 'Ditinjau' },
		{ id: 'payout', label: 'Kirim Dana' },
		{ id: 'closed', label: 'Selesai' }
	];

	const TYPE_FILTERS: { id: TypeFilter; label: string }[] = [
		{ id: 'all', label: 'Semua' },
		{ id: 'complain', label: 'Komplain' },
		{ id: 'refund', label: 'Refund' }
	];

	const TYPE_LABEL: Record<DisputeType, string> = {
		complain: 'Komplain',
		refund: 'Refund'
	};

	const STATUS: Record<DisputeStatus, { label: string; tone: string }> = {
		open: { label: 'Baru', tone: 'bg-waiting-soft text-waiting' },
		reviewing: { label: 'Ditinjau', tone: 'bg-cooking-soft text-cooking' },
		approved: { label: 'Kirim Dana', tone: 'bg-waiting-soft text-waiting' },
		resolved: { label: 'Selesai', tone: 'bg-done-soft text-done' },
		rejected: { label: 'Ditolak', tone: 'bg-primary/10 text-primary-strong' }
	};

	let tab = $state<Tab>('open');
	let typeFilter = $state<TypeFilter>('all');
	let query = $state('');
	let selectedId = $state<string | null>(null);

	// Drawer state
	let resNote = $state('');
	let noteError = $state('');
	let confirmSend = $state(false);
	let zoomUrl = $state<string | null>(null);
	let busy = $state(false);
	let busyAction = $state<'review' | 'reject' | 'approve' | 'send' | null>(null);
	let drawerOrder = $state<Order | null>(null);

	const isOwner = $derived($authSession?.role === 'owner');

	onMount(() => {
		const unsub = wsClient.subscribe((msg) => {
			if (msg.event === 'dispute.updated') {
				invalidate('app:disputes');
			}
		});
		return () => unsub();
	});

	function inTab(d: AdminDispute, t: Tab): boolean {
		if (t === 'closed') return d.status === 'resolved' || d.status === 'rejected';
		if (t === 'payout') return d.status === 'approved';
		return d.status === t;
	}

	async function openDrawer(d: AdminDispute) {
		selectedId = d.id;
		resNote = '';
		noteError = '';
		confirmSend = false;
		zoomUrl = null;
		drawerOrder = null;
		try {
			drawerOrder = await apiFetch<Order>(`/api/orders/${d.order_id}`);
		} catch {
			// optional order line items
		}
	}

	async function startReview(d: AdminDispute) {
		busy = true;
		busyAction = 'review';
		try {
			await apiFetch(`/api/admin/disputes/${d.id}`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					status: 'reviewing',
					refund_amount_cents: d.amount_cents,
					resolution_note: null
				})
			});
			await Promise.all([invalidate('app:disputes'), invalidate('app:owner-badges')]);
			toast.success('Sengketa ditandai sedang ditinjau.');
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui sengketa.');
		} finally {
			busy = false;
			busyAction = null;
		}
	}

	async function decide(d: AdminDispute, approved: boolean) {
		const isRefund = d.type === 'refund';
		if ((!approved || !isRefund) && resNote.trim().length < 5) {
			noteError = isRefund
				? 'Tulis alasan singkat penolakan untuk pelanggan.'
				: 'Tulis tanggapan singkat untuk pelanggan.';
			return;
		}
		noteError = '';
		const nextStatus: DisputeStatus = approved
			? isRefund
				? 'approved'
				: 'resolved'
			: 'rejected';

		busy = true;
		busyAction = approved ? 'approve' : 'reject';
		try {
			await apiFetch(`/api/admin/disputes/${d.id}`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({
					status: nextStatus,
					refund_amount_cents: approved && isRefund ? d.amount_cents : 0,
					resolution_note: resNote.trim() || null
				})
			});
			selectedId = null;
			await Promise.all([invalidate('app:disputes'), invalidate('app:owner-badges')]);
			toast.success(
				isRefund
					? approved
						? `Refund ${rupiah(d.amount_cents)} disetujui. Kirim dana lalu konfirmasi di tab Kirim Dana.`
						: 'Refund ditolak.'
					: approved
						? 'Komplain ditandai selesai.'
						: 'Komplain ditolak.'
			);
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui sengketa.');
		} finally {
			busy = false;
			busyAction = null;
		}
	}

	async function confirmRefundSent(d: AdminDispute) {
		busy = true;
		busyAction = 'send';
		try {
			await apiFetch(`/api/admin/disputes/${d.id}/mark-sent`, {
				method: 'POST',
				auth: true
			});
			selectedId = null;
			confirmSend = false;
			await Promise.all([invalidate('app:disputes'), invalidate('app:owner-badges')]);
			toast.success('Dana ditandai terkirim. Pelanggan diminta mengonfirmasi penerimaan.');
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal menandai pengiriman dana.');
		} finally {
			busy = false;
			busyAction = null;
		}
	}
</script>

<main class="flex-1 bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-3">
		{#if disputesRes.loading}
			<Skeleton variant="kpi" count={4} />
			<Skeleton variant="table" count={4} />
		{:else if disputesRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat sengketa: {disputesRes.error instanceof Error
					? disputesRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if disputesRes.data}
			{@const items = disputesRes.data.items}
			{@const active = items.filter(
				(d) => d.status === 'open' || d.status === 'reviewing' || d.status === 'approved'
			)}
			{@const complains = active.filter((d) => d.type === 'complain').length}
			{@const refunds = active.filter((d) => d.type === 'refund').length}
			{@const activeAmount = active.reduce((t, d) => t + d.amount_cents, 0)}
			{@const refunded = items.reduce(
				(t, d) =>
					t + (d.status === 'resolved' || d.status === 'approved' ? d.refund_amount_cents || 0 : 0),
				0
			)}
			{@const q = query.trim().toLowerCase()}
			{@const byType = items.filter(
				(d) =>
					(typeFilter === 'all' || d.type === typeFilter) &&
					(!q || d.order_ref.toLowerCase().includes(q) || d.customer_name.toLowerCase().includes(q))
			)}
			{@const list = byType.filter((d) => inTab(d, tab)).sort((a, b) => b.updated_at - a.updated_at)}
			{@const selected = items.find((d) => d.id === selectedId) ?? null}

			<!-- 4 KPI joined -->
			<dl class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
				{#each [
					{ label: 'Komplain Aktif', value: String(complains), tone: 'text-waiting' },
					{ label: 'Refund Aktif', value: String(refunds), tone: 'text-cooking' },
					{ label: 'Nominal Refund Aktif', value: rupiah(activeAmount), tone: 'text-foreground' },
					{ label: 'Total Refund', value: rupiah(refunded), tone: 'text-primary-strong' }
				] as c (c.label)}
					<div class="min-w-0 bg-card px-4 py-3">
						<dt class="text-xs font-bold text-muted-foreground">{c.label}</dt>
						<dd class="truncate font-display text-lg font-bold tabular-nums {c.tone}">{c.value}</dd>
					</div>
				{/each}
			</dl>

			<!-- Filter bar -->
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div
					role="tablist"
					aria-label="Status sengketa"
					class="grid w-full grid-cols-4 gap-0.5 rounded-lg bg-card p-0.5 ring-1 ring-border sm:w-fit"
				>
					{#each TABS as t (t.id)}
						{@const n = byType.filter((d) => inTab(d, t.id)).length}
						<button
							type="button"
							role="tab"
							aria-selected={tab === t.id}
							onclick={() => (tab = t.id)}
							class="min-h-11 rounded-md px-3 font-display text-sm font-semibold whitespace-nowrap tabular-nums transition-colors sm:px-4 {tab ===
							t.id
								? 'bg-primary text-on-primary'
								: 'text-foreground hover:bg-primary/10'}"
						>
							{t.label} ({n})
						</button>
					{/each}
				</div>

				<div
					role="group"
					aria-label="Jenis sengketa"
					class="grid w-full grid-cols-3 gap-0.5 rounded-lg bg-card p-0.5 ring-1 ring-border sm:w-fit"
				>
					{#each TYPE_FILTERS as tf (tf.id)}
						<button
							type="button"
							aria-pressed={typeFilter === tf.id}
							onclick={() => (typeFilter = tf.id)}
							class="min-h-11 rounded-md px-4 font-display text-sm font-semibold whitespace-nowrap transition-colors {typeFilter ===
							tf.id
								? 'bg-foreground text-white'
								: 'text-foreground hover:bg-primary/10'}"
						>
							{tf.label}
						</button>
					{/each}
				</div>
			</div>

			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
					aria-hidden="true"
				/>
				<input
					type="search"
					aria-label="Cari kode order atau nama"
					bind:value={query}
					placeholder="Cari kode order (mis. DM-051226-6571) atau nama..."
					class="h-9 w-full rounded-lg border border-border bg-card pr-3 pl-9 text-sm focus:border-primary focus:outline-none sm:max-w-md"
				/>
			</div>

			{#if list.length === 0}
				<div class="grid place-items-center gap-2 rounded-xl border border-dashed border-border px-4 py-14 text-center text-muted-foreground">
					<Scale class="size-8" aria-hidden="true" />
					<p class="font-display text-base font-bold">Tidak ada sengketa</p>
				</div>
			{:else}
				<ul class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
					{#each list as d (d.id)}
						{@const st = STATUS[d.status]}
						<li>
							<button
								type="button"
								onclick={() => openDrawer(d)}
								class="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-background"
							>
								<div class="flex items-center justify-between gap-3">
									<div class="flex min-w-0 items-baseline gap-2">
										<span class="shrink-0 font-display text-lg font-bold tabular-nums">
											#{queueLabel(d.queue_number)}
										</span>
										<span class="truncate font-display text-base font-bold">{d.customer_name}</span>
									</div>
									<div class="flex shrink-0 items-center gap-2">
										<span class="rounded-md bg-foreground px-2 py-0.5 text-xs font-extrabold text-white">
											{TYPE_LABEL[d.type]}
										</span>
										<span class="rounded-md px-2 py-0.5 text-xs font-extrabold {st.tone}">
											{st.label}
										</span>
									</div>
								</div>
								<p class="truncate text-sm font-semibold text-foreground">
									{d.reason_label || d.description}
								</p>
								<div class="flex items-center justify-between gap-3 text-xs font-semibold text-muted-foreground tabular-nums">
									<span class="min-w-0 truncate font-mono">
										{d.order_ref} · {dateTimeOf(d.created_at)}
									</span>
									{#if d.type === 'refund'}
										<span class="shrink-0 font-display text-sm font-bold text-foreground">
											{rupiah(d.amount_cents)}
										</span>
									{/if}
								</div>
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			<!-- SLIDE-OVER DISPUTE DRAWER -->
			{#if selected}
				{@const d = selected}
				{@const closed = d.status === 'resolved' || d.status === 'rejected'}
				{@const payout = d.status === 'approved'}
				{@const isRefund = d.type === 'refund'}
				<div
					transition:fade={{ duration: 170 }}
					class="fixed inset-0 z-50 flex flex-col justify-end bg-foreground/60 md:flex-row md:justify-end"
					role="dialog"
					aria-modal="true"
					aria-labelledby="dispute-title"
					tabindex="-1"
					onkeydown={(e) => {
						if (e.key === 'Escape') {
							if (zoomUrl) zoomUrl = null;
							else selectedId = null;
						}
					}}
					onclick={() => (selectedId = null)}
				>
					<div
						transition:sheetSlide={{ variant: 'responsive-right' }}
						use:swipeSheet={{ variant: 'responsive-right', onClose: () => (selectedId = null) }}
						class="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card md:h-full md:max-h-none md:max-w-lg md:rounded-none md:border-t-0 md:border-l"
						role="presentation"
						onclick={(e) => e.stopPropagation()}
					>
						<DrawerHandle />
						<div class="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
							<div class="min-w-0">
								<p class="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
									{d.order_ref} · {TYPE_LABEL[d.type]}
								</p>
								<h2 id="dispute-title" class="truncate text-xl font-bold">
									#{queueLabel(d.queue_number)} · {d.customer_name}
								</h2>
							</div>
							<button
								type="button"
								onclick={() => (selectedId = null)}
								class="grid size-11 shrink-0 place-items-center rounded-lg border border-border hover:bg-primary/10"
								aria-label="Tutup rincian sengketa"
							>
								<X class="size-5" aria-hidden="true" />
							</button>
						</div>

						<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
							<dl class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm">
								<div class="bg-card px-3 py-3">
									<dt class="text-xs font-bold text-muted-foreground">Total pesanan</dt>
									<dd class="font-display text-lg font-bold tabular-nums">
										{rupiah(d.order_total_cents)}
									</dd>
								</div>
								<div class="bg-card px-3 py-3">
									<dt class="text-xs font-bold text-muted-foreground">Metode</dt>
									<dd class="font-bold">{d.pay_method === 'cash' ? 'Tunai' : 'QRIS'}</dd>
								</div>
								{#if isRefund}
									<div class="col-span-2 bg-card px-3 py-3">
										<dt class="text-xs font-bold text-muted-foreground">
											Refund diajukan (otomatis)
										</dt>
										<dd class="font-display text-xl font-bold text-primary-strong tabular-nums">
											{rupiah(d.amount_cents)}
										</dd>
									</div>
								{/if}
								<div class="col-span-2 bg-card px-3 py-3">
									<dt class="text-xs font-bold text-muted-foreground">Diajukan</dt>
									<dd class="font-semibold tabular-nums">{dateTimeOf(d.created_at)}</dd>
								</div>
							</dl>

							<section>
								<h3 class="text-sm font-bold">{d.reason_label || 'Keterangan'}</h3>
								<p class="mt-1 rounded-lg bg-background px-3 py-3 text-sm">{d.description}</p>
							</section>

							{#if drawerOrder && drawerOrder.lines.length > 0}
								<section>
									<h3 class="mb-2 text-sm font-bold">
										{isRefund ? 'Item yang direfund (seluruh pesanan)' : 'Isi pesanan'}
									</h3>
									<ul class="divide-y divide-border rounded-lg border border-border text-sm">
										{#each drawerOrder.lines as l (l.id)}
											<li class="flex justify-between gap-3 px-3 py-2">
												<span>
													<span class="font-bold tabular-nums">{l.qty}×</span> {l.name}
													{#if l.addons.length > 0}
														<span class="block text-xs font-bold text-primary">
															+ {l.addons.map((a) => a.name).join(', ')}
														</span>
													{/if}
												</span>
												<span class="tabular-nums">{rupiah(l.price_cents * l.qty)}</span>
											</li>
										{/each}
									</ul>
								</section>
							{/if}

							<section>
								<h3 class="mb-2 text-sm font-bold">Foto bukti</h3>
								{#if d.photo_urls && d.photo_urls.length > 0}
									<ul class="grid grid-cols-3 gap-2">
										{#each d.photo_urls as p, i (i)}
											<li>
												<button
													type="button"
													onclick={() => (zoomUrl = p)}
													class="block w-full overflow-hidden rounded-lg border border-border"
													aria-label="Perbesar foto bukti {i + 1}"
												>
													<img
														src={p}
														alt="Foto bukti {i + 1}"
														class="aspect-square w-full object-cover"
													/>
												</button>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-3 text-sm font-semibold text-muted-foreground">
										<ImageOff class="size-4" aria-hidden="true" />
										Tidak ada foto terlampir
									</p>
								{/if}
							</section>

							{#if payout}
								<section class="rounded-lg border border-waiting/40 bg-waiting-soft px-3 py-3 text-sm">
									<p class="font-bold">
										Refund disetujui: {rupiah(d.refund_amount_cents || d.amount_cents)}
									</p>
									{#if d.resolution_note}
										<p class="mt-1">{d.resolution_note}</p>
									{/if}
									<p class="mt-2 font-semibold">
										{#if d.sent_at}
											Dana ditandai terkirim {dateTimeOf(d.sent_at)}. Menunggu pelanggan
											mengonfirmasi, otomatis terkonfirmasi {dateTimeOf(
												d.sent_at + REFUND_AUTO_CONFIRM_MS
											)} jika tidak ada aksi.
										{:else}
											Kirim dana ke pelanggan (transfer atau tunai), lalu konfirmasi di bawah agar
											pelanggan bisa menerima konfirmasi.
										{/if}
									</p>
								</section>
							{/if}

							{#if closed}
								<section class="rounded-lg border border-border bg-background px-3 py-3 text-sm">
									<p class="font-bold">
										{#if isRefund}
											{d.status === 'resolved'
												? `Refund disetujui: ${rupiah(d.refund_amount_cents || 0)}`
												: 'Refund ditolak'}
										{:else}
											{d.status === 'resolved'
												? 'Komplain selesai ditanggapi'
												: 'Komplain ditolak'}
										{/if}
									</p>
									{#if d.resolution_note}
										<p class="mt-1">{d.resolution_note}</p>
									{/if}
									{#if d.resolved_at}
										<p class="mt-1 text-xs font-semibold text-muted-foreground tabular-nums">
											{dateTimeOf(d.resolved_at)}
										</p>
									{/if}
									{#if isRefund && d.status === 'resolved' && d.received_at}
										<p class="mt-1 font-semibold text-done">
											Dana diterima pelanggan {dateTimeOf(d.received_at)}
											{d.received_auto ? ' (otomatis setelah 15 menit)' : ''}
										</p>
									{/if}
								</section>
							{:else if !payout && isOwner}
								<section class="flex flex-col gap-2">
									<label for="dispute-note" class="text-sm font-bold">
										{isRefund ? 'Catatan untuk pelanggan' : 'Tanggapan untuk pelanggan'}
										<span class="font-medium text-muted-foreground">
											{isRefund ? '(wajib jika ditolak)' : '(wajib)'}
										</span>
									</label>
									<textarea
										id="dispute-note"
										rows="2"
										maxlength="240"
										bind:value={resNote}
										oninput={() => (noteError = '')}
										class="w-full rounded-md border-2 border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
									></textarea>
									{#if noteError}
										<p class="text-sm font-bold text-primary-strong" role="alert">{noteError}</p>
									{/if}
								</section>
							{/if}
						</div>

						{#if payout && !d.sent_at && isOwner}
							<div class="flex shrink-0 flex-col gap-2 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-end">
								{#if confirmSend}
									<p class="text-sm font-semibold sm:mr-auto">
										Yakin dana {rupiah(d.refund_amount_cents || d.amount_cents)} sudah dikirim ke {d.customer_name}?
									</p>
									<button
										type="button"
										disabled={busy}
										onclick={() => (confirmSend = false)}
										class="inline-flex h-11 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-semibold hover:bg-background"
									>
										Belum
									</button>
									<button
										type="button"
										disabled={busy}
										onclick={() => confirmRefundSent(d)}
										class="inline-flex h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-50"
									>
										{#if busyAction === 'send'}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{/if}
										Ya, Sudah Dikirim
									</button>
								{:else}
									<button
										type="button"
										onclick={() => (confirmSend = true)}
										class="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-strong"
									>
										Konfirmasi Dana Sudah Dikirim
									</button>
								{/if}
							</div>
						{:else if !closed && !payout && isOwner}
							<div class="flex shrink-0 flex-col gap-2 border-t border-border bg-card px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
								{#if d.status === 'open'}
									<button
										type="button"
										disabled={busy}
										onclick={() => startReview(d)}
										class="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-border bg-card px-4 text-sm font-semibold hover:bg-background disabled:opacity-50"
									>
										{#if busyAction === 'review'}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{/if}
										Mulai Tinjau
									</button>
								{/if}
								<button
									type="button"
									disabled={busy}
									onclick={() => decide(d, false)}
									class="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-primary/40 bg-card px-4 text-sm font-semibold text-primary-strong hover:bg-primary/10 disabled:opacity-50"
								>
									{#if busyAction === 'reject'}
										<Loader2 class="size-4 animate-spin" aria-hidden="true" />
									{/if}
									{isRefund ? 'Tolak Refund' : 'Tolak Komplain'}
								</button>
								<button
									type="button"
									disabled={busy}
									onclick={() => decide(d, true)}
									class="inline-flex h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-50"
								>
									{#if busyAction === 'approve'}
										<Loader2 class="size-4 animate-spin" aria-hidden="true" />
									{/if}
									{isRefund ? `Setujui Refund ${rupiah(d.amount_cents)}` : 'Tandai Selesai'}
								</button>
							</div>
						{/if}
					</div>

					{#if zoomUrl}
						<div
							class="fixed inset-0 z-[60] grid place-items-center bg-black/90 p-4"
							role="dialog"
							aria-modal="true"
							aria-label="Foto bukti diperbesar"
							tabindex="-1"
							onclick={(e) => {
								e.stopPropagation();
								zoomUrl = null;
							}}
							onkeydown={(e) => {
								if (e.key === 'Escape') {
									e.stopPropagation();
									zoomUrl = null;
								}
							}}
						>
							<img
								src={zoomUrl}
								alt="Foto bukti diperbesar"
								class="max-h-full max-w-full rounded-lg object-contain"
							/>
							<button
								type="button"
								class="absolute top-4 right-4 grid size-11 place-items-center rounded-lg bg-white/15 text-white"
								aria-label="Tutup foto"
								onclick={(e) => {
									e.stopPropagation();
									zoomUrl = null;
								}}
							>
								<X class="size-5" aria-hidden="true" />
							</button>
						</div>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</main>
