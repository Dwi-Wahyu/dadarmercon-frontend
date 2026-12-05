export type UserRole = 'owner' | 'kasir' | 'superadmin';
export type OrderStatus = 'waiting' | 'cooking' | 'done' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'claimed' | 'paid' | 'rejected';
export type PayMethod = 'qris' | 'cash';
export type Fulfillment = 'delivery' | 'pickup' | 'takeaway';
export type OrderSource = 'qr' | 'pos';
export type DisputeType = 'complain' | 'refund';
export type DisputeStatus = 'open' | 'reviewing' | 'approved' | 'resolved' | 'rejected';
export type BillingStatus = 'pending' | 'paid' | 'overdue' | 'current';
export type OpenMode = 'auto' | 'open' | 'closed';
export type ProfitMode = 'COGS' | 'DAILY_PURCHASE';
export type ReviewStatus = 'pending' | 'published' | 'hidden';
export type SharedStockRole = 'rice' | 'egg' | null;

export interface BusinessHour {
	day_of_week: number;
	is_closed: boolean;
	open_time: string | null;
	close_time: string | null;
}

export interface PublicConfig {
	store_name: string;
	location: string;
	wa_number: string;
	qris_nmid: string;
	qris_image_url: string | null;
	open_mode: OpenMode;
	busy_mode: boolean;
	closed_note: string;
	pay_window_minutes: number;
	prep_minutes: number;
	receipt_footer: string;
	platform_fee_per_qty_cents: number;
	platform_free_threshold_qty: number;
	platform_is_trial: boolean;
	business_hours: BusinessHour[];
}

export interface AdminConfig {
	id: string;
	store_name: string;
	location: string;
	wa_number: string;
	qris_static: string;
	qris_nmid: string;
	qris_image_key: string | null;
	qris_image_url: string | null;
	open_mode: OpenMode;
	busy_mode: boolean;
	closed_note: string;
	pay_window_minutes: number;
	prep_minutes: number;
	receipt_footer: string;
	sound_order: boolean;
	sound_proof: boolean;
	profit_mode: ProfitMode;
	business_hours: BusinessHour[];
}

export interface Category {
	id: string;
	slug: string;
	label: string;
	sort_order: number;
	is_default: boolean;
}

export interface CategoryRef {
	id: string;
	slug: string;
	label: string;
}

export interface MenuItem {
	id: string;
	slug: string;
	name: string;
	description: string;
	detail: string;
	price_cents: number;
	category: CategoryRef;
	image_url: string | null;
	image_position: string;
	is_spicy: boolean;
	tag: string | null;
	available: boolean;
	stock: number | null;
	track_daily_stock: boolean;
	sold_out_auto: boolean;
	has_addons: boolean;
	eligible_addon_ids: string[];
	ingredients: string[];
}

export interface AdminMenuItem extends MenuItem {
	hpp_cents: number;
	image_object_key: string | null;
	sort_order: number;
	is_archived?: boolean;
}

export interface Addon {
	id: string;
	slug: string;
	name: string;
	price_cents: number;
	available: boolean;
	stock: number | null;
	track_daily_stock: boolean;
	sold_out_auto: boolean;
	shared_stock_role: SharedStockRole;
	description: string;
	image_url: string;
	is_spicy: boolean;
}

export interface AdminAddon extends Addon {
	hpp_cents: number;
	sort_order: number;
}

export interface MenuResponse {
	items: MenuItem[];
	addons: Addon[];
}

export interface AdminMenuResponse {
	items: AdminMenuItem[];
	archived_items?: AdminMenuItem[];
	addons: AdminAddon[];
}

export interface OrderLineAddon {
	name: string;
	price_cents: number;
}

export interface OrderLine {
	id: string;
	variant_key: string;
	name: string;
	price_cents: number;
	qty: number;
	addons: OrderLineAddon[];
}

export interface OrderDispute {
	id: string;
	order_id: string;
	type: DisputeType;
	status: DisputeStatus;
	amount_cents: number;
	reason: string;
	reason_label: string;
	description: string;
	photo_urls: string[];
	refund_amount_cents: number;
	resolution_note: string | null;
	reviewed_at: number | null;
	resolved_at: number | null;
	sent_at: number | null;
	received_at: number | null;
	received_auto: boolean;
	created_at: number;
	updated_at: number;
}

export interface MenuRatingItem {
	menu_id: string;
	name: string;
	rating: number;
}

export interface OrderReview {
	id: string;
	rating: number;
	comment: string;
	menu_ratings: MenuRatingItem[];
	status: ReviewStatus;
	featured: boolean;
	reply: string | null;
	replied_at: number | null;
	created_at: number;
}

export interface Order {
	id: string;
	queue_number: number;
	ref: string;
	customer_name: string;
	table_id: string;
	fulfillment: Fulfillment;
	note: string;
	total_cents: number;
	status: OrderStatus;
	payment_status: PaymentStatus;
	pay_method: PayMethod;
	source: OrderSource;
	profit_mode?: ProfitMode;
	qris_payload: string | null;
	pay_by: number;
	eta_at: number | null;
	proof_at: number | null;
	proof_url: string | null;
	proof_reject_reason: string | null;
	cancel_reason: string | null;
	cash_received_cents: number | null;
	cash_change_cents: number | null;
	refund_amount_cents: number;
	stock_restored: boolean;
	lines: OrderLine[];
	disputes: OrderDispute[];
	review: OrderReview | null;
	created_at: number;
	updated_at: number;
}

