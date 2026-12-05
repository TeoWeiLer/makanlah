import { NextResponse } from "next/server";
import {
  DEFAULT_CONSTRAINTS,
  DEMO_PROFILES,
  DEMO_ROOM,
} from "@/lib/demo-fallback";
import {
  extractHardConstraints,
  hasGeminiApiKey,
  normalizeStringList,
} from "@/lib/gemini";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ActiveConstraints,
  Message,
  Poll,
  PollOption,
  PollVote,
  Profile,
  Room,
  RoomBootstrapPayload,
} from "@/types/makanlah";

export const dynamic = "force-dynamic";

function hasGoogleMapsApiKey(): boolean {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.includes("your_"));
}

function inferRoleLabel(name: string, halalTier?: string | null, hard?: string[]): string {
  const lower = name.toLowerCase();
  if (
    halalTier?.toLowerCase().includes("muis") ||
    hard?.some((c) => c.toUpperCase().includes("MUIS"))
  ) {
    return "MUIS Anchor";
  }
  if (lower.includes("wei") || lower.includes("lin")) return "Organizer";
  if (lower.includes("priya")) return "Foodie";
  return "Makan Kaki";
}

function normalizeProfileRow(raw: Record<string, unknown>, index: number): Profile {
  const fallback = DEMO_PROFILES[index % DEMO_PROFILES.length];
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallback.name;
  const hardList = normalizeStringList(raw.hard_constraints);
  const softPrefs: Profile["soft_prefs"] =
    raw.soft_prefs && typeof raw.soft_prefs === "object" && !Array.isArray(raw.soft_prefs)
      ? (raw.soft_prefs as Record<string, unknown>)
      : normalizeStringList(raw.soft_prefs);
  const halalTier =
    typeof raw.halal_tier === "string" && raw.halal_tier.trim() ? raw.halal_tier.trim() : null;
  const slug =
    typeof raw.slug === "string" && raw.slug.trim() ? raw.slug.trim() : undefined;

  return {
    id: String(raw.id ?? fallback.id),
    slug,
    name,
    avatar_emoji:
      typeof raw.avatar_emoji === "string" && raw.avatar_emoji.trim()
        ? raw.avatar_emoji.trim()
        : fallback.avatar_emoji,
    hard_constraints: hardList,
    halal_tier: halalTier,
    soft_prefs: softPrefs,
    role_label:
      typeof raw.role_label === "string" && raw.role_label.trim()
        ? raw.role_label.trim()
        : inferRoleLabel(name, halalTier, hardList),
  };
}

function mergeConstraints(
  rawConstraints: unknown,
  profiles: Profile[]
): ActiveConstraints {
  const base =
    rawConstraints && typeof rawConstraints === "object"
      ? (rawConstraints as Partial<ActiveConstraints>)
      : {};
  const hard = extractHardConstraints(profiles, base as ActiveConstraints);
  const hasVegLock = hard.includes("VEGETARIAN");
  const needsVegetarian = Boolean(base.needs_vegetarian || hasVegLock);
  const vegetarianMode =
    base.vegetarian_mode === "fully_vegetarian"
      ? "fully_vegetarian"
      : needsVegetarian
        ? "veg_options"
        : "none";

  return {
    ...DEFAULT_CONSTRAINTS,
    ...base,
    hard_constraints: hard.length > 0 ? hard : ["MUIS_HALAL"],
    needs_vegetarian: needsVegetarian,
    vegetarian_mode: vegetarianMode,
    vetoed_cuisines: Array.isArray(base.vetoed_cuisines) ? base.vetoed_cuisines : [],
    desired_vibes: Array.isArray(base.desired_vibes) ? base.desired_vibes : [],
  };
}

function buildDemoLocalPayload(): RoomBootstrapPayload {
  return {
    room: DEMO_ROOM,
    profiles: DEMO_PROFILES,
    messages: [],
    polls: [],
    votes: [],
    mode: "demo_local",
    hasGoogleMapsKey: hasGoogleMapsApiKey(),
    hasGeminiKey: hasGeminiApiKey(),
    muisCount: 38,
  };
}

