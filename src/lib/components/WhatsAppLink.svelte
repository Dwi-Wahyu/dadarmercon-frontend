<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MessageCircle } from 'lucide-svelte';

	let {
		href,
		class: className = '',
		children
	}: {
		href: string;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<a
	{href}
	target="_blank"
	rel="noopener noreferrer"
	class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-done px-5 font-display text-lg font-semibold text-white transition-colors duration-150 hover:bg-[#166534] {className}"
>
	<MessageCircle class="size-5" aria-hidden="true" />
	{@render children()}
	<span class="sr-only"> (membuka WhatsApp di tab baru)</span>
</a>
