import { cubicIn, cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export type SheetVariant = 'bottom' | 'responsive-right' | 'responsive-center' | 'sm-center';

function isSheetMobileViewport(variant: SheetVariant): boolean {
	if (typeof window === 'undefined') return true;
	if (variant === 'bottom') return true;
	if (variant === 'sm-center') return window.matchMedia('(max-width: 639px)').matches;
	return window.matchMedia('(max-width: 767px)').matches;
}

export function sheetSlide(
	node: HTMLElement,
	params: { variant?: SheetVariant; duration?: number } = {},
	options?: { direction?: 'in' | 'out' | 'both' }
): TransitionConfig {
	const variant = params.variant ?? 'responsive-right';
	const isMobile = isSheetMobileViewport(variant);
	const isOut = options?.direction === 'out';

	if (isMobile) {
		const rectHeight = Math.max(node.getBoundingClientRect().height, 320);
		const startPx = isOut ? Math.max(0, Number(node.dataset.dragY || '0') || 0) : 0;
		node.style.transition = '';
		node.style.transform = '';
		node.dataset.dragY = '0';

		const travel = Math.max(60, rectHeight - startPx);
		return {
			duration: params.duration ?? (isOut ? Math.min(200, Math.max(120, Math.round(travel * 0.45))) : 220),
			easing: isOut ? cubicIn : cubicOut,
			css: (t) => {
				if (isOut) {
					const y = startPx + (1 - t) * (rectHeight - startPx);
					return `transform: translate3d(0, ${y.toFixed(1)}px, 0);`;
				}
				return `transform: translate3d(0, ${((1 - t) * 100).toFixed(2)}%, 0);`;
			}
		};
	}

	if (variant === 'responsive-right') {
		return {
			duration: params.duration ?? (isOut ? 170 : 200),
			easing: isOut ? cubicIn : cubicOut,
			css: (t) => `transform: translate3d(${((1 - t) * 100).toFixed(2)}%, 0, 0);`
		};
	}

	return {
		duration: params.duration ?? 160,
		easing: cubicOut,
		css: (t) => `opacity: ${t}; transform: scale(${0.96 + 0.04 * t});`
	};
}

export type SwipeSheetParams = {
	onClose: () => void;
	variant?: SheetVariant;
};

function canPullDownFromTarget(panel: HTMLElement, target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.closest('[data-no-drawer-swipe]')) return false;
	if (target.closest('[data-drawer-handle]')) return true;

	// Avoid stealing gestures from form inputs or horizontal range sliders
	if (target.closest('input, textarea, select')) return false;

	let cur: HTMLElement | null = target;
	while (cur && cur !== panel) {
		const style = getComputedStyle(cur);
		if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && cur.scrollTop > 1) {
			return false;
		}
		cur = cur.parentElement;
	}
	return true;
}

export function swipeSheet(node: HTMLElement, initialParams: SwipeSheetParams) {
	let params = initialParams;
	let active = false;
	let fromHandle = false;
	let startX = 0;
	let startY = 0;
	let currentY = 0;
	let lastY = 0;
	let lastT = 0;
	let velocityY = 0;
	let captured = false;

	function isEnabled(): boolean {
		return isSheetMobileViewport(params.variant ?? 'responsive-right');
	}

	function resetVisual(animate: boolean) {
		node.dataset.dragY = '0';
		node.style.transition = animate ? 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)' : '';
		node.style.transform = animate ? 'translate3d(0, 0, 0)' : '';
		if (animate) {
			window.setTimeout(() => {
				if (!active) {
					node.style.transition = '';
					node.style.transform = '';
				}
			}, 190);
		}
	}

	function onTouchStart(e: TouchEvent) {
		if (!isEnabled() || e.touches.length !== 1) {
			active = false;
			return;
		}
		const target = e.target;
		if (!canPullDownFromTarget(node, target)) {
			active = false;
			return;
		}
		fromHandle = target instanceof HTMLElement && Boolean(target.closest('[data-drawer-handle]'));
		active = true;
		captured = fromHandle;
		startX = e.touches[0].clientX;
		startY = e.touches[0].clientY;
		lastY = startY;
		lastT = performance.now();
		currentY = 0;
		velocityY = 0;
		node.style.transition = 'none';
	}

	function onTouchMove(e: TouchEvent) {
		if (!active || e.touches.length !== 1) return;
		const dx = e.touches[0].clientX - startX;
		const dy = e.touches[0].clientY - startY;

		if (!captured) {
			if (dy <= 6) {
				if (Math.abs(dy) > 10 || Math.abs(dx) > 10) active = false;
				return;
			}
			if (dy > Math.abs(dx) * 1.15) {
				captured = true;
			} else {
				active = false;
				return;
			}
		}

		const clamped = Math.max(0, dy);
		if (clamped > 0 && e.cancelable) {
			e.preventDefault();
		}

		const now = performance.now();
		const dt = now - lastT;
		if (dt > 0) {
			velocityY = (e.touches[0].clientY - lastY) / dt;
		}
		lastY = e.touches[0].clientY;
		lastT = now;
		currentY = clamped;
		node.dataset.dragY = String(clamped);
		node.style.transform = `translate3d(0, ${clamped}px, 0)`;
	}

	function onTouchEnd() {
		if (!active) return;
		active = false;
		if (!captured || currentY <= 0) {
			resetVisual(false);
			return;
		}
		const shouldDismiss = currentY > 85 || (currentY > 24 && velocityY > 0.45);
		if (shouldDismiss) {
			node.dataset.dragY = String(currentY);
			params.onClose();
		} else {
			resetVisual(true);
		}
	}

	node.addEventListener('touchstart', onTouchStart, { passive: true });
	node.addEventListener('touchmove', onTouchMove, { passive: false });
	node.addEventListener('touchend', onTouchEnd, { passive: true });
	node.addEventListener('touchcancel', onTouchEnd, { passive: true });

	return {
		update(next: SwipeSheetParams) {
			params = next;
		},
		destroy() {
			node.removeEventListener('touchstart', onTouchStart);
			node.removeEventListener('touchmove', onTouchMove);
			node.removeEventListener('touchend', onTouchEnd);
			node.removeEventListener('touchcancel', onTouchEnd);
		}
	};
}

