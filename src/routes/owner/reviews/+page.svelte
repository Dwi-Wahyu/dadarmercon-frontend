<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { CheckCircle2, EyeOff, Loader2, MessageSquare, Pin, Star } from 'lucide-svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { createAsyncResource } from '$lib/async.svelte';
	import { apiFetch, ApiError } from '$lib/api';
	import { swipeHorizontal } from '$lib/drawer';
	import { dateTimeOf } from '$lib/format';
	import { toast } from '$lib/toast.svelte';
	import type { AdminReview, ReviewStatus } from '$lib/types';

	let { data } = $props();

	const reviewsRes = createAsyncResource(() => data.reviews);

	type Tab = 'all' | ReviewStatus | 'menu';

	const TABS: { id: Tab; label: string }[] = [
		{ id: 'all', label: 'Semua' },
		{ id: 'pending', label: 'Menunggu' },
		{ id: 'published', label: 'Tayang' },
		{ id: 'hidden', label: 'Disembunyikan' },
		{ id: 'menu', label: 'Rating Menu' }
	];

	const STATUS: Record<ReviewStatus, { label: string; tone: string }> = {
		pending: { label: 'Menunggu', tone: 'bg-waiting-soft text-waiting' },
		published: { label: 'Tayang', tone: 'bg-done-soft text-done' },
		hidden: { label: 'Disembunyikan', tone: 'bg-muted text-muted-foreground' }
	};

	const rowBtnCls =
		'inline-flex h-11 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50';

	let tab = $state<Tab>('all');
	const tabIdx = $derived(Math.max(0, TABS.findIndex((t) => t.id === tab)));
	let contentEl: HTMLDivElement | undefined = $state();
	const tabBtnEls: Partial<Record<Tab, HTMLButtonElement>> = {};
	let replyingId = $state<string | null>(null);
	let replyText = $state('');
	let busyId = $state<string | null>(null);
	let busyAction = $state<string | null>(null);

	function selectTab(next: Tab) {
		tab = next;
		tabBtnEls[next]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
	}

	async function patchReview(
		rev: AdminReview,
		patch: { status?: ReviewStatus; featured?: boolean; reply?: string },
		msg: string,
		actionKey: string
	) {
		busyId = rev.id;
		busyAction = `${rev.id}:${actionKey}`;
		try {
			await apiFetch(`/api/admin/reviews/${rev.id}`, {
				method: 'PATCH',
				auth: true,
				body: JSON.stringify(patch)
			});
			replyingId = null;
			await Promise.all([invalidate('app:reviews'), invalidate('app:owner-badges')]);
			toast.success(msg);
		} catch (err) {
			toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui ulasan.');
		} finally {
			busyId = null;
			busyAction = null;
		}
	}
</script>

