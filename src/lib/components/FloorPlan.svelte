<script lang="ts">
	import type { FloorPlan, TableSpot } from '$lib/types';

	let {
		floor,
		selected = null,
		highlightedTables = [],
		tableBadges = {},
		onSelect
	}: {
		floor: FloorPlan;
		selected?: number | null;
		highlightedTables?: number[];
		tableBadges?: Record<number, string>;
		onSelect?: (n: number) => void;
	} = $props();

	function handleKey(n: number, e: KeyboardEvent) {
		if ((e.key === 'Enter' || e.key === ' ') && onSelect) {
			e.preventDefault();
			onSelect(n);
		}
	}

	function seatCircles(s: TableSpot): { cx: number; cy: number }[] {
		const horizontal = s.w >= s.h;
		const len = horizontal ? s.w : s.h;
		const n = Math.max(2, Math.round(len / 15));
		const step = len / n;
		const off = (horizontal ? s.h : s.w) / 2 + 4.5;
		const res: { cx: number; cy: number }[] = [];
		for (let i = 0; i < n; i++) {
			const p = -len / 2 + step * (i + 0.5);
			if (horizontal) {
				res.push({ cx: p, cy: -off }, { cx: p, cy: off });
			} else {
				res.push({ cx: -off, cy: p }, { cx: off, cy: p });
			}
		}
		return res;
	}
</script>

<svg
	viewBox={floor.viewBox}
	class="h-full w-full select-none"
	role="group"
	aria-label="Denah {floor.label}"
