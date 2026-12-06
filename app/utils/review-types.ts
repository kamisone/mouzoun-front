/** Guest reviews: the shapes of `/v1/public/reviews/...` (back/docs/reviews/README.md). */

export interface ReviewCriterionAvg { code: string, average: number, count: number }

export interface ReviewSummary {
  subject: 'camp' | 'product'
  product_id: string | null
  count: number
  /** One decimal, null without reviews. */
  average: number | null
  /** Number of 1★ … 5★ reviews. */
  histogram: [number, number, number, number, number]
  criteria: ReviewCriterionAvg[]
  photo_count: number
  /** Enough reviews to show stars, badges and structured data. */
  displayable: boolean
}

/** Google's own numbers, typed by the owner: shown apart, never merged with ours. */
export interface ReviewGoogleLine {
  profile_url: string | null
  rating: number | null
  count: number | null
  updated_on: string | null
}

export interface ReviewPhoto {
  id: string
  url: string
  /** `<url> <w>w, ...` */
  srcset: string
  square_url: string | null
  width: number | null
  height: number | null
  blurhash: string | null
  alt: string
}

export interface ReviewItem {
  id: string
  subject: 'camp' | 'product'
  product_id: string | null
  product_name: string | null
  display_name: string
  country: string | null
  traveller_type: TravellerType | null
  rating: number
  sub_ratings: Record<string, number>
  title: string | null
  body: string | null
  /** Language it was written in. */
  locale: string
  verified: boolean
  source: 'website' | 'manual'
  /** `YYYY-MM` */
  experience_month: string | null
  published_at: string | null
  photos: ReviewPhoto[]
  reply: { body: string, date: string, locale: string | null } | null
  incentive_disclosure: string | null
}

export interface ReviewPage {
  items: ReviewItem[]
  page: number
  pages: number
  total: number
  languages: string[]
}

export type ReviewSort = 'recent' | 'highest' | 'lowest' | 'photos'

export interface ReviewQuery {
  subject?: 'camp' | 'product'
  product_id?: string
  sort?: ReviewSort
  rating?: number
  lang?: string
  page?: number
}

/** The reviews block of a product page (rendered with the page, never lazy). */
export interface ProductReviews {
  summary: ReviewSummary
  /** The camp's summary when the product has too few reviews ("Avis sur le camp"). */
  camp: ReviewSummary | null
  page: ReviewPage
  /** `{aggregateRating, review}` for the page's Product node (empty below the threshold). */
  json_ld: Record<string, unknown>
  google: ReviewGoogleLine | null
  policy_url: string
}

export interface ReviewSummaryResponse {
  summary: ReviewSummary
  google: ReviewGoogleLine | null
  policy_url: string
  /** The camp's Campground node (camp summary only). */
  json_ld: Record<string, unknown> | null
}

export type TravellerType = 'solo' | 'couple' | 'family' | 'friends' | 'group' | 'business'
export type ReportReason = 'fake' | 'offensive' | 'personal_data' | 'other'

// ---- The tokenised form ------------------------------------------------------------------------

export type FormState = 'open' | 'completed' | 'expired' | 'closed'

export interface FormPhoto { id: string, status: 'processing' | 'ready' | 'failed' | string, thumb_url: string | null }

export interface FormProduct { id: string, kind: string, name: string, criteria: string[] }

export interface SubmittedReview {
  id: string
  product_id: string | null
  status: string
  rating: number
  sub_ratings: Record<string, number>
  title: string | null
  body: string | null
  traveller_type: TravellerType | null
  display_name: string
  country: string | null
}

export interface ReviewThanks {
  moderation_hours: number
  google_url: string | null
  edit_until: string | null
}

export interface ReviewFormView {
  state: FormState
  locale: string
  guest: { first_name: string, display_name: string, country: string | null }
  experience: { from: string | null, to: string | null, month: string | null }
  criteria: string[]
  products: FormProduct[]
  traveller_types: TravellerType[]
  limits: { title_max: number, body_min: number, body_max: number, product_body_max: number, display_name_max: number }
  photos: { enabled: boolean, max: number, max_bytes: number, items: FormPhoto[] }
  policy_url: string
  edit: { editable: boolean, until: string | null, reviews: SubmittedReview[] }
  thanks: ReviewThanks
}

export interface ReviewSubmission {
  rating: number
  sub_ratings: Record<string, number>
  title: string | null
  body: string
  traveller_type: TravellerType | null
  display_name: string
  country: string | null
  consent: boolean
  /** Honeypot. */
  website: string
  products: { product_id: string, rating: number, body: string | null, sub_ratings: Record<string, number> }[]
  photo_ids: string[]
  locale: string
}
