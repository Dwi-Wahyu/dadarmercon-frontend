<script lang="ts">
	import { Check, ChefHat, Clock3, XCircle } from 'lucide-svelte';
	import type { OrderStatus } from '$lib/types';

	let { status, doneHint = '' }: { status: OrderStatus; doneHint?: string } = $props();

	const ORDER: OrderStatus[] = ['waiting', 'cooking', 'done'];
	const LABELS = {
		waiting: {
			label: 'Tunggu Konfirmasi',
			desc: 'Pesanan masuk, kasir sedang memverifikasi pembayaran.',
			dot: 'bg-waiting'
		},
		cooking: {
			label: 'Sedang Dikerjakan',
			desc: 'Pembayaran terkonfirmasi, pesanan sedang dimasak di dapur.',
			dot: 'bg-cooking'
		},
		done: {
			label: 'Selesai',
			desc: 'Pesanan sudah matang dan siap.',
			dot: 'bg-done'
		}
	};

	let currentIdx = $derived(ORDER.indexOf(status));
</script>

{#if status === 'cancelled'}
	<div class="flex items-start gap-4">
		<span class="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary-strong">
			<XCircle class="size-6" strokeWidth={2.5} />
		</span>
		<div class="pt-0.5">
			<p class="font-display text-lg font-semibold text-primary-strong">Dibatalkan</p>
			<p class="text-sm text-muted-foreground">
				Pesanan ini telah dibatalkan oleh kasir. Hubungi kasir melalui tombol WhatsApp jika butuh bantuan.
			</p>
		</div>
	</div>
{:else}
	<ol class="relative flex flex-col gap-0">
		{#each ORDER as key, i}
			{@const s = LABELS[key as 'waiting' | 'cooking' | 'done']}
			{@const state = i < currentIdx ? 'past' : i === currentIdx ? 'current' : 'future'}
			<li
				class="relative flex gap-4 pb-6 last:pb-0"
				aria-current={state === 'current' ? 'step' : undefined}
			>
				{#if i < ORDER.length - 1}
					<span
						class="absolute top-12 left-[23px] h-[calc(100%-3rem)] w-0.5 rounded {i < currentIdx
							? 'bg-done'
							: 'bg-border'}"
						aria-hidden="true"
					></span>
				{/if}
				<span
					class="relative grid size-12 shrink-0 place-items-center rounded-2xl transition-colors duration-300 {state ===
					'past'
						? 'bg-done text-white'
						: state === 'current'
							? `${s.dot} text-white shadow-lg`
							: 'border-2 border-dashed border-border bg-card text-muted-foreground'}"
				>
					{#if state === 'current' && key !== 'done'}
						<span class="absolute inset-0 animate-ping rounded-2xl opacity-30 {s.dot}" aria-hidden="true"></span>
					{/if}
					{#if state === 'past'}
						<Check class="relative size-5" strokeWidth={2.5} />
					{:else if key === 'waiting'}
						<Clock3 class="relative size-5" strokeWidth={2.5} />
					{:else if key === 'cooking'}
						<ChefHat class="relative size-5" strokeWidth={2.5} />
					{:else}
						<Check class="relative size-5" strokeWidth={2.5} />
					{/if}
				</span>
				<div class="pt-1">
					<p
						class="font-display text-lg font-semibold {state === 'future'
							? 'text-muted-foreground'
							: ''}"
					>
						{s.label}
					</p>
					<p class="text-sm text-muted-foreground">
						{key === 'done' ? `${s.desc} ${doneHint}` : s.desc}
					</p>
				</div>
			</li>
		{/each}
	</ol>
{/if}
