import { browser } from '$app/environment';

export type WsEventName =
	| 'order.created'
	| 'order.status_changed'
	| 'payment.claimed'
	| 'payment.verified'
	| 'payment.rejected'
	| 'order.cancelled'
	| 'stock.updated'
	| 'dispute.updated'
	| 'store.config_updated';

export interface WsMessage {
	event: WsEventName;
	payload: Record<string, unknown>;
	ts: number;
}

type Listener = (msg: WsMessage) => void;
type ReconnectListener = () => void;

class WsClient {
	private ws: WebSocket | null = null;
	private listeners = new Set<Listener>();
	private reconnectListeners = new Set<ReconnectListener>();
	private reconnectDelay = 1000;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private started = false;
	private hasConnectedOnce = false;
	private visibilityBound = false;

	get isConnected(): boolean {
		return this.ws?.readyState === WebSocket.OPEN;
	}

	start() {
		if (!browser || this.started) return;
		this.started = true;
		this.bindLifecycle();
		this.connect();
	}

	private bindLifecycle() {
		if (!browser || this.visibilityBound) return;
		this.visibilityBound = true;
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') {
				this.ensureConnected();
			}
		});
		window.addEventListener('online', () => {
			this.ensureConnected();
		});
	}

	ensureConnected() {
		if (!browser || !this.started) return;
		if (
			this.ws &&
			(this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
		) {
			return;
		}
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		this.reconnectDelay = 1000;
		this.connect();
	}

	private connect() {
		if (!browser) return;
		const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
		const url = `${protocol}//${window.location.host}/ws`;
		try {
			const ws = new WebSocket(url);
			this.ws = ws;

			ws.onopen = () => {
				this.reconnectDelay = 1000;
				const isReconnect = this.hasConnectedOnce;
				this.hasConnectedOnce = true;
				if (isReconnect) {
					for (const fn of this.reconnectListeners) {
						fn();
					}
				}
			};

			ws.onmessage = (ev) => {
				try {
					const msg = JSON.parse(ev.data) as WsMessage;
					for (const fn of this.listeners) {
						fn(msg);
					}
				} catch {
					// ignore malformed message
				}
			};

			ws.onclose = () => {
				this.ws = null;
				if (!this.started) return;
				const delay = this.reconnectDelay;
				this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
				this.reconnectTimer = setTimeout(() => this.connect(), delay);
			};

			ws.onerror = () => {
				ws.close();
			};
		} catch {
			// retry
			this.reconnectTimer = setTimeout(() => this.connect(), this.reconnectDelay);
		}
	}

	subscribe(fn: Listener): () => void {
		this.start();
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}

	onReconnect(fn: ReconnectListener): () => void {
		this.start();
		this.reconnectListeners.add(fn);
		return () => {
			this.reconnectListeners.delete(fn);
		};
	}

	stop() {
		this.started = false;
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		this.ws?.close();
		this.ws = null;
	}
}

export const wsClient = new WsClient();
