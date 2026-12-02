<script module lang="ts">
	export type SelectOption<V extends string = string> = {
		value: V;
		label: string;
		sublabel?: string;
	};
</script>

<script lang="ts" generics="T extends string = string">
	import type { Snippet } from 'svelte';
	import { Check, ChevronDown } from 'lucide-svelte';

	let {
		id,
		value = $bindable(),
		options,
		onchange,
		placeholder = 'Pilih opsi',
		ariaLabel,
		leadingIcon,
		class: className = ''
	}: {
		id?: string;
		value: T;
		options: SelectOption<T>[];
		onchange?: (next: T) => void;
		placeholder?: string;
		ariaLabel?: string;
		leadingIcon?: Snippet;
		class?: string;
	} = $props();

	const autoId = Math.random().toString(36).slice(2, 8);
	const triggerId = $derived(id ?? `select-${autoId}`);
	const listboxId = $derived(`${triggerId}-listbox`);

	let open = $state(false);
	let focusIdx = $state(-1);
	let containerEl: HTMLDivElement | undefined = $state();
	let triggerEl: HTMLButtonElement | undefined = $state();

	const selectedIdx = $derived(options.findIndex((o) => o.value === value));
	const selectedOption = $derived(selectedIdx >= 0 ? options[selectedIdx] : undefined);

	$effect(() => {
		if (!open) return;
		const onPointerDown = (e: MouseEvent | TouchEvent) => {
			if (containerEl && !containerEl.contains(e.target as Node)) {
				open = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				open = false;
				triggerEl?.focus();
			}
		};
		document.addEventListener('mousedown', onPointerDown);
		document.addEventListener('touchstart', onPointerDown);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onPointerDown);
			document.removeEventListener('touchstart', onPointerDown);
			document.removeEventListener('keydown', onKey);
		};
	});

	$effect(() => {
		if (open && focusIdx >= 0 && containerEl) {
			const items = containerEl.querySelectorAll<HTMLButtonElement>('[role="option"]');
			items[focusIdx]?.focus();
		}
	});

	function handleTriggerKeyDown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			open = true;
			focusIdx = selectedIdx >= 0 ? selectedIdx : 0;
		}
	}

	function handleOptionKeyDown(e: KeyboardEvent, idx: number) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			const next = (idx + 1) % options.length;
			focusIdx = next;
			containerEl?.querySelectorAll<HTMLButtonElement>('[role="option"]')[next]?.focus();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			const prev = (idx - 1 + options.length) % options.length;
			focusIdx = prev;
			containerEl?.querySelectorAll<HTMLButtonElement>('[role="option"]')[prev]?.focus();
		} else if (e.key === 'Tab') {
			open = false;
		}
	}
</script>

<div bind:this={containerEl} class="relative {className}">
	<button
		bind:this={triggerEl}
		id={triggerId}
		type="button"
		aria-label={ariaLabel}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={open ? listboxId : undefined}
		onclick={() => {
			const nextOpen = !open;
			open = nextOpen;
			if (nextOpen) focusIdx = selectedIdx >= 0 ? selectedIdx : 0;
		}}
		onkeydown={handleTriggerKeyDown}
		class="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border-2 bg-card px-4 text-left text-base font-semibold text-foreground transition-colors duration-150 {open
			? 'border-primary'
			: 'border-border hover:border-primary/45'}"
	>
		<span class="flex min-w-0 items-center gap-2">
			{#if leadingIcon}
				<span class="shrink-0 text-muted-foreground">{@render leadingIcon()}</span>
			{/if}
			<span class="truncate {selectedOption ? 'text-foreground' : 'text-muted-foreground'}">
				{selectedOption ? selectedOption.label : placeholder}
			</span>
		</span>
		<ChevronDown
			class="size-4 shrink-0 text-muted-foreground transition-transform duration-150 {open
				? 'rotate-180 text-primary'
				: ''}"
			aria-hidden="true"
		/>
	</button>

	{#if open}
		<ul
			id={listboxId}
			role="listbox"
			aria-labelledby={triggerId}
			class="absolute right-0 left-0 z-50 mt-2 max-h-64 min-w-full overflow-y-auto rounded-2xl border-2 border-border bg-card p-2 shadow-[0_6px_0_0_var(--color-border)]"
		>
			{#each options as opt, idx (opt.value)}
				{@const isSelected = opt.value === value}
				<li role="presentation">
					<button
						type="button"
						role="option"
						aria-selected={isSelected}
						onkeydown={(e) => handleOptionKeyDown(e, idx)}
						onclick={() => {
							value = opt.value;
							onchange?.(opt.value);
							open = false;
							triggerEl?.focus();
						}}
						class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors sm:text-base {isSelected
							? 'bg-primary/10 font-bold text-primary'
							: 'font-semibold text-foreground hover:bg-background'}"
					>
						<span class="min-w-0 flex-1">
							<span class="block truncate">{opt.label}</span>
							{#if opt.sublabel}
								<span class="block truncate text-xs font-medium text-muted-foreground">
									{opt.sublabel}
								</span>
							{/if}
						</span>
						{#if isSelected}
							<Check class="size-4 shrink-0 text-primary" strokeWidth={3} aria-hidden="true" />
						{/if}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
