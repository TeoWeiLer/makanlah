import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  CACHED_DEMO_POLL_OPTIONS,
  CACHED_DEMO_REROLL_OPTIONS,
  DEFAULT_CONSTRAINTS,
  DEMO_PROFILES,
  DEMO_ROOM,
} from "@/lib/demo-fallback";
import { extractHardConstraints, normalizeStringList, recommendVerifiedSpots } from "@/lib/gemini";
import { haversineKm, resolveSgZone } from "@/lib/sg-zones";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ActiveConstraints,
  CuratedRestaurant,
  HawkerStall,
  Message,
  MuisEstablishment,
  Poll,
  PollOption,
  Profile,
} from "@/types/makanlah";

interface RecommendBody {
  roomId?: string;
  excludeVenues?: string[];
  useFallback?: boolean;
  customOptions?: PollOption[];
  constraints?: ActiveConstraints;
  profiles?: Profile[];
}

const MUIS_SELECT_COLUMNS =
  "id, outlet_name, address, postal_code, lat, lng, cert_type, cert_number, expiry_date";

const CURATED_SELECT_COLUMNS =
  "id, name, address, postal_code, demo_zone, lat, lng, cuisine, avg_price_sgd, is_muis_halal, halal_status, muis_cert_number, vibes, signature_dishes, group_fit_notes, muis_verified_as_of, is_fully_vegetarian, has_vegetarian_options";

function isExcluded(name: string, excludeVenues: string[]): boolean {
  const norm = name.toLowerCase().trim();
  return excludeVenues.some((ex) => {
    const clean = ex.toLowerCase().trim();
    return clean.length > 0 && (norm === clean || norm.includes(clean) || clean.includes(norm));
  });
}

function pickCachedFallbackOptions(excludeVenues: string[]): PollOption[] {
  const primary = CACHED_DEMO_POLL_OPTIONS.filter((o) => !isExcluded(o.name, excludeVenues));
  if (primary.length >= 2) {
    return primary;
  }
  const reroll = CACHED_DEMO_REROLL_OPTIONS.filter((o) => !isExcluded(o.name, excludeVenues));
  if (reroll.length >= 2) {
    return reroll;
  }
  const combined = [...primary, ...reroll];
  return combined.length > 0 ? combined : CACHED_DEMO_POLL_OPTIONS;
}

function mapMuisRows(
  rows: Record<string, unknown>[],
  zoneLat: number,
  zoneLng: number
): Array<{ row: MuisEstablishment; distKm: number }> {
  return rows
    .map((row) => ({
      id: String(row.id),
      outlet_name: String(row.outlet_name ?? "").trim(),
      address: String(row.address ?? "").trim(),
      postal_code: row.postal_code ? String(row.postal_code) : null,
      lat: Number(row.lat),
      lng: Number(row.lng),
      cert_type: row.cert_type ? String(row.cert_type) : null,
      cert_number: row.cert_number ? String(row.cert_number) : null,
      expiry_date: row.expiry_date ? String(row.expiry_date) : null,
    }))
    .filter(
      (row) =>
        row.outlet_name.length > 0 &&
        Number.isFinite(row.lat) &&
        Number.isFinite(row.lng)
    )
    .map((row) => ({
      row,
      distKm: haversineKm(zoneLat, zoneLng, row.lat, row.lng),
    }))
    .sort((a, b) => a.distKm - b.distKm);
}

