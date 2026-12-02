<script lang="ts">
	let {
		variant = 'card',
		count = 3
	}: {
		variant?:
			| 'card'
			| 'menu'
			| 'menu-list'
			| 'detail'
			| 'table'
			| 'kpi'
			| 'dashboard'
			| 'pos'
			| 'orders'
			| 'products'
			| 'transactions'
			| 'settings';
		count?: number;
	} = $props();
</script>

{#if variant === 'menu-list'}
	<div class="grid gap-3">
		{#each Array(count) as _}
			<div class="flex gap-3 rounded-2xl bg-card p-2 shadow-[0_2px_0_0_var(--color-border)]">
				<div class="size-28 shrink-0 animate-pulse rounded-lg bg-muted/70"></div>
				<div class="flex flex-1 flex-col gap-2 py-1">
					<div class="h-5 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-3.5 w-16 animate-pulse rounded-md bg-muted/70"></div>
					<div class="mt-auto flex items-center justify-between">
						<div class="h-5 w-20 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-10 w-24 animate-pulse rounded-xl bg-muted/70"></div>
					</div>
				</div>
			</div>
		{/each}
	</div>
{:else if variant === 'menu'}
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
{:else if variant === 'dashboard'}
	<div role="status" aria-busy="true" class="contents">
		<span class="sr-only">Memuat…</span>
		<div class="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
			{#each [0, 1, 2, 3] as _}
				<div class="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
					<div class="h-4 w-28 animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-8 w-36 animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-3 w-24 animate-pulse rounded-md bg-muted/70"></div>
				</div>
			{/each}
		</div>
		<div class="grid grid-cols-1 gap-3 @2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] @3xl:gap-4">
			<div class="rounded-lg border border-border bg-card p-4">
				<div class="h-5 w-48 animate-pulse rounded-md bg-muted/70"></div>
				<div class="mt-6 flex h-60 items-end gap-3">
					{#each [40, 65, 95, 55, 80, 45, 70] as h}
						<div class="flex h-full flex-1 items-end">
							<div class="w-full animate-pulse rounded-t-md bg-muted/70" style="height: {h}%"></div>
						</div>
					{/each}
				</div>
			</div>
			<div class="rounded-lg border border-border bg-card">
				<div class="border-b border-border p-4">
					<div class="h-5 w-40 animate-pulse rounded-md bg-muted/70"></div>
				</div>
				<div class="divide-y divide-border">
					{#each [0, 1, 2, 3, 4] as _}
						<div class="flex items-center gap-3 p-4">
							<div class="size-11 shrink-0 animate-pulse rounded-md bg-muted/70"></div>
							<div class="flex flex-1 flex-col gap-2">
								<div class="h-4 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
								<div class="h-3 w-1/2 animate-pulse rounded-md bg-muted/70"></div>
							</div>
							<div class="h-4 w-16 animate-pulse rounded-md bg-muted/70"></div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
{:else if variant === 'orders'}
	<div role="status" aria-busy="true" class="contents">
		<span class="sr-only">Memuat…</span>
		<div class="mt-3 grid min-h-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
			{#each Array(6) as _}
				<div class="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
					<div class="flex items-center justify-between">
						<div class="h-7 w-32 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-10 w-20 animate-pulse rounded-md bg-muted/70"></div>
					</div>
					<div class="h-4 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
					<div class="flex gap-2">
						<div class="h-8 w-24 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-8 w-28 animate-pulse rounded-md bg-muted/70"></div>
					</div>
					<div class="h-4 w-full animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-4 w-2/3 animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-12 w-full animate-pulse rounded-md bg-muted/70"></div>
				</div>
			{/each}
		</div>
	</div>
{:else if variant === 'products'}
	<div role="status" aria-busy="true" class="contents">
		<span class="sr-only">Memuat…</span>
		<div class="hidden gap-3 md:grid md:grid-cols-3">
			{#each Array(6) as _}
				<div class="overflow-hidden rounded-lg border border-border bg-card">
					<div class="aspect-[4/3] w-full animate-pulse bg-muted/70"></div>
					<div class="flex flex-col gap-2 p-3">
						<div class="h-4 w-4/5 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-5 w-24 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-3 w-3/5 animate-pulse rounded-md bg-muted/70"></div>
						<div class="mt-1 flex items-center justify-between border-t border-border pt-3">
							<div class="h-6 w-24 animate-pulse rounded-md bg-muted/70"></div>
							<div class="h-10 w-20 animate-pulse rounded-md bg-muted/70"></div>
						</div>
					</div>
				</div>
			{/each}
		</div>
		<div class="divide-y divide-border rounded-lg border border-border bg-card md:hidden">
			{#each Array(5) as _}
				<div class="flex items-center gap-3 p-3">
					<div class="size-16 shrink-0 animate-pulse rounded-md bg-muted/70"></div>
					<div class="flex flex-1 flex-col gap-2">
						<div class="h-4 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-4 w-20 animate-pulse rounded-md bg-muted/70"></div>
					</div>
					<div class="h-8 w-14 animate-pulse rounded-full bg-muted/70"></div>
				</div>
			{/each}
		</div>
	</div>
{:else if variant === 'transactions'}
	<div role="status" aria-busy="true" class="contents">
		<span class="sr-only">Memuat…</span>
		<div class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
			{#each [0, 1, 2, 3] as _}
				<div class="flex flex-col gap-2 bg-card px-4 py-3">
					<div class="h-3 w-16 animate-pulse rounded-md bg-muted/70"></div>
					<div class="h-6 w-24 animate-pulse rounded-md bg-muted/70"></div>
				</div>
			{/each}
		</div>
		<div class="hidden rounded-lg border border-border bg-card md:block">
			<div class="flex items-center justify-between border-b border-border px-4 py-3">
				<div class="h-9 w-32 animate-pulse rounded-md bg-muted/70"></div>
				<div class="h-4 w-36 animate-pulse rounded-md bg-muted/70"></div>
			</div>
			<div class="divide-y divide-border">
				{#each Array(7) as _}
					<div class="flex items-center gap-4 px-4 py-4">
						<div class="h-8 w-28 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-4 w-24 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-4 flex-1 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-5 w-20 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-6 w-20 animate-pulse rounded-md bg-muted/70"></div>
					</div>
				{/each}
			</div>
		</div>
		<div class="rounded-lg border border-border bg-card md:hidden">
			<div class="flex items-center justify-between border-b border-border px-4 py-3">
				<div class="h-9 w-28 animate-pulse rounded-md bg-muted/70"></div>
				<div class="h-4 w-28 animate-pulse rounded-md bg-muted/70"></div>
			</div>
			<div class="divide-y divide-border">
				{#each Array(5) as _}
					<div class="flex flex-col gap-2 px-4 py-3">
						<div class="flex items-center justify-between">
							<div class="h-6 w-40 animate-pulse rounded-md bg-muted/70"></div>
							<div class="h-5 w-16 animate-pulse rounded-md bg-muted/70"></div>
						</div>
						<div class="h-3 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-5 w-24 animate-pulse rounded-md bg-muted/70"></div>
					</div>
				{/each}
			</div>
		</div>
	</div>
{:else if variant === 'settings'}
	<div role="status" aria-busy="true" class="contents">
		<span class="sr-only">Memuat…</span>
		<div class="flex flex-col gap-3 md:gap-4">
			<div class="flex items-center justify-between gap-4 rounded-lg border border-border bg-card p-4">
				<div class="flex items-center gap-3">
					<div class="size-3 animate-pulse rounded-full bg-muted/70"></div>
					<div class="flex flex-col gap-2">
						<div class="h-5 w-44 animate-pulse rounded-md bg-muted/70"></div>
						<div class="h-4 w-64 max-w-full animate-pulse rounded-md bg-muted/70"></div>
					</div>
				</div>
				<div class="h-8 w-14 animate-pulse rounded-full bg-muted/70"></div>
			</div>
			<div class="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
				{#each [0, 1, 2, 3] as _}
					<div class="flex flex-col bg-card">
						<div class="border-b border-border px-4 py-3">
							<div class="h-5 w-40 animate-pulse rounded-md bg-muted/70"></div>
						</div>
						<div class="flex flex-1 flex-col gap-3 p-4">
							<div class="h-11 w-full animate-pulse rounded-md bg-muted/70"></div>
							<div class="h-11 w-full animate-pulse rounded-md bg-muted/70"></div>
							<div class="h-11 w-3/4 animate-pulse rounded-md bg-muted/70"></div>
						</div>
						<div class="flex justify-end border-t border-border px-4 py-3">
							<div class="h-9 w-28 animate-pulse rounded-md bg-muted/70"></div>
						</div>
					</div>
				{/each}
			</div>
		</div>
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
