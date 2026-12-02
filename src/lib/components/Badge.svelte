<script lang="ts">
	import type { Snippet } from 'svelte';

	export type BadgeTone =
		| 'neutral'
		| 'primary'
		| 'done'
		| 'waiting'
		| 'cooking'
		| 'dark'
		| 'accent';

	let {
		tone = 'neutral',
		size = 'sm',
		pill = true,
		class: className = '',
		children
	}: {
		tone?: BadgeTone;
		size?: 'sm' | 'md';
		pill?: boolean;
		class?: string;
		children: Snippet;
	} = $props();

	const TONE_MAP: Record<BadgeTone, string> = {
		neutral: 'bg-muted text-muted-foreground',
		primary: 'bg-primary/10 text-primary-strong',
		done: 'bg-done-soft text-done',
		waiting: 'bg-waiting-soft text-waiting',
		cooking: 'bg-cooking-soft text-cooking',
		dark: 'bg-foreground text-white',
		accent: 'bg-accent-soft text-accent'
	};

	const SIZE_MAP = {
		sm: 'px-2 py-0.5 text-[11px] font-extrabold',
		md: 'px-2.5 py-1 text-xs font-bold'
	};
</script>

<span
	class="inline-flex shrink-0 items-center justify-center gap-1.5 leading-none whitespace-nowrap {pill
		? 'rounded-full'
		: 'rounded-md'} {TONE_MAP[tone]} {SIZE_MAP[size]} {className}"
>
	{@render children()}
</span>