export function hasOpenDropdown(): boolean {
	if (typeof document === 'undefined') return false;
	return Boolean(document.querySelector('[role="menu"], [role="listbox"], [aria-expanded="true"]'));
}

function isTouchInsideBlockedTarget(root: HTMLElement, target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	if (target.closest('input, textarea, select, [role="menu"], [role="listbox"], [data-no-page-swipe]')) {
		return true;
	}
	let cur: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
	while (cur && cur !== root) {
		const style = getComputedStyle(cur);
		if (
			(style.overflowX === 'auto' || style.overflowX === 'scroll') &&
			cur.scrollWidth > cur.clientWidth + 2
		) {
			return true;
		}
		cur = cur.parentElement;
	}
	return false;
}

export type SwipeHorizontalParams = {
	allowLeft?: boolean;
	allowRight?: boolean;
	disabled?: () => boolean;
	onSwipeLeft?: () => void;
	onSwipeRight?: () => void;
	onDrag?: (dx: number) => void;
	translateTarget?: () => HTMLElement | undefined;
};

export function swipeHorizontal(node: HTMLElement, initialParams: SwipeHorizontalParams) {
	let params = initialParams;
	let active = false;
	let locked: 'none' | 'h' | 'v' = 'none';
	let startX = 0;
	let startY = 0;
	let lastX = 0;
	let startT = 0;
	let viewportW = 360;

	function resetVisual(animate: boolean) {
		const el = params.translateTarget?.();
		if (el) {
			el.style.transition = animate ? 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)' : '';
			el.style.transform = animate ? 'translate3d(0, 0, 0)' : '';
			if (animate) {
				window.setTimeout(() => {
					if (!active) {
						el.style.transition = '';
						el.style.transform = '';
					}
				}, 200);
			}
		}
		params.onDrag?.(0);
	}

	function onTouchStart(e: TouchEvent) {
		if (
			e.touches.length !== 1 ||
			params.disabled?.() ||
			hasOpenDropdown() ||
			isTouchInsideBlockedTarget(node, e.target)
		) {
			active = false;
			locked = 'none';
			return;
		}
		const t = e.touches[0];
		startX = t.clientX;
		lastX = t.clientX;
		startY = t.clientY;
		startT = performance.now();
		viewportW = node.clientWidth || window.innerWidth || 360;
		active = true;
		locked = 'none';
	}

	function onTouchMove(e: TouchEvent) {
		if (!active || e.touches.length !== 1) return;
		const t = e.touches[0];
		const dx = t.clientX - startX;
		const dy = t.clientY - startY;
		lastX = t.clientX;

		if (locked === 'none') {
			if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
				locked = 'v';
				active = false;
				return;
			}
			if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.25) {
				const canLeft = params.allowLeft ?? false;
				const canRight = params.allowRight ?? false;
				if ((dx < 0 && !canLeft) || (dx > 0 && !canRight)) {
					locked = 'v';
					active = false;
					return;
				}
				locked = 'h';
				const el = params.translateTarget?.();
				if (el) el.style.transition = 'none';
			} else {
				return;
			}
		}

		if (locked !== 'h') return;
		if (e.cancelable) e.preventDefault();

		const clamped = Math.max(-viewportW * 0.55, Math.min(viewportW * 0.55, dx * 0.65));
		const el = params.translateTarget?.();
		if (el) {
			el.style.transform = `translate3d(${clamped.toFixed(1)}px, 0, 0)`;
		}
		params.onDrag?.(clamped);
	}

	function onTouchEnd() {
		if (!active || locked !== 'h') {
			active = false;
			locked = 'none';
			return;
		}
		active = false;
		locked = 'none';
		const dx = lastX - startX;
		const dt = Math.max(1, performance.now() - startT);
		const vx = dx / dt;
		const threshold = viewportW * 0.2;

		if ((dx < -threshold || vx < -0.35) && (params.allowLeft ?? false)) {
			resetVisual(false);
			params.onSwipeLeft?.();
		} else if ((dx > threshold || vx > 0.35) && (params.allowRight ?? false)) {
			resetVisual(false);
			params.onSwipeRight?.();
		} else {
			resetVisual(true);
		}
	}

	node.addEventListener('touchstart', onTouchStart, { passive: true });
	node.addEventListener('touchmove', onTouchMove, { passive: false });
	node.addEventListener('touchend', onTouchEnd, { passive: true });
	node.addEventListener('touchcancel', onTouchEnd, { passive: true });

	return {
		update(next: SwipeHorizontalParams) {
			params = next;
		},
		destroy() {
			node.removeEventListener('touchstart', onTouchStart);
			node.removeEventListener('touchmove', onTouchMove);
			node.removeEventListener('touchend', onTouchEnd);
			node.removeEventListener('touchcancel', onTouchEnd);
		}
	};
}
