// @generated from back/analytics/events.json: do not edit.
// In back/: UPDATE_ANALYTICS_EVENTS=1 cargo test --lib analytics::schema

export type AnalyticsFunnel = 'booking' | 'shop'
export type AnalyticsItemKind = 'accommodation' | 'activity' | 'package' | 'extra' | 'shop_product'

/** The product an event is about (columns of the event store). */
export interface AnalyticsItem {
  item_id: string
  item_kind?: AnalyticsItemKind
  item_category?: string
  value_minor?: number
  currency?: string
}

export interface BookingContext {
  arrival_date?: string
  arrival_weekday?: number
  lead_time_days?: number
  nights?: number
  party_adults?: number
  party_children?: number
  party_size?: number
  rate_plan_code?: string
}

/** The properties of each event (flat: product, funnel and event properties). */
export interface AnalyticsEvents {
  page_view: { prev_route_name?: string }
  search: { results?: number, search_term?: string }
  contact_submitted: { form_fields?: number }
  newsletter_subscribed: Record<string, never>
  whatsapp_click: { placement?: string }
  phone_click: { placement?: string }
  email_click: { placement?: string }
  map_directions_click: { placement?: string }
  gallery_open: { section?: string }
  gallery_photo_view: { media_id?: string, section?: string }
  gallery_album_view: { album?: string, section?: string }
  gallery_share: { media_id?: string, section?: string }
  review_section_view: { count?: number } & Partial<AnalyticsItem>
  review_form_view: { rating_preselected?: boolean }
  review_submit: { photos?: boolean, product_reviews?: number, rating_bucket?: string }
  review_google_click: { place?: string }
  view_item_list: { funnel: 'booking' | 'shop', item_list_name?: string, items_count?: number }
  select_item: { funnel: 'booking' | 'shop', index?: number, item_list_name?: string } & AnalyticsItem
  view_item: { funnel: 'booking' | 'shop', price_eur_minor?: number } & AnalyticsItem
  select_dates: { funnel?: 'booking' } & AnalyticsItem & BookingContext
  select_slot: { funnel?: 'booking' } & AnalyticsItem & BookingContext
  availability_result: { funnel?: 'booking', available: boolean, reason?: string } & AnalyticsItem & BookingContext
  add_extra: { funnel?: 'booking', quantity?: number } & AnalyticsItem
  remove_extra: { funnel?: 'booking', quantity?: number } & AnalyticsItem
  apply_promo: { funnel: 'booking' | 'shop', reason?: string, valid: boolean }
  begin_checkout: { funnel: 'booking' | 'shop', items_count?: number } & Partial<AnalyticsItem> & BookingContext
  add_guest_details: { funnel?: 'booking' }
  add_shipping_info: { funnel?: 'shop', shipping_tier?: string }
  add_payment_info: { funnel: 'booking' | 'shop', payment_type?: string }
  hold_expired: { funnel?: 'booking' }
  payment_failed: { funnel: 'booking' | 'shop', error_code?: string, payment_type?: string }
  checkout_error: { funnel: 'booking' | 'shop', error_code: string, stage?: string }
  purchase: { funnel: 'booking' | 'shop', deposit_minor?: number, item_kinds?: string, items_count?: number, payment_type?: string } & Partial<AnalyticsItem> & BookingContext
  booking_request_submitted: { funnel?: 'booking', item_kinds?: string, items_count?: number } & Partial<AnalyticsItem> & BookingContext
  view_cart: { funnel?: 'shop', items_count?: number }
  add_to_cart: { funnel: 'booking' | 'shop', quantity?: number } & AnalyticsItem & BookingContext
  remove_from_cart: { funnel: 'booking' | 'shop', quantity?: number } & AnalyticsItem
  order_placed: { funnel?: 'shop', items_count?: number, payment_type?: string }
}

export type AnalyticsEventName = keyof AnalyticsEvents

/** Recorded by the API when the payment or order is confirmed: never stored from a browser. */
export const SERVER_ONLY_EVENTS: readonly AnalyticsEventName[] = ['purchase', 'booking_request_submitted', 'order_placed']
