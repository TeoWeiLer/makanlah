import { GoogleGenAI } from "@google/genai";
import {
  CACHED_DEMO_POLL_OPTIONS,
  CACHED_DEMO_REROLL_OPTIONS,
  DEFAULT_CONSTRAINTS,
} from "@/lib/demo-fallback";
import {
  buildGoogleMapsPlaceUrl,
  estimateWalkMins,
  haversineKm,
  resolveSgZone,
  SG_ZONES,
} from "@/lib/sg-zones";
import type {
  ActiveConstraints,
  CuratedRestaurant,
  DecisionSignals,
  HawkerStall,
  HawkerStallSummary,
  Message,
  MuisEstablishment,
  PollOption,
  Profile,
  VenueShieldEvent,
} from "@/types/makanlah";

const DECISION_MODEL = "gemini-decision-1";
const EXTRACTION_MODEL = "gemini-3.5-flash-lite";
const RECOMMEND_MODEL = "gemini-4-hydrogen";

export function hasGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.includes("your_gemini"));
}

function getGenAIClient(): GoogleGenAI | null {
  if (!hasGeminiApiKey()) return null;
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
}

function getGenAIBetaClient(): GoogleGenAI | null {
  if (!hasGeminiApiKey()) return null;
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    apiVersion: "v1beta",
  });
}

export function normalizeStringList(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch {
        // fall through to comma split
      }
    }
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => (typeof v === "string" && v.trim() ? `${k}: ${v.trim()}` : k));
  }
  return [];
}

export function extractHardConstraints(
  profiles: Profile[],
  prevConstraints?: ActiveConstraints | null
): string[] {
  const set = new Set<string>();

  for (const prev of prevConstraints?.hard_constraints ?? []) {
    if (prev && prev.trim()) set.add(prev.trim());
  }

  for (const profile of profiles) {
    const list = normalizeStringList(profile.hard_constraints);
    for (const item of list) {
      const lower = item.toLowerCase();
      if (lower.includes("muis") || lower.includes("halal")) {
        set.add("MUIS_HALAL");
      } else if (lower.includes("vegetarian") || lower.includes("vegan")) {
        set.add("VEGETARIAN");
      } else if (lower.includes("pork")) {
        set.add("NO_PORK");
      } else if (lower.includes("beef")) {
        set.add("NO_BEEF");
      } else if (lower.includes("seafood") || lower.includes("shellfish")) {
        set.add("NO_SEAFOOD");
      } else {
        set.add(item);
      }
    }
    if (
      profile.halal_tier &&
      (profile.halal_tier.toLowerCase().includes("muis") ||
        profile.halal_tier.toLowerCase().includes("halal"))
    ) {
      set.add("MUIS_HALAL");
    }
  }

  return Array.from(set);
}

function dedupeCaseInsensitive(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

const ZONE_ID_TO_LABEL: Record<string, string> = {
  bugis: "Bugis",
  cbd_tanjong_pagar: "CBD / Tanjong Pagar",
  orchard: "Orchard",
  city_hall: "City Hall",
};

const BUDGET_TIER_TO_MAX: Record<string, number> = {
  under_15: 15,
  under_25: 25,
  under_40: 40,
};

type VegetarianMode = "none" | "veg_options" | "fully_vegetarian";

interface HeuristicBanterResult {
  location_anchor: string | null;
  location_zone: string;
  budget_max_sgd: number | null;
  budget_tier: string;
  vetoed_cuisines: string[];
  desired_vibes: string[];
  passive_loop_detected: boolean;
  ready_to_suggest: boolean;
  wants_hawker: boolean;
  needs_vegetarian: boolean;
  vegetarian_mode: VegetarianMode;
  suggested_venue_name: string | null;
  suggested_venue_vibe: string | null;
  specific_venue_suggested: boolean;
  indecision_score: number;
}

const KNOWN_SG_VENUES: Array<{ name: string; pattern: RegExp; vibe: string }> = [
  { name: "Swee Choon", pattern: /\bswee\s*choon\b/i, vibe: "dim sum & late-night casual sharing" },
  { name: "Hai Di Lao", pattern: /\b(hai\s*di\s*lao|haidilao|hdl)\b/i, vibe: "lively hotpot & group sharing" },
  { name: "Din Tai Fung", pattern: /\b(din\s*tai\s*fung|dtf)\b/i, vibe: "dumplings & casual Chinese dining" },
  { name: "Genki Sushi", pattern: /\bgenki\s*sushi\b/i, vibe: "casual Japanese quick bites" },
  { name: "Sushiro", pattern: /\bsushiro\b/i, vibe: "casual conveyor sushi" },
  { name: "Ichiban Boshi", pattern: /\bichiban\s*(boshi|sushi)\b/i, vibe: "casual Japanese" },
  { name: "Tim Ho Wan", pattern: /\btim\s*ho\s*wan\b/i, vibe: "dim sum & casual Chinese" },
  { name: "Beauty in the Pot", pattern: /\bbeauty\s*in\s*the\s*pot\b/i, vibe: "collagen hotpot & group sharing" },
  { name: "Putien", pattern: /\bputien\b/i, vibe: "casual Chinese sharing plates" },
  { name: "Song Fa Bak Kut Teh", pattern: /\bsong\s*fa\b/i, vibe: "peppery soup & comforting local Chinese" },
  { name: "Jumbo Seafood", pattern: /\bjumbo\s*seafood\b/i, vibe: "chilli crab & lively seafood feast" },
  { name: "Shake Shack", pattern: /\bshake\s*shack\b/i, vibe: "trendy gourmet burgers" },
  { name: "Five Guys", pattern: /\bfive\s*guys\b/i, vibe: "casual American burgers" },
  { name: "Saizeriya", pattern: /\bsaizeriya\b/i, vibe: "budget casual Italian pasta" },
  { name: "Astons", pattern: /\bastons\b/i, vibe: "casual affordable Western grill" },
  { name: "Monster Curry", pattern: /\bmonster\s*curry\b/i, vibe: "spicy Japanese curry sharing" },
  { name: "Marché", pattern: /\bmarche\b/i, vibe: "European market casual dining" },
  { name: "Pita Bakery", pattern: /\bpita\s*bakery\b/i, vibe: "Mediterranean pita & vegetarian mezze" },
  { name: "All Things Delicious", pattern: /\ball\s*things\s*delicious\b/i, vibe: "cozy Arab Street café & wholesome bowls" },
  { name: "Singapore Zam Zam", pattern: /\bzam\s*zam\b/i, vibe: "iconic spicy murtabak & briyani" },
  { name: "Hjh Maimunah", pattern: /\bhjh\s*maimunah\b/i, vibe: "spicy Michelin Bib nasi padang" },
  { name: "Mackenzie Rex", pattern: /\bmackenzie\s*rex\b/i, vibe: "heritage chicken rice & zi char" },
  { name: "Aladdin Lanzhou Beef Noodles", pattern: /\baladdin\s*lanzhou\b/i, vibe: "spicy hand-pulled noodles" },
  { name: "Swensen's", pattern: /\bswensen'?s\b/i, vibe: "casual Western comfort & desserts" },
  { name: "Poulet", pattern: /\bpoulet\b/i, vibe: "casual French roast chicken bistro" },
  { name: "Tipo", pattern: /\btipo\s*(pasta|pizzeria|strada|osteria)?\b/i, vibe: "trendy artisan pasta" },
  { name: "The Malayan Council", pattern: /\bmalayan\s*council\b/i, vibe: "fusion Malay-Western café" },
  { name: "Working Title", pattern: /\bworking\s*title\b/i, vibe: "hipster Arab Street burger café" },
  { name: "Positano Risto", pattern: /\bpositano\s*risto\b/i, vibe: "cozy Italian pizza & pasta" },
  { name: "Royz et Vous", pattern: /\broyz\s*et\s*vous\b/i, vibe: "cozy specialty café & Western" },
  { name: "4Fingers", pattern: /\b4\s*fingers\b/i, vibe: "crispy Korean fried chicken" },
  { name: "Popeyes", pattern: /\bpopeyes\b/i, vibe: "casual fried chicken" },
  { name: "Stuff'd", pattern: /\bstuff'?d\b/i, vibe: "quick kebabs & burritos" },
];

const GENERIC_NON_VENUE_TERMS = new Set([
  "dim sum",
  "sushi",
  "ramen",
  "japanese",
  "chinese",
  "malay",
  "indian",
  "thai",
  "korean",
  "western",
  "italian",
  "indonesian",
  "mediterranean",
  "vietnamese",
  "mexican",
  "hawker",
  "hawker centre",
  "food court",
  "kopitiam",
  "cafe",
  "café",
  "restaurant",
  "buffet",
  "hotpot",
  "bbq",
  "kbbq",
  "mookata",
  "zi char",
  "nasi padang",
  "nasi lemak",
  "chicken rice",
  "prata",
  "briyani",
  "biryani",
  "pasta",
  "pizza",
  "burger",
  "burgers",
  "noodles",
  "spicy",
  "halal",
  "vegetarian",
  "vegan",
  "anything",
  "anywhere",
  "singapore",
]);

function isGenericTermOrZone(candidate: string): boolean {
  const norm = candidate.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
  if (!norm || norm.length < 3) return true;
  if (GENERIC_NON_VENUE_TERMS.has(norm)) return true;
  for (const z of SG_ZONES) {
    if (
      z.id === norm ||
      z.label.toLowerCase() === norm ||
      z.mrtName.toLowerCase() === norm ||
      z.aliases.some((a) => a.toLowerCase() === norm)
    ) {
      return true;
    }
  }
  return false;
}

function detectHeuristicVenueSuggestion(
  latestText: string
): { name: string; vibe: string } | null {
  if (!latestText.trim()) return null;
  for (const entry of KNOWN_SG_VENUES) {
    if (entry.pattern.test(latestText)) {
      return { name: entry.name, vibe: entry.vibe };
    }
  }
  return null;
}

function runHeuristicBanterAnalysis(textMessages: Message[]): HeuristicBanterResult {
  const combined = textMessages.map((m) => m.content).join("\n");
  const lower = combined.toLowerCase();

  // Location extraction from SG zones
  let locationAnchor: string | null = null;
  let locationZone = "unspecified";
  for (const zone of SG_ZONES) {
    const matchedAlias = zone.aliases.find((alias) => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
    });
    if (matchedAlias) {
      locationAnchor = zone.label;
      locationZone =
        zone.id === "bugis" ||
        zone.id === "cbd_tanjong_pagar" ||
        zone.id === "orchard" ||
        zone.id === "city_hall"
          ? zone.id
          : "other";
      break;
    }
  }

  // Budget extraction (e.g., "$25", "under 25", "below $20", "max 30", "budget 15")
  let budgetMax: number | null = null;
  const budgetPatterns = [
    /(?:under|below|max|cap|within|less than|<=|budget|around|~)\s*\$?\s*(\d{1,3})/gi,
    /\$\s*(\d{1,3})\b/gi,
    /(\d{1,3})\s*(?:sgd|bucks|dollars|pax|per pax)/gi,
  ];
  for (const regex of budgetPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(lower)) !== null) {
      const val = Number(match[1]);
      if (Number.isFinite(val) && val >= 5 && val <= 200) {
        budgetMax = budgetMax === null ? val : Math.min(budgetMax, val);
      }
    }
  }

  let budgetTier = "unspecified";
  if (budgetMax !== null) {
    if (budgetMax <= 15) budgetTier = "under_15";
    else if (budgetMax <= 25) budgetTier = "under_25";
    else if (budgetMax <= 40) budgetTier = "under_40";
    else budgetTier = "flexible";
  } else if (/\b(cheap|budget|broke|save money|kopitiam|hawker)\b/i.test(lower)) {
    budgetTier = "under_15";
  } else if (/\b(any budget|flexible|splurge|treat)\b/i.test(lower)) {
    budgetTier = "flexible";
  }

  // Vetoed cuisines
  const cuisineAliases: Array<{ canonical: string; terms: string[] }> = [
    { canonical: "Japanese", terms: ["japanese", "jap", "sushi", "ramen", "izakaya", "donburi"] },
    { canonical: "Thai", terms: ["thai", "mookata", "tom yum"] },
    { canonical: "Korean", terms: ["korean", "kbbq", "bibimbap"] },
    { canonical: "Chinese", terms: ["chinese", "dim sum", "zi char", "hotpot", "mala"] },
    { canonical: "Western", terms: ["western", "pasta", "pizza", "burger", "steak"] },
    { canonical: "Indian", terms: ["indian", "curry", "prata", "briyani", "biryani"] },
    { canonical: "Malay", terms: ["malay", "nasi padang", "nasi lemak"] },
    { canonical: "Indonesian", terms: ["indonesian", "indo", "ayam penyet"] },
    { canonical: "Fast Food", terms: ["fast food", "mcd", "kfc", "macs"] },
  ];

  const vetoed: string[] = [];
  for (const { canonical, terms } of cuisineAliases) {
    for (const term of terms) {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const vetoRegex = new RegExp(
        `(?:no|not|don'?t want|dont want|sian of|sick of|skip|avoid|anything but|except|just had|had .* yesterday|pass on)\\s+(?:more\\s+)?(?:the\\s+)?${esc}\\b`,
        "i"
      );
      if (vetoRegex.test(lower)) {
        vetoed.push(canonical);
        break;
      }
    }
  }

  // Desired vibes
  const vibeMatchers: Array<{ label: string; regex: RegExp }> = [
    { label: "Spicy", regex: /\b(spicy|shiok|sambal|chilli|chili|fiery|pedas)\b/i },
    { label: "Casual", regex: /\b(casual|chill|relaxed|lepak|laid[- ]?back)\b/i },
    { label: "Trendy", regex: /\b(trendy|aesthetic|hip|vibey|instagrammable|new spot)\b/i },
    { label: "Air-Con", regex: /\b(air[- ]?con|aircon|indoor|cool|too hot)\b/i },
    { label: "Quick", regex: /\b(quick|fast|hungry|starving|short lunch)\b/i },
    { label: "Sharing Plates", regex: /\b(share|sharing|group plates|feast)\b/i },
    { label: "Cozy", regex: /\b(cozy|cosy|quiet|catch up|chat)\b/i },
  ];
  const desiredVibes: string[] = [];
  for (const { label, regex } of vibeMatchers) {
    if (regex.test(lower)) desiredVibes.push(label);
  }

  // Hawker intent
  const wantsHawker =
    /\b(hawker|food court|kopitiam|coffeeshop|coffee shop|cheap eats|maxwell|lau pa sat|old airport)\b/i.test(
      lower
    );

  // Vegetarian intent
  const fullyVegRegex =
    /\b(100%\s*veg|fully\s*veg(?:etarian)?|strictly\s*veg(?:etarian)?|veg(?:etarian)?\s*only|vegan\s*only|pure\s*veg|all[- ]?veg(?:etarian)?|no\s*meat\s*at\s*all)\b/i;
  const vegOptionsRegex =
    /\b(vegetarian|vegan|plant[- ]?based|no\s*meat|veg[- ]?friendly|veg\s*options?|veggie|vege|meatless)\b/i;

  let vegetarianMode: VegetarianMode = "none";
  if (fullyVegRegex.test(lower)) {
    vegetarianMode = "fully_vegetarian";
  } else if (vegOptionsRegex.test(lower)) {
    vegetarianMode = "veg_options";
  }
  const needsVegetarian = vegetarianMode !== "none";

  // Passive loop / Singlish stalling detection
  const passivePatterns = [
    /\banything\s*lah\b/i,
    /\banything\s*(can|also can|is fine|works)\b/i,
    /\bup to (you|u|yall|ya'll|you guys)\b/i,
    /\b(idk|i don'?t know|dunno|no idea)\b/i,
    /\bwhatever\b/i,
    /\b(you|u)\s*(decide|choose|pick)\b/i,
    /\bno preference\b/i,
    /\banywhere\s*(lah|also can|is fine|works)?\b/i,
    /\bi'?m easy\b/i,
    /\bsame\s*lah\b/i,
    /\bcan\s*lah\b/i,
  ];
  let passiveHits = 0;
  for (const msg of textMessages) {
    if (passivePatterns.some((rx) => rx.test(msg.content))) {
      passiveHits += 1;
    }
  }
  const passiveLoopDetected =
    passiveHits >= 2 ||
    (passiveHits >= 1 &&
      textMessages.some((m) =>
        /\b(anything\s*lah|up to you|whatever|you decide|idk)\b/i.test(m.content)
      ));

  let indecisionScore = 0.08;
  if (passiveHits >= 2) indecisionScore = 0.88;
  else if (passiveLoopDetected) indecisionScore = 0.74;
  else if (textMessages.length >= 3) indecisionScore = 0.36;
  else if (textMessages.length >= 1) indecisionScore = 0.18;

  const prefCount =
    (locationAnchor ? 1 : 0) +
    (budgetMax !== null ? 1 : 0) +
    (vetoed.length > 0 ? 1 : 0) +
    (desiredVibes.length > 0 ? 1 : 0) +
    (wantsHawker ? 1 : 0) +
    (needsVegetarian ? 1 : 0);

  const readyToSuggest = passiveLoopDetected || textMessages.length >= 4 || prefCount >= 2;

  const latestMsgContent = textMessages[textMessages.length - 1]?.content ?? "";
  const venueHit = detectHeuristicVenueSuggestion(latestMsgContent);

  return {
    location_anchor: locationAnchor,
    location_zone: locationZone,
    budget_max_sgd: budgetMax,
    budget_tier: budgetTier,
    vetoed_cuisines: dedupeCaseInsensitive(vetoed),
    desired_vibes: dedupeCaseInsensitive(desiredVibes),
    passive_loop_detected: passiveLoopDetected,
    ready_to_suggest: readyToSuggest,
    wants_hawker: wantsHawker,
    needs_vegetarian: needsVegetarian,
    vegetarian_mode: vegetarianMode,
    suggested_venue_name: venueHit?.name ?? null,
    suggested_venue_vibe: venueHit?.vibe ?? null,
    specific_venue_suggested: Boolean(venueHit),
    indecision_score: indecisionScore,
  };
}

function formatSoftPrefs(softPrefs: Profile["soft_prefs"]): string {
  if (!softPrefs) return "";
  if (typeof softPrefs === "object" && !Array.isArray(softPrefs)) {
    const obj = softPrefs as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof obj.bio === "string" && obj.bio.trim()) parts.push(obj.bio.trim());
    if (Array.isArray(obj.favorite_cuisines) && obj.favorite_cuisines.length) {
      parts.push(`likes: ${obj.favorite_cuisines.join(", ")}`);
    }
    if (Array.isArray(obj.vibe_prefs) && obj.vibe_prefs.length) {
      parts.push(`vibes: ${obj.vibe_prefs.join(", ")}`);
    }
    if (typeof obj.typical_budget_sgd === "number" && Number.isFinite(obj.typical_budget_sgd)) {
      parts.push(`typical budget ~$${obj.typical_budget_sgd}`);
    }
    if (parts.length > 0) return parts.join("; ");
  }
  return normalizeStringList(softPrefs).join(", ");
}

function formatProfileSummary(profiles: Profile[]): string {
  return profiles
    .map((p) => {
      const hard = normalizeStringList(p.hard_constraints);
      const soft = formatSoftPrefs(p.soft_prefs);
      return `- ${p.name} (${p.role_label || "Member"}): halal_tier=${p.halal_tier || "None"}, hard_constraints=[${hard.join(", ")}], soft_prefs=[${soft}]`;
    })
    .join("\n");
}

function formatTranscript(messages: Message[], profiles: Profile[]): string {
  const nameById = new Map(profiles.map((p) => [p.id, p.name]));
  return messages
    .map((m) => `${nameById.get(m.sender_id) || m.sender_id}: ${m.content}`)
    .join("\n");
}

function extractTextFromInteraction(interaction: {
  output_text?: string;
  steps?: unknown[];
}): string {
  if (interaction.output_text && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const parts: string[] = [];
  for (const rawStep of interaction.steps ?? []) {
    if (!rawStep || typeof rawStep !== "object") continue;
    const step = rawStep as { type?: unknown; content?: unknown };
    if (step.type === "model_output" && Array.isArray(step.content)) {
      for (const rawBlock of step.content) {
        if (!rawBlock || typeof rawBlock !== "object") continue;
        const block = rawBlock as { type?: unknown; text?: unknown };
        if (block.type === "text" && typeof block.text === "string") {
          parts.push(block.text);
        }
      }
    }
  }
  return parts.join("\n").trim();
}

function parseJsonFromText<T>(raw: string): T | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // fall through
      }
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through
      }
    }
  }
  return null;
}