{#snippet starsDisplay(value: number)}
	<span
		class="inline-flex items-center gap-0.5"
		role="img"
		aria-label="{value.toFixed(1)} dari 5"
	>
		{#each [1, 2, 3, 4, 5] as n (n)}
			<Star
				class="size-4 {n <= Math.round(value) ? 'fill-accent text-accent' : 'text-border'}"
				aria-hidden="true"
			/>
		{/each}
	</span>
{/snippet}

<main
	use:swipeHorizontal={{
		allowLeft: tabIdx < TABS.length - 1,
		allowRight: tabIdx > 0,
		disabled: () => replyingId !== null,
		translateTarget: () => contentEl,
		onSwipeLeft: () => {
			if (tabIdx < TABS.length - 1) selectTab(TABS[tabIdx + 1].id);
		},
		onSwipeRight: () => {
			if (tabIdx > 0) selectTab(TABS[tabIdx - 1].id);
		}
	}}
	class="flex-1 touch-pan-y overflow-x-hidden bg-background px-4 py-4 md:min-h-0 md:overflow-y-auto lg:px-6"
>
	<div bind:this={contentEl} class="mx-auto flex w-full max-w-7xl flex-col gap-3 will-change-transform">
		{#if reviewsRes.loading}
			<Skeleton variant="card" count={3} />
		{:else if reviewsRes.error}
			<div class="rounded-lg border border-primary/30 bg-card p-4 text-sm text-primary-strong">
				Gagal memuat ulasan: {reviewsRes.error instanceof Error
					? reviewsRes.error.message
					: 'Terjadi kesalahan'}
			</div>
		{:else if reviewsRes.data}
			{@const res = reviewsRes.data}
			{@const list = res.items
				.filter((r) => tab === 'all' || r.status === tab)
				.sort((a, b) => b.created_at - a.created_at)}
			{@const menuMap = (() => {
				const m = new Map<string, { id: string; name: string; sum: number; count: number }>();
				for (const r of res.items) {
					if (r.status === 'hidden') continue;
					for (const mr of r.menu_ratings ?? []) {
						const cur = m.get(mr.menu_id) ?? { id: mr.menu_id, name: mr.name, sum: 0, count: 0 };
						cur.sum += mr.rating;
						cur.count += 1;
						m.set(mr.menu_id, cur);
					}
				}
				return Array.from(m.values())
					.map((x) => ({ ...x, avg: x.sum / x.count }))
					.sort((a, b) => b.avg - a.avg || b.count - a.count);
			})()}

			<dl class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
				<div class="bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Rating Kedai</dt>
					<dd class="flex items-center gap-2 font-display text-lg font-bold tabular-nums">
						<Star class="size-4 fill-accent text-accent" aria-hidden="true" />
						{res.total ? res.avg_rating.toFixed(1) : '–'}
					</dd>
				</div>
				<div class="bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Tayang</dt>
					<dd class="font-display text-lg font-bold text-done tabular-nums">{res.published_count}</dd>
				</div>
				<div class="bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Menunggu</dt>
					<dd class="font-display text-lg font-bold text-waiting tabular-nums">{res.pending_count}</dd>
				</div>
				<div class="bg-card px-4 py-3">
					<dt class="text-xs font-bold text-muted-foreground">Disembunyikan</dt>
					<dd class="font-display text-lg font-bold tabular-nums">{res.hidden_count}</dd>
				</div>
			</dl>

			<div
				role="tablist"
				aria-label="Filter testimoni"
				data-no-page-swipe
				class="no-scrollbar flex w-full gap-0.5 overflow-x-auto rounded-lg bg-card p-0.5 ring-1 ring-border sm:w-fit"
			>
				{#each TABS as t (t.id)}
					<button
						bind:this={tabBtnEls[t.id]}
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						onclick={() => selectTab(t.id)}
						class="min-h-11 shrink-0 rounded-md px-4 font-display text-sm font-semibold whitespace-nowrap transition-colors {tab ===
						t.id
							? 'bg-primary text-on-primary'
							: 'text-foreground hover:bg-primary/10'}"
					>
						{t.label}
					</button>
				{/each}
			</div>

			{#if tab === 'menu'}
				{#if menuMap.length === 0}
					<div class="grid place-items-center gap-2 rounded-xl border border-dashed border-border px-4 py-14 text-center text-muted-foreground">
						<MessageSquare class="size-8" aria-hidden="true" />
						<p class="font-display text-base font-bold">Belum ada rating menu</p>
					</div>
				{:else}
					<ul class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
						{#each menuMap as m (m.id)}
							<li class="flex items-center gap-3 px-4 py-3">
								<p class="min-w-0 flex-1 truncate font-display text-base font-bold">{m.name}</p>
								{@render starsDisplay(m.avg)}
								<span class="w-24 shrink-0 text-right text-sm font-bold tabular-nums">
									{m.avg.toFixed(1)}
									<span class="font-semibold text-muted-foreground">({m.count})</span>
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			{:else if list.length === 0}
				<div class="grid place-items-center gap-2 rounded-xl border border-dashed border-border px-4 py-14 text-center text-muted-foreground">
					<MessageSquare class="size-8" aria-hidden="true" />
					<p class="font-display text-base font-bold">Belum ada testimoni</p>
				</div>
			{:else}
				<ul class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
					{#each list as r (r.id)}
						{@const st = STATUS[r.status ?? 'pending']}
						<li class="flex flex-col gap-2 px-4 py-4">
							<div class="flex items-center justify-between gap-3">
								<div class="flex min-w-0 items-center gap-3">
									<span class="truncate font-display text-base font-bold">{r.customer_name}</span>
									{@render starsDisplay(r.rating)}
									{#if r.featured}
										<Pin class="size-4 shrink-0 text-primary" aria-label="Disorot" />
									{/if}
								</div>
								<span class="shrink-0 rounded-md px-2 py-0.5 text-xs font-extrabold {st.tone}">
									{st.label}
								</span>
							</div>

							<p class="text-xs font-semibold text-muted-foreground tabular-nums">
								{dateTimeOf(r.created_at)}
							</p>

							{#if r.comment}
								<p class="text-sm">{r.comment}</p>
							{:else}
								<p class="text-sm text-muted-foreground">Tanpa komentar</p>
							{/if}

							{#if r.menu_ratings && r.menu_ratings.length > 0}
								<ul class="flex flex-wrap gap-2">
									{#each r.menu_ratings as m (m.menu_id)}
										<li class="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-xs font-bold tabular-nums">
											{m.name}
											<Star class="size-3 fill-accent text-accent" aria-hidden="true" />
											{m.rating}
										</li>
									{/each}
								</ul>
							{/if}

							{#if r.reply && replyingId !== r.id}
								<p class="rounded-lg bg-accent-soft px-3 py-2 text-sm">
									<span class="font-bold text-accent">Balasan: </span>
									{r.reply}
								</p>
							{/if}

							{#if replyingId === r.id}
								<div class="flex flex-col gap-2">
									<label for="reply-{r.id}" class="sr-only">
										Balasan untuk {r.customer_name}
									</label>
									<textarea
										id="reply-{r.id}"
										rows="2"
										maxlength="240"
										bind:value={replyText}
										placeholder="Tulis balasan singkat"
										class="w-full rounded-md border-2 border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
									></textarea>
									<div class="flex justify-end gap-2">
										<button
											type="button"
											onclick={() => (replyingId = null)}
											class={rowBtnCls}
										>
											Batal
										</button>
										<button
											type="button"
											disabled={busyId === r.id}
											onclick={() =>
												patchReview(
													r,
													{ reply: replyText.trim() || '' },
													'Balasan disimpan.',
													'reply'
												)}
											class="inline-flex h-11 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-50"
										>
											{#if busyAction === `${r.id}:reply`}
												<Loader2 class="size-4 animate-spin" aria-hidden="true" />
											{/if}
											Simpan Balasan
										</button>
									</div>
								</div>
							{/if}

							<div class="flex flex-wrap items-center gap-2 pt-1">
								{#if r.status !== 'published'}
									<button
										type="button"
										disabled={busyId === r.id}
										onclick={() =>
											patchReview(
												r,
												{ status: 'published' },
												'Testimoni ditayangkan di halaman pelanggan.',
												'publish'
											)}
										class="inline-flex h-11 items-center gap-2 rounded-md bg-done px-3 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
									>
										{#if busyAction === `${r.id}:publish`}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{:else}
											<CheckCircle2 class="size-4" aria-hidden="true" />
										{/if}
										Tayangkan
									</button>
								{/if}
								{#if r.status !== 'hidden'}
									<button
										type="button"
										disabled={busyId === r.id}
										onclick={() =>
											patchReview(
												r,
												{ status: 'hidden', featured: false },
												'Testimoni disembunyikan.',
												'hide'
											)}
										class={rowBtnCls}
									>
										{#if busyAction === `${r.id}:hide`}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{:else}
											<EyeOff class="size-4" aria-hidden="true" />
										{/if}
										Sembunyikan
									</button>
								{/if}
								{#if r.status === 'published'}
									<button
										type="button"
										disabled={busyId === r.id}
										aria-pressed={Boolean(r.featured)}
										onclick={() =>
											patchReview(
												r,
												{ featured: !r.featured },
												r.featured
													? 'Sorotan dilepas.'
													: 'Testimoni disorot di halaman pelanggan.',
												'feature'
											)}
										class="{rowBtnCls} {r.featured ? 'border-primary/50 text-primary' : ''}"
									>
										{#if busyAction === `${r.id}:feature`}
											<Loader2 class="size-4 animate-spin" aria-hidden="true" />
										{:else}
											<Pin class="size-4" aria-hidden="true" />
										{/if}
										{r.featured ? 'Lepas Sorotan' : 'Sorot'}
									</button>
								{/if}
								{#if replyingId !== r.id}
									<button
										type="button"
										onclick={() => {
											replyingId = r.id;
											replyText = r.reply ?? '';
										}}
										class={rowBtnCls}
									>
										<MessageSquare class="size-4" aria-hidden="true" />
										{r.reply ? 'Ubah Balasan' : 'Balas'}
									</button>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</main>
