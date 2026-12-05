<script lang="ts">
	let {
		always = false,
		breakpoint = 'md',
		overlay = false
	}: {
		always?: boolean;
		breakpoint?: 'sm' | 'md';
		overlay?: boolean;
	} = $props();

	const hideCls = $derived(always ? '' : breakpoint === 'sm' ? 'sm:hidden' : 'md:hidden');
</script>

<div
	data-drawer-handle
	class="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-1.5 select-none active:cursor-grabbing {overlay
		? 'pointer-events-auto absolute inset-x-0 top-0 z-20'
		: ''} {hideCls}"
>
	<span
		class="h-1.5 w-11 rounded-full {overlay ? 'bg-white/80 shadow-sm' : 'bg-border'}"
		aria-hidden="true"
	></span>
</div>