export async function analyzeChatBanter(
  messages: Message[],
  profiles: Profile[],
  prevConstraints?: ActiveConstraints | null
): Promise<ActiveConstraints> {
  const textMessages = messages.filter((m) => m.message_type === "text").slice(-15);
  const hardConstraints = extractHardConstraints(profiles, prevConstraints);
  const profileNeedsVeg = hardConstraints.includes("VEGETARIAN");
  const lastAnalyzedAt =
    textMessages[textMessages.length - 1]?.created_at ??
    messages[messages.length - 1]?.created_at ??
    new Date().toISOString();

  if (textMessages.length === 0) {
    return {
      ...DEFAULT_CONSTRAINTS,
      hard_constraints: hardConstraints.length > 0 ? hardConstraints : ["MUIS_HALAL"],
      needs_vegetarian: profileNeedsVeg,
      vegetarian_mode: profileNeedsVeg ? "veg_options" : "none",
      last_analyzed_message_at: lastAnalyzedAt,
    };
  }

  const heuristic = runHeuristicBanterAnalysis(textMessages);
  const aiBeta = getGenAIBetaClient();
  const ai = getGenAIClient();

  const latestMessage = textMessages[textMessages.length - 1];
  const latestSpeaker =
    profiles.find((p) => p.id === latestMessage?.sender_id)?.name ||
    latestMessage?.sender_id ||
    "Member";

  const contextInput = [
    "You are analyzing a Singapore friend group chat (Singlish & English) deciding where to eat.",
    "Group Member Profiles:",
    formatProfileSummary(profiles),
    "",
    "Recent Chat Messages (chronological, up to last 15):",
    formatTranscript(textMessages, profiles),
    "",
    `LATEST MESSAGE ONLY (evaluate specific_venue_suggested, suggested_venue_name, and suggested_venue_vibe STRICTLY on this message):`,
    `${latestSpeaker}: ${latestMessage?.content ?? ""}`,
  ].join("\n");

  let decisionSignals: DecisionSignals = {
    passive_loop_detected: heuristic.passive_loop_detected,
    passive_loop_confidence: heuristic.passive_loop_detected ? 0.85 : 0.72,
    ready_to_suggest: heuristic.ready_to_suggest,
    ready_to_suggest_confidence: heuristic.ready_to_suggest ? 0.82 : 0.65,
    wants_hawker: heuristic.wants_hawker,
    wants_hawker_confidence: heuristic.wants_hawker ? 0.85 : 0.75,
    needs_vegetarian: heuristic.needs_vegetarian || profileNeedsVeg,
    needs_vegetarian_confidence: heuristic.needs_vegetarian || profileNeedsVeg ? 0.88 : 0.8,
    specific_venue_suggested: heuristic.specific_venue_suggested,
    specific_venue_confidence: heuristic.specific_venue_suggested ? 0.92 : 0.15,
    indecision_score: heuristic.indecision_score,
    location_zone: heuristic.location_zone,
    location_zone_confidence: heuristic.location_anchor ? 0.85 : 0.6,
    budget_tier: heuristic.budget_tier,
    budget_tier_confidence: heuristic.budget_max_sgd ? 0.85 : 0.6,
  };

  let extractedLocation: string | null = heuristic.location_anchor;
  let extractedBudget: number | null = heuristic.budget_max_sgd;
  let extractedVetoes: string[] = heuristic.vetoed_cuisines;
  let extractedVibes: string[] = heuristic.desired_vibes;
  let extractedVegMode: VegetarianMode = heuristic.vegetarian_mode;
  let extractedVenueName: string | null = heuristic.suggested_venue_name;
  let extractedVenueVibe: string | null = heuristic.suggested_venue_vibe;

  if (aiBeta && ai) {
    const decisionPromise = aiBeta.decisions.create({
      model: DECISION_MODEL,
      input: contextInput,
      questions: {
        passive_loop_detected: {
          type: "noul",
          instructions:
            "Are the friends deferring or stalling in a passive indecision loop (e.g., 'anything lah', 'up to you', 'idk', 'whatever', 'you decide', 'anywhere also can')?",
          criteria: {
            true_description:
              "One or more friends are deferring the decision with passive phrasing like 'anything lah', 'up to you', 'idk', or 'whatever'.",
            false_description:
              "Friends are actively stating clear choices without stalling or deferring.",
          },
        },
        ready_to_suggest: {
          type: "noul",
          instructions:
            "Has the group shared enough meal preferences (location, budget, cuisine preference/veto, dietary need, or vibe) OR reached a point where concrete Singapore venue suggestions would be helpful right now, even without saying 'anything lah'?",
          criteria: {
            true_description:
              "At least two preferences (like area, budget, cuisine veto, vegetarian need, or vibe) are stated, or the group is ready for concrete venue options.",
            false_description:
              "Just an opening greeting or single vague message with almost no meal constraints yet.",
          },
        },
        wants_hawker: {
          type: "noul",
          instructions:
            "Has anyone asked for a hawker centre, food court, kopitiam, or cheap budget eats?",
          criteria: {
            true_description:
              "Chat mentions hawker, food court, kopitiam, cheap eats, or specific hawker centres like Maxwell or Lau Pa Sat.",
            false_description: "No mention of hawker centres, food courts, or kopitiams.",
          },
        },
        needs_vegetarian: {
          type: "noul",
          instructions:
            "Does anyone in the chat or group profiles need vegetarian, vegan, plant-based, veg-friendly, or no-meat food options?",
          criteria: {
            true_description:
              "Someone asks for vegetarian, vegan, plant-based, veg options, veg-only, veggie, or no meat.",
            false_description: "No vegetarian, vegan, or meatless dining requirement mentioned.",
          },
        },
        specific_venue_suggested: {
          type: "noul",
          instructions:
            "Evaluate ONLY the LATEST MESSAGE ONLY section. Does that latest message propose or suggest eating at a specific named restaurant, eatery, cafe, or dining chain (e.g., 'Swee Choon', 'Hai Di Lao', 'Din Tai Fung', 'Genki Sushi', 'Pita Bakery', 'Zam Zam')? Return FALSE for generic food types ('dim sum', 'sushi', 'hawker'), neighborhoods ('Bugis', 'Orchard'), or general budgets/vibes.",
          criteria: {
            true_description:
              "The latest message explicitly names a specific restaurant, cafe, eatery, or food chain.",
            false_description:
              "The latest message only mentions generic cuisines, neighborhoods, budgets, vibes, or stalling phrases without naming a specific venue.",
          },
        },
        indecision_level: {
          type: "score",
          instructions:
            "Rate the group's current level of meal indecision from 0 (decisive) to 3 (stuck in a classic passive 'anything lah' loop).",
          criteria: [
            "0: Decisive and clear, actively narrowing down specific cuisines or places.",
            "1: Early casual brainstorming with some preferences shared.",
            "2: Waffling, vague, or one friend deferring without committing.",
            "3: Stuck in a passive 'anything lah' / 'up to you' / 'idk' loop.",
          ],
        },
        location_zone: {
          type: "choice",
          instructions:
            "Which Singapore dining zone best matches the area requested in the chat?",
          criteria: {
            bugis: "Bugis, Kampong Glam, Arab Street, Haji Lane, Bencoolen, Rochor, Bras Basah",
            cbd_tanjong_pagar:
              "CBD, Tanjong Pagar, Raffles Place, Telok Ayer, Maxwell, Lau Pa Sat, Chinatown, Outram",
            orchard: "Orchard, Somerset, Dhoby Ghaut, ION, 313, Plaza Singapura",
            city_hall: "City Hall, Suntec, Funan, Raffles City, Esplanade, Clarke Quay",
            other:
              "A specific Singapore neighborhood outside the four zones above (e.g. Tampines, Jurong, Bishan, Old Airport Road)",
            unspecified: "No location or neighborhood mentioned yet",
          },
        },
        budget_tier: {
          type: "choice",
          instructions: "Which per-person SGD budget tier matches the chat?",
          criteria: {
            under_15: "Cheap eats or budget cap <= $15 SGD per person",
            under_25: "Casual budget cap between $16 and $25 SGD per person",
            under_40: "Mid-range budget cap between $26 and $40 SGD per person",
            flexible: "Explicitly flexible, splurge, or over $40 SGD",
            unspecified: "No budget mentioned yet",
          },
        },
      },
    });

    const extractPromise = ai.interactions.create({
      model: EXTRACTION_MODEL,
      system_instruction:
        "Extract structured Singapore dining constraints from the friend group chat. Re-derive cleanly from the chat transcript. Return valid JSON matching the schema.",
      input: contextInput,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            location_anchor: {
              type: ["string", "null"],
              description:
                "Specific Singapore neighborhood, MRT, or mall mentioned (e.g. 'Bugis', 'Tanjong Pagar', 'Orchard'), or null if none.",
            },
            budget_max_sgd: {
              type: ["number", "null"],
              description: "Maximum SGD budget per person mentioned in chat, or null if none.",
            },
            vetoed_cuisines: {
              type: "array",
              items: { type: "string" },
              description:
                "Cuisines explicitly rejected or avoided (e.g. ['Japanese']). Empty array if none.",
            },
            desired_vibes: {
              type: "array",
              items: { type: "string" },
              description:
                "Short 1-2 word dining vibes requested (e.g. ['Spicy', 'Casual', 'Trendy', 'Air-Con']).",
            },
            vegetarian_mode: {
              type: "string",
              enum: ["none", "veg_options", "fully_vegetarian"],
              description:
                "'fully_vegetarian' if someone wants a strictly 100% vegetarian/vegan restaurant, 'veg_options' if someone needs vegetarian-friendly options alongside regular dishes, or 'none' if not mentioned.",
            },
            suggested_venue_name: {
              type: ["string", "null"],
              description:
                "Evaluate STRICTLY the LATEST MESSAGE ONLY. If it proposes a specific named restaurant, cafe, or dining chain (e.g. 'Swee Choon', 'Hai Di Lao', 'Din Tai Fung', 'Pita Bakery'), extract its clean venue name; otherwise null. NEVER extract neighborhoods ('Bugis') or generic cuisines ('dim sum', 'sushi', 'hawker').",
            },
            suggested_venue_vibe: {
              type: ["string", "null"],
              description:
                "If suggested_venue_name is non-null, a short 3-6 word description of that venue's cuisine & dining vibe (e.g. 'dim sum & casual late-night', 'lively hotpot sharing'), otherwise null.",
            },
          },
          required: [
            "location_anchor",
            "budget_max_sgd",
            "vetoed_cuisines",
            "desired_vibes",
            "vegetarian_mode",
            "suggested_venue_name",
            "suggested_venue_vibe",
          ],
        },
      },
    });

    const [decisionRes, extractRes] = await Promise.allSettled([decisionPromise, extractPromise]);

    if (decisionRes.status === "fulfilled" && decisionRes.value.answers) {
      const answers = decisionRes.value.answers;
      const passiveAns = answers.passive_loop_detected;
      const readyAns = answers.ready_to_suggest;
      const hawkerAns = answers.wants_hawker;
      const vegAns = answers.needs_vegetarian;
      const venueAns = answers.specific_venue_suggested;
      const indecisionAns = answers.indecision_level;
      const locAns = answers.location_zone;
      const budgetAns = answers.budget_tier;

      const passiveProb =
        passiveAns?.type === "noul" ? passiveAns.noul : heuristic.passive_loop_detected ? 0.85 : 0.1;
      const readyProb =
        readyAns?.type === "noul" ? readyAns.noul : heuristic.ready_to_suggest ? 0.8 : 0.2;
      const hawkerProb =
        hawkerAns?.type === "noul" ? hawkerAns.noul : heuristic.wants_hawker ? 0.85 : 0.1;
      const vegProb =
        vegAns?.type === "noul"
          ? vegAns.noul
          : heuristic.needs_vegetarian || profileNeedsVeg
            ? 0.88
            : 0.1;
      const venueProb =
        venueAns?.type === "noul"
          ? venueAns.noul
          : heuristic.specific_venue_suggested
            ? 0.92
            : 0.1;
      const normIndecision =
        indecisionAns?.type === "score"
          ? Math.min(1, Math.max(0, indecisionAns.score / 3))
          : heuristic.indecision_score;

      decisionSignals = {
        passive_loop_detected: passiveProb >= 0.55 || heuristic.passive_loop_detected,
        passive_loop_confidence:
          passiveAns?.type === "noul" ? Number(passiveAns.confidence.toFixed(2)) : 0.8,
        ready_to_suggest: readyProb >= 0.55 || heuristic.ready_to_suggest,
        ready_to_suggest_confidence:
          readyAns?.type === "noul" ? Number(readyAns.confidence.toFixed(2)) : 0.8,
        wants_hawker: hawkerProb >= 0.55 || heuristic.wants_hawker,
        wants_hawker_confidence:
          hawkerAns?.type === "noul" ? Number(hawkerAns.confidence.toFixed(2)) : 0.8,
        needs_vegetarian: vegProb >= 0.55 || heuristic.needs_vegetarian || profileNeedsVeg,
        needs_vegetarian_confidence:
          vegAns?.type === "noul" ? Number(vegAns.confidence.toFixed(2)) : 0.82,
        specific_venue_suggested: venueProb >= 0.6 || heuristic.specific_venue_suggested,
        specific_venue_confidence:
          venueAns?.type === "noul"
            ? Number(venueAns.noul.toFixed(2))
            : heuristic.specific_venue_suggested
              ? 0.92
              : 0.15,
        indecision_score: Number(normIndecision.toFixed(2)),
        location_zone: locAns?.type === "choice" ? locAns.choice : heuristic.location_zone,
        location_zone_confidence:
          locAns?.type === "choice" ? Number(locAns.confidence.toFixed(2)) : 0.7,
        budget_tier: budgetAns?.type === "choice" ? budgetAns.choice : heuristic.budget_tier,
        budget_tier_confidence:
          budgetAns?.type === "choice" ? Number(budgetAns.confidence.toFixed(2)) : 0.7,
      };
    }

    if (extractRes.status === "fulfilled") {
      const text = extractTextFromInteraction(extractRes.value);
      const parsed = parseJsonFromText<{
        location_anchor?: string | null;
        budget_max_sgd?: number | null;
        vetoed_cuisines?: string[];
        desired_vibes?: string[];
        vegetarian_mode?: VegetarianMode;
        suggested_venue_name?: string | null;
        suggested_venue_vibe?: string | null;
      }>(text);

      if (parsed) {
        if (typeof parsed.location_anchor === "string" && parsed.location_anchor.trim()) {
          extractedLocation = parsed.location_anchor.trim();
        }
        if (
          typeof parsed.budget_max_sgd === "number" &&
          Number.isFinite(parsed.budget_max_sgd) &&
          parsed.budget_max_sgd > 0
        ) {
          extractedBudget = Math.round(parsed.budget_max_sgd);
        }
        if (Array.isArray(parsed.vetoed_cuisines)) {
          extractedVetoes = dedupeCaseInsensitive([
            ...parsed.vetoed_cuisines.filter((v): v is string => typeof v === "string"),
            ...heuristic.vetoed_cuisines,
          ]);
        }
        if (Array.isArray(parsed.desired_vibes)) {
          extractedVibes = dedupeCaseInsensitive([
            ...parsed.desired_vibes.filter((v): v is string => typeof v === "string"),
            ...heuristic.desired_vibes,
          ]).slice(0, 5);
        }
        if (
          parsed.vegetarian_mode === "fully_vegetarian" ||
          parsed.vegetarian_mode === "veg_options" ||
          parsed.vegetarian_mode === "none"
        ) {
          if (parsed.vegetarian_mode === "fully_vegetarian" || heuristic.vegetarian_mode === "fully_vegetarian") {
            extractedVegMode = "fully_vegetarian";
          } else if (parsed.vegetarian_mode === "veg_options" || heuristic.vegetarian_mode === "veg_options") {
            extractedVegMode = "veg_options";
          } else {
            extractedVegMode = "none";
          }
        }
        if (
          typeof parsed.suggested_venue_name === "string" &&
          parsed.suggested_venue_name.trim() &&
          !isGenericTermOrZone(parsed.suggested_venue_name)
        ) {
          extractedVenueName = parsed.suggested_venue_name.trim();
          if (typeof parsed.suggested_venue_vibe === "string" && parsed.suggested_venue_vibe.trim()) {
            extractedVenueVibe = parsed.suggested_venue_vibe.trim();
          }
        }
      }
    }
  }

  // Fallback mapping from Decisions API choices if extraction left location/budget null
  if (!extractedLocation && decisionSignals.location_zone in ZONE_ID_TO_LABEL) {
    extractedLocation = ZONE_ID_TO_LABEL[decisionSignals.location_zone];
  }
  if (extractedBudget === null && decisionSignals.budget_tier in BUDGET_TIER_TO_MAX) {
    extractedBudget = BUDGET_TIER_TO_MAX[decisionSignals.budget_tier];
  }

  // Combine vegetarian signals
  const finalNeedsVegetarian = Boolean(
    decisionSignals.needs_vegetarian || extractedVegMode !== "none" || profileNeedsVeg
  );
  const finalVegMode: VegetarianMode =
    extractedVegMode === "fully_vegetarian"
      ? "fully_vegetarian"
      : finalNeedsVegetarian
        ? "veg_options"
        : "none";

  // Message-count guard: >= 4 text messages always enables ready_to_suggest
  const messageCountReady = textMessages.length >= 4;
  const finalPassiveLoop = decisionSignals.passive_loop_detected;
  const finalReadyToSuggest =
    decisionSignals.ready_to_suggest || finalPassiveLoop || messageCountReady;
  const finalIndecision = finalPassiveLoop
    ? Math.max(decisionSignals.indecision_score, 0.72)
    : decisionSignals.indecision_score;

  decisionSignals = {
    ...decisionSignals,
    needs_vegetarian: finalNeedsVegetarian,
    ready_to_suggest: finalReadyToSuggest,
    ready_to_suggest_confidence: messageCountReady
      ? Math.max(decisionSignals.ready_to_suggest_confidence, 0.92)
      : decisionSignals.ready_to_suggest_confidence,
    indecision_score: Number(finalIndecision.toFixed(2)),
  };

  if (extractedVenueName && isGenericTermOrZone(extractedVenueName)) {
    extractedVenueName = null;
    extractedVenueVibe = null;
  }

  return {
    hard_constraints: hardConstraints.length > 0 ? hardConstraints : ["MUIS_HALAL"],
    location_anchor: extractedLocation,
    budget_max_sgd: extractedBudget,
    vetoed_cuisines: extractedVetoes,
    desired_vibes: extractedVibes,
    passive_loop_detected: finalPassiveLoop,
    ready_to_suggest: finalReadyToSuggest,
    wants_hawker: decisionSignals.wants_hawker,
    needs_vegetarian: finalNeedsVegetarian,
    vegetarian_mode: finalVegMode,
    suggested_venue_name: extractedVenueName,
    suggested_venue_vibe: extractedVenueVibe,
    indecision_score: decisionSignals.indecision_score,
    last_analyzed_message_at: lastAnalyzedAt,
    decisions: decisionSignals,
    out_of_zone_note: prevConstraints?.out_of_zone_note ?? null,
  };
}