export async function GET() {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(buildDemoLocalPayload());
  }

  try {
    const [profilesRes, roomsRes, muisCountRes] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("rooms").select("*"),
      supabase.from("muis_establishments").select("id", { count: "exact", head: true }),
    ]);

    if (profilesRes.error && roomsRes.error) {
      console.error("[/api/room] Supabase tables unavailable, using demo_local:", {
        profilesError: profilesRes.error.message,
        roomsError: roomsRes.error.message,
      });
      return NextResponse.json(buildDemoLocalPayload());
    }

    const rawProfiles = (profilesRes.data ?? []) as Record<string, unknown>[];
    const profiles: Profile[] =
      rawProfiles.length > 0
        ? rawProfiles.map((row, idx) => normalizeProfileRow(row, idx))
        : DEMO_PROFILES;

    // Sort profiles cleanly into Wei Lin, Marcus, Priya order if present
    const preferredOrder = ["wei lin", "marcus", "priya"];
    profiles.sort((a, b) => {
      const ia = preferredOrder.indexOf(a.name.toLowerCase());
      const ib = preferredOrder.indexOf(b.name.toLowerCase());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });

    const rawRooms = (roomsRes.data ?? []) as Record<string, unknown>[];
    let roomRow =
      rawRooms.find(
        (r) =>
          typeof r.name === "string" &&
          r.name.toLowerCase().includes("friday")
      ) ?? rawRooms[0];

    if (!roomRow) {
      const insertRoom = await supabase
        .from("rooms")
        .insert({
          name: DEMO_ROOM.name,
          member_ids: profiles.map((p) => p.id),
          active_constraints: mergeConstraints(DEFAULT_CONSTRAINTS, profiles),
        })
        .select("*")
        .single();

      if (!insertRoom.error && insertRoom.data) {
        roomRow = insertRoom.data as Record<string, unknown>;
      }
    }

    const roomMemberIdSet =
      roomRow && Array.isArray(roomRow.member_ids) && roomRow.member_ids.length > 0
        ? new Set(roomRow.member_ids.map(String))
        : null;

    const activeProfiles =
      roomMemberIdSet && profiles.some((p) => roomMemberIdSet.has(p.id))
        ? profiles.filter((p) => roomMemberIdSet.has(p.id))
        : profiles;

    const rawRoomName =
      roomRow && typeof roomRow.name === "string" ? roomRow.name.trim() : "";
    const resolvedRoomName =
      !rawRoomName || rawRoomName.toLowerCase().startsWith("dinner tonight lah")
        ? "MakanLah!"
        : rawRoomName;

    const room: Room = roomRow
      ? {
          id: String(roomRow.id),
          name: resolvedRoomName,
          member_ids:
            Array.isArray(roomRow.member_ids) && roomRow.member_ids.length > 0
              ? roomRow.member_ids.map(String)
              : activeProfiles.map((p) => p.id),
          active_constraints: mergeConstraints(roomRow.active_constraints, activeProfiles),
        }
      : {
          ...DEMO_ROOM,
          member_ids: activeProfiles.map((p) => p.id),
          active_constraints: mergeConstraints(DEFAULT_CONSTRAINTS, activeProfiles),
        };

    const messagesRes = await supabase
      .from("messages")
      .select("*")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true });

    let pollsRes = await supabase
      .from("polls")
      .select("*")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true });

    if (pollsRes.error) {
      pollsRes = await supabase
        .from("polls")
        .select("*")
        .eq("room_id", room.id)
        .order("id", { ascending: true });
    }

    const messages: Message[] = ((messagesRes.data ?? []) as Record<string, unknown>[]).map(
      (m) => ({
        id: String(m.id),
        room_id: String(m.room_id),
        sender_id: String(m.sender_id ?? "ai"),
        content: String(m.content ?? ""),
        message_type:
          m.message_type === "poll" || m.message_type === "ai_nudge"
            ? m.message_type
            : "text",
        created_at: String(m.created_at ?? new Date().toISOString()),
        metadata:
          m.metadata && typeof m.metadata === "object"
            ? (m.metadata as Record<string, unknown>)
            : null,
      })
    );

    const polls: Poll[] = ((pollsRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
      id: String(p.id),
      room_id: String(p.room_id),
      message_id: typeof p.message_id === "string" ? p.message_id : null,
      winning_option_id: typeof p.winning_option_id === "string" ? p.winning_option_id : null,
      options: Array.isArray(p.options) ? (p.options as PollOption[]) : [],
      status: typeof p.status === "string" ? p.status : "open",
      created_at: typeof p.created_at === "string" ? p.created_at : undefined,
    }));

    let votes: PollVote[] = [];
    if (polls.length > 0) {
      const pollIds = polls.map((p) => p.id);
      const votesRes = await supabase
        .from("poll_votes")
        .select("*")
        .in("poll_id", pollIds);

      if (!votesRes.error && Array.isArray(votesRes.data)) {
        votes = (votesRes.data as Record<string, unknown>[]).map((v) => ({
          id: v.id ? String(v.id) : undefined,
          poll_id: String(v.poll_id),
          user_id: String(v.user_id),
          option_id: String(v.option_id),
          vote:
            v.vote === "love" || v.vote === "no" || v.vote === "yes"
              ? v.vote
              : "yes",
        }));
      }
    }

    const payload: RoomBootstrapPayload = {
      room,
      profiles: activeProfiles,
      messages,
      polls,
      votes,
      mode: "supabase",
      hasGoogleMapsKey: hasGoogleMapsApiKey(),
      hasGeminiKey: hasGeminiApiKey(),
      muisCount: typeof muisCountRes.count === "number" ? muisCountRes.count : 38,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("[/api/room] Unexpected error, falling back to demo_local:", err);
    return NextResponse.json(buildDemoLocalPayload());
  }
}
