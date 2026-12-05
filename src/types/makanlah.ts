export type VoteType = "yes" | "no" | "love";

export type KopiMood = "idle" | "listening" | "dizzy" | "ready" | "searching" | "celebrating";

export interface Profile {
  id: string;
  slug?: string;
  name: string;
  avatar_emoji: string;
  hard_constraints: string[] | Record<string, unknown> | string | null;
  halal_tier: string | null;
  soft_prefs: string[] | Record<string, unknown> | string | null;
  role_label?: string;
}

export interface DecisionSignals {
  passive_loop_detected: boolean;
  passive_loop_confidence: number;
  ready_to_suggest: boolean;
  ready_to_suggest_confidence: number;
  wants_hawker: boolean;
  wants_hawker_confidence: number;
  needs_vegetarian?: boolean;
  needs_vegetarian_confidence?: number;
  specific_venue_suggested?: boolean;
  specific_venue_confidence?: number;
  indecision_score: number; // 0..1 normalized
  location_zone: string;
  location_zone_confidence: number;
  budget_tier: string;
  budget_tier_confidence: number;
}

export interface ActiveConstraints {
  hard_constraints: string[];
  location_anchor: string | null;
  budget_max_sgd: number | null;
  vetoed_cuisines: string[];
  desired_vibes: string[];
  passive_loop_detected: boolean;
  ready_to_suggest?: boolean;
  wants_hawker?: boolean;
  needs_vegetarian?: boolean;
  vegetarian_mode?: "none" | "veg_options" | "fully_vegetarian";
  suggested_venue_name?: string | null;
  suggested_venue_vibe?: string | null;
  indecision_score?: number;
  last_analyzed_message_at?: string;
  decisions?: DecisionSignals;
  out_of_zone_note?: string | null;
}

export interface Room {
  id: string;
  name: string;
  member_ids: string[];
  active_constraints: ActiveConstraints | null;
}

export interface Message {
  id: string;
  room_id: string;
  sender_id: string;
  content: string;
  message_type: "text" | "ai_nudge" | "poll";
  created_at: string;
  metadata?: Record<string, unknown> | null;
}

export interface VenueShieldEvent {
  venue_name: string;
  status: "verified_ok" | "needs_swap";
  reason: string;
  cert_number?: string | null;
  swap_options?: PollOption[];
  triggered_by_message_id?: string;
}

export interface HawkerStallSummary {
  stall_name: string;
  unit_no?: string | null;
  cuisine?: string | null;
  is_muis_halal: boolean;
  avg_price_sgd?: number | null;
  signature_dish?: string | null;
}

export interface PollOption {
  id: string;
  name: string;
  badge_type: "muis_verified" | "mixed_hawker" | "maps_grounded";
  badge_label: string;
  address: string;
  postal_code?: string | null;
  lat: number;
  lng: number;
  cuisine: string;
  price_signal: string;
  opening_hours: string;
  vibe_tags: string[];
  why_it_works: string;
  maps_url: string;
  nearest_mrt?: string;
  walking_mins?: number;
  muis_cert_type?: string | null;
  muis_cert_number?: string | null;
  muis_expiry?: string | null;
  is_fully_vegetarian?: boolean;
  has_vegetarian_options?: boolean;
  signature_dishes?: string[];
  hawker_stalls?: HawkerStallSummary[];
  decision_verification?: {
    fits_budget: number; // 0..1 calibrated noul
    respects_vetoes: number; // 0..1 calibrated noul
    group_fit_pct: number; // 0..100 calibrated score
  };
}

export interface Poll {
  id: string;
  room_id: string;
  message_id?: string | null;
  winning_option_id?: string | null;
  options: PollOption[];
  status: "open" | "consensus" | "rerolled" | string;
  created_at?: string;
}

export interface PollVote {
  id?: string;
  poll_id: string;
  user_id: string;
  option_id: string;
  vote: VoteType;
}

export interface MuisEstablishment {
  id: string;
  outlet_name: string;
  address: string;
  postal_code: string | null;
  lat: number;
  lng: number;
  cert_type: string | null;
  cert_number?: string | null;
  expiry_date: string | null;
}

export interface CuratedRestaurant {
  id: string;
  name: string;
  address: string;
  postal_code: string | null;
  demo_zone: string | null;
  lat: number;
  lng: number;
  cuisine: string | null;
  avg_price_sgd: number | null;
  is_muis_halal: boolean;
  halal_status: string | null;
  muis_cert_number: string | null;
  vibes: string[] | null;
  signature_dishes: string[] | null;
  group_fit_notes: string | null;
  muis_verified_as_of: string | null;
  is_fully_vegetarian: boolean;
  has_vegetarian_options: boolean;
}

export interface HawkerStall {
  id: string;
  centre_name: string;
  lat: number;
  lng: number;
  stall_name: string;
  unit_no: string | null;
  cuisine: string | null;
  is_muis_halal: boolean;
  avg_price_sgd: number | null;
  signature_dish: string | null;
}

export interface RoomBootstrapPayload {
  room: Room;
  profiles: Profile[];
  messages: Message[];
  polls: Poll[];
  votes: PollVote[];
  mode: "supabase" | "demo_local";
  hasGoogleMapsKey: boolean;
  hasGeminiKey: boolean;
  muisCount?: number;
}