function isExcludedVenue(name: string, excludeVenues: string[]): boolean {
  if (!excludeVenues.length) return false;
  const normalized = name.toLowerCase().trim();
  return excludeVenues.some((ex) => {
    const cleanEx = ex.toLowerCase().trim();
    return (
      cleanEx.length > 0 &&
      (normalized === cleanEx || normalized.includes(cleanEx) || cleanEx.includes(normalized))
    );
  });
}

function matchesVetoedCuisine(text: string, vetoes: string[]): boolean {
  if (!vetoes.length) return false;
  const lower = text.toLowerCase();
  return vetoes.some((v) => {
    const token = v.toLowerCase().trim();
    if (!token) return false;
    if (token.includes("jap")) {
      return /\b(jap|japanese|sushi|ramen|izakaya|tempura|udon|tonkatsu|yakitori|donburi|ichiban|genki|sukiya|maki)\b/i.test(
        lower
      );
    }
    return lower.includes(token);
  });
}

function matchesSilentDietaryRestriction(text: string, hardConstraints: string[]): boolean {
  const lower = text.toLowerCase();
  if (
    hardConstraints.includes("NO_SEAFOOD") &&
    /\b(seafood|crab|prawn|fish head|lobster|oyster|clams|shellfish|sotong|ikan bakar)\b/i.test(lower)
  ) {
    return true;
  }
  if (
    hardConstraints.includes("NO_BEEF") &&
    /\b(beef|steak|steakhouse|wagyu|brisket|gyudon|kobe|angus|rendang sapi)\b/i.test(lower)
  ) {
    return true;
  }
  if (
    hardConstraints.includes("NO_PORK") &&
    /\b(pork|bak kut teh|char siew|sio bak|tonkotsu|ramen|bacon|ham|lard|pork ribs)\b/i.test(lower)
  ) {
    return true;
  }
  return false;
}

