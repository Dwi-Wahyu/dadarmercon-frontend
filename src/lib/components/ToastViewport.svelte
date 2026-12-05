<script lang="ts">
	import { onDestroy } from 'svelte';
	import { AlertCircle, AlertTriangle, Check, Info, X } from 'lucide-svelte';
	import { toast, type ToastItem, type ToastTone } from '$lib/toast.svelte';

	const TONE_MAP: Record<ToastTone, { badge: string; Icon: typeof Info }> = {
		success: { badge: 'bg-emerald-50 text-emerald-700', Icon: Check },
		error: { badge: 'bg-rose-50 text-rose-700', Icon: AlertCircle },
		warning: { badge: 'bg-amber-50 text-amber-700', Icon: AlertTriangle },
		info: { badge: 'bg-muted text-foreground', Icon: Info }
	};

	const timers = new Map<number, { timerId?: number; remaining: number; startedAt: number }>();

	function startTimer(item: ToastItem) {
		const existing = timers.get(item.id);
		const remaining = existing ? existing.remaining : (item.duration ?? 3500);
		const startedAt = Date.now();
		const timerId = window.setTimeout(() => {
			timers.delete(item.id);
			toast.dismiss(item.id);
		}, remaining);
		timers.set(item.id, { timerId, remaining, startedAt });
	}

	function pauseTimer(id: number) {
		const entry = timers.get(id);
		if (!entry || entry.timerId === undefined) return;
		window.clearTimeout(entry.timerId);
		entry.timerId = undefined;
		entry.remaining = Math.max(800, entry.remaining - (Date.now() - entry.startedAt));
	}

	function resumeTimer(item: ToastItem) {
		const entry = timers.get(item.id);
		if (entry && entry.timerId === undefined) {
			startTimer(item);
		}
	}

	function initToast(node: HTMLElement, item: ToastItem) {
		startTimer(item);
		return {
			destroy() {
				const entry = timers.get(item.id);
				if (entry?.timerId !== undefined) window.clearTimeout(entry.timerId);
				timers.delete(item.id);
			}
		};
	}

	onDestroy(() => {
		for (const entry of timers.values()) {
			if (entry.timerId !== undefined) window.clearTimeout(entry.timerId);
		}
		timers.clear();
	});
</script>

<div
	role="region"
	aria-label="Notifikasi"
	class="toast-viewport pointer-events-none fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-[380px] flex-col gap-2 pt-[env(safe-area-inset-top)] sm:inset-x-auto sm:top-4 sm:left-1/2 sm:mx-0 sm:w-[380px] sm:max-w-[calc(100vw-2rem)] sm:-translate-x-1/2 lg:right-5 lg:left-auto lg:translate-x-0"
>
	{#each toast.items as item (item.id)}
		{@const tone = TONE_MAP[item.tone]}
		{@const Icon = tone.Icon}
		<div
			use:initToast={item}
			role={item.tone === 'error' ? 'alert' : 'status'}
			onmouseenter={() => pauseTimer(item.id)}
			onmouseleave={() => resumeTimer(item)}
			ontouchstart={() => pauseTimer(item.id)}
			ontouchend={() => resumeTimer(item)}
			ontouchcancel={() => resumeTimer(item)}
			class="toast-card pointer-events-auto flex animate-[toast-in_180ms_ease-out] items-start gap-3 rounded-xl border border-border bg-card px-3.5 py-3 text-foreground shadow-[0_10px_28px_-8px_rgba(15,23,42,0.14)]"
		>
			<span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg {tone.badge}">
				<Icon class="size-4" strokeWidth={2.5} aria-hidden="true" />
			</span>
			{#if item.onClick}
				<button
					type="button"
					onclick={() => {
						const cb = item.onClick;
						toast.dismiss(item.id);
						cb?.();
					}}
					class="min-w-0 flex-1 rounded-md pt-0.5 text-left transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
				>
					<p class="text-[13.5px] leading-snug font-semibold">{item.title}</p>
					{#if item.description}
						<p class="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
					{/if}
				</button>
			{:else}
				<div class="min-w-0 flex-1 pt-0.5">
					<p class="text-[13.5px] leading-snug font-semibold">{item.title}</p>
					{#if item.description}
						<p class="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
					{/if}
				</div>
			{/if}
			<button
				type="button"
				onclick={() => toast.dismiss(item.id)}
				aria-label="Tutup notifikasi"
				class="-mt-1 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
			>
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
	{/each}
</div>