export interface AdminOrder extends Order {
	hpp_cents: number;
	profit_cents: number;
	eta_adjusted: boolean;
}

export interface AdminOrdersSummary {
	done_count: number;
	cancelled_count: number;
	revenue_cents: number;
	cogs_cost_cents: number;
	daily_purchase_cost_cents: number;
	total_cost_cents: number;
	profit_cents: number;
	sim_fee_cents: number;
	cogs_orders_count: number;
	daily_purchase_orders_count: number;
	is_filtered_subset: boolean;
}

export interface DailyPurchaseLog {
	id: string;
	purchase_date: string;
	total_cost_cents: number;
	notes: string;
	stock_snapshot: { kind: string; id: string; name: string; stock: number }[];
	created_at: number;
	created_by_username: string | null;
}

export interface PublicReview {
	id: string;
	rating: number;
	comment: string;
	customer_name: string;
	menu_ratings: MenuRatingItem[];
	featured: boolean;
	reply: string | null;
	replied_at: number | null;
	created_at: number;
}

export interface AdminReview extends PublicReview {
	order_id: string;
	order_ref: string;
	queue_number: number;
	status: ReviewStatus;
}

export interface AdminDispute {
	id: string;
	order_id: string;
	order_ref: string;
	queue_number: number;
	customer_name: string;
	order_total_cents: number;
	pay_method: PayMethod;
	type: DisputeType;
	status: DisputeStatus;
	amount_cents: number;
	reason: string;
	reason_label: string;
	description: string;
	proof_url: string | null;
	photo_urls: string[];
	refund_amount_cents: number;
	resolution_note: string | null;
	reviewed_at: number | null;
	resolved_at: number | null;
	sent_at: number | null;
	received_at: number | null;
	received_auto: boolean;
	created_at: number;
	updated_at: number;
}

export interface TableSpot {
	n: number;
	x: number;
	y: number;
	w: number;
	h: number;
	kind: 'bench' | 'chairs' | 'round' | 'single';
	r: number;
}

export interface FloorPlan {
	id: number;
	label: string;
	viewBox: string;
	walls: string[];
	columns: [number, number][];
	stalls: [number, number, number, number][];
	stallPolys: string[];
	landings: [number, number, number, number][];
	stairs: { x: number; y: number; w: number; h: number; dir: 'up' | 'right' }[];
	labels: { x: number; y: number; text: string; anchor?: 'start' | 'end' }[];
	home?: [number, number, number, number];
	tables: TableSpot[];
}

export interface AnalyticsBucket {
	id: string;
	label: string;
	full_label: string;
	revenue_cents: number | null;
	hpp_cents: number;
	profit_cents: number | null;
	orders: number;
	transactions: number;
}

export interface TopMenuStat {
	menu_item_id: string | null;
	name: string;
	category: string;
	qty: number;
	revenue_cents: number;
	profit_cents: number;
}

export interface AdminAnalytics {
	profit_mode?: ProfitMode;
	revenue_cents: number;
	hpp_cents: number;
	cogs_cost_cents?: number;
	daily_purchase_cost_cents?: number;
	cogs_orders_count?: number;
	daily_purchase_orders_count?: number;
	profit_cents: number;
	margin_pct: number;
	completed_orders: number;
	live_paid_count: number;
	pos_orders: number;
	qr_orders: number;
	pending_verify_count: number;
	prev_revenue_cents: number | null;
	prev_profit_cents: number | null;
	buckets: AnalyticsBucket[];
	top_menus: TopMenuStat[];
}

export interface SuperadminAnalytics {
	is_trial: boolean;
	current_week_fee_cents: number;
	current_week_simulated_fee_cents: number;
	current_week_reversal_cents: number;
	outstanding_fee_cents: number;
	pending_billings_count: number;
	overdue_billings_count: number;
	total_orders: number;
	avg_qty_per_order: number;
	free_orders_pct: number;
	total_accumulated_fee_cents: number;
	total_accumulated_simulated_cents: number;
	total_accumulated_reversal_cents: number;
	total_accumulated_net_cents: number;
	weekly_buckets: {
		period_start: string;
		period_end: string;
		gross_fee_cents: number;
		reversal_cents: number;
		net_fee_cents: number;
		status: BillingStatus;
		is_trial_waived: boolean;
		simulated_fee_cents: number;
	}[];
}

export interface BillingSummary {
	id: string;
	period_start: string;
	period_end: string;
	total_billed_orders: number;
	total_billed_qty: number;
	total_free_qty: number;
	gross_fee_cents: number;
	reversal_cents: number;
	net_fee_cents: number;
	is_trial_waived: boolean;
	simulated_fee_cents: number;
	status: BillingStatus;
	paid_at: number | null;
	proof_url: string | null;
	notes: string | null;
}

export interface BillingLineItem {
	order_id: string;
	ref: string;
	customer_name: string;
	total_qty: number;
	is_free: boolean;
	fee_cents: number;
	is_reversed: boolean;
	reversal_cents: number;
	net_fee_cents: number;
	created_at: number;
}

export interface PlatformConfig {
	id: string;
	fee_per_qty_cents: number;
	free_threshold_qty: number;
	billing_period: string;
	overdue_after_days: number;
	is_trial: boolean;
}