const VEG_HAWKER_STALL_REGEX =
  /\b(veg|vegetarian|vegan|lei cha|thunder tea|rojak|popiah|tofu|mee siam|prata|thosai|dosa|beancurd|tau huay|gado|yong tau foo|carrot cake)\b/i;

function isVegFriendlyHawkerStall(stall: HawkerStall): boolean {
  return VEG_HAWKER_STALL_REGEX.test(
    `${stall.stall_name} ${stall.cuisine ?? ""} ${stall.signature_dish ?? ""}`
  );
}

function buildMixedHawkerOption(
  hawkerStalls: HawkerStall[],
  zone: ReturnType<typeof resolveSgZone>,
  constraints: ActiveConstraints,
  profiles: Profile[],
  excludeVenues: string[]
): PollOption | null {
  if (!hawkerStalls.length) return null;

  const needsVeg = Boolean(
    constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none")
  );

  const grouped = new Map<
    string,
    { centre_name: string; lat: number; lng: number; stalls: HawkerStall[] }
  >();
  for (const stall of hawkerStalls) {
    if (!stall.centre_name || isExcludedVenue(stall.centre_name, excludeVenues)) continue;
    const existing = grouped.get(stall.centre_name);
    if (existing) {
      existing.stalls.push(stall);
    } else {
      grouped.set(stall.centre_name, {
        centre_name: stall.centre_name,
        lat: Number(stall.lat) || zone.lat,
        lng: Number(stall.lng) || zone.lng,
        stalls: [stall],
      });
    }
  }

  const centres = Array.from(grouped.values()).sort((a, b) => {
    const aHasMuis = a.stalls.some((s) => s.is_muis_halal) ? 0 : 1;
    const bHasMuis = b.stalls.some((s) => s.is_muis_halal) ? 0 : 1;
    if (aHasMuis !== bHasMuis) return aHasMuis - bHasMuis;

    if (needsVeg) {
      const aHasVeg = a.stalls.some(isVegFriendlyHawkerStall) ? 0 : 1;
      const bHasVeg = b.stalls.some(isVegFriendlyHawkerStall) ? 0 : 1;
      if (aHasVeg !== bHasVeg) return aHasVeg - bHasVeg;
    }

    return (
      haversineKm(zone.lat, zone.lng, a.lat, a.lng) - haversineKm(zone.lat, zone.lng, b.lat, b.lng)
    );
  });

  const best = centres[0];
  if (!best) return null;

  const hardConstraints = extractHardConstraints(profiles, constraints);
  const muisStalls = best.stalls.filter(
    (s) =>
      s.is_muis_halal &&
      !matchesSilentDietaryRestriction(
        `${s.stall_name} ${s.cuisine ?? ""} ${s.signature_dish ?? ""}`,
        hardConstraints
      )
  );
  const nonHalalStalls = best.stalls.filter(
    (s) =>
      !s.is_muis_halal &&
      !matchesVetoedCuisine(`${s.stall_name} ${s.cuisine ?? ""}`, constraints.vetoed_cuisines) &&
      !matchesSilentDietaryRestriction(
        `${s.stall_name} ${s.cuisine ?? ""} ${s.signature_dish ?? ""}`,
        hardConstraints
      )
  );
  const vegStalls = best.stalls.filter(isVegFriendlyHawkerStall);
  const hasVegStall = vegStalls.length > 0;

  // Ensure veg-friendly stalls are prioritized into the displayed stall list when veg is needed
  const orderedNonHalal = needsVeg
    ? [
        ...nonHalalStalls.filter(isVegFriendlyHawkerStall),
        ...nonHalalStalls.filter((s) => !isVegFriendlyHawkerStall(s)),
      ]
    : nonHalalStalls;

  const chosenStalls: HawkerStallSummary[] = [
    ...muisStalls.slice(0, 3),
    ...orderedNonHalal.slice(0, 2),
  ].map((s) => ({
    stall_name: s.stall_name,
    unit_no: s.unit_no,
    cuisine: s.cuisine,
    is_muis_halal: s.is_muis_halal,
    avg_price_sgd: s.avg_price_sgd,
    signature_dish: s.signature_dish,
  }));

  const prices = best.stalls
    .map((s) => s.avg_price_sgd)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0);
  const minP = prices.length ? Math.max(4, Math.floor(Math.min(...prices))) : 5;
  const maxP = prices.length ? Math.ceil(Math.max(...prices)) + 2 : 12;
  const distKm = haversineKm(zone.lat, zone.lng, best.lat, best.lng);

  const muisCount = muisStalls.length || 1;
  const muisUnitLower = muisCount === 1 ? "stall" : "stalls";
  const muisUnitTitle = muisCount === 1 ? "Stall" : "Stalls";
  const avgPrice = Math.round((minP + maxP) / 2);

  const whyHawker =
    needsVeg && hasVegStall
      ? `${muisCount} Halal (MUIS) ${muisUnitLower} + veg-friendly stalls under one roof, ~$${avgPrice}/pax.`
      : `${muisCount} Halal (MUIS) ${muisUnitLower} + non-halal favourites under one roof, ~$${avgPrice}/pax.`;

  return {
    id: `opt-hawker-${best.centre_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}`,
    name: best.centre_name,
    badge_type: "mixed_hawker",
    badge_label: "Mixed-Group Hawker",
    address: `${best.centre_name}, Singapore`,
    postal_code: null,
    lat: best.lat,
    lng: best.lng,
    cuisine: hasVegStall
      ? "Mixed Halal + Veg-Friendly Hawker"
      : "Mixed Halal + Non-Halal Hawker",
    price_signal: `$${minP}–$${maxP} / pax`,
    opening_hours: "Open daily · 8:00 AM – 10:00 PM",
    vibe_tags: [
      `${muisCount} Halal (MUIS) ${muisUnitTitle}`,
      hasVegStall ? "Veg-Friendly Stalls" : "Budget Hero",
      "Everyone Wins",
    ],
    why_it_works: whyHawker,
    maps_url: buildGoogleMapsPlaceUrl(best.centre_name, undefined, best.lat, best.lng),
    nearest_mrt: zone.mrtName,
    walking_mins: estimateWalkMins(distKm),
    has_vegetarian_options: hasVegStall,
    is_fully_vegetarian: false,
    hawker_stalls: chosenStalls,
  };
}

interface PlaceCitationInfo {
  name?: string;
  url?: string;
  place_id?: string;
}

function extractPlaceCitations(interaction: { steps?: unknown[] }): PlaceCitationInfo[] {
  const citations: PlaceCitationInfo[] = [];
  for (const rawStep of interaction.steps ?? []) {
    if (!rawStep || typeof rawStep !== "object") continue;
    const step = rawStep as { type?: unknown; content?: unknown; result?: unknown };
    if (step.type === "model_output" && Array.isArray(step.content)) {
      for (const rawBlock of step.content) {
        if (!rawBlock || typeof rawBlock !== "object") continue;
        const block = rawBlock as { type?: unknown; annotations?: unknown };
        if (block.type === "text" && Array.isArray(block.annotations)) {
          for (const rawAnn of block.annotations) {
            if (!rawAnn || typeof rawAnn !== "object") continue;
            const ann = rawAnn as {
              type?: unknown;
              name?: unknown;
              url?: unknown;
              place_id?: unknown;
            };
            if (
              ann.type === "place_citation" &&
              (typeof ann.url === "string" || typeof ann.name === "string")
            ) {
              citations.push({
                name: typeof ann.name === "string" ? ann.name : undefined,
                url: typeof ann.url === "string" ? ann.url : undefined,
                place_id: typeof ann.place_id === "string" ? ann.place_id : undefined,
              });
            }
          }
        }
      }
    } else if (step.type === "google_maps_result" && Array.isArray(step.result)) {
      for (const rawRes of step.result) {
        if (!rawRes || typeof rawRes !== "object") continue;
        const res = rawRes as { places?: unknown };
        if (!Array.isArray(res.places)) continue;
        for (const rawPlace of res.places) {
          if (!rawPlace || typeof rawPlace !== "object") continue;
          const place = rawPlace as { name?: unknown; url?: unknown; place_id?: unknown };
          if (typeof place.url === "string" || typeof place.name === "string") {
            citations.push({
              name: typeof place.name === "string" ? place.name : undefined,
              url: typeof place.url === "string" ? place.url : undefined,
              place_id: typeof place.place_id === "string" ? place.place_id : undefined,
            });
          }
        }
      }
    }
  }
  return citations;
}

