<script lang="ts">
	import { ChevronLeft, ChevronRight } from 'lucide-svelte';

	interface Props {
		from?: string;
		to?: string;
		maxDate?: string;
		onchange?: (range: { from: string; to: string }) => void;
	}

	let { from = $bindable(''), to = $bindable(''), maxDate = '', onchange }: Props = $props();

	const MONTHS_ID = [
		'Januari',
		'Februari',
		'Maret',
		'April',
		'Mei',
		'Juni',
		'Juli',
		'Agustus',
		'September',
		'Oktober',
		'November',
		'Desember'
	];
	const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

	function formatIso(year: number, month: number, day: number): string {
		const mm = String(month + 1).padStart(2, '0');
		const dd = String(day).padStart(2, '0');
		return `${year}-${mm}-${dd}`;
	}

	function parseIso(value: string): { year: number; month: number; day: number } | null {
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
		if (!match) return null;
		return {
			year: Number(match[1]),
			month: Number(match[2]) - 1,
			day: Number(match[3])
		};
	}

	function formatHuman(value: string): string {
		const parsed = parseIso(value);
		if (!parsed) return '—';
		return `${parsed.day} ${MONTHS_ID[parsed.month]?.slice(0, 3) ?? ''} ${parsed.year}`;
	}

	function getTodayIso(): string {
		const d = new Date();
		return formatIso(d.getFullYear(), d.getMonth(), d.getDate());
	}

	const initialAnchor = parseIso(from) ?? (() => {
		const now = new Date();
		// Show previous month on the left and current month on the right when space allows
		const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
		return { year: prev.getFullYear(), month: prev.getMonth(), day: 1 };
	})();

	let viewYear = $state(initialAnchor.year);
	let viewMonth = $state(initialAnchor.month);
	let hoverIso = $state('');

	const todayIso = getTodayIso();

	interface CalendarCell {
		iso: string;
		day: number;
		inCurrentMonth: boolean;
		disabled: boolean;
	}

	function buildMonthGrid(year: number, month: number): CalendarCell[] {
		const firstDay = new Date(year, month, 1);
		// Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
		const startOffset = (firstDay.getDay() + 6) % 7;
		const daysInMonth = new Date(year, month + 1, 0).getDate();
		const cells: CalendarCell[] = [];

		// Leading days from previous month
		const prevMonthLastDay = new Date(year, month, 0).getDate();
		for (let i = startOffset - 1; i >= 0; i--) {
			const day = prevMonthLastDay - i;
			const d = new Date(year, month - 1, day);
			const iso = formatIso(d.getFullYear(), d.getMonth(), d.getDate());
			cells.push({
				iso,
				day,
				inCurrentMonth: false,
				disabled: Boolean(maxDate && iso > maxDate)
			});
		}

		// Current month days
		for (let day = 1; day <= daysInMonth; day++) {
			const iso = formatIso(year, month, day);
			cells.push({
				iso,
				day,
				inCurrentMonth: true,
				disabled: Boolean(maxDate && iso > maxDate)
			});
		}

		// Trailing days to keep consistent 6-row (42-cell) shadcn calendar height
		let trailingDay = 1;
		while (cells.length < 42) {
			const d = new Date(year, month + 1, trailingDay++);
			const iso = formatIso(d.getFullYear(), d.getMonth(), d.getDate());
			cells.push({
				iso,
				day: d.getDate(),
				inCurrentMonth: false,
				disabled: Boolean(maxDate && iso > maxDate)
			});
		}

		return cells;
	}

	const secondMonth = $derived.by(() => {
		const d = new Date(viewYear, viewMonth + 1, 1);
		return { year: d.getFullYear(), month: d.getMonth() };
	});

	const leftCells = $derived(buildMonthGrid(viewYear, viewMonth));
	const rightCells = $derived(buildMonthGrid(secondMonth.year, secondMonth.month));

	const previewBounds = $derived.by(() => {
		if (!from) return { start: '', end: '' };
		if (to) {
			return from <= to ? { start: from, end: to } : { start: to, end: from };
		}
		if (hoverIso) {
			return from <= hoverIso ? { start: from, end: hoverIso } : { start: hoverIso, end: from };
		}
		return { start: from, end: from };
	});

	function prevMonth() {
		const d = new Date(viewYear, viewMonth - 1, 1);
		viewYear = d.getFullYear();
		viewMonth = d.getMonth();
	}

	function nextMonth() {
		const d = new Date(viewYear, viewMonth + 1, 1);
		viewYear = d.getFullYear();
		viewMonth = d.getMonth();
	}

	function handleDayClick(cell: CalendarCell) {
		if (cell.disabled || !cell.inCurrentMonth) return;

		if (!from || (from && to)) {
			from = cell.iso;
			to = '';
			hoverIso = '';
			onchange?.({ from, to });
			return;
		}

		if (cell.iso < from) {
			to = from;
			from = cell.iso;
		} else {
			to = cell.iso;
		}
		hoverIso = '';
		onchange?.({ from, to });
	}

	function clearSelection() {
		from = '';
		to = '';
		hoverIso = '';
		onchange?.({ from: '', to: '' });
	}