function mapCuratedRows(
  rows: Record<string, unknown>[],
  zoneLat: number,
  zoneLng: number,
  preferFullyVeg: boolean
): CuratedRestaurant[] {
  return rows
    .map((row): CuratedRestaurant => {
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
    })
    .filter(
      (row) =>
        row.name.length > 0 &&
        Number.isFinite(row.lat) &&
        Number.isFinite(row.lng)
    )
    .sort((a, b) => {
      if (preferFullyVeg) {
        const aFull = a.is_fully_vegetarian ? 0 : 1;
        const bFull = b.is_fully_vegetarian ? 0 : 1;
        if (aFull !== bFull) return aFull - bFull;
      }
      return (
        haversineKm(zoneLat, zoneLng, a.lat, a.lng) -
        haversineKm(zoneLat, zoneLng, b.lat, b.lng)
      );
    });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RecommendBody;
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;
    const excludeVenues = Array.isArray(body.excludeVenues) ? body.excludeVenues : [];
    const useFallback = Boolean(body.useFallback);
    const customOptions =
      Array.isArray(body.customOptions) && body.customOptions.length > 0
        ? body.customOptions
        : null;

    const supabase = getSupabaseServerClient();

    let constraints: ActiveConstraints = body.constraints ?? DEFAULT_CONSTRAINTS;
    let profiles: Profile[] = body.profiles?.length ? body.profiles : DEMO_PROFILES;
    let fallbackMemberId = profiles[0]?.id ?? "weilin";

    if (supabase && !customOptions) {
      const [roomRes, profilesRes] = await Promise.all([
        supabase.from("rooms").select("member_ids, active_constraints").eq("id", roomId).single(),
        supabase.from("profiles").select("*"),
      ]);

      if (!roomRes.error && roomRes.data) {
        if (!body.constraints && roomRes.data.active_constraints) {
          constraints = roomRes.data.active_constraints as ActiveConstraints;
        }
        if (Array.isArray(roomRes.data.member_ids) && roomRes.data.member_ids.length > 0) {
          fallbackMemberId = String(roomRes.data.member_ids[0]);
        }
      }
      if (!profilesRes.error && Array.isArray(profilesRes.data) && profilesRes.data.length > 0) {
        if (!body.profiles?.length) {
          profiles = profilesRes.data as Profile[];
        }
        if (!fallbackMemberId) {
          fallbackMemberId = String((profilesRes.data[0] as Record<string, unknown>).id);
        }
      }
    } else if (supabase && customOptions) {
      const roomRes = await supabase
        .from("rooms")
        .select("member_ids")
        .eq("id", roomId)
        .single();
      if (!roomRes.error && Array.isArray(roomRes.data?.member_ids) && roomRes.data.member_ids.length > 0) {
        fallbackMemberId = String(roomRes.data.member_ids[0]);
      }
    }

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
    const preferFullyVeg = constraints.vegetarian_mode === "fully_vegetarian";

    let options: PollOption[] = [];
    let outOfZoneNote: string | null = null;
    let muisScannedCount = 38;

    if (customOptions) {
      // Instant swap poll creation (<300ms) from Awkwardness Shield CTA
      options = customOptions;
      muisScannedCount = 3747;
    } else if (useFallback) {
      options = pickCachedFallbackOptions(excludeVenues);
    } else {
      let curatedRestaurants: CuratedRestaurant[] = [];
      let muisCandidates: MuisEstablishment[] = [];
      let hawkerStalls: HawkerStall[] = [];

      if (supabase) {
        const tightDelta = 0.025; // ~2.8km bounding box
        const wideDelta = 0.06; // ~6.5km bounding box

        let curatedQuery = supabase
          .from("curated_restaurants")
          .select(CURATED_SELECT_COLUMNS);

        if (isMuisLocked) {
          curatedQuery = curatedQuery.eq("is_muis_halal", true);
        }
        if (needsVegetarian) {
          curatedQuery = curatedQuery.or(
            "is_fully_vegetarian.eq.true,has_vegetarian_options.eq.true"
          );
        }

        const [curatedRes, muisTightRes, muisCountRes, hawkerRes] = await Promise.all([
          curatedQuery.limit(200),
          supabase
            .from("muis_establishments")
            .select(MUIS_SELECT_COLUMNS)
            .gte("lat", zone.lat - tightDelta)
            .lte("lat", zone.lat + tightDelta)
            .gte("lng", zone.lng - tightDelta)
            .lte("lng", zone.lng + tightDelta)
            .limit(200),
          supabase.from("muis_establishments").select("id", { count: "exact", head: true }),
          supabase.from("hawker_stalls").select("*").limit(500),
        ]);

        if (!curatedRes.error && Array.isArray(curatedRes.data) && curatedRes.data.length > 0) {
          curatedRestaurants = mapCuratedRows(
            curatedRes.data as Record<string, unknown>[],
            zone.lat,
            zone.lng,
            preferFullyVeg
          ).slice(0, 40);
        }

        if (typeof muisCountRes.count === "number" && muisCountRes.count > 0) {
          muisScannedCount = muisCountRes.count;
        }

        let rawMuisRows: Record<string, unknown>[] =
          !muisTightRes.error && Array.isArray(muisTightRes.data)
            ? (muisTightRes.data as Record<string, unknown>[])
            : [];

        // Expand to ~6.5km bounding box if fewer than 15 verified rows found in tight box
        if (rawMuisRows.length < 15) {
          const muisWideRes = await supabase
            .from("muis_establishments")
            .select(MUIS_SELECT_COLUMNS)
            .gte("lat", zone.lat - wideDelta)
            .lte("lat", zone.lat + wideDelta)
            .gte("lng", zone.lng - wideDelta)
            .lte("lng", zone.lng + wideDelta)
            .limit(200);

          if (
            !muisWideRes.error &&
            Array.isArray(muisWideRes.data) &&
            muisWideRes.data.length > rawMuisRows.length
          ) {
            rawMuisRows = muisWideRes.data as Record<string, unknown>[];
          }
        }

        // Only expand island-wide & set outOfZoneNote if even 0.06 bounding box returned 0 rows
        if (rawMuisRows.length === 0) {
          const muisIslandRes = await supabase
            .from("muis_establishments")
            .select(MUIS_SELECT_COLUMNS)
            .limit(200);

          if (
            !muisIslandRes.error &&
            Array.isArray(muisIslandRes.data) &&
            muisIslandRes.data.length > 0
          ) {
            const sortedIsland = mapMuisRows(
              muisIslandRes.data as Record<string, unknown>[],
              zone.lat,
              zone.lng
            );
            muisCandidates = sortedIsland.slice(0, 25).map((item) => item.row);
            if (curatedRestaurants.length === 0) {
              outOfZoneNote = `No verified MUIS outlets within 6.5km of ${zone.label} in our registry — showing the nearest MUIS-verified options across Singapore instead.`;
            }
          }
        } else {
          const sorted = mapMuisRows(rawMuisRows, zone.lat, zone.lng);
          muisCandidates = sorted.slice(0, 30).map((item) => item.row);
        }

        if (!hawkerRes.error && Array.isArray(hawkerRes.data)) {
          hawkerStalls = (hawkerRes.data as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            centre_name: String(row.centre_name ?? "").trim(),
            lat: Number(row.lat),
            lng: Number(row.lng),
            stall_name: String(row.stall_name ?? "").trim(),
            unit_no: row.unit_no ? String(row.unit_no) : null,
            cuisine: row.cuisine ? String(row.cuisine) : null,
            is_muis_halal: Boolean(row.is_muis_halal),
            avg_price_sgd:
              row.avg_price_sgd !== null && row.avg_price_sgd !== undefined
                ? Number(row.avg_price_sgd)
                : null,
            signature_dish: row.signature_dish ? String(row.signature_dish) : null,
          }));
        }
      }

      options = await recommendVerifiedSpots({
        constraints,
        profiles,
        curatedRestaurants,
        muisCandidates,
        hawkerStalls,
        excludeVenues,
        outOfZoneNote,
      });
    }

    const now = new Date().toISOString();
    let poll: Poll = {
      id: `poll-${randomUUID()}`,
      room_id: roomId,
      message_id: null,
      winning_option_id: null,
      options,
      status: "open",
      created_at: now,
    };

    let message: Message = {
      id: `msg-${randomUUID()}`,
      room_id: roomId,
      sender_id: "ai",
      content: JSON.stringify({ poll_id: poll.id }),
      message_type: "poll",
      created_at: now,
    };

    if (supabase) {
      // Live schema has messages.sender_id as uuid FK -> profiles.id (nullable or UUID)
      // and polls.message_id as uuid FK -> messages.id. Insert messages FIRST, then polls!
      let msgInsert = await supabase
        .from("messages")
        .insert({
          room_id: roomId,
          sender_id: null,
          content: JSON.stringify({ poll_id: null }),
          message_type: "poll",
          metadata: {},
        })
        .select("*")
        .single();

      if (msgInsert.error && fallbackMemberId) {
        msgInsert = await supabase
          .from("messages")
          .insert({
            room_id: roomId,
            sender_id: fallbackMemberId,
            content: JSON.stringify({ poll_id: null }),
            message_type: "poll",
            metadata: {},
          })
          .select("*")
          .single();
      }

      if (msgInsert.error) {
        msgInsert = await supabase
          .from("messages")
          .insert({
            room_id: roomId,
            sender_id: fallbackMemberId || "ai",
            content: JSON.stringify({ poll_id: null }),
            message_type: "poll",
          })
          .select("*")
          .single();
      }

      const insertedMsgId =
        !msgInsert.error && msgInsert.data
          ? String((msgInsert.data as Record<string, unknown>).id)
          : null;

      let pollInsert = await supabase
        .from("polls")
        .insert({
          room_id: roomId,
          message_id: insertedMsgId,
          options,
          status: "open",
        })
        .select("*")
        .single();

      if (pollInsert.error && insertedMsgId) {
        pollInsert = await supabase
          .from("polls")
          .insert({
            room_id: roomId,
            options,
            status: "open",
          })
          .select("*")
          .single();
      }

      if (!pollInsert.error && pollInsert.data) {
        const pRow = pollInsert.data as Record<string, unknown>;
        poll = {
          id: String(pRow.id),
          room_id: String(pRow.room_id),
          message_id: typeof pRow.message_id === "string" ? pRow.message_id : insertedMsgId,
          winning_option_id:
            typeof pRow.winning_option_id === "string" ? pRow.winning_option_id : null,
          options: Array.isArray(pRow.options) ? (pRow.options as PollOption[]) : options,
          status: typeof pRow.status === "string" ? pRow.status : "open",
          created_at: typeof pRow.created_at === "string" ? pRow.created_at : now,
        };
      }

      const pollContent = JSON.stringify({ poll_id: poll.id });

      if (insertedMsgId) {
        const msgUpdate = await supabase
          .from("messages")
          .update({
            content: pollContent,
            metadata: { poll_id: poll.id },
          })
          .eq("id", insertedMsgId)
          .select("*")
          .single();

        if (msgUpdate.error) {
          await supabase
            .from("messages")
            .update({ content: pollContent })
            .eq("id", insertedMsgId);
        }

        const mRow =
          (!msgUpdate.error && msgUpdate.data
            ? (msgUpdate.data as Record<string, unknown>)
            : (msgInsert.data as Record<string, unknown>)) ?? {};

        message = {
          id: insertedMsgId,
          room_id: String(mRow.room_id ?? roomId),
          sender_id: mRow.sender_id ? String(mRow.sender_id) : "ai",
          content: pollContent,
          message_type: "poll",
          created_at: String(mRow.created_at ?? now),
        };
      } else {
        message = {
          ...message,
          content: pollContent,
        };
      }

      if (outOfZoneNote !== null) {
        await supabase
          .from("rooms")
          .update({
            active_constraints: {
              ...constraints,
              out_of_zone_note: outOfZoneNote,
            },
          })
          .eq("id", roomId);
      }
    }

    return NextResponse.json({
      poll,
      message,
      outOfZoneNote,
      muisScannedCount,
    });
  } catch (err) {
    console.error("[/api/recommend] Error:", err);
    return NextResponse.json(
      { error: "Failed to generate recommendations" },
      { status: 500 }
    );
  }
}