function findMatchingCitationUrl(
  venueName: string,
  citations: PlaceCitationInfo[]
): string | null {
  const norm = venueName.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const tokens = norm.split(/\s+/).filter((t) => t.length > 2);
  for (const cite of citations) {
    if (!cite.url || !cite.name) continue;
    const cNorm = cite.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
    if (cNorm.includes(norm) || norm.includes(cNorm)) {
      return cite.url;
    }
    const overlap = tokens.filter((t) => cNorm.includes(t)).length;
    if (tokens.length >= 2 && overlap >= Math.min(2, tokens.length)) {
      return cite.url;
    }
  }
  return null;
}

function buildFallbackOptionFromCuratedRow(
  row: CuratedRestaurant,
  zone: ReturnType<typeof resolveSgZone>,
  constraints: ActiveConstraints,
  profiles: Profile[]
): PollOption {
  const distKm = haversineKm(zone.lat, zone.lng, row.lat, row.lng);
  const memberNames = profiles.map((p) => p.name).join(", ") || "Wei Lin, Marcus & Priya";
  const priceText =
    typeof row.avg_price_sgd === "number" && Number.isFinite(row.avg_price_sgd)
      ? `~$${Math.round(row.avg_price_sgd)} / pax`
      : constraints.budget_max_sgd
        ? `$12–$${Math.min(constraints.budget_max_sgd, 24)} / pax`
        : "$14–$24 / pax";

  const vibeTags = dedupeCaseInsensitive([
    ...(Array.isArray(row.vibes) ? row.vibes : []),
    ...(row.is_fully_vegetarian ? ["100% Vegetarian"] : row.has_vegetarian_options ? ["Veg Options"] : []),
    zone.label,
  ]).slice(0, 3);

  const vegNote = row.is_fully_vegetarian
    ? "100% vegetarian menu"
    : row.has_vegetarian_options
      ? "solid vegetarian options"
      : "crowd-pleasing menu";

  return {
    id: `opt-curated-${row.id.slice(0, 12)}`,
    name: row.name,
    badge_type: row.is_muis_halal ? "muis_verified" : "maps_grounded",
    badge_label: row.is_muis_halal ? "Halal · MUIS Certified" : "Curated Pick",
    address: row.address,
    postal_code: row.postal_code,
    lat: row.lat,
    lng: row.lng,
    cuisine: row.cuisine || (row.is_muis_halal ? "Halal (MUIS Certified)" : "Singapore Dining"),
    price_signal: priceText,
    opening_hours: "Open daily · 11:00 AM – 10:00 PM",
    vibe_tags: vibeTags.length > 0 ? vibeTags : ["Halal (MUIS)", zone.label],
    why_it_works:
      row.group_fit_notes && row.group_fit_notes.trim().length <= 105
        ? row.group_fit_notes.trim()
        : `${row.is_muis_halal ? "Halal (MUIS certified)" : "Curated"} ${row.cuisine || "spot"} near ${zone.label} with ${vegNote}, ${priceText}.`,
    maps_url: buildGoogleMapsPlaceUrl(row.name, row.address, row.lat, row.lng),
    nearest_mrt: zone.mrtName,
    walking_mins: estimateWalkMins(distKm),
    muis_cert_type: row.halal_status || (row.is_muis_halal ? "Eating Establishment" : null),
    muis_cert_number: row.muis_cert_number,
    muis_expiry: row.muis_verified_as_of,
    is_fully_vegetarian: row.is_fully_vegetarian,
    has_vegetarian_options: row.has_vegetarian_options,
    signature_dishes:
      Array.isArray(row.signature_dishes) && row.signature_dishes.length > 0
        ? row.signature_dishes.slice(0, 4)
        : undefined,
  };
}

function buildFallbackOptionFromMuisRow(
  row: MuisEstablishment,
  zone: ReturnType<typeof resolveSgZone>,
  constraints: ActiveConstraints,
  profiles: Profile[]
): PollOption {
  const distKm = haversineKm(zone.lat, zone.lng, row.lat, row.lng);
  const memberNames = profiles.map((p) => p.name).join(", ") || "Wei Lin, Marcus & Priya";
  const budgetNote = constraints.budget_max_sgd
    ? `fits under the $${constraints.budget_max_sgd} cap`
    : "great casual group value";

  return {
    id: `opt-muis-${row.id.slice(0, 12)}`,
    name: row.outlet_name,
    badge_type: "muis_verified",
    badge_label: "Halal · MUIS Certified",
    address: row.address,
    postal_code: row.postal_code,
    lat: row.lat,
    lng: row.lng,
    cuisine: row.cert_type || "Halal (MUIS Certified)",
    price_signal: constraints.budget_max_sgd
      ? `$12–$${Math.min(constraints.budget_max_sgd, 24)} / pax`
      : "$14–$24 / pax",
    opening_hours: "Open daily · 11:00 AM – 10:00 PM",
    vibe_tags: dedupeCaseInsensitive([
      "Halal (MUIS)",
      ...(constraints.desired_vibes.slice(0, 2) || []),
      zone.label,
    ]).slice(0, 3),
    why_it_works: `Halal (MUIS certified) spot near ${zone.label}, ${budgetNote}.`,
    maps_url: buildGoogleMapsPlaceUrl(row.outlet_name, row.address, row.lat, row.lng),
    nearest_mrt: zone.mrtName,
    walking_mins: estimateWalkMins(distKm),
    muis_cert_type: row.cert_type,
    muis_cert_number: row.cert_number ?? null,
    muis_expiry: row.expiry_date,
  };
}

async function attachDecisionVerification(
  options: PollOption[],
  constraints: ActiveConstraints,
  profiles: Profile[]
): Promise<PollOption[]> {
  const aiBeta = getGenAIBetaClient();
  const needsVeg = Boolean(
    constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none")
  );
  const vegMode = constraints.vegetarian_mode ?? (needsVeg ? "veg_options" : "none");

  if (!aiBeta) {
    return options.map((opt, idx) => {
      const vegBonus = needsVeg
        ? opt.is_fully_vegetarian
          ? 3
          : opt.has_vegetarian_options
            ? 1
            : -12
        : 0;
      return {
        ...opt,
        decision_verification: opt.decision_verification ?? {
          fits_budget: opt.badge_type === "mixed_hawker" ? 0.98 : 0.91 - idx * 0.02,
          respects_vetoes: matchesVetoedCuisine(
            `${opt.name} ${opt.cuisine}`,
            constraints.vetoed_cuisines
          )
            ? 0.15
            : 0.98,
          group_fit_pct: Math.min(99, Math.max(70, 94 - idx * 2 + vegBonus)),
        },
      };
    });
  }

  const profileSummary = formatProfileSummary(profiles);
  const constraintSummary = JSON.stringify({
    hard_constraints: constraints.hard_constraints,
    location_anchor: constraints.location_anchor,
    budget_max_sgd: constraints.budget_max_sgd,
    vetoed_cuisines: constraints.vetoed_cuisines,
    desired_vibes: constraints.desired_vibes,
    wants_hawker: constraints.wants_hawker,
    needs_vegetarian: needsVeg,
    vegetarian_mode: vegMode,
  });

  const results = await Promise.allSettled(
    options.map(async (opt) => {
      const hawkerNote =
        opt.badge_type === "mixed_hawker"
          ? opt.has_vegetarian_options
            ? "Note: This is a multi-stall Singapore hawker centre where each diner orders independently at shared tables — it has MUIS-certified halal stalls for halal diners AND dedicated vegetarian-friendly stalls (e.g. Thunder Tea Rice / Lei Cha / Rojak / Popiah / vegetarian options) for vegetarian diners."
            : "Note: This is a multi-stall Singapore hawker centre where each diner orders independently at shared tables, with MUIS-certified halal stalls alongside regular hawker stalls (plus typical Singapore hawker vegetarian/meatless choices)."
          : "";

      const input = [
        "Evaluate how well this candidate Singapore dining venue fits the friend group's constraints.",
        "Group Profiles:",
        profileSummary,
        `Active Constraints: ${constraintSummary}`,
        hawkerNote,
        "",
        "Candidate Venue:",
        JSON.stringify({
          name: opt.name,
          badge_type: opt.badge_type,
          cuisine: opt.cuisine,
          price_signal: opt.price_signal,
          address: opt.address,
          vibe_tags: opt.vibe_tags,
          why_it_works: opt.why_it_works,
          muis_cert_type: opt.muis_cert_type,
          muis_cert_number: opt.muis_cert_number,
          is_fully_vegetarian: opt.is_fully_vegetarian,
          has_vegetarian_options: opt.has_vegetarian_options,
          signature_dishes: opt.signature_dishes,
          hawker_stalls: opt.hawker_stalls,
        }),
      ]
        .filter(Boolean)
        .join("\n");

      const questions: Record<
        string,
        | {
            type: "noul";
            instructions: string;
            criteria: { true_description: string; false_description: string };
          }
        | {
            type: "score";
            instructions: string;
            criteria: string[];
          }
      > = {
        fits_budget: {
          type: "noul",
          instructions:
            "Does this venue comfortably fit the group's stated per-person SGD budget (or reasonable casual dining budget if unspecified)?",
          criteria: {
            true_description: "Price signal is within or below the group's budget cap.",
            false_description: "Expected spend clearly exceeds the stated budget cap.",
          },
        },
        respects_vetoes: {
          type: "noul",
          instructions:
            "Does this venue avoid all vetoed cuisines AND honor every member's hard dietary constraint (including MUIS Halal via MUIS restaurant or MUIS hawker stalls)?",
          criteria: {
            true_description: "No vetoed cuisines and full hard-constraint compliance.",
            false_description: "Violates a vetoed cuisine or lacks MUIS halal compliance.",
          },
        },
        group_fit_score: {
          type: "score",
          instructions:
            "Rate overall group fit across Wei Lin, Marcus & Priya (location convenience, vibe match, dietary & vegetarian safety, budget) from 0 to 3.",
          criteria: [
            "0: Poor fit or breaks key preferences.",
            "1: Mediocre fit, misses multiple preferences.",
            "2: Good fit for most of the group.",
            "3: Excellent consensus pick that delights everyone in the group.",
          ],
        },
      };

      if (needsVeg) {
        questions.fits_vegetarian = {
          type: "noul",
          instructions:
            vegMode === "fully_vegetarian"
              ? "Is this venue strictly 100% vegetarian/vegan or strongly aligned with a strict vegetarian request?"
              : "Does this venue offer solid vegetarian-friendly dishes so vegetarian diners have real main choices?",
          criteria: {
            true_description:
              "Venue is fully vegetarian or verified to have clear vegetarian menu options.",
            false_description: "Venue is meat-heavy with poor or unverified vegetarian options.",
          },
        };
      }

      const res = await aiBeta.decisions.create({
        model: DECISION_MODEL,
        input,
        questions,
      });

      const fitsAns = res.answers?.fits_budget;
      const vetoesAns = res.answers?.respects_vetoes;
      const fitScoreAns = res.answers?.group_fit_score;
      const fitsVegAns = res.answers?.fits_vegetarian;

      const fitsBudget = fitsAns?.type === "noul" ? Number(fitsAns.noul.toFixed(2)) : 0.92;
      const respectsVetoes = vetoesAns?.type === "noul" ? Number(vetoesAns.noul.toFixed(2)) : 0.97;
      const rawScore = fitScoreAns?.type === "score" ? fitScoreAns.score : 2.7;
      let basePct = (rawScore / 3) * 100;

      if (needsVeg && fitsVegAns?.type === "noul") {
        // Factor calibrated fits_vegetarian into group_fit_pct
        basePct = basePct * 0.78 + fitsVegAns.noul * 100 * 0.22;
      }

      const groupFitPct = Math.round(Math.min(100, Math.max(0, basePct)));

      return {
        ...opt,
        decision_verification: {
          fits_budget: fitsBudget,
          respects_vetoes: respectsVetoes,
          group_fit_pct: groupFitPct,
        },
      };
    })
  );

  return results.map((res, idx) => {
    if (res.status === "fulfilled") return res.value;
    const opt = options[idx];
    return {
      ...opt,
      decision_verification: opt.decision_verification ?? {
        fits_budget: 0.91,
        respects_vetoes: 0.98,
        group_fit_pct: Math.max(85, 94 - idx * 2),
      },
    };
  });
}

interface HydrogenRecommendationItem {
  candidate_id?: string;
  muis_id?: string;
  name: string;
  cuisine?: string;
  price_signal?: string;
  opening_hours?: string;
  vibe_tags?: string[];
  why_it_works?: string;
  maps_url?: string;
  nearest_mrt?: string;
  walking_mins?: number;
  address?: string;
  lat?: number;
  lng?: number;
}

