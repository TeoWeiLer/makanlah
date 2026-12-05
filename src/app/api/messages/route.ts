import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  CACHED_DEMO_POLL_OPTIONS,
  CACHED_DEMO_REROLL_OPTIONS,
  DEMO_PROFILES,
  DEMO_ROOM,
} from "@/lib/demo-fallback";
import {
  analyzeChatBanter,
  checkVenueAndBuildSwaps,
  extractHardConstraints,
  normalizeStringList,
} from "@/lib/gemini";
import { haversineKm, resolveSgZone } from "@/lib/sg-zones";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ActiveConstraints,
  CuratedRestaurant,
  Message,
  MuisEstablishment,
  Profile,
  VenueShieldEvent,
} from "@/types/makanlah";
import type { SupabaseClient } from "@supabase/supabase-js";

interface PostMessageBody {
  roomId?: string;
  senderId?: string;
  content?: string;
  localMessages?: Message[];
  localProfiles?: Profile[];
  prevConstraints?: ActiveConstraints | null;
}

const MUIS_SELECT_COLUMNS =
  "id, outlet_name, address, postal_code, lat, lng, cert_type, cert_number, expiry_date";

const CURATED_SELECT_COLUMNS =
  "id, name, address, postal_code, demo_zone, lat, lng, cuisine, avg_price_sgd, is_muis_halal, halal_status, muis_cert_number, vibes, signature_dishes, group_fit_notes, muis_verified_as_of, is_fully_vegetarian, has_vegetarian_options";

function isNewerOrEqualTimestamp(candidate?: string, existing?: string): boolean {
  if (!existing) return true;
  if (!candidate) return false;
  const candMs = Date.parse(candidate);
  const existMs = Date.parse(existing);
  if (Number.isNaN(candMs) || Number.isNaN(existMs)) {
    return candidate >= existing;
  }
  return candMs >= existMs;
}