>
	<!-- Stalls -->
	<g fill="#f6efed" stroke="#d9c9c7" stroke-width="1">
		{#each floor.stalls as [x, y, w, h]}
			<rect {x} {y} width={w} height={h} />
		{/each}
		{#each floor.stallPolys as p}
			<polygon points={p} />
		{/each}
	</g>

	<!-- Landings -->
	<g fill="#e7dedc">
		{#each floor.landings as [x, y, w, h]}
			<rect {x} {y} width={w} height={h} />
		{/each}
	</g>

	<!-- Stairs -->
	{#each floor.stairs as s}
		<g stroke="#b9a8a6" stroke-width="0.8">
			<rect x={s.x} y={s.y} width={s.w} height={s.h} fill="#fff" />
			{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as k}
				{#if s.dir === 'up'}
					<line x1={s.x} x2={s.x + s.w} y1={s.y + (s.h / 10) * k} y2={s.y + (s.h / 10) * k} />
				{:else}
					<line y1={s.y} y2={s.y + s.h} x1={s.x + (s.w / 10) * k} x2={s.x + (s.w / 10) * k} />
				{/if}
			{/each}
			{#if s.dir === 'up'}
				<path
					d="M{s.x + s.w / 2} {s.y + s.h - 6}V{s.y + 8}m-4 5l4-5l4 5"
					stroke="var(--color-foreground)"
					stroke-width="1.4"
					fill="none"
				/>
			{:else}
				<path
					d="M{s.x + 6} {s.y + s.h / 2}H{s.x + s.w - 8}m-5-4l5 4l-5 4"
					stroke="var(--color-foreground)"
					stroke-width="1.4"
					fill="none"
				/>
			{/if}
		</g>
	{/each}

	<!-- Home stall (Dadar Mercon) -->
	{#if floor.home}
		{@const [hx, hy, hw, hh] = floor.home}
		<g>
			<rect x={hx} y={hy} width={hw} height={hh} fill="var(--color-primary)" />
			<text
				x={hx + hw / 2}
				y={hy + hh / 2 - 2}
				text-anchor="middle"
				font-size="8"
				font-weight="800"
				fill="#fff"
			>
				DADAR
			</text>
			<text
				x={hx + hw / 2}
				y={hy + hh / 2 + 7}
				text-anchor="middle"
				font-size="7"
				font-weight="700"
				fill="#fef3c7"
			>
				MERCON
			</text>
		</g>
	{/if}

	<!-- Columns -->
	<g fill="#a39190">
		{#each floor.columns as [cx, cy]}
			<rect x={cx - 4} y={cy - 4} width="8" height="8" rx="1" />
		{/each}
	</g>

	<!-- Walls -->
	<g fill="none" stroke="#85706f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
		{#each floor.walls as w}
			<polyline points={w} />
		{/each}
	</g>

	<!-- Labels -->
	<g fill="#756160" font-size="11" font-weight="700">
		{#each floor.labels as l}
			<text x={l.x} y={l.y} text-anchor={l.anchor ?? 'middle'}>{l.text}</text>
		{/each}
	</g>

	<!-- Interactive Tables -->
	{#each floor.tables as s}
		{@const active = selected === s.n}
		{@const highlighted = !active && highlightedTables.includes(s.n)}
		{@const badge = tableBadges[s.n]}
		{@const fill = active
			? 'var(--color-primary)'
			: highlighted
				? 'var(--color-waiting-soft)'
				: '#fff'}
		{@const stroke = active
			? 'var(--color-primary-strong)'
			: highlighted
				? 'var(--color-waiting)'
				: '#9a8584'}
		{@const horizontal = s.w >= s.h}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<g
			transform="translate({s.x}, {s.y}) rotate({s.r})"
			class={onSelect ? 'cursor-pointer' : ''}
			role={onSelect ? 'button' : undefined}
			tabindex={onSelect ? 0 : undefined}
			aria-pressed={onSelect ? active : undefined}
			aria-label="Meja {s.n} ({floor.label})"
			onclick={() => onSelect?.(s.n)}
			onkeydown={(e) => handleKey(s.n, e)}
		>
			<!-- Seats -->
			{#if s.kind === 'round'}
				<g {fill} {stroke} stroke-width="0.8">
					{#each [0, 90, 180, 270] as a}
						<circle
							cx={Math.cos((a * Math.PI) / 180) * (s.w / 2 + 4)}
							cy={Math.sin((a * Math.PI) / 180) * (s.w / 2 + 4)}
							r="2.4"
						/>
					{/each}
				</g>
			{:else if s.kind === 'single'}
				<g {fill} {stroke} stroke-width="0.8">
					<rect x="-2.5" y={-s.h / 2 - 7} width="5" height="4" rx="1" />
					<rect x="-2.5" y={s.h / 2 + 3} width="5" height="4" rx="1" />
					<rect x={s.w / 2 + 3} y="-2.5" width="4" height="5" rx="1" />
				</g>
			{:else if s.kind === 'bench'}
				<g {fill} {stroke} stroke-width="0.8">
					{#if horizontal}
						<rect x={-s.w / 2} y={-s.h / 2 - 5.5} width={s.w} height="3.5" rx="1" />
						<rect x={-s.w / 2} y={s.h / 2 + 2} width={s.w} height="3.5" rx="1" />
					{:else}
						<rect x={-s.w / 2 - 5.5} y={-s.h / 2} width="3.5" height={s.h} rx="1" />
						<rect x={s.w / 2 + 2} y={-s.h / 2} width="3.5" height={s.h} rx="1" />
					{/if}
				</g>
			{:else}
				<g {fill} {stroke} stroke-width="0.8">
					{#each seatCircles(s) as pt}
						<circle cx={pt.cx} cy={pt.cy} r="2.4" />
					{/each}
				</g>
			{/if}

			<!-- Table top -->
			{#if s.kind === 'round'}
				<circle r={s.w / 2} {fill} {stroke} stroke-width={active || highlighted ? '1.8' : '1.3'} />
			{:else}
				<rect
					x={-s.w / 2}
					y={-s.h / 2}
					width={s.w}
					height={s.h}
					rx="3"
					{fill}
					{stroke}
					stroke-width={active || highlighted ? '1.8' : '1.3'}
				/>
			{/if}

			<text
				transform="rotate({-s.r})"
				text-anchor="middle"
				dominant-baseline="central"
				font-size="9.5"
				font-weight="800"
				fill={active ? '#fff' : highlighted ? '#78350f' : '#450a0a'}
			>
				{s.n}
			</text>

			{#if badge}
				<g transform="rotate({-s.r}) translate(0, {-Math.max(s.h, s.w) / 2 - 8})">
					<rect
						x="-15"
						y="-6"
						width="30"
						height="11"
						rx="5.5"
						fill={active ? 'var(--color-primary-strong)' : 'var(--color-waiting)'}
					/>
					<text
						text-anchor="middle"
						dominant-baseline="central"
						font-size="6.5"
						font-weight="800"
						fill="#fff"
					>
						{badge}
					</text>
				</g>
			{/if}
		</g>
	{/each}
</svg>