export async function recommendVerifiedSpots(params: {
  constraints: ActiveConstraints;
  profiles: Profile[];
  curatedRestaurants?: CuratedRestaurant[];
  muisCandidates: MuisEstablishment[];
  hawkerStalls: HawkerStall[];
  excludeVenues?: string[];
  outOfZoneNote?: string | null;
}): Promise<PollOption[]> {
  const {
    constraints,
    profiles,
    curatedRestaurants = [],
    muisCandidates,
    hawkerStalls,
    excludeVenues = [],
    outOfZoneNote = null,
  } = params;

  const zone = resolveSgZone(constraints.location_anchor, constraints.decisions?.location_zone);
  const hardConstraints = extractHardConstraints(profiles, constraints);
  const isMuisLocked = hardConstraints.some(
    (c) => c.toUpperCase().includes("MUIS") || c.toUpperCase().includes("HALAL")
  );
  const needsVegetarian = Boolean(
    constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none") ||
      hardConstraints.includes("VEGETARIAN")
  );
  const vegetarianMode: VegetarianMode =
    constraints.vegetarian_mode && constraints.vegetarian_mode !== "none"
      ? constraints.vegetarian_mode
      : needsVegetarian
        ? "veg_options"
        : "none";

  // Don't force a non-vegetarian hawker card if user asked for strictly 100% vegetarian
  const includeHawker =
    vegetarianMode !== "fully_vegetarian" &&
    ((constraints.budget_max_sgd !== null && constraints.budget_max_sgd <= 25) ||
      Boolean(constraints.wants_hawker) ||
      constraints.decisions?.budget_tier === "under_15" ||
      constraints.decisions?.budget_tier === "under_25");

  const hawkerOption = includeHawker
    ? buildMixedHawkerOption(hawkerStalls, zone, constraints, profiles, excludeVenues)
    : null;

  const targetRestaurantCount = hawkerOption ? 2 : 3;

  // 1. Filter & prioritize curated_restaurants first
  const filteredCurated = curatedRestaurants
    .filter((r) => !isExcludedVenue(r.name, excludeVenues))
    .filter((r) => (!isMuisLocked ? true : r.is_muis_halal))
    .filter((r) => (!needsVegetarian ? true : r.is_fully_vegetarian || r.has_vegetarian_options))
    .sort((a, b) => {
      if (vegetarianMode === "fully_vegetarian") {
        const aFull = a.is_fully_vegetarian ? 0 : 1;
        const bFull = b.is_fully_vegetarian ? 0 : 1;
        if (aFull !== bFull) return aFull - bFull;
      }
      if (constraints.budget_max_sgd !== null) {
        const aInBudget = a.avg_price_sgd !== null && a.avg_price_sgd <= constraints.budget_max_sgd ? 0 : 1;
        const bInBudget = b.avg_price_sgd !== null && b.avg_price_sgd <= constraints.budget_max_sgd ? 0 : 1;
        if (aInBudget !== bInBudget) return aInBudget - bInBudget;
      }
      return (
        haversineKm(zone.lat, zone.lng, a.lat, a.lng) -
        haversineKm(zone.lat, zone.lng, b.lat, b.lng)
      );
    });

  const nonVetoedCurated = filteredCurated.filter(
    (r) =>
      !matchesVetoedCuisine(`${r.name} ${r.cuisine ?? ""}`, constraints.vetoed_cuisines) &&
      !matchesSilentDietaryRestriction(
        `${r.name} ${r.cuisine ?? ""} ${(r.signature_dishes ?? []).join(" ")}`,
        hardConstraints
      )
  );
  const curatedPool =
    nonVetoedCurated.length >= targetRestaurantCount ? nonVetoedCurated : filteredCurated;

  // 2. Supplement with muis_establishments (deduped against curated names)
  const curatedNameSet = new Set(curatedPool.map((c) => c.name.toLowerCase().trim()));
  const filteredMuis = muisCandidates
    .filter((row) => !isExcludedVenue(row.outlet_name, excludeVenues))
    .filter((row) => !curatedNameSet.has(row.outlet_name.toLowerCase().trim()));
  const nonVetoedMuis = filteredMuis.filter(
    (row) =>
      !matchesVetoedCuisine(`${row.outlet_name} ${row.cert_type ?? ""}`, constraints.vetoed_cuisines) &&
      !matchesSilentDietaryRestriction(`${row.outlet_name} ${row.cert_type ?? ""}`, hardConstraints)
  );
  const muisPool = nonVetoedMuis.length >= targetRestaurantCount ? nonVetoedMuis : filteredMuis;

  const ai = getGenAIClient();
  const selectedOptions: PollOption[] = [];

  // Prefer curatedPool + muisPool combined shortlist whenever we have DB rows
  const hasVerifiedPool = curatedPool.length > 0 || (isMuisLocked && muisPool.length > 0);

  if (hasVerifiedPool) {
    // If vegetarian is requested and we have plenty of verified veg-friendly curated restaurants,
    // keep the shortlist tightly focused on those curated options (supplementing with MUIS rows only if needed)
    const curatedShortlist = curatedPool.slice(0, 18).map((r) => ({
      candidate_id: `curated:${r.id}`,
      source: "curated_verified",
      name: r.name,
      address: r.address,
      postal_code: r.postal_code,
      cuisine: r.cuisine,
      avg_price_sgd: r.avg_price_sgd,
      is_muis_halal: r.is_muis_halal,
      muis_cert_number: r.muis_cert_number,
      is_fully_vegetarian: r.is_fully_vegetarian,
      has_vegetarian_options: r.has_vegetarian_options,
      vibes: r.vibes,
      signature_dishes: r.signature_dishes,
      group_fit_notes: r.group_fit_notes,
      distance_km: Number(haversineKm(zone.lat, zone.lng, r.lat, r.lng).toFixed(2)),
    }));

    const supplementLimit =
      needsVegetarian && curatedPool.length >= targetRestaurantCount ? 4 : 12;
    const muisShortlist = muisPool.slice(0, supplementLimit).map((row) => ({
      candidate_id: `muis:${row.id}`,
      source: "muis_registry",
      name: row.outlet_name,
      address: row.address,
      postal_code: row.postal_code,
      cert_type: row.cert_type,
      muis_cert_number: row.cert_number ?? null,
      expiry_date: row.expiry_date,
      distance_km: Number(haversineKm(zone.lat, zone.lng, row.lat, row.lng).toFixed(2)),
    }));

    const combinedShortlist = [...curatedShortlist, ...muisShortlist];

    if (ai && combinedShortlist.length > 0) {
      try {
        const memberNames = profiles.map((p) => p.name).join(", ") || "Wei Lin, Marcus & Priya";
        const vegInstruction = needsVegetarian
          ? vegetarianMode === "fully_vegetarian"
            ? "VEGETARIAN RULE: Prioritize candidates with is_fully_vegetarian=true (or strong vegetarian menus if fewer exist)."
            : "VEGETARIAN RULE: Every selected spot MUST support vegetarian diners (prefer curated_verified candidates with is_fully_vegetarian=true or has_vegetarian_options=true)."
          : "";

        const extraSilentRules = hardConstraints
          .filter((c) => c === "NO_PORK" || c === "NO_BEEF" || c === "NO_SEAFOOD")
          .map((c) => c.replace("_", " "));
        const silentDietaryInstruction =
          extraSilentRules.length > 0
            ? `SILENT DIETARY REQUIREMENTS: Avoid venues centered on ${extraSilentRules.join(", ")} (ensure suitable non-restricted mains exist for everyone).`
            : "";

        const prompt = [
          `You are MakanLah, a Singapore dining guide helping ${memberNames} pick a meal near ${zone.label}.`,
          isMuisLocked
            ? `CRITICAL RULE: Because a member requires MUIS-Certified Halal, you MUST select EXACTLY ${targetRestaurantCount} outlets STRICTLY from the verified shortlist below. NEVER invent or substitute outlets outside the provided list.`
            : `Select EXACTLY ${targetRestaurantCount} outlets STRICTLY from the verified shortlist below.`,
          vegInstruction,
          silentDietaryInstruction,
          "Prefer `curated_verified` entries when they fit location, budget, and vibes closely, and supplement from `muis_registry` if a closer/better MUIS match exists.",
          outOfZoneNote ? `Note: ${outOfZoneNote}` : "",
          "",
          "Group Profiles:",
          formatProfileSummary(profiles),
          "",
          "Active Constraints:",
          JSON.stringify({
            hard_constraints: hardConstraints,
            location_anchor: constraints.location_anchor || zone.label,
            budget_max_sgd: constraints.budget_max_sgd,
            vetoed_cuisines: constraints.vetoed_cuisines,
            desired_vibes: constraints.desired_vibes,
            needs_vegetarian: needsVegetarian,
            vegetarian_mode: vegetarianMode,
          }),
          "",
          "Verified Candidate Shortlist (pick ONLY from these candidate_id entries):",
          JSON.stringify(combinedShortlist, null, 2),
          "",
          "Use Google Maps grounding to verify each selected outlet's live opening hours, typical per-person SGD price signal, cuisine, nearest MRT, and real vibe.",
          "STYLE RULE FOR why_it_works: Write 1 ultra-concise, plain, scannable sentence (MAXIMUM 15-18 words). Refer to halal certification as 'Halal (MUIS certified)' so everyone understands it. NEVER write a paragraph. NEVER mention 'Kopi' or 'loop'.",
          `Return ONLY a JSON object with key "recommendations" containing an array of ${targetRestaurantCount} items:`,
          `{`,
          `  "recommendations": [`,
          `    {`,
          `      "candidate_id": "exact candidate_id from the shortlist (e.g. curated:... or muis:...)",`,
          `      "name": "exact name from the shortlist",`,
          `      "cuisine": "concise cuisine label",`,
          `      "price_signal": "$12–$20 / pax",`,
          `      "opening_hours": "Open daily · 11:00 AM – 10:00 PM",`,
          `      "vibe_tags": ["Tag 1", "Tag 2", "Tag 3"],`,
          `      "why_it_works": "One crisp sentence (max 16 words) on why it fits everyone.",`,
          `      "nearest_mrt": "Bugis MRT",`,
          `      "walking_mins": 5,`,
          `      "maps_url": "Google Maps URL if grounded"`,
          `    }`,
          `  ]`,
          `}`,
        ]
          .filter(Boolean)
          .join("\n");

        const interaction = await ai.interactions.create({
          model: RECOMMEND_MODEL,
          input: prompt,
          tools: [
            {
              type: "google_maps",
              latitude: zone.lat,
              longitude: zone.lng,
            },
          ],
        });

        const citations = extractPlaceCitations(interaction);
        const text = extractTextFromInteraction(interaction);
        const parsed = parseJsonFromText<{ recommendations?: HydrogenRecommendationItem[] }>(text);

        const usedIds = new Set<string>();
        for (const item of parsed?.recommendations ?? []) {
          if (selectedOptions.length >= targetRestaurantCount) break;
          const rawId = (item.candidate_id || item.muis_id || "").trim();
          const normName = (item.name || "").toLowerCase().trim();

          // Try matching curated_restaurants first
          const matchedCurated =
            curatedPool.find((r) => rawId === `curated:${r.id}` || rawId === r.id) ||
            curatedPool.find(
              (r) =>
                r.name.toLowerCase().trim() === normName ||
                (normName.length > 3 && r.name.toLowerCase().includes(normName))
            );

          if (matchedCurated && !usedIds.has(`curated:${matchedCurated.id}`)) {
            usedIds.add(`curated:${matchedCurated.id}`);
            const distKm = haversineKm(zone.lat, zone.lng, matchedCurated.lat, matchedCurated.lng);
            const citedUrl = findMatchingCitationUrl(matchedCurated.name, citations);
            const safeMapsUrl =
              citedUrl ||
              (item.maps_url && item.maps_url.startsWith("https://")
                ? item.maps_url
                : buildGoogleMapsPlaceUrl(
                    matchedCurated.name,
                    matchedCurated.address,
                    matchedCurated.lat,
                    matchedCurated.lng
                  ));

            const defaultPrice =
              typeof matchedCurated.avg_price_sgd === "number" &&
              Number.isFinite(matchedCurated.avg_price_sgd)
                ? `~$${Math.round(matchedCurated.avg_price_sgd)} / pax`
                : "$14–$24 / pax";

            selectedOptions.push({
              id: `opt-curated-${matchedCurated.id.slice(0, 12)}`,
              name: matchedCurated.name,
              badge_type: matchedCurated.is_muis_halal ? "muis_verified" : "maps_grounded",
              badge_label: matchedCurated.is_muis_halal ? "Halal · MUIS Certified" : "Curated Pick",
              // Preserve exact DB fields!
              address: matchedCurated.address,
              postal_code: matchedCurated.postal_code,
              lat: matchedCurated.lat,
              lng: matchedCurated.lng,
              cuisine:
                item.cuisine?.trim() ||
                matchedCurated.cuisine ||
                (matchedCurated.is_muis_halal ? "Halal (MUIS Certified)" : "Singapore Dining"),
              price_signal: item.price_signal?.trim() || defaultPrice,
              opening_hours: item.opening_hours?.trim() || "Open · 11:00 AM – 10:00 PM",
              vibe_tags:
                Array.isArray(item.vibe_tags) && item.vibe_tags.length > 0
                  ? item.vibe_tags.slice(0, 3).map(String)
                  : Array.isArray(matchedCurated.vibes) && matchedCurated.vibes.length > 0
                    ? matchedCurated.vibes.slice(0, 3)
                    : ["Halal (MUIS)", zone.label, "Group Friendly"],
              why_it_works:
                item.why_it_works?.trim() ||
                (matchedCurated.group_fit_notes && matchedCurated.group_fit_notes.trim().length <= 105
                  ? matchedCurated.group_fit_notes.trim()
                  : `${matchedCurated.is_muis_halal ? "Halal (MUIS certified)" : "Curated"} ${matchedCurated.cuisine || "spot"} near ${zone.label}, ${defaultPrice}.`),
              maps_url: safeMapsUrl,
              nearest_mrt: item.nearest_mrt?.trim() || zone.mrtName,
              walking_mins:
                typeof item.walking_mins === "number" && Number.isFinite(item.walking_mins)
                  ? Math.max(1, Math.round(item.walking_mins))
                  : estimateWalkMins(distKm),
              muis_cert_type:
                matchedCurated.halal_status ||
                (matchedCurated.is_muis_halal ? "Eating Establishment" : null),
              muis_cert_number: matchedCurated.muis_cert_number,
              muis_expiry: matchedCurated.muis_verified_as_of,
              is_fully_vegetarian: matchedCurated.is_fully_vegetarian,
              has_vegetarian_options: matchedCurated.has_vegetarian_options,
              signature_dishes:
                Array.isArray(matchedCurated.signature_dishes) &&
                matchedCurated.signature_dishes.length > 0
                  ? matchedCurated.signature_dishes.slice(0, 4)
                  : undefined,
            });
            continue;
          }

          // Otherwise match muis_establishments
          const matchedMuis =
            muisPool.find((r) => rawId === `muis:${r.id}` || rawId === r.id) ||
            muisPool.find(
              (r) =>
                r.outlet_name.toLowerCase().trim() === normName ||
                (normName.length > 3 && r.outlet_name.toLowerCase().includes(normName))
            );

          if (!matchedMuis || usedIds.has(`muis:${matchedMuis.id}`)) continue;
          usedIds.add(`muis:${matchedMuis.id}`);

          const distKm = haversineKm(zone.lat, zone.lng, matchedMuis.lat, matchedMuis.lng);
          const citedUrl = findMatchingCitationUrl(matchedMuis.outlet_name, citations);
          const safeMapsUrl =
            citedUrl ||
            (item.maps_url && item.maps_url.startsWith("https://")
              ? item.maps_url
              : buildGoogleMapsPlaceUrl(
                  matchedMuis.outlet_name,
                  matchedMuis.address,
                  matchedMuis.lat,
                  matchedMuis.lng
                ));

          selectedOptions.push({
            id: `opt-muis-${matchedMuis.id.slice(0, 12)}`,
            name: matchedMuis.outlet_name,
            badge_type: "muis_verified",
            badge_label: "Halal · MUIS Certified",
            address: matchedMuis.address,
            postal_code: matchedMuis.postal_code,
            lat: matchedMuis.lat,
            lng: matchedMuis.lng,
            cuisine: item.cuisine?.trim() || matchedMuis.cert_type || "Halal (MUIS Certified)",
            price_signal: item.price_signal?.trim() || "$14–$24 / pax",
            opening_hours: item.opening_hours?.trim() || "Open · 11:00 AM – 10:00 PM",
            vibe_tags:
              Array.isArray(item.vibe_tags) && item.vibe_tags.length > 0
                ? item.vibe_tags.slice(0, 3).map(String)
                : ["Halal (MUIS)", zone.label, "Group Friendly"],
            why_it_works:
              item.why_it_works?.trim() ||
              `Halal (MUIS certified) spot near ${zone.label} fitting the group's budget and vibes.`,
            maps_url: safeMapsUrl,
            nearest_mrt: item.nearest_mrt?.trim() || zone.mrtName,
            walking_mins:
              typeof item.walking_mins === "number" && Number.isFinite(item.walking_mins)
                ? Math.max(1, Math.round(item.walking_mins))
                : estimateWalkMins(distKm),
            muis_cert_type: matchedMuis.cert_type,
            muis_cert_number: matchedMuis.cert_number ?? null,
            muis_expiry: matchedMuis.expiry_date,
          });
        }
      } catch (err) {
        console.error("[MakanLah] gemini-4-hydrogen recommendation failed, falling back:", err);
      }
    }

    // Top up deterministically: curatedPool FIRST, then muisPool
    const chosenNames = new Set(selectedOptions.map((o) => o.name.toLowerCase().trim()));
    for (const row of curatedPool) {
      if (selectedOptions.length >= targetRestaurantCount) break;
      const key = row.name.toLowerCase().trim();
      if (chosenNames.has(key)) continue;
      chosenNames.add(key);
      selectedOptions.push(buildFallbackOptionFromCuratedRow(row, zone, constraints, profiles));
    }
    for (const row of muisPool) {
      if (selectedOptions.length >= targetRestaurantCount) break;
      const key = row.outlet_name.toLowerCase().trim();
      if (chosenNames.has(key)) continue;
      chosenNames.add(key);
      selectedOptions.push(buildFallbackOptionFromMuisRow(row, zone, constraints, profiles));
    }
  } else if (!isMuisLocked && ai) {
    // Non-MUIS fallback branch using Gemini 4 Hydrogen + Google Maps grounding directly
    try {
      const prompt = [
        `Recommend ${targetRestaurantCount} great restaurants in Singapore near ${zone.label}.`,
        `Constraints: ${JSON.stringify(constraints)}`,
        `Exclude: ${excludeVenues.join(", ") || "none"}`,
        `Return ONLY JSON: { "recommendations": [{ "name", "address", "lat", "lng", "cuisine", "price_signal", "opening_hours", "vibe_tags", "why_it_works", "nearest_mrt", "walking_mins", "maps_url" }] }`,
      ].join("\n");

      const interaction = await ai.interactions.create({
        model: RECOMMEND_MODEL,
        input: prompt,
        tools: [{ type: "google_maps", latitude: zone.lat, longitude: zone.lng }],
      });
      const citations = extractPlaceCitations(interaction);
      const parsed = parseJsonFromText<{ recommendations?: HydrogenRecommendationItem[] }>(
        extractTextFromInteraction(interaction)
      );
      for (const item of (parsed?.recommendations ?? []).slice(0, targetRestaurantCount)) {
        if (!item.name || isExcludedVenue(item.name, excludeVenues)) continue;
        const lat = typeof item.lat === "number" ? item.lat : zone.lat;
        const lng = typeof item.lng === "number" ? item.lng : zone.lng;
        const citedUrl = findMatchingCitationUrl(item.name, citations);
        selectedOptions.push({
          id: `opt-maps-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20)}`,
          name: item.name,
          badge_type: "maps_grounded",
          badge_label: "Maps Grounded",
          address: item.address || `${zone.label}, Singapore`,
          lat,
          lng,
          cuisine: item.cuisine || "Singapore Dining",
          price_signal: item.price_signal || "$15–$25 / pax",
          opening_hours: item.opening_hours || "Open · 11:00 AM – 10:00 PM",
          vibe_tags: item.vibe_tags?.slice(0, 3) || [zone.label],
          why_it_works: item.why_it_works || `Great group spot near ${zone.label}.`,
          maps_url:
            citedUrl || item.maps_url || buildGoogleMapsPlaceUrl(item.name, item.address, lat, lng),
          nearest_mrt: item.nearest_mrt || zone.mrtName,
          walking_mins: item.walking_mins || 5,
        });
      }
    } catch (err) {
      console.error("[MakanLah] gemini-4-hydrogen Maps grounding failed:", err);
    }
  }

  // Append Mixed-Group Hawker option when triggered
  if (hawkerOption) {
    selectedOptions.push(hawkerOption);
  }

  // Final safety net: if still empty (e.g., demo_local without Supabase rows), use filtered demo options
  if (selectedOptions.length === 0) {
    const primary = CACHED_DEMO_POLL_OPTIONS.filter((o) => !isExcludedVenue(o.name, excludeVenues));
    const reroll = CACHED_DEMO_REROLL_OPTIONS.filter((o) => !isExcludedVenue(o.name, excludeVenues));
    const combined = [...primary, ...reroll];
    const fallbackPool = combined.length > 0 ? combined : CACHED_DEMO_POLL_OPTIONS;
    selectedOptions.push(...fallbackPool.slice(0, 3));
  }

  // Run Decisions API Candidate Verification in parallel across the final 3-4 options
  return attachDecisionVerification(selectedOptions.slice(0, 4), constraints, profiles);
}