function cleanVenueQuery(raw: string): string {
  return raw
    .replace(/['"`?!.,:;()[\]{}]/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mapMuisRow(row: Record<string, unknown>): MuisEstablishment {
  return {
    id: String(row.id),
    outlet_name: String(row.outlet_name ?? "").trim(),
    address: String(row.address ?? "").trim(),
    postal_code: row.postal_code ? String(row.postal_code) : null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    cert_type: row.cert_type ? String(row.cert_type) : null,
    cert_number: row.cert_number ? String(row.cert_number) : null,
    expiry_date: row.expiry_date ? String(row.expiry_date) : null,
  };
}

function mapCuratedRow(row: Record<string, unknown>): CuratedRestaurant {
  const vibes = normalizeStringList(row.vibes);
  const sigDishes = normalizeStringList(row.signature_dishes);
  return {
    id: String(row.id),
    name: String(row.name ?? "").trim(),
    address: String(row.address ?? "").trim(),
    postal_code: row.postal_code ? String(row.postal_code) : null,
    demo_zone: row.demo_zone ? String(row.demo_zone) : null,
    lat: Number(row.lat),
    lng: Number(row.lng),
    cuisine: row.cuisine ? String(row.cuisine) : null,
    avg_price_sgd:
      row.avg_price_sgd !== null && row.avg_price_sgd !== undefined
        ? Number(row.avg_price_sgd)
        : null,
    is_muis_halal: Boolean(row.is_muis_halal),
    halal_status: row.halal_status ? String(row.halal_status) : null,
    muis_cert_number: row.muis_cert_number ? String(row.muis_cert_number) : null,
    vibes: vibes.length > 0 ? vibes : null,
    signature_dishes: sigDishes.length > 0 ? sigDishes : null,
    group_fit_notes: row.group_fit_notes ? String(row.group_fit_notes) : null,
    muis_verified_as_of: row.muis_verified_as_of ? String(row.muis_verified_as_of) : null,
    is_fully_vegetarian: Boolean(row.is_fully_vegetarian),
    has_vegetarian_options: Boolean(row.has_vegetarian_options),
  };
}

function shouldRunVenueShield(constraints: ActiveConstraints): boolean {
  const venue = constraints.suggested_venue_name?.trim();
  if (!venue || venue.length < 3) return false;
  const sig = constraints.decisions;
  return Boolean(
    sig?.specific_venue_suggested === true ||
      (typeof sig?.specific_venue_confidence === "number" && sig.specific_venue_confidence >= 0.65)
  );
}

async function runVenueShieldSupabase(params: {
  supabase: SupabaseClient;
  roomId: string;
  fallbackMemberId: string;
  triggeredByMessageId: string;
  constraints: ActiveConstraints;
  profiles: Profile[];
}): Promise<{ shieldMessage: Message; shieldEvent: VenueShieldEvent } | null> {
  const {
    supabase,
    roomId,
    fallbackMemberId,
    triggeredByMessageId,
    constraints,
    profiles,
  } = params;

  const rawVenue = constraints.suggested_venue_name?.trim();
  if (!rawVenue) return null;
  const cleanVenue = cleanVenueQuery(rawVenue);
  if (!cleanVenue) return null;

  const zone = resolveSgZone(constraints.location_anchor, constraints.decisions?.location_zone);
  const hardConstraints = extractHardConstraints(profiles, constraints);
  const isMuisLocked = hardConstraints.some(
    (c) => c.toUpperCase().includes("MUIS") || c.toUpperCase().includes("HALAL")
  );
  const needsVeg = Boolean(
    constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none") ||
      hardConstraints.includes("VEGETARIAN")
  );

  const delta = 0.03;
  let nearbyCuratedQuery = supabase.from("curated_restaurants").select(CURATED_SELECT_COLUMNS);
  if (isMuisLocked) {
    nearbyCuratedQuery = nearbyCuratedQuery.eq("is_muis_halal", true);
  }
  if (needsVeg) {
    nearbyCuratedQuery = nearbyCuratedQuery.or(
      "is_fully_vegetarian.eq.true,has_vegetarian_options.eq.true"
    );
  }

  const [matchedMuisRes, matchedCuratedRes, nearbyCuratedRes, nearbyMuisRes] = await Promise.all([
    supabase
      .from("muis_establishments")
      .select(MUIS_SELECT_COLUMNS)
      .ilike("outlet_name", `%${cleanVenue}%`)
      .limit(6),
    supabase
      .from("curated_restaurants")
      .select(CURATED_SELECT_COLUMNS)
      .ilike("name", `%${cleanVenue}%`)
      .limit(6),
    nearbyCuratedQuery.limit(100),
    supabase
      .from("muis_establishments")
      .select(MUIS_SELECT_COLUMNS)
      .gte("lat", zone.lat - delta)
      .lte("lat", zone.lat + delta)
      .gte("lng", zone.lng - delta)
      .lte("lng", zone.lng + delta)
      .limit(40),
  ]);

  const matchedMuis =
    !matchedMuisRes.error && Array.isArray(matchedMuisRes.data)
      ? (matchedMuisRes.data as Record<string, unknown>[]).map(mapMuisRow)
      : [];

  const matchedCurated =
    !matchedCuratedRes.error && Array.isArray(matchedCuratedRes.data)
      ? (matchedCuratedRes.data as Record<string, unknown>[]).map(mapCuratedRow)
      : [];

  const nearbyCurated =
    !nearbyCuratedRes.error && Array.isArray(nearbyCuratedRes.data)
      ? (nearbyCuratedRes.data as Record<string, unknown>[])
          .map(mapCuratedRow)
          .filter((r) => r.name.length > 0 && Number.isFinite(r.lat) && Number.isFinite(r.lng))
          .sort(
            (a, b) =>
              haversineKm(zone.lat, zone.lng, a.lat, a.lng) -
              haversineKm(zone.lat, zone.lng, b.lat, b.lng)
          )
          .slice(0, 25)
      : [];

  const nearbyMuis =
    !nearbyMuisRes.error && Array.isArray(nearbyMuisRes.data)
      ? (nearbyMuisRes.data as Record<string, unknown>[])
          .map(mapMuisRow)
          .filter((r) => r.outlet_name.length > 0 && Number.isFinite(r.lat) && Number.isFinite(r.lng))
      : [];

  const shieldEvent = await checkVenueAndBuildSwaps({
    venueName: rawVenue,
    venueVibe: constraints.suggested_venue_vibe,
    constraints,
    profiles,
    matchedMuis,
    matchedCurated,
    nearbyCurated,
    nearbyMuis,
    triggeredByMessageId,
  });

  const shieldContent = JSON.stringify({ shield: shieldEvent });
  const shieldMetadata = { shield: shieldEvent };

  let nudgeInsert = await supabase
    .from("messages")
    .insert({
      room_id: roomId,
      sender_id: null,
      content: shieldContent,
      message_type: "ai_nudge",
      metadata: shieldMetadata,
    })
    .select("*")
    .single();

  if (nudgeInsert.error && fallbackMemberId) {
    nudgeInsert = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        sender_id: fallbackMemberId,
        content: shieldContent,
        message_type: "ai_nudge",
        metadata: shieldMetadata,
      })
      .select("*")
      .single();
  }

  if (nudgeInsert.error) {
    nudgeInsert = await supabase
      .from("messages")
      .insert({
        room_id: roomId,
        sender_id: fallbackMemberId || "ai",
        content: shieldContent,
        message_type: "ai_nudge",
      })
      .select("*")
      .single();
  }

  const now = new Date().toISOString();
  const row = (!nudgeInsert.error && nudgeInsert.data
    ? (nudgeInsert.data as Record<string, unknown>)
    : null);

  const shieldMessage: Message = {
    id: row ? String(row.id) : `msg-shield-${randomUUID()}`,
    room_id: roomId,
    sender_id: row?.sender_id ? String(row.sender_id) : "ai",
    content: shieldContent,
    message_type: "ai_nudge",
    created_at: row?.created_at ? String(row.created_at) : now,
    metadata: shieldMetadata,
  };

  return { shieldMessage, shieldEvent };
}

