<script lang="ts">
	import { Minus, Plus } from 'lucide-svelte';

	let {
		qty,
		name,
		size = 'md',
		disablePlus = false,
		onChange
	}: {
		qty: number;
		name: string;
		size?: 'md' | 'sm';
		disablePlus?: boolean;
		onChange: (nextQty: number) => void;
	} = $props();

	let box = $derived(size === 'md' ? 'size-11' : 'size-10');
</script>

{#if qty === 0}
	<button
		type="button"
		disabled={disablePlus}
		onclick={() => onChange(1)}
		class="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-4 font-display font-semibold text-on-primary transition-colors duration-150 hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
		aria-label={`Tambah ${name}`}
	>
		<Plus class="size-4" strokeWidth={3} />
		Tambah
	</button>
{:else}
	<div
		class="inline-flex items-center rounded-xl bg-primary/10 p-0.5"
		role="group"
		aria-label={`Jumlah ${name}`}
	>
		<button
			type="button"
			onclick={() => onChange(qty - 1)}
			class="{box} grid place-items-center rounded-[10px] bg-card text-primary shadow-sm transition-colors duration-150 hover:bg-background"
			aria-label={`Kurangi ${name}`}
		>
			<Minus class="size-4" strokeWidth={3} />
		</button>
		<span class="min-w-9 text-center font-display text-lg font-semibold tabular-nums" aria-live="polite">
			{qty}
		</span>
		<button
			type="button"
			disabled={disablePlus}
			onclick={() => onChange(qty + 1)}
			class="{box} grid place-items-center rounded-[10px] bg-primary text-on-primary transition-colors duration-150 hover:bg-primary-strong disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
			aria-label={`Tambah ${name}`}
		>
			<Plus class="size-4" strokeWidth={3} />
		</button>
	</div>
{/if}