</script>

<div class="w-full rounded-lg border border-border bg-card p-3 shadow-sm select-none">
	<!-- Calendar header navigation -->
	<div class="mb-2 flex items-center justify-between gap-2">
		<button
			type="button"
			onclick={prevMonth}
			class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted"
			aria-label="Bulan sebelumnya"
		>
			<ChevronLeft class="h-4 w-4" />
		</button>
		<div class="flex flex-1 items-center justify-around text-xs font-semibold text-foreground">
			<span>{MONTHS_ID[viewMonth]} {viewYear}</span>
			<span class="hidden sm:inline">{MONTHS_ID[secondMonth.month]} {secondMonth.year}</span>
		</div>
		<button
			type="button"
			onclick={nextMonth}
			class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted"
			aria-label="Bulan berikutnya"
		>
			<ChevronRight class="h-4 w-4" />
		</button>
	</div>

	<!-- Two-month shadcn-style calendar grid -->
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
		{#each [
			{ cells: leftCells, key: 'left', mobileHidden: false },
			{ cells: rightCells, key: 'right', mobileHidden: true }
		] as panel (panel.key)}
			<div class={panel.mobileHidden ? 'hidden sm:block' : ''}>
				<div class="mb-1 grid grid-cols-7 text-center">
					{#each WEEKDAYS_ID as wd}
						<span class="py-1 text-[11px] font-medium text-muted-foreground">{wd}</span>
					{/each}
				</div>
				<div
					role="grid"
					tabindex="-1"
					class="grid grid-cols-7 gap-y-0.5"
					onmouseleave={() => {
						hoverIso = '';
					}}
				>
					{#each panel.cells as cell (cell.iso)}
						{@const isStart = Boolean(cell.inCurrentMonth && previewBounds.start && cell.iso === previewBounds.start)}
						{@const isEnd = Boolean(cell.inCurrentMonth && previewBounds.end && cell.iso === previewBounds.end)}
						{@const isInRange = Boolean(
							cell.inCurrentMonth &&
							previewBounds.start &&
							previewBounds.end &&
							cell.iso > previewBounds.start &&
							cell.iso < previewBounds.end
						)}
						{@const isToday = cell.inCurrentMonth && cell.iso === todayIso}
						<div
							class="relative flex h-8 items-center justify-center {isInRange
								? 'bg-primary/10'
								: isStart && previewBounds.end && previewBounds.start !== previewBounds.end
									? 'rounded-l-md bg-primary/10'
									: isEnd && previewBounds.start && previewBounds.start !== previewBounds.end
										? 'rounded-r-md bg-primary/10'
										: ''}"
						>
							<button
								type="button"
								disabled={cell.disabled || !cell.inCurrentMonth}
								onclick={() => handleDayClick(cell)}
								onmouseenter={() => {
									if (from && !to && cell.inCurrentMonth && !cell.disabled) {
										hoverIso = cell.iso;
									}
								}}
								aria-label={cell.iso}
								aria-pressed={isStart || isEnd}
								class="flex h-8 w-8 items-center justify-center rounded-md text-xs tabular-nums transition-colors
									{!cell.inCurrentMonth
										? 'pointer-events-none text-muted-foreground/30 opacity-40'
										: cell.disabled
											? 'cursor-not-allowed text-muted-foreground/40'
											: isStart || isEnd
												? 'bg-primary font-semibold text-primary-foreground shadow-xs hover:bg-primary/90'
												: isInRange
													? 'rounded-none font-medium text-foreground hover:bg-primary/20'
													: isToday
														? 'bg-muted font-semibold text-foreground ring-1 ring-primary/40 hover:bg-muted/80'
														: 'text-foreground hover:bg-muted'}"
							>
								{cell.day}
							</button>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>

	<!-- Selection readout footer -->
	<div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
		<div class="text-muted-foreground">
			{#if from && to}
				<span>Rentang: <strong class="font-semibold text-foreground">{formatHuman(from)} – {formatHuman(to)}</strong></span>
			{:else if from}
				<span>Mulai: <strong class="font-semibold text-foreground">{formatHuman(from)}</strong> — klik tanggal akhir</span>
			{:else}
				<span>Klik tanggal awal &amp; tanggal akhir</span>
			{/if}
		</div>
		{#if from || to}
			<button
				type="button"
				onclick={clearSelection}
				class="text-xs font-medium text-primary hover:underline"
			>
				Reset tanggal
			</button>
		{/if}
	</div>
</div>
