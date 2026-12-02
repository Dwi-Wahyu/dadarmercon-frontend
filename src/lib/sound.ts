export function playNotificationChime(kind: 'order' | 'proof' = 'order'): boolean {
	try {
		const Ctx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return false;
		const ctx = new Ctx();
		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();

		osc.type = 'sine';
		if (kind === 'proof') {
			osc.frequency.setValueAtTime(587.33, now);
			osc.frequency.setValueAtTime(783.99, now + 0.09);
			osc.frequency.setValueAtTime(1046.5, now + 0.18);
		} else {
			osc.frequency.setValueAtTime(660, now);
			osc.frequency.setValueAtTime(880, now + 0.11);
		}

		gain.gain.setValueAtTime(0.001, now);
		gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.34);

		window.setTimeout(() => {
			ctx.close().catch(() => {});
		}, 480);
		return true;
	} catch {
		return false;
	}
}
