<script lang="ts">
	import { onMount } from 'svelte';
	import { BadgeCheck, EyeOff, Smartphone, Trash2 } from 'lucide-svelte';
	import Logo from './Logo.svelte';

	const SEEN_KEY = 'dm:first-visit-notice';

	const TIPS = [
		{
			Icon: Smartphone,
			title: 'Pakai browser & HP yang sama',
			desc: 'Keranjang dan riwayat pesananmu tersimpan di sini.'
		},
		{
			Icon: EyeOff,
			title: 'Jangan pakai mode samaran',
			desc: 'Datamu ikut hilang begitu tab samaran ditutup.'
		},
		{
			Icon: Trash2,
			title: 'Jangan hapus data browser',
			desc: 'Membersihkan cache bisa menghapus riwayat pesanan.'
		}
	] as const;

	let open = $state(false);

	onMount(() => {
		try {
			open = localStorage.getItem(SEEN_KEY) !== '1';
		} catch {
			open = true;
		}
	});

	function close() {
		try {
			localStorage.setItem(SEEN_KEY, '1');
		} catch {
			/* penyimpanan tidak tersedia */
		}
		open = false;
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (open && e.key === 'Escape') close();
	}}
/>

{#if open}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/35 p-4 backdrop-blur-[2px]"
		role="presentation"
		onclick={close}
	>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="first-visit-title"
			tabindex="-1"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
			class="max-h-[90dvh] w-full max-w-sm animate-[sheet-up_220ms_ease-out] overflow-y-auto rounded-2xl border border-border bg-card shadow-xl"
		>
			<div
				class="relative grid h-40 place-items-center overflow-hidden bg-foreground"
				aria-hidden="true"
			>
				<span class="absolute -top-10 -left-8 size-32 rounded-full bg-[#fbbf24]/15"></span>
				<span class="absolute -right-10 -bottom-12 size-40 rounded-full bg-primary/40"></span>
				<div class="relative w-52 -rotate-3 rounded-xl bg-card p-2.5 shadow-lg">
					<div class="flex items-center gap-1.5">
						<span class="size-2 rounded-full bg-primary/70"></span>
						<span class="size-2 rounded-full bg-[#fbbf24]"></span>
						<span class="size-2 rounded-full bg-done"></span>
						<span class="ml-1.5 h-4 flex-1 rounded-full bg-muted"></span>
					</div>
					<div class="mt-2.5 flex items-center gap-3 rounded-lg bg-background p-2.5">
						<span class="shrink-0">
							<Logo compact />
						</span>
						<div class="min-w-0 flex-1 space-y-1.5">
							<span class="block h-2 w-4/5 rounded-full bg-foreground/20"></span>
							<span class="block h-2 w-3/5 rounded-full bg-foreground/10"></span>
						</div>
					</div>
				</div>
				<span
					class="absolute top-7 right-12 grid size-10 rotate-6 place-items-center rounded-full bg-done text-white shadow-lg ring-4 ring-foreground"
				>
					<BadgeCheck class="size-6" strokeWidth={2.5} />
				</span>
			</div>

			<div class="p-5">
				<p class="text-xs font-extrabold tracking-wide text-primary uppercase">
					Info singkat
				</p>
				<h2 id="first-visit-title" class="mt-1 text-2xl leading-tight font-bold text-balance">
					Biar pesananmu nggak hilang
				</h2>
				<p class="mt-1.5 text-sm text-muted-foreground">
					Dadar Mercon menyimpan datamu langsung di browser, tanpa perlu akun. Supaya aman, ingat
					3 hal ini:
				</p>

				<ul class="mt-4 space-y-2.5">
					{#each TIPS as { Icon, title, desc }, i (title)}
						<li class="flex items-center gap-3 rounded-xl border border-border bg-background p-3">
							<span
								class="relative grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
							>
								<Icon class="size-5" aria-hidden="true" />
								<span
									class="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full bg-foreground font-display text-[11px] font-bold text-white"
								>
									{i + 1}
								</span>
							</span>
							<span class="min-w-0">
								<span class="block font-display text-base leading-snug font-semibold">
									{title}
								</span>
								<span class="block text-sm leading-snug text-muted-foreground">{desc}</span>
							</span>
						</li>
					{/each}
				</ul>

				<p class="mt-3 text-xs text-muted-foreground">
					Ganti browser? Pesananmu tetap bisa dilacak lewat kode order di halaman Riwayat.
				</p>

				<button
					type="button"
					onclick={close}
					class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary shadow-sm transition-all duration-150 hover:bg-primary-strong active:scale-[0.98]"
				>
					Siap, Aku Mengerti
				</button>
			</div>
		</div>
	</div>
{/if}
