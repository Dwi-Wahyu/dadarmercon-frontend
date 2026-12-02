<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { CheckCircle2, EyeOff, Loader2, MessageSquareReply, Pin, Star } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { dateTimeOf, queueLabel } from '$lib/format';
	import { toast as globalToast } from '$lib/toast.svelte';
	import type { AdminReview, ReviewStatus } from '$lib/types';

	let { data } = $props();

	const reviewsRes = createAsyncResource(
		() => data.reviews,
		() => `${data.status}|${data.rating}`
	);

	let replyingId = $state<string | null>(null);
	let replyText = $state('');
	let busyId = $state<string | null>(null);

	const STATUS_META: Record<ReviewStatus, { label: string; cls: string }> = {
		pending: { label: 'Menunggu', cls: 'bg-waiting-soft text-waiting' },
		published: { label: 'Tayang', cls: 'bg-done-soft text-done' },
		hidden: { label: 'Disembunyikan', cls: 'bg-muted text-muted-foreground' }
	};

	function showToast(msg: string, isError = false) {
		if (isError) globalToast.error(msg);
		else globalToast.success(msg);
	}

	function setFilter(next: { status?: string; rating?: string }) {
		const p = new URLSearchParams();
		const st = next.status !== undefined ? next.status : data.status;
		const rt = next.rating !== undefined ? next.rating : data.rating;
		if (st) p.set('status', st);
		if (rt) p.set('rating', rt);
		const qs = p.toString();
		goto(qs ? `/owner/reviews?${qs}` : '/owner/reviews', {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}

	async function patchReview(
		rev: AdminReview,
		patch: { status?: ReviewStatus; featured?: boolean; reply?: string },
		msg: string
	) {
		busyId = rev.id;
		try {
			await apiFetch(`/api/admin/reviews/${rev.id}`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify(patch)
			});
			replyingId = null;
			await Promise.all([invalidate('app:reviews'), invalidate('app:owner-badges')]);
			showToast(msg);
		} catch (err) {
			showToast(err instanceof ApiError ? err.message : 'Gagal memperbarui ulasan.', true);
		} finally {
			busyId = null;
		}
	}
</script>

<main class="flex-1 p-4 lg:p-6">
	<div class="mx-auto flex max-w-5xl flex-col gap-5">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="font-display text-2xl font-bold">Ulasan Pelanggan</h1>
				<p class="text-sm text-muted-foreground">Moderasi testimoni, sorot ulasan terbaik, dan balas pelanggan.</p>
			</div>

			<div class="flex flex-wrap gap-1.5">
				<button
					type="button"
					onclick={() => setFilter({ rating: '' })}
					class="rounded-xl px-3 py-1.5 text-xs font-extrabold {!data.rating
						? 'bg-primary text-on-primary'
						: 'border border-border bg-card'}"
				>
					Semua ★
				</button>
				{#each [5, 4, 3, 2, 1] as star}
					<button
						type="button"
						onclick={() => setFilter({ rating: String(star) })}
						class="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold {data.rating === String(star)
							? 'bg-primary text-on-primary'
							: 'border border-border bg-card'}"
					>
						<Star class="size-3.5 fill-amber-400 text-amber-400" />
						{star}
					</button>
				{/each}
			</div>
		</div>

		{#if reviewsRes.loading}
			<Skeleton variant="card" count={3} />
		{:else if reviewsRes.error}
			<div class="rounded-2xl border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat ulasan: {reviewsRes.error instanceof Error
					? reviewsRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if reviewsRes.data}
			{@const res = reviewsRes.data}
			<dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Rating Kedai</dt>
					<dd class="mt-0.5 flex items-center gap-1.5 font-display text-xl font-bold tabular-nums">
						<Star class="size-4 fill-amber-400 text-amber-400" />
						{res.total ? res.avg_rating.toFixed(1) : '–'}
					</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Tayang</dt>
					<dd class="mt-0.5 font-display text-xl font-bold text-done tabular-nums">{res.published_count}</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Menunggu</dt>
					<dd class="mt-0.5 font-display text-xl font-bold text-waiting tabular-nums">{res.pending_count}</dd>
				</div>
				<div class="rounded-2xl border border-border bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Disembunyikan</dt>
					<dd class="mt-0.5 font-display text-xl font-bold tabular-nums">{res.hidden_count}</dd>
				</div>
			</dl>

			<div class="inline-flex w-fit rounded-xl border border-border bg-card p-1">
				{#each [
					{ id: '', label: 'Semua' },
					{ id: 'pending', label: 'Menunggu' },
					{ id: 'published', label: 'Tayang' },
					{ id: 'hidden', label: 'Disembunyikan' }
				] as stTab}
					<button
						type="button"
						onclick={() => setFilter({ status: stTab.id })}
						class="rounded-lg px-3.5 py-1.5 text-xs font-extrabold {data.status === stTab.id
							? 'bg-primary text-on-primary'
							: 'text-muted-foreground'}"
					>
						{stTab.label}
					</button>
				{/each}
			</div>

			{#if res.items.length === 0}
				<p class="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
					Belum ada ulasan pada filter ini.
				</p>
			{:else}
				<div class="flex flex-col gap-3">
					{#each res.items as rev}
						{@const st = STATUS_META[rev.status ?? 'pending']}
						<article class="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4 shadow-sm">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<div class="flex items-center gap-2">
									<span class="font-bold">{rev.customer_name}</span>
									<span class="inline-flex items-center gap-0.5 text-amber-500">
										{#each Array(rev.rating) as _}
											<Star class="size-3.5 fill-current" />
										{/each}
									</span>
									{#if rev.featured}
										<Pin class="size-3.5 text-primary" />
									{/if}
								</div>
								<div class="flex items-center gap-2">
									<span class="text-xs text-muted-foreground">
										#{queueLabel(rev.queue_number)} · {dateTimeOf(rev.created_at)}
									</span>
									<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold {st.cls}">
										{st.label}
									</span>
								</div>
							</div>

							{#if rev.comment}
								<p class="text-sm text-foreground">"{rev.comment}"</p>
							{:else}
								<p class="text-xs text-muted-foreground">Tanpa komentar</p>
							{/if}

							{#if rev.menu_ratings && rev.menu_ratings.length > 0}
								<div class="flex flex-wrap gap-1.5">
									{#each rev.menu_ratings as mr}
										<span class="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-background px-2.5 py-1 text-xs font-semibold ring-1 ring-border">
											{mr.name}: {mr.rating}★
										</span>
									{/each}
								</div>
							{/if}

							{#if rev.reply}
								<div class="rounded-xl bg-amber-50/70 px-3 py-2 text-xs">
									<span class="font-bold text-amber-900">Balasan kedai:</span>
									<span> {rev.reply}</span>
								</div>
							{/if}

							{#if replyingId === rev.id}
								<div class="mt-1 flex flex-col gap-2">
									<textarea
										rows="2"
										bind:value={replyText}
										placeholder="Tulis balasan singkat untuk pelanggan..."
										class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
									></textarea>
									<div class="flex justify-end gap-2">
										<button
											type="button"
											onclick={() => (replyingId = null)}
											class="h-9 rounded-xl border border-border px-3 text-xs font-bold"
										>
											Batal
										</button>
										<button
											type="button"
											disabled={busyId === rev.id || !replyText.trim()}
											onclick={() => patchReview(rev, { reply: replyText.trim() }, 'Balasan disimpan.')}
											class="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:opacity-50"
										>
											Simpan Balasan
										</button>
									</div>
								</div>
							{/if}

							<div class="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
								{#if rev.status !== 'published'}
									<button
										type="button"
										disabled={busyId === rev.id}
										onclick={() =>
											patchReview(rev, { status: 'published' }, 'Testimoni ditayangkan di halaman pelanggan.')}
										class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-done px-3 text-xs font-bold text-white"
									>
										<CheckCircle2 class="size-3.5" /> Tayangkan
									</button>
								{/if}
								{#if rev.status !== 'hidden'}
									<button
										type="button"
										disabled={busyId === rev.id}
										onclick={() =>
											patchReview(rev, { status: 'hidden', featured: false }, 'Testimoni disembunyikan.')}
										class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold"
									>
										<EyeOff class="size-3.5" /> Sembunyikan
									</button>
								{/if}
								{#if rev.status === 'published'}
									<button
										type="button"
										disabled={busyId === rev.id}
										onclick={() =>
											patchReview(
												rev,
												{ featured: !rev.featured },
												rev.featured ? 'Sorotan dilepas.' : 'Testimoni disorot di halaman pelanggan.'
											)}
										class="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold {rev.featured
											? 'border-primary bg-primary/10 text-primary'
											: 'border-border'}"
									>
										<Pin class="size-3.5" /> {rev.featured ? 'Disorot' : 'Sorot'}
									</button>
								{/if}
								<button
									type="button"
									onclick={() => {
										replyingId = rev.id;
										replyText = rev.reply ?? '';
									}}
									class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-bold"
								>
									<MessageSquareReply class="size-3.5" /> {rev.reply ? 'Edit Balasan' : 'Balas'}
								</button>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</main>
