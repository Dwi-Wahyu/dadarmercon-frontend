<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import {
		Bell,
		BellRing,
		Check,
		ChefHat,
		Clock3,
		Eye,
		Loader2,
		MapPin,
		Plus,
		X,
		XCircle,
		ZoomIn,
		ZoomOut
	} from 'lucide-svelte';
	import FloorPlanSvg from '$lib/components/FloorPlan.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { countdownLabel, queueLabel, rupiah, tableLabel, timeOf } from '$lib/format';
	import { getCurrentPushSubscription, isPushSupported, subscribeWebPush } from '$lib/push';
	import { toast } from '$lib/toast.svelte';
	import { wsClient } from '$lib/ws';
	import type { AdminOrder, PaymentStatus } from '$lib/types';

	let { data } = $props();

	const ordersRes = createAsyncResource(() => data.orders);

	let nowMs = $state(Date.now());
	let busyKey = $state<string | null>(null);

	// Proof preview modal
	let proofOrder = $state<AdminOrder | null>(null);
	let zoomed = $state(false);
	let rejectMode = $state(false);
	let rejectReason = $state('');

	// Cancel modal
	let cancelOrder = $state<AdminOrder | null>(null);
	let cancelReason = $state('');

	// Mini floor plan modal
	let showFloorModal = $state(false);
	let activeFloorId = $state(1);

	// Web push
	let pushSupported = $state(false);
	let pushEnabled = $state(false);

	const PAY_BADGE: Record<PaymentStatus, { label: string; cls: string }> = {
		unpaid: { label: 'Belum Upload', cls: 'bg-muted text-muted-foreground' },
		claimed: { label: 'Bukti Masuk', cls: 'bg-waiting-soft text-waiting' },
		paid: { label: 'Lunas', cls: 'bg-done-soft text-done' },
		rejected: { label: 'Ditolak', cls: 'bg-primary/10 text-primary-strong' }
	};

	const REJECT_PRESETS = [
		'Nominal transfer tidak sesuai total pesanan',
		'Foto bukti buram atau terpotong',
		'Bukan bukti transaksi yang valid'
	];

	function showToast(msg: string, isError = false) {
		if (isError) toast.error(msg);
		else toast.success(msg);
	}

	onMount(() => {
		const tick = setInterval(() => (nowMs = Date.now()), 1000);
		const unsub = wsClient.subscribe((msg) => {
			if (
				[
					'order.created',
					'order.status_changed',
					'payment.claimed',
					'payment.verified',
					'payment.rejected',
					'order.cancelled',
					'dispute.updated'
				].includes(msg.event)
			) {
				invalidate('app:orders');
			}
		});

		(async () => {
			pushSupported = await isPushSupported();
			if (pushSupported) {
				const sub = await getCurrentPushSubscription();
				pushEnabled = !!sub;
			}
		})();

		return () => {
			clearInterval(tick);
			unsub();
		};
	});

	function slaInfo(createdAt: number): { label: string; cls: string } {
		const mins = Math.max(0, Math.floor((nowMs - createdAt) / 60000));
		if (mins < 5) return { label: `${mins}m`, cls: 'bg-done-soft text-done' };
		if (mins <= 10) return { label: `${mins}m`, cls: 'bg-waiting-soft text-waiting' };
		return { label: `${mins}m`, cls: 'bg-primary/15 text-primary-strong' };
	}

	async function runStatusAction(
		orderId: string,
		action: string,
		extra: Record<string, unknown> = {}
	) {
		busyKey = `${orderId}:${action}`;
		try {
			await apiFetch(`/api/admin/orders/${orderId}/status`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ action, ...extra })
			});
			proofOrder = null;
			cancelOrder = null;
			rejectMode = false;
			rejectReason = '';
			cancelReason = '';
			await Promise.all([invalidate('app:orders'), invalidate('app:owner-badges')]);
			showToast('Status pesanan diperbarui.');
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal memperbarui status.', true);
		} finally {
			busyKey = null;
		}
	}

	async function extendEta(orderId: string, extraMinutes: number) {
		busyKey = `${orderId}:eta:${extraMinutes}`;
		try {
			await apiFetch(`/api/admin/orders/${orderId}/eta`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify({ extra_minutes: extraMinutes })
			});
			await invalidate('app:orders');
			showToast(`ETA ditambah +${extraMinutes} menit.`);
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal menambah ETA.', true);
		} finally {
			busyKey = null;
		}
	}

	async function enableStaffPush() {
		const ok = await subscribeWebPush({ auth: true });
		if (ok) {
			pushEnabled = true;
			showToast('Notifikasi Web Push aktif untuk kasir.');
		}
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-7xl flex-col gap-4">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="font-display text-2xl font-bold">Order Board</h1>
				<p class="text-sm text-muted-foreground">Kelola pesanan masuk, verifikasi QRIS, dan dapur secara realtime.</p>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onclick={() => (showFloorModal = true)}
					class="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-extrabold hover:border-primary/40"
				>
					<MapPin class="size-4 text-primary" />
					<span>Denah Meja</span>
				</button>

				{#if pushSupported && !pushEnabled}
					<button
						type="button"
						onclick={enableStaffPush}
						class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-extrabold text-on-primary"
					>
						<Bell class="size-4" />
						<span>Aktifkan Push</span>
					</button>
				{:else if pushEnabled}
					<span class="inline-flex h-10 items-center gap-1.5 rounded-xl bg-done-soft px-3.5 text-xs font-extrabold text-done">
						<BellRing class="size-4" />
						<span>Push Aktif</span>
					</span>
				{/if}
			</div>
		</div>

		{#if ordersRes.loading}
			<Skeleton variant="orders" />
		{:else if ordersRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat pesanan: {ordersRes.error instanceof Error
					? ordersRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if ordersRes.data}
			{@const res = ordersRes.data}
			{@const waitingOrders = res.items.filter((o) => o.status === 'waiting')}
			{@const cookingOrders = res.items.filter((o) => o.status === 'cooking')}
			{@const cancelledOrders = res.items.filter((o) => o.status === 'cancelled')}

			<div class="grid gap-4 lg:grid-cols-3">
				<!-- Column: Baru -->
				<section class="flex flex-col gap-3 rounded-2xl border border-border bg-card/60 p-3">
					<header class="flex items-center justify-between px-1">
						<h2 class="font-display text-base font-bold text-waiting">Baru & Verifikasi</h2>
						<span class="rounded-full bg-waiting-soft px-2.5 py-0.5 text-xs font-extrabold text-waiting">
							{waitingOrders.length}
						</span>
					</header>

					{#if waitingOrders.length === 0}
						<p class="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
							Tidak ada pesanan baru.
						</p>
					{:else}
						{#each waitingOrders as ord}
							{@const pay = PAY_BADGE[ord.payment_status]}
							{@const sla = slaInfo(ord.created_at)}
							<article class="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
								<div class="flex items-center justify-between gap-2">
									<div class="flex min-w-0 items-center gap-2">
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-primary/10 px-2 py-0.5 font-display text-sm font-bold text-primary">
											#{queueLabel(ord.queue_number)}
										</span>
										<span class="truncate font-bold">{ord.customer_name}</span>
									</div>
									<div class="flex shrink-0 items-center gap-1.5">
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold {sla.cls}">
											{sla.label}
										</span>
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold {pay.cls}">
											{pay.label}
										</span>
									</div>
								</div>

								<div class="flex flex-wrap gap-2 text-xs text-muted-foreground">
									<span>{ord.ref}</span>
									<span>·</span>
									<span>{ord.table_id ? tableLabel(ord.table_id) : ord.fulfillment}</span>
									{#if ord.payment_status === 'unpaid'}
										<span>·</span>
										<span class="font-bold text-waiting">
											Bayar {countdownLabel(ord.pay_by, nowMs)}
										</span>
									{/if}
								</div>

								<ul class="space-y-1 rounded-xl bg-background p-2.5 text-xs">
									{#each ord.lines as line}
										<li class="flex justify-between gap-2">
											<span class="font-semibold">
												{line.qty}x {line.name}
												{#if line.addons.length > 0}
													<span class="text-muted-foreground">
														(+{line.addons.map((a) => a.name).join(', ')})
													</span>
												{/if}
											</span>
											<span class="font-bold tabular-nums">{rupiah(line.price_cents * line.qty)}</span>
										</li>
									{/each}
								</ul>

								{#if ord.note}
									<p class="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">
										Catatan: {ord.note}
									</p>
								{/if}

								<div class="flex items-center justify-between pt-1">
									<span class="font-display text-base font-bold text-primary-strong">
										{rupiah(ord.total_cents)}
									</span>
									<div class="flex flex-wrap items-center gap-1.5">
										{#if ord.payment_status === 'claimed'}
											<button
												type="button"
												onclick={() => {
													proofOrder = ord;
													zoomed = false;
													rejectMode = false;
												}}
												class="inline-flex h-9 items-center gap-1 rounded-xl bg-waiting px-3 text-xs font-extrabold text-white"
											>
												<Eye class="size-3.5" />
												Cek Bukti
											</button>
										{:else if ord.payment_status === 'paid'}
											<button
												type="button"
												disabled={busyKey?.startsWith(ord.id)}
												onclick={() => runStatusAction(ord.id, 'start_cooking')}
												class="inline-flex h-9 items-center gap-1 rounded-xl bg-cooking px-3 text-xs font-extrabold text-white disabled:opacity-60"
											>
												{#if busyKey === `${ord.id}:start_cooking`}
													<Loader2 class="size-3.5 animate-spin" />
												{:else}
													<ChefHat class="size-3.5" />
												{/if}
												Mulai Masak
											</button>
										{/if}
										<button
											type="button"
											onclick={() => (cancelOrder = ord)}
											class="grid size-9 place-items-center rounded-xl border border-border text-muted-foreground hover:border-primary hover:text-primary"
											title="Batalkan pesanan"
										>
											<XCircle class="size-4" />
										</button>
									</div>
								</div>
							</article>
						{/each}
					{/if}
				</section>

				<!-- Column: Dikerjakan -->
				<section class="flex flex-col gap-3 rounded-2xl border border-border bg-card/60 p-3">
					<header class="flex items-center justify-between px-1">
						<h2 class="font-display text-base font-bold text-cooking">Sedang Dimasak</h2>
						<span class="rounded-full bg-cooking-soft px-2.5 py-0.5 text-xs font-extrabold text-cooking">
							{cookingOrders.length}
						</span>
					</header>

					{#if cookingOrders.length === 0}
						<p class="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
							Tidak ada pesanan sedang dimasak.
						</p>
					{:else}
						{#each cookingOrders as ord}
							<article class="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
								<div class="flex items-center justify-between gap-2">
									<div class="flex min-w-0 items-center gap-2">
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-cooking-soft px-2 py-0.5 font-display text-sm font-bold text-cooking">
											#{queueLabel(ord.queue_number)}
										</span>
										<span class="truncate font-bold">{ord.customer_name}</span>
									</div>
									{#if ord.eta_at}
										<span class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-cooking-soft px-2.5 py-0.5 text-[11px] font-extrabold text-cooking">
											<Clock3 class="size-3" />
											{countdownLabel(ord.eta_at, nowMs)}
										</span>
									{/if}
								</div>

								<div class="flex flex-wrap gap-2 text-xs text-muted-foreground">
									<span>{ord.ref}</span>
									<span>·</span>
									<span>{ord.table_id ? tableLabel(ord.table_id) : ord.fulfillment}</span>
									<span>·</span>
									<span class="uppercase font-bold">{ord.source}</span>
								</div>

								<ul class="space-y-1 rounded-xl bg-background p-2.5 text-xs">
									{#each ord.lines as line}
										<li>
											<span class="font-bold">{line.qty}x {line.name}</span>
											{#if line.addons.length > 0}
												<span class="text-muted-foreground">
													(+{line.addons.map((a) => a.name).join(', ')})
												</span>
											{/if}
										</li>
									{/each}
								</ul>

								{#if ord.note}
									<p class="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900">
										Catatan: {ord.note}
									</p>
								{/if}

								<div class="flex flex-wrap items-center justify-between gap-2 pt-1">
									<div class="flex items-center gap-1">
										<button
											type="button"
											disabled={busyKey?.startsWith(ord.id)}
											onclick={() => extendEta(ord.id, 5)}
											class="inline-flex h-8 items-center gap-0.5 rounded-lg border border-border px-2 text-xs font-bold hover:border-primary disabled:opacity-60"
										>
											{#if busyKey === `${ord.id}:eta:5`}
												<Loader2 class="size-3 animate-spin" />
											{:else}
												<Plus class="size-3" />
											{/if}
											5m
										</button>
										<button
											type="button"
											disabled={busyKey?.startsWith(ord.id)}
											onclick={() => extendEta(ord.id, 10)}
											class="inline-flex h-8 items-center gap-0.5 rounded-lg border border-border px-2 text-xs font-bold hover:border-primary disabled:opacity-60"
										>
											{#if busyKey === `${ord.id}:eta:10`}
												<Loader2 class="size-3 animate-spin" />
											{:else}
												<Plus class="size-3" />
											{/if}
											10m
										</button>
									</div>

									<button
										type="button"
										disabled={busyKey?.startsWith(ord.id)}
										onclick={() => runStatusAction(ord.id, 'mark_done')}
										class="inline-flex h-9 items-center gap-1 rounded-xl bg-done px-3.5 text-xs font-extrabold text-white hover:bg-[#166534] disabled:opacity-60"
									>
										{#if busyKey === `${ord.id}:mark_done`}
											<Loader2 class="size-4 animate-spin" />
										{:else}
											<Check class="size-4" />
										{/if}
										Selesai
									</button>
								</div>
							</article>
						{/each}
					{/if}
				</section>

				<!-- Column: Dibatalkan -->
				<section class="flex flex-col gap-3 rounded-2xl border border-border bg-card/60 p-3">
					<header class="flex items-center justify-between px-1">
						<h2 class="font-display text-base font-bold text-muted-foreground">Dibatalkan</h2>
						<span class="rounded-full bg-muted px-2.5 py-0.5 text-xs font-extrabold text-muted-foreground">
							{cancelledOrders.length}
						</span>
					</header>

					{#if cancelledOrders.length === 0}
						<p class="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
							Belum ada pesanan dibatalkan.
						</p>
					{:else}
						{#each cancelledOrders.slice(0, 10) as ord}
							<article class="flex flex-col gap-1.5 rounded-2xl border border-border bg-card p-3.5 opacity-80">
								<div class="flex items-center justify-between">
									<span class="font-bold">#{queueLabel(ord.queue_number)} · {ord.customer_name}</span>
									<span class="text-xs text-muted-foreground">{timeOf(ord.created_at)}</span>
								</div>
								<p class="text-xs text-primary-strong">
									Alasan: {ord.cancel_reason || '-'}
								</p>
								<p class="text-xs font-bold text-muted-foreground">{rupiah(ord.total_cents)}</p>
							</article>
						{/each}
					{/if}
				</section>
			</div>
		{/if}
	</div>
</main>

<!-- Proof Verification Modal -->
{#if proofOrder}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
		<div class="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-card shadow-2xl">
			<div class="flex items-center justify-between border-b border-border px-5 py-3.5">
				<div>
					<h2 class="font-display text-lg font-bold">
						Verifikasi Bukti · #{queueLabel(proofOrder.queue_number)}
					</h2>
					<p class="text-xs text-muted-foreground">
						{proofOrder.customer_name} · Total {rupiah(proofOrder.total_cents)}
					</p>
				</div>
				<button
					type="button"
					onclick={() => (proofOrder = null)}
					class="grid size-9 place-items-center rounded-xl hover:bg-muted"
				>
					<X class="size-5" />
				</button>
			</div>

			<div class="flex-1 overflow-auto bg-background p-4">
				{#if proofOrder.proof_url}
					<div class="relative overflow-auto rounded-2xl border border-border bg-white p-2">
						<button type="button" onclick={() => (zoomed = !zoomed)} class="block w-full">
							<img
								src={proofOrder.proof_url}
								alt="Bukti bayar"
								class="mx-auto transition-transform duration-200 {zoomed ? 'scale-150 cursor-zoom-out' : 'max-h-80 cursor-zoom-in object-contain'}"
							/>
						</button>
						<button
							type="button"
							onclick={() => (zoomed = !zoomed)}
							class="mt-2 inline-flex items-center gap-1 rounded-lg bg-foreground/80 px-2.5 py-1 text-xs font-bold text-white"
						>
							{#if zoomed}
								<ZoomOut class="size-3.5" /> Perkecil
							{:else}
								<ZoomIn class="size-3.5" /> Perbesar
							{/if}
						</button>
					</div>
				{:else}
					<p class="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
						Preview bukti belum tersedia (periksa konfigurasi R2).
					</p>
				{/if}

				{#if rejectMode}
					<div class="mt-4 flex flex-col gap-2">
						<p class="text-xs font-extrabold">Alasan Penolakan</p>
						<div class="flex flex-wrap gap-1.5">
							{#each REJECT_PRESETS as preset}
								<button
									type="button"
									onclick={() => (rejectReason = preset)}
									class="rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:border-primary"
								>
									{preset}
								</button>
							{/each}
						</div>
						<textarea
							rows="2"
							bind:value={rejectReason}
							placeholder="Tulis alasan penolakan..."
							class="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
						></textarea>
					</div>
				{/if}
			</div>

			<div class="flex gap-2 border-t border-border p-4">
				{#if !rejectMode}
					<button
						type="button"
						onclick={() => (rejectMode = true)}
						class="min-h-11 flex-1 rounded-xl border border-primary/40 text-sm font-bold text-primary-strong hover:bg-primary/10"
					>
						Tolak Bukti
					</button>
					<button
						type="button"
						disabled={busyKey?.startsWith(proofOrder.id)}
						onclick={() => runStatusAction(proofOrder!.id, 'verify_payment')}
						class="min-h-11 flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-done text-sm font-bold text-white hover:bg-[#166534] disabled:opacity-60"
					>
						{#if busyKey === `${proofOrder.id}:verify_payment`}
							<Loader2 class="size-4 animate-spin" />
						{/if}
						Approve & Lunas
					</button>
				{:else}
					<button
						type="button"
						onclick={() => (rejectMode = false)}
						class="min-h-11 flex-1 rounded-xl border border-border text-sm font-bold"
					>
						Batal
					</button>
					<button
						type="button"
						disabled={busyKey?.startsWith(proofOrder.id)}
						onclick={() =>
							runStatusAction(proofOrder!.id, 'reject_payment', {
								reject_reason: rejectReason
							})}
						class="min-h-11 flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-60"
					>
						{#if busyKey === `${proofOrder.id}:reject_payment`}
							<Loader2 class="size-4 animate-spin" />
						{/if}
						Konfirmasi Tolak
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}

<!-- Cancel Order Modal -->
{#if cancelOrder}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
		<div class="w-full max-w-md rounded-3xl bg-card p-5 shadow-2xl">
			<h2 class="font-display text-lg font-bold">
				Batalkan Pesanan #{queueLabel(cancelOrder.queue_number)}?
			</h2>
			<p class="mt-1 text-xs text-muted-foreground">Pelanggan: {cancelOrder.customer_name}</p>
			<textarea
				rows="3"
				bind:value={cancelReason}
				placeholder="Alasan pembatalan (misal: waktu bayar habis / stok habis)..."
				class="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
			></textarea>
			<div class="mt-4 flex gap-2">
				<button
					type="button"
					onclick={() => (cancelOrder = null)}
					class="min-h-11 flex-1 rounded-xl border border-border text-sm font-bold"
				>
					Tutup
				</button>
				<button
					type="button"
					disabled={busyKey?.startsWith(cancelOrder.id)}
					onclick={() =>
						runStatusAction(cancelOrder!.id, 'cancel', { cancel_reason: cancelReason })}
					class="min-h-11 flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-on-primary disabled:opacity-60"
				>
					{#if busyKey === `${cancelOrder.id}:cancel`}
						<Loader2 class="size-4 animate-spin" />
					{/if}
					Ya, Batalkan
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Mini Floor Plan Modal -->
{#if showFloorModal}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
		<div class="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-card shadow-2xl">
			<div class="flex items-center justify-between border-b border-border px-5 py-3">
				<h2 class="font-display text-lg font-bold">Denah Meja Kantin</h2>
				<button
					type="button"
					onclick={() => (showFloorModal = false)}
					class="grid size-9 place-items-center rounded-xl hover:bg-muted"
				>
					<X class="size-5" />
				</button>
			</div>
			{#await data.floorPlan then floors}
				<div class="flex gap-2 border-b border-border bg-background px-4 py-2">
					{#each floors as fl}
						<button
							type="button"
							onclick={() => (activeFloorId = fl.id)}
							class="rounded-xl px-4 py-1 text-xs font-extrabold {activeFloorId === fl.id
								? 'bg-primary text-on-primary'
								: 'bg-card ring-1 ring-border'}"
						>
							{fl.label}
						</button>
					{/each}
				</div>
				{@const floor = floors.find((f) => f.id === activeFloorId) ?? floors[0]}
				{#if floor}
					<div class="flex-1 overflow-auto bg-[#fbf7f6] p-4">
						<div class="mx-auto aspect-[4/3] max-w-xl">
							<FloorPlanSvg {floor} />
						</div>
					</div>
				{/if}
			{/await}
		</div>
	</div>
{/if}