async function runVenueShieldLocal(params: {
  roomId: string;
  triggeredByMessageId: string;
  constraints: ActiveConstraints;
  profiles: Profile[];
}): Promise<{ shieldMessage: Message; shieldEvent: VenueShieldEvent } | null> {
  const { roomId, triggeredByMessageId, constraints, profiles } = params;
  const rawVenue = constraints.suggested_venue_name?.trim();
  if (!rawVenue) return null;
  const cleanLower = cleanVenueQuery(rawVenue).toLowerCase();

  const allDemoCurated: CuratedRestaurant[] = [
    ...CACHED_DEMO_POLL_OPTIONS,
    ...CACHED_DEMO_REROLL_OPTIONS,
  ]
    .filter((o) => o.badge_type === "muis_verified")
    .map((o) => ({
      id: o.id,
      name: o.name,
      address: o.address,
      postal_code: o.postal_code ?? null,
      demo_zone: "Bugis",
      lat: o.lat,
      lng: o.lng,
      cuisine: o.cuisine,
      avg_price_sgd: 18,
      is_muis_halal: true,
      halal_status: o.muis_cert_type ?? "Eating Establishment",
      muis_cert_number: o.muis_cert_number ?? null,
      vibes: o.vibe_tags,
      signature_dishes: o.signature_dishes ?? null,
      group_fit_notes: o.why_it_works,
      muis_verified_as_of: o.muis_expiry ?? null,
      is_fully_vegetarian: Boolean(o.is_fully_vegetarian),
      has_vegetarian_options: Boolean(o.has_vegetarian_options),
    }));

  const matchedCurated = allDemoCurated.filter((r) =>
    r.name.toLowerCase().includes(cleanLower)
  );

  const shieldEvent = await checkVenueAndBuildSwaps({
    venueName: rawVenue,
    venueVibe: constraints.suggested_venue_vibe,
    constraints,
    profiles,
    matchedMuis: [],
    matchedCurated,
    nearbyCurated: allDemoCurated,
    nearbyMuis: [],
    triggeredByMessageId,
  });

  const shieldMessage: Message = {
    id: `msg-shield-${randomUUID()}`,
    room_id: roomId,
    sender_id: "ai",
    content: JSON.stringify({ shield: shieldEvent }),
    message_type: "ai_nudge",
    created_at: new Date().toISOString(),
    metadata: { shield: shieldEvent },
  };

  return { shieldMessage, shieldEvent };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PostMessageBody;
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;
    const senderId = body.senderId?.trim();
    const content = body.content?.trim();

    if (!senderId || !content) {
      return NextResponse.json(
        { error: "senderId and non-empty content are required" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    if (supabase) {
      const insertRes = await supabase
        .from("messages")
        .insert({
          room_id: roomId,
          sender_id: senderId,
          content,
          message_type: "text",
        })
        .select("*")
        .single();

      if (!insertRes.error && insertRes.data) {
        const insertedRow = insertRes.data as Record<string, unknown>;
        const insertedMessage: Message = {
          id: String(insertedRow.id),
          room_id: String(insertedRow.room_id),
          sender_id: String(insertedRow.sender_id),
          content: String(insertedRow.content),
          message_type: "text",
          created_at: String(insertedRow.created_at ?? new Date().toISOString()),
        };

        const [recentRes, profilesRes, roomRes] = await Promise.all([
          supabase
            .from("messages")
            .select("*")
            .eq("room_id", roomId)
            .order("created_at", { ascending: false })
            .limit(15),
          supabase.from("profiles").select("*"),
          supabase.from("rooms").select("member_ids, active_constraints").eq("id", roomId).single(),
        ]);

        const recentMessages: Message[] = ((recentRes.data ?? []) as Record<string, unknown>[])
          .map((m) => ({
            id: String(m.id),
            room_id: String(m.room_id),
            sender_id: String(m.sender_id ?? "ai"),
            content: String(m.content ?? ""),
            message_type: (m.message_type === "poll"
              ? "poll"
              : m.message_type === "ai_nudge"
                ? "ai_nudge"
                : "text") as Message["message_type"],
            created_at: String(m.created_at ?? new Date().toISOString()),
          }))
          .reverse();

        const roomMemberIds = Array.isArray(roomRes.data?.member_ids)
          ? roomRes.data.member_ids.map(String)
          : [];
        const allProfiles: Profile[] =
          Array.isArray(profilesRes.data) && profilesRes.data.length > 0
            ? (profilesRes.data as Profile[])
            : body.localProfiles ?? DEMO_PROFILES;
        const profiles: Profile[] =
          roomMemberIds.length > 0 && allProfiles.some((p) => roomMemberIds.includes(p.id))
            ? allProfiles.filter((p) => roomMemberIds.includes(p.id))
            : allProfiles;

        const prevConstraints =
          (roomRes.data?.active_constraints as ActiveConstraints | null | undefined) ??
          body.prevConstraints ??
          null;

        const analyzed = await analyzeChatBanter(recentMessages, profiles, prevConstraints);
        const activeConstraints: ActiveConstraints = {
          ...analyzed,
          last_analyzed_message_at: insertedMessage.created_at,
        };

        // Sequence/timestamp guard against rapid-fire out-of-order overwrites
        const latestRoomCheck = await supabase
          .from("rooms")
          .select("active_constraints")
          .eq("id", roomId)
          .single();

        const latestExisting = latestRoomCheck.data?.active_constraints as
          | ActiveConstraints
          | null
          | undefined;

        let finalConstraints = activeConstraints;
        if (
          isNewerOrEqualTimestamp(
            activeConstraints.last_analyzed_message_at,
            latestExisting?.last_analyzed_message_at
          )
        ) {
          await supabase
            .from("rooms")
            .update({ active_constraints: activeConstraints })
            .eq("id", roomId);
        } else if (latestExisting) {
          finalConstraints = latestExisting;
        }

        // Awkwardness Shield: intercept specific named venue proposals live!
        let shieldMessage: Message | undefined;
        let shieldEvent: VenueShieldEvent | undefined;
        if (shouldRunVenueShield(activeConstraints)) {
          try {
            const shieldResult = await runVenueShieldSupabase({
              supabase,
              roomId,
              fallbackMemberId: roomMemberIds[0] || senderId,
              triggeredByMessageId: insertedMessage.id,
              constraints: activeConstraints,
              profiles,
            });
            if (shieldResult) {
              shieldMessage = shieldResult.shieldMessage;
              shieldEvent = shieldResult.shieldEvent;
            }
          } catch (shieldErr) {
            console.error("[/api/messages] Awkwardness Shield check failed:", shieldErr);
          }
        }

        return NextResponse.json({
          message: insertedMessage,
          activeConstraints: finalConstraints,
          ...(shieldMessage ? { shieldMessage } : {}),
          ...(shieldEvent ? { shieldEvent } : {}),
        });
      }

      if (insertRes.error) {
        console.error(
          "[/api/messages] Supabase insert failed, falling back locally:",
          insertRes.error.message
        );
      }
    }

    // Local / demo fallback mode
    const createdAt = new Date().toISOString();
    const localMessage: Message = {
      id: `msg-${randomUUID()}`,
      room_id: roomId,
      sender_id: senderId,
      content,
      message_type: "text",
      created_at: createdAt,
    };

    const combinedMessages = [...(body.localMessages ?? []), localMessage].slice(-15);
    const profiles = body.localProfiles?.length ? body.localProfiles : DEMO_PROFILES;
    const activeConstraints: ActiveConstraints = {
      ...(await analyzeChatBanter(combinedMessages, profiles, body.prevConstraints ?? null)),
      last_analyzed_message_at: createdAt,
    };

    let shieldMessage: Message | undefined;
    let shieldEvent: VenueShieldEvent | undefined;
    if (shouldRunVenueShield(activeConstraints)) {
      try {
        const shieldResult = await runVenueShieldLocal({
          roomId,
          triggeredByMessageId: localMessage.id,
          constraints: activeConstraints,
          profiles,
        });
        if (shieldResult) {
          shieldMessage = shieldResult.shieldMessage;
          shieldEvent = shieldResult.shieldEvent;
        }
      } catch (shieldErr) {
        console.error("[/api/messages] Local Awkwardness Shield failed:", shieldErr);
      }
    }

    return NextResponse.json({
      message: localMessage,
      activeConstraints,
      ...(shieldMessage ? { shieldMessage } : {}),
      ...(shieldEvent ? { shieldEvent } : {}),
    });
  } catch (err) {
    console.error("[/api/messages] Error:", err);
    return NextResponse.json(
      { error: "Failed to process message" },
      { status: 500 }
    );
  }
}
