<script lang="ts">
	let { variant = 'card', count = 3 }: { variant?: 'card' | 'menu' | 'detail' | 'table' | 'kpi'; count?: number } =
		$props();
</script>

{#if variant === 'menu'}
	<div class="grid grid-cols-2 gap-3">
		{#each Array(count) as _}
			<div class="overflow-hidden rounded-2xl bg-card p-2.5 shadow-sm ring-1 ring-border">
				<div class="aspect-[4/3] animate-pulse rounded-xl bg-muted"></div>
				<div class="mt-2.5 h-4 w-3/4 animate-pulse rounded bg-muted"></div>
				<div class="mt-1.5 h-3 w-full animate-pulse rounded bg-muted"></div>
				<div class="mt-3 flex items-center justify-between">
					<div class="h-5 w-16 animate-pulse rounded bg-muted"></div>
					<div class="h-9 w-20 animate-pulse rounded-xl bg-muted"></div>
				</div>
			</div>
		{/each}
	</div>
{:else if variant === 'kpi'}
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
		{#each Array(count) as _}
			<div class="rounded-xl border border-border bg-card p-3.5">
				<div class="h-3 w-20 animate-pulse rounded bg-muted"></div>
				<div class="mt-2 h-7 w-28 animate-pulse rounded bg-muted"></div>
			</div>
		{/each}
	</div>
{:else if variant === 'table'}
	<div class="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
		{#each Array(count) as _}
			<div class="h-12 w-full animate-pulse rounded-lg bg-muted"></div>
		{/each}
	</div>
{:else if variant === 'detail'}
	<div class="flex flex-col gap-4">
		<div class="aspect-[16/10] w-full animate-pulse rounded-2xl bg-muted"></div>
		<div class="h-7 w-2/3 animate-pulse rounded bg-muted"></div>
		<div class="h-4 w-full animate-pulse rounded bg-muted"></div>
		<div class="h-4 w-5/6 animate-pulse rounded bg-muted"></div>
	</div>
{:else}
	<div class="flex flex-col gap-3">
		{#each Array(count) as _}
			<div class="rounded-2xl border border-border bg-card p-4">
				<div class="h-5 w-1/3 animate-pulse rounded bg-muted"></div>
				<div class="mt-2 h-4 w-2/3 animate-pulse rounded bg-muted"></div>
				<div class="mt-3 h-10 w-full animate-pulse rounded-xl bg-muted"></div>
			</div>
		{/each}
	</div>
{/if}
