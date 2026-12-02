import { readable } from 'svelte/store';
import { browser } from '$app/environment';

const portraitMq = () => window.matchMedia('(orientation: portrait)');

export const isPortrait = readable(false, (set) => {
	if (!browser) return;
	const mq = portraitMq();
	set(mq.matches);
	const onChange = () => set(mq.matches);
	mq.addEventListener('change', onChange);
	return () => mq.removeEventListener('change', onChange);
});

type LockableOrientation = ScreenOrientation & {
	lock?: (o: string) => Promise<void>;
	unlock?: () => void;
};

/**
 * Must be called directly inside a tap handler. On touch devices held in portrait, tries
 * fullscreen + orientation lock (Android). Where that is unsupported (iOS), the picker
 * falls back to rotating its own layout with CSS.
 */
export function enterLandscape() {
	if (!browser) return;
	const touch = window.matchMedia('(pointer: coarse)').matches;
	if (!touch || !portraitMq().matches) return;
	const el = document.documentElement;
	const fs =
		!document.fullscreenElement && el.requestFullscreen
			? el.requestFullscreen({ navigationUI: 'hide' })
			: Promise.resolve();
	fs.then(() =>
		(screen.orientation as LockableOrientation | undefined)?.lock?.('landscape')
	).catch(() => {});
}

export function exitLandscape() {
	if (!browser) return;
	try {
		(screen.orientation as LockableOrientation | undefined)?.unlock?.();
	} catch {
		/* not supported */
	}
	if (document.fullscreenElement) {
		document.exitFullscreen().catch(() => {});
	}
}
