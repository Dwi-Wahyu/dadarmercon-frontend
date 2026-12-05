<script lang="ts">
	import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-svelte';
	import type { FloorPlan } from '$lib/types';
	import FloorPlanSvg from './FloorPlan.svelte';

	let {
		floor,
		selected = null,
		highlightedTables = [],
		tableBadges = {},
		rotated90 = false,
		onSelect
	}: {
		floor: FloorPlan;
		selected?: number | null;
		highlightedTables?: number[];
		tableBadges?: Record<number, string>;
		rotated90?: boolean;
		onSelect?: (n: number) => void;
	} = $props();

	const MIN_SCALE = 1;
	const MAX_SCALE = 3.5;

	let containerEl: HTMLDivElement | undefined = $state();
	let scale = $state(1);
	let tx = $state(0);
	let ty = $state(0);

	// Track active gesture outside reactive state for smooth 60fps updates
	let gestureMode: 'none' | 'pan' | 'pinch' = 'none';
	let suppressClickUntil = 0;
	let startScale = 1;
	let startTx = 0;
	let startTy = 0;
	let panStartX = 0;
	let panStartY = 0;
	let panMoved = false;
	let pinchStartDist = 1;
	let pinchStartMidX = 0;
	let pinchStartMidY = 0;

	function clampScale(s: number): number {
		return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
	}

	function toLocalPoint(clientX: number, clientY: number): { x: number; y: number } {
		if (!containerEl) return { x: 0, y: 0 };
		const rect = containerEl.getBoundingClientRect();
		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const dx = clientX - cx;
		const dy = clientY - cy;
		if (rotated90) {
			return { x: dy, y: -dx };
		}
		return { x: dx, y: dy };
	}

	function clampTranslation(nextTx: number, nextTy: number, nextScale: number) {
		if (!containerEl || nextScale <= 1.001) {
			return { x: 0, y: 0 };
		}
		const rect = containerEl.getBoundingClientRect();
		const w = rotated90 ? rect.height : rect.width;
		const h = rotated90 ? rect.width : rect.height;
		const maxX = Math.max(0, (w * (nextScale - 1)) / 2);
		const maxY = Math.max(0, (h * (nextScale - 1)) / 2);
		return {
			x: Math.min(maxX, Math.max(-maxX, nextTx)),
			y: Math.min(maxY, Math.max(-maxY, nextTy))
		};
	}

	export function resetZoom() {
		scale = 1;
		tx = 0;
		ty = 0;
	}

	function stepZoom(delta: number) {
		const nextScale = clampScale(Number((scale + delta).toFixed(2)));
		const ratio = nextScale / scale;
		const clamped = clampTranslation(tx * ratio, ty * ratio, nextScale);
		scale = nextScale;
		tx = clamped.x;
		ty = clamped.y;
	}

	$effect(() => {
		floor.id;
		resetZoom();
	});

	$effect(() => {
		const el = containerEl;
		if (!el) return;

		function getTouchDist(t1: Touch, t2: Touch) {
			return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
		}

		function onTouchStart(e: TouchEvent) {
			if (e.touches.length === 2) {
				e.preventDefault();
				gestureMode = 'pinch';
				suppressClickUntil = Date.now() + 350;
				const [t1, t2] = [e.touches[0], e.touches[1]];
				pinchStartDist = Math.max(10, getTouchDist(t1, t2));
				const mid = toLocalPoint((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2);
				pinchStartMidX = mid.x;
				pinchStartMidY = mid.y;
				startScale = scale;
				startTx = tx;
				startTy = ty;
			} else if (e.touches.length === 1 && scale > 1.01) {
				gestureMode = 'pan';
				panMoved = false;
				const p = toLocalPoint(e.touches[0].clientX, e.touches[0].clientY);
				panStartX = p.x;
				panStartY = p.y;
				startTx = tx;
				startTy = ty;
			} else {
				gestureMode = 'none';
			}
		}

		function onTouchMove(e: TouchEvent) {
			if (e.touches.length === 2) {
				e.preventDefault();
				if (gestureMode !== 'pinch') {
					onTouchStart(e);
					return;
				}
				suppressClickUntil = Date.now() + 350;
				const [t1, t2] = [e.touches[0], e.touches[1]];
				const dist = Math.max(10, getTouchDist(t1, t2));
				const nextScale = clampScale(startScale * (dist / pinchStartDist));
				const mid = toLocalPoint((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2);
				const ratio = nextScale / startScale;
				const rawTx = mid.x - ratio * (pinchStartMidX - startTx);
				const rawTy = mid.y - ratio * (pinchStartMidY - startTy);
				const clamped = clampTranslation(rawTx, rawTy, nextScale);
				scale = nextScale;
				tx = clamped.x;
				ty = clamped.y;
			} else if (e.touches.length === 1 && gestureMode === 'pan' && scale > 1.01) {
				const p = toLocalPoint(e.touches[0].clientX, e.touches[0].clientY);
				const dx = p.x - panStartX;
				const dy = p.y - panStartY;
				if (!panMoved && Math.hypot(dx, dy) > 6) {
					panMoved = true;
					suppressClickUntil = Date.now() + 350;
				}
				if (panMoved) {
					e.preventDefault();
					suppressClickUntil = Date.now() + 350;
					const clamped = clampTranslation(startTx + dx, startTy + dy, scale);
					tx = clamped.x;
					ty = clamped.y;
				}
			}
		}

		function onTouchEnd(e: TouchEvent) {
			if (e.touches.length === 1 && scale > 1.01) {
				gestureMode = 'pan';
				panMoved = false;
				const p = toLocalPoint(e.touches[0].clientX, e.touches[0].clientY);
				panStartX = p.x;
				panStartY = p.y;
				startTx = tx;
				startTy = ty;
			} else if (e.touches.length === 0) {
				gestureMode = 'none';
				panMoved = false;
			}
		}

		function onWheel(e: WheelEvent) {
			if (!e.ctrlKey && !e.metaKey && scale <= 1.01 && e.deltaY >= 0) return;
			e.preventDefault();
			const factor = e.deltaY < 0 ? 1.15 : 0.87;
			const nextScale = clampScale(scale * factor);
			if (nextScale === scale) return;
			const pt = toLocalPoint(e.clientX, e.clientY);
			const ratio = nextScale / scale;
			const clamped = clampTranslation(pt.x - ratio * (pt.x - tx), pt.y - ratio * (pt.y - ty), nextScale);
			scale = nextScale;
			tx = clamped.x;
			ty = clamped.y;
		}

		el.addEventListener('touchstart', onTouchStart, { passive: false });
		el.addEventListener('touchmove', onTouchMove, { passive: false });
		el.addEventListener('touchend', onTouchEnd, { passive: true });
		el.addEventListener('touchcancel', onTouchEnd, { passive: true });
		el.addEventListener('wheel', onWheel, { passive: false });

		return () => {
			el.removeEventListener('touchstart', onTouchStart);
			el.removeEventListener('touchmove', onTouchMove);
			el.removeEventListener('touchend', onTouchEnd);
			el.removeEventListener('touchcancel', onTouchEnd);
			el.removeEventListener('wheel', onWheel);
		};
	});

	function handleMouseDown(e: MouseEvent) {
		if (e.button !== 0 || scale <= 1.01) return;
		const p0 = toLocalPoint(e.clientX, e.clientY);
		const originTx = tx;
		const originTy = ty;
		let dragged = false;

		function onMove(ev: MouseEvent) {
			const p = toLocalPoint(ev.clientX, ev.clientY);
			const dx = p.x - p0.x;
			const dy = p.y - p0.y;
			if (!dragged && Math.hypot(dx, dy) > 6) {
				dragged = true;
			}
			if (dragged) {
				suppressClickUntil = Date.now() + 250;
				const clamped = clampTranslation(originTx + dx, originTy + dy, scale);
				tx = clamped.x;
				ty = clamped.y;
			}
		}

		function onUp() {
			window.removeEventListener('mousemove', onMove);
			window.removeEventListener('mouseup', onUp);
		}

		window.addEventListener('mousemove', onMove);
		window.addEventListener('mouseup', onUp);
	}
</script>

<div
	bind:this={containerEl}
	data-no-drawer-swipe
	role="presentation"
	onmousedown={handleMouseDown}
	onclickcapture={(e) => {
		if (Date.now() < suppressClickUntil) {
			e.stopPropagation();
			e.preventDefault();
		}
	}}
	class="relative h-full w-full touch-none overflow-hidden select-none {scale > 1.01 ? 'cursor-grab active:cursor-grabbing' : ''}"
>
	<div
		style="transform: translate3d({tx}px, {ty}px, 0) scale({scale}); transform-origin: center center;"
		class="flex h-full w-full items-center justify-center will-change-transform"
	>
		<FloorPlanSvg {floor} {selected} {highlightedTables} {tableBadges} {onSelect} />
	</div>

	<!-- Kontrol Zoom Ringkas + Indikator Pinch -->
	<div
		role="group"
		aria-label="Kontrol perbesaran peta"
		class="absolute right-2 bottom-2 z-10 flex items-center gap-1 rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur"
	>
		{#if scale > 1.05}
			<button
				type="button"
				onclick={(e) => {
					e.stopPropagation();
					resetZoom();
				}}
				class="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold text-primary hover:bg-primary/10"
				aria-label="Reset zoom peta"
			>
				<RotateCcw class="size-3.5" aria-hidden="true" />
				<span class="tabular-nums">{Math.round(scale * 100)}%</span>
			</button>
		{/if}
		<button
			type="button"
			disabled={scale <= MIN_SCALE}
			onclick={(e) => {
				e.stopPropagation();
				stepZoom(-0.4);
			}}
			class="grid size-8 place-items-center rounded-lg text-foreground hover:bg-muted disabled:opacity-40"
			aria-label="Perkecil peta"
		>
			<ZoomOut class="size-4" aria-hidden="true" />
		</button>
		<button
			type="button"
			disabled={scale >= MAX_SCALE}
			onclick={(e) => {
				e.stopPropagation();
				stepZoom(0.4);
			}}
			class="grid size-8 place-items-center rounded-lg text-foreground hover:bg-muted disabled:opacity-40"
			aria-label="Perbesar peta"
		>
			<ZoomIn class="size-4" aria-hidden="true" />
		</button>
	</div>
</div>