export async function checkVenueAndBuildSwaps(params: {
  venueName: string;
  venueVibe?: string | null;
  constraints: ActiveConstraints;
  profiles: Profile[];
  matchedMuis: MuisEstablishment[];
  matchedCurated: CuratedRestaurant[];
  nearbyCurated: CuratedRestaurant[];
  nearbyMuis: MuisEstablishment[];
  triggeredByMessageId?: string;
}): Promise<VenueShieldEvent> {
  const {
    venueName,
    venueVibe,
    constraints,
    profiles,
    matchedMuis,
    matchedCurated,
    nearbyCurated,
    nearbyMuis,
    triggeredByMessageId,
  } = params;

  const hardConstraints = extractHardConstraints(profiles, constraints);
  const isHalalLocked = hardConstraints.some(
    (c) => c.toUpperCase().includes("MUIS") || c.toUpperCase().includes("HALAL")
  );
  const isVegActive = Boolean(
    hardConstraints.includes("VEGETARIAN") ||
      constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none")
  );
  const preferFullyVeg = constraints.vegetarian_mode === "fully_vegetarian";

  // 1. Deterministic truth check FIRST
  const matchedHalalCurated = matchedCurated.find((c) => c.is_muis_halal);
  const isHalalOk = !isHalalLocked || Boolean(matchedHalalCurated) || matchedMuis.length > 0;

  let isVegOk = true;
  if (isVegActive) {
    if (matchedCurated.length > 0) {
      isVegOk = matchedCurated.some((c) =>
        preferFullyVeg ? c.is_fully_vegetarian : c.is_fully_vegetarian || c.has_vegetarian_options
      );
    } else if (isHalalLocked && matchedMuis.length === 0) {
      isVegOk = false;
    } else if (preferFullyVeg) {
      isVegOk = /\b(veg|vegetarian|vegan|pita|salad|green|plant)\b/i.test(venueName);
    }
  }

  const certNumber =
    matchedHalalCurated?.muis_cert_number || matchedMuis[0]?.cert_number || null;

  if (isHalalOk && isVegOk) {
    const reason = isHalalLocked
      ? `${venueName} is Halal (MUIS Certified)${certNumber ? ` · Cert #${certNumber}` : ""} — good to go!`
      : `${venueName} fits the group's dietary needs — good to go!`;

    return {
      venue_name: venueName,
      status: "verified_ok",
      reason,
      cert_number: certNumber,
      triggered_by_message_id: triggeredByMessageId,
    };
  }

  // 2. Build 2 same-vibe verified Halal (MUIS Certified) swap options
  const zone = resolveSgZone(constraints.location_anchor, constraints.decisions?.location_zone);

  const curatedSwapPool = nearbyCurated
    .filter((r) => !isExcludedVenue(r.name, [venueName]))
    .filter((r) => (!isHalalLocked ? true : r.is_muis_halal))
    .filter((r) => (!isVegActive ? true : r.is_fully_vegetarian || r.has_vegetarian_options))
    .filter(
      (r) =>
        !matchesSilentDietaryRestriction(
          `${r.name} ${r.cuisine ?? ""} ${(r.signature_dishes ?? []).join(" ")}`,
          hardConstraints
        )
    )
    .sort((a, b) => {
      if (preferFullyVeg) {
        const aFull = a.is_fully_vegetarian ? 0 : 1;
        const bFull = b.is_fully_vegetarian ? 0 : 1;
        if (aFull !== bFull) return aFull - bFull;
      }
      return (
        haversineKm(zone.lat, zone.lng, a.lat, a.lng) -
        haversineKm(zone.lat, zone.lng, b.lat, b.lng)
      );
    });

  const curatedNames = new Set(curatedSwapPool.map((c) => c.name.toLowerCase().trim()));
  const muisSwapPool = nearbyMuis
    .filter((r) => !isExcludedVenue(r.outlet_name, [venueName]))
    .filter((r) => !curatedNames.has(r.outlet_name.toLowerCase().trim()))
    .filter(
      (r) =>
        !matchesSilentDietaryRestriction(
          `${r.outlet_name} ${r.cert_type ?? ""}`,
          hardConstraints
        )
    );

  const swapOptions: PollOption[] = [];
  const ai = getGenAIClient();

  const shortlistCurated = curatedSwapPool.slice(0, 16).map((r) => ({
    candidate_id: `curated:${r.id}`,
    name: r.name,
    address: r.address,
    cuisine: r.cuisine,
    avg_price_sgd: r.avg_price_sgd,
    vibes: r.vibes,
    signature_dishes: r.signature_dishes,
    is_muis_halal: r.is_muis_halal,
    muis_cert_number: r.muis_cert_number,
    is_fully_vegetarian: r.is_fully_vegetarian,
    has_vegetarian_options: r.has_vegetarian_options,
    distance_km: Number(haversineKm(zone.lat, zone.lng, r.lat, r.lng).toFixed(2)),
  }));

  const shortlistMuis = muisSwapPool.slice(0, curatedSwapPool.length >= 4 ? 4 : 10).map((r) => ({
    candidate_id: `muis:${r.id}`,
    name: r.outlet_name,
    address: r.address,
    cert_type: r.cert_type,
    muis_cert_number: r.cert_number ?? null,
    distance_km: Number(haversineKm(zone.lat, zone.lng, r.lat, r.lng).toFixed(2)),
  }));

  const combinedSwapShortlist = [...shortlistCurated, ...shortlistMuis];

  if (ai && combinedSwapShortlist.length > 0) {
    try {
      const vibeContext = venueVibe
        ? `${venueName} (${venueVibe})`
        : venueName;
      const prompt = [
        `A friend suggested eating at ${vibeContext} in Singapore, near ${zone.label}.`,
        isHalalLocked
          ? `Select EXACTLY 2 verified Halal (MUIS Certified) swap options strictly from the shortlist below that best match the cuisine/dining vibe of ${vibeContext}.`
          : `Select EXACTLY 2 verified swap options strictly from the shortlist below that best match the cuisine/dining vibe of ${vibeContext}.`,
        isVegActive
          ? "Every chosen swap MUST also support vegetarian diners (prefer is_fully_vegetarian or has_vegetarian_options)."
          : "",
        "NEVER invent venues outside the shortlist. NEVER blame any friend. Keep why_it_works to 1 crisp sentence (max 15-18 words) explaining how it matches the vibe!",
        "",
        "Verified Swap Shortlist:",
        JSON.stringify(combinedSwapShortlist, null, 2),
        "",
        `Return ONLY JSON: { "recommendations": [{ "candidate_id", "name", "cuisine", "price_signal", "opening_hours", "vibe_tags", "why_it_works", "nearest_mrt", "walking_mins", "maps_url" }] }`,
      ]
        .filter(Boolean)
        .join("\n");

      const interaction = await ai.interactions.create({
        model: EXTRACTION_MODEL,
        input: prompt,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              recommendations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    candidate_id: { type: "string" },
                    name: { type: "string" },
                    cuisine: { type: "string" },
                    price_signal: { type: "string" },
                    opening_hours: { type: "string" },
                    vibe_tags: { type: "array", items: { type: "string" } },
                    why_it_works: { type: "string" },
                    nearest_mrt: { type: "string" },
                    walking_mins: { type: "number" },
                  },
                  required: ["candidate_id", "name", "why_it_works"],
                },
              },
            },
            required: ["recommendations"],
          },
        },
      });

      const citations = extractPlaceCitations(interaction);
      const parsed = parseJsonFromText<{ recommendations?: HydrogenRecommendationItem[] }>(
        extractTextFromInteraction(interaction)
      );

      const usedIds = new Set<string>();
      for (const item of parsed?.recommendations ?? []) {
        if (swapOptions.length >= 2) break;
        const rawId = (item.candidate_id || item.muis_id || "").trim();
        const normName = (item.name || "").toLowerCase().trim();

        const matchedC =
          curatedSwapPool.find((r) => rawId === `curated:${r.id}` || rawId === r.id) ||
          curatedSwapPool.find(
            (r) =>
              r.name.toLowerCase().trim() === normName ||
              (normName.length > 3 && r.name.toLowerCase().includes(normName))
          );

        if (matchedC && !usedIds.has(`curated:${matchedC.id}`)) {
          usedIds.add(`curated:${matchedC.id}`);
          const distKm = haversineKm(zone.lat, zone.lng, matchedC.lat, matchedC.lng);
          const citedUrl = findMatchingCitationUrl(matchedC.name, citations);
          const defaultPrice =
            typeof matchedC.avg_price_sgd === "number" && Number.isFinite(matchedC.avg_price_sgd)
              ? `~$${Math.round(matchedC.avg_price_sgd)} / pax`
              : "$14–$24 / pax";

          swapOptions.push({
            id: `opt-swap-${matchedC.id.slice(0, 12)}`,
            name: matchedC.name,
            badge_type: matchedC.is_muis_halal ? "muis_verified" : "maps_grounded",
            badge_label: matchedC.is_muis_halal ? "Halal · MUIS Certified" : "Curated Pick",
            address: matchedC.address,
            postal_code: matchedC.postal_code,
            lat: matchedC.lat,
            lng: matchedC.lng,
            cuisine: item.cuisine?.trim() || matchedC.cuisine || "Halal (MUIS Certified)",
            price_signal: item.price_signal?.trim() || defaultPrice,
            opening_hours: item.opening_hours?.trim() || "Open · 11:00 AM – 10:00 PM",
            vibe_tags:
              Array.isArray(item.vibe_tags) && item.vibe_tags.length > 0
                ? item.vibe_tags.slice(0, 3).map(String)
                : Array.isArray(matchedC.vibes) && matchedC.vibes.length > 0
                  ? matchedC.vibes.slice(0, 3)
                  : ["Halal (MUIS)", zone.label],
            why_it_works:
              item.why_it_works?.trim() ||
              `Similar ${venueVibe || "casual"} vibe near ${zone.label}, Halal (MUIS certified).`,
            maps_url:
              citedUrl ||
              (item.maps_url && item.maps_url.startsWith("https://")
                ? item.maps_url
                : buildGoogleMapsPlaceUrl(matchedC.name, matchedC.address, matchedC.lat, matchedC.lng)),
            nearest_mrt: item.nearest_mrt?.trim() || zone.mrtName,
            walking_mins:
              typeof item.walking_mins === "number" && Number.isFinite(item.walking_mins)
                ? Math.max(1, Math.round(item.walking_mins))
                : estimateWalkMins(distKm),
            muis_cert_type:
              matchedC.halal_status || (matchedC.is_muis_halal ? "Eating Establishment" : null),
            muis_cert_number: matchedC.muis_cert_number,
            muis_expiry: matchedC.muis_verified_as_of,
            is_fully_vegetarian: matchedC.is_fully_vegetarian,
            has_vegetarian_options: matchedC.has_vegetarian_options,
            signature_dishes:
              Array.isArray(matchedC.signature_dishes) && matchedC.signature_dishes.length > 0
                ? matchedC.signature_dishes.slice(0, 4)
                : undefined,
          });
          continue;
        }

        const matchedM =
          muisSwapPool.find((r) => rawId === `muis:${r.id}` || rawId === r.id) ||
          muisSwapPool.find(
            (r) =>
              r.outlet_name.toLowerCase().trim() === normName ||
              (normName.length > 3 && r.outlet_name.toLowerCase().includes(normName))
          );

        if (matchedM && !usedIds.has(`muis:${matchedM.id}`)) {
          usedIds.add(`muis:${matchedM.id}`);
          const distKm = haversineKm(zone.lat, zone.lng, matchedM.lat, matchedM.lng);
          const citedUrl = findMatchingCitationUrl(matchedM.outlet_name, citations);

          swapOptions.push({
            id: `opt-swap-${matchedM.id.slice(0, 12)}`,
            name: matchedM.outlet_name,
            badge_type: "muis_verified",
            badge_label: "Halal · MUIS Certified",
            address: matchedM.address,
            postal_code: matchedM.postal_code,
            lat: matchedM.lat,
            lng: matchedM.lng,
            cuisine: item.cuisine?.trim() || matchedM.cert_type || "Halal (MUIS Certified)",
            price_signal: item.price_signal?.trim() || "$14–$24 / pax",
            opening_hours: item.opening_hours?.trim() || "Open · 11:00 AM – 10:00 PM",
            vibe_tags:
              Array.isArray(item.vibe_tags) && item.vibe_tags.length > 0
                ? item.vibe_tags.slice(0, 3).map(String)
                : ["Halal (MUIS)", zone.label],
            why_it_works:
              item.why_it_works?.trim() ||
              `Similar ${venueVibe || "casual"} vibe near ${zone.label}, Halal (MUIS certified).`,
            maps_url:
              citedUrl ||
              (item.maps_url && item.maps_url.startsWith("https://")
                ? item.maps_url
                : buildGoogleMapsPlaceUrl(
                    matchedM.outlet_name,
                    matchedM.address,
                    matchedM.lat,
                    matchedM.lng
                  )),
            nearest_mrt: item.nearest_mrt?.trim() || zone.mrtName,
            walking_mins:
              typeof item.walking_mins === "number" && Number.isFinite(item.walking_mins)
                ? Math.max(1, Math.round(item.walking_mins))
                : estimateWalkMins(distKm),
            muis_cert_type: matchedM.cert_type,
            muis_cert_number: matchedM.cert_number ?? null,
            muis_expiry: matchedM.expiry_date,
          });
        }
      }
    } catch (err) {
      console.error("[MakanLah] gemini-4-hydrogen swap selection failed, using fast fallback:", err);
    }
  }

  // Deterministic top-up to 2 verified swap options
  const usedSwapNames = new Set(swapOptions.map((o) => o.name.toLowerCase().trim()));
  for (const row of curatedSwapPool) {
    if (swapOptions.length >= 2) break;
    const key = row.name.toLowerCase().trim();
    if (usedSwapNames.has(key)) continue;
    usedSwapNames.add(key);
    const opt = buildFallbackOptionFromCuratedRow(row, zone, constraints, profiles);
    swapOptions.push({
      ...opt,
      id: `opt-swap-${row.id.slice(0, 12)}`,
      why_it_works: `Similar ${venueVibe || "casual"} vibe near ${zone.label}, Halal (MUIS certified).`,
    });
  }
  for (const row of muisSwapPool) {
    if (swapOptions.length >= 2) break;
    const key = row.outlet_name.toLowerCase().trim();
    if (usedSwapNames.has(key)) continue;
    usedSwapNames.add(key);
    const opt = buildFallbackOptionFromMuisRow(row, zone, constraints, profiles);
    swapOptions.push({
      ...opt,
      id: `opt-swap-${row.id.slice(0, 12)}`,
      why_it_works: `Similar ${venueVibe || "casual"} vibe near ${zone.label}, Halal (MUIS certified).`,
    });
  }

  // Local demo fallback if DB pools were empty
  if (swapOptions.length < 2) {
    const demoCandidates = [...CACHED_DEMO_POLL_OPTIONS, ...CACHED_DEMO_REROLL_OPTIONS]
      .filter((o) => o.badge_type === "muis_verified")
      .filter((o) => !isExcludedVenue(o.name, [venueName]))
      .filter((o) => (!isVegActive ? true : o.is_fully_vegetarian || o.has_vegetarian_options));
    for (const opt of demoCandidates) {
      if (swapOptions.length >= 2) break;
      const key = opt.name.toLowerCase().trim();
      if (usedSwapNames.has(key)) continue;
      usedSwapNames.add(key);
      swapOptions.push({
        ...opt,
        id: `opt-swap-${opt.id}`,
      });
    }
  }

  const diplomaticReason = !isHalalOk
    ? `${venueName} isn't Halal (MUIS Certified) — here are 2 verified Halal spots nearby with a similar vibe.`
    : `${venueName} has limited vegetarian options — here are 2 verified veg-friendly Halal spots nearby with a similar vibe.`;

  return {
    venue_name: venueName,
    status: "needs_swap",
    reason: diplomaticReason,
    swap_options: swapOptions.slice(0, 2),
    triggered_by_message_id: triggeredByMessageId,
  };
}
