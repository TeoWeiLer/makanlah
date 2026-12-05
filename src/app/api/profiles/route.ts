import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { DEFAULT_CONSTRAINTS, DEMO_ROOM } from "@/lib/demo-fallback";
import { extractHardConstraints } from "@/lib/gemini";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ActiveConstraints, Profile, Room } from "@/types/makanlah";
import type { SupabaseClient } from "@supabase/supabase-js";

interface ProfileMutationBody {
  profileId?: string;
  roomId?: string;
  name?: string;
  avatar_emoji?: string;
  favorite_cuisines?: string[];
  vibe_prefs?: string[];
  silent_requirements?: string[];
}

function normalizeSilentRequirement(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (lower.includes("muis") || lower.includes("halal")) return "MUIS_HALAL";
  if (lower.includes("veg")) return "VEGETARIAN";
  if (lower.includes("pork")) return "NO_PORK";
  if (lower.includes("beef")) return "NO_BEEF";
  if (lower.includes("seafood") || lower.includes("shellfish")) return "NO_SEAFOOD";
  return clean.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") || null;
}

function toBaseSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "member"
  );
}

function dedupeStrings(items: string[]): string[] {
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

function normalizeRoomName(rawName: unknown): string {
  const clean = typeof rawName === "string" ? rawName.trim() : "";
  if (!clean || clean.toLowerCase().startsWith("dinner tonight lah")) {
    return "MakanLah!";
  }
  return clean;
}

function deriveRoleLabel(hardConstraints: string[]): string {
  if (hardConstraints.includes("MUIS_HALAL")) return "MUIS Anchor";
  if (hardConstraints.includes("VEGETARIAN")) return "Vegetarian";
  return "Makan Kaki";
}

async function recomputeAndSaveRoomConstraints(
  supabase: SupabaseClient,
  roomId: string,
  nextMemberIds?: string[]
): Promise<Room | null> {
  const roomRes = await supabase.from("rooms").select("*").eq("id", roomId).single();
  if (roomRes.error || !roomRes.data) return null;

  const roomRow = roomRes.data as Record<string, unknown>;
  const memberIds =
    nextMemberIds ??
    (Array.isArray(roomRow.member_ids) ? roomRow.member_ids.map(String) : []);

  let memberProfiles: Profile[] = [];
  if (memberIds.length > 0) {
    const profilesRes = await supabase.from("profiles").select("*").in("id", memberIds);
    if (!profilesRes.error && Array.isArray(profilesRes.data)) {
      memberProfiles = profilesRes.data as Profile[];
    }
  }

  const prevConstraints =
    roomRow.active_constraints && typeof roomRow.active_constraints === "object"
      ? (roomRow.active_constraints as ActiveConstraints)
      : { ...DEFAULT_CONSTRAINTS };

  // Recompute hard_constraints strictly from current room member profiles
  const recomputedHard = extractHardConstraints(memberProfiles, null);
  const hasVegProfile = recomputedHard.includes("VEGETARIAN");
  const chatVegDetected = Boolean(prevConstraints.decisions?.needs_vegetarian);
  const needsVegetarian = hasVegProfile || chatVegDetected;
  const vegetarianMode =
    prevConstraints.vegetarian_mode === "fully_vegetarian" && needsVegetarian
      ? "fully_vegetarian"
      : needsVegetarian
        ? "veg_options"
        : "none";

  const nextConstraints: ActiveConstraints = {
    ...DEFAULT_CONSTRAINTS,
    ...prevConstraints,
    hard_constraints: recomputedHard,
    needs_vegetarian: needsVegetarian,
    vegetarian_mode: vegetarianMode,
  };

  const updateRes = await supabase
    .from("rooms")
    .update({
      member_ids: memberIds,
      active_constraints: nextConstraints,
    })
    .eq("id", roomId)
    .select("*")
    .single();

  return {
    id: String(roomRow.id),
    name: normalizeRoomName(roomRow.name),
    member_ids:
      !updateRes.error && Array.isArray(updateRes.data?.member_ids)
        ? updateRes.data.member_ids.map(String)
        : memberIds,
    active_constraints: nextConstraints,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ProfileMutationBody;
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;
    const name = body.name?.trim();

    if (!name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const avatarEmoji = body.avatar_emoji?.trim() || "🍜";
    const favoriteCuisines = dedupeStrings(
      Array.isArray(body.favorite_cuisines) ? body.favorite_cuisines.map(String) : []
    );
    const vibePrefs = dedupeStrings(
      Array.isArray(body.vibe_prefs) ? body.vibe_prefs.map(String) : []
    );
    const hardConstraints = dedupeStrings(
      (Array.isArray(body.silent_requirements) ? body.silent_requirements : [])
        .map((r) => normalizeSilentRequirement(String(r)))
        .filter((r): r is string => Boolean(r))
    );

    const halalTier = hardConstraints.includes("MUIS_HALAL")
      ? "MUIS_CERTIFIED_ONLY"
      : "NONE";

    // Explicitly NO budget stored on profiles — budget changes per meal
    const softPrefs = {
      favorite_cuisines: favoriteCuisines,
      vibe_prefs: vibePrefs,
    };
    const roleLabel = deriveRoleLabel(hardConstraints);
    const baseSlug = toBaseSlug(name);
    const supabase = getSupabaseServerClient();

    if (supabase) {
      const existingSlugRes = await supabase
        .from("profiles")
        .select("slug")
        .eq("slug", baseSlug)
        .limit(1);

      const finalSlug =
        !existingSlugRes.error &&
        Array.isArray(existingSlugRes.data) &&
        existingSlugRes.data.length > 0
          ? `${baseSlug}-${randomUUID().slice(0, 4)}`
          : baseSlug;

      const insertRes = await supabase
        .from("profiles")
        .insert({
          name,
          slug: finalSlug,
          avatar_emoji: avatarEmoji,
          hard_constraints: hardConstraints,
          halal_tier: halalTier,
          soft_prefs: softPrefs,
          role_label: roleLabel,
        })
        .select("*")
        .single();

      if (insertRes.error || !insertRes.data) {
        console.error("[/api/profiles] Insert failed:", insertRes.error?.message);
        return NextResponse.json(
          { error: insertRes.error?.message || "Failed to save profile" },
          { status: 500 }
        );
      }

      const row = insertRes.data as Record<string, unknown>;
      const profile: Profile = {
        id: String(row.id),
        slug: typeof row.slug === "string" ? row.slug : finalSlug,
        name: String(row.name ?? name),
        avatar_emoji: String(row.avatar_emoji ?? avatarEmoji),
        hard_constraints: hardConstraints,
        halal_tier: halalTier,
        soft_prefs: softPrefs,
        role_label: typeof row.role_label === "string" ? row.role_label : roleLabel,
      };

      const roomRes = await supabase
        .from("rooms")
        .select("member_ids")
        .eq("id", roomId)
        .single();
      const prevMembers =
        !roomRes.error && Array.isArray(roomRes.data?.member_ids)
          ? roomRes.data.member_ids.map(String)
          : [];
      const nextMembers = prevMembers.includes(profile.id)
        ? prevMembers
        : [...prevMembers, profile.id];

      const updatedRoom = await recomputeAndSaveRoomConstraints(supabase, roomId, nextMembers);

      return NextResponse.json({
        profile,
        ...(updatedRoom ? { room: updatedRoom } : {}),
      });
    }

    // demo_local fallback
    const localId = `${baseSlug}-${randomUUID().slice(0, 6)}`;
    const profile: Profile = {
      id: localId,
      slug: baseSlug,
      name,
      avatar_emoji: avatarEmoji,
      hard_constraints: hardConstraints,
      halal_tier: halalTier,
      soft_prefs: softPrefs,
      role_label: roleLabel,
    };

    return NextResponse.json({ profile });
  } catch (err) {
    console.error("[/api/profiles] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create profile" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as ProfileMutationBody;
    const profileId = body.profileId?.trim();
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;
    const name = body.name?.trim();

    if (!profileId || !name) {
      return NextResponse.json(
        { error: "profileId and name are required" },
        { status: 400 }
      );
    }

    const avatarEmoji = body.avatar_emoji?.trim() || "🍜";
    const favoriteCuisines = dedupeStrings(
      Array.isArray(body.favorite_cuisines) ? body.favorite_cuisines.map(String) : []
    );
    const vibePrefs = dedupeStrings(
      Array.isArray(body.vibe_prefs) ? body.vibe_prefs.map(String) : []
    );
    const hardConstraints = dedupeStrings(
      (Array.isArray(body.silent_requirements) ? body.silent_requirements : [])
        .map((r) => normalizeSilentRequirement(String(r)))
        .filter((r): r is string => Boolean(r))
    );

    const halalTier = hardConstraints.includes("MUIS_HALAL")
      ? "MUIS_CERTIFIED_ONLY"
      : "NONE";
    const softPrefs = {
      favorite_cuisines: favoriteCuisines,
      vibe_prefs: vibePrefs,
    };
    const roleLabel = deriveRoleLabel(hardConstraints);

    const supabase = getSupabaseServerClient();
    if (supabase) {
      const updateRes = await supabase
        .from("profiles")
        .update({
          name,
          avatar_emoji: avatarEmoji,
          hard_constraints: hardConstraints,
          halal_tier: halalTier,
          soft_prefs: softPrefs,
          role_label: roleLabel,
        })
        .eq("id", profileId)
        .select("*")
        .single();

      if (updateRes.error || !updateRes.data) {
        console.error("[/api/profiles] PATCH failed:", updateRes.error?.message);
        return NextResponse.json(
          { error: updateRes.error?.message || "Failed to update profile" },
          { status: 500 }
        );
      }

      const row = updateRes.data as Record<string, unknown>;
      const profile: Profile = {
        id: String(row.id),
        slug: typeof row.slug === "string" ? row.slug : toBaseSlug(name),
        name: String(row.name ?? name),
        avatar_emoji: String(row.avatar_emoji ?? avatarEmoji),
        hard_constraints: hardConstraints,
        halal_tier: halalTier,
        soft_prefs: softPrefs,
        role_label: typeof row.role_label === "string" ? row.role_label : roleLabel,
      };

      const updatedRoom = await recomputeAndSaveRoomConstraints(supabase, roomId);

      return NextResponse.json({
        profile,
        ...(updatedRoom ? { room: updatedRoom } : {}),
      });
    }

    const profile: Profile = {
      id: profileId,
      slug: toBaseSlug(name),
      name,
      avatar_emoji: avatarEmoji,
      hard_constraints: hardConstraints,
      halal_tier: halalTier,
      soft_prefs: softPrefs,
      role_label: roleLabel,
    };

    return NextResponse.json({ profile });
  } catch (err) {
    console.error("[/api/profiles] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    let profileId = url.searchParams.get("profileId")?.trim() || "";
    let roomId = url.searchParams.get("roomId")?.trim() || "";

    if (!profileId) {
      const body = (await request.json().catch(() => ({}))) as {
        profileId?: string;
        roomId?: string;
      };
      profileId = body.profileId?.trim() || "";
      roomId = roomId || body.roomId?.trim() || "";
    }

    roomId = roomId || DEMO_ROOM.id;

    if (!profileId) {
      return NextResponse.json({ error: "profileId is required" }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (supabase) {
      const roomRes = await supabase
        .from("rooms")
        .select("member_ids")
        .eq("id", roomId)
        .single();

      if (!roomRes.error && roomRes.data) {
        const currentMembers = Array.isArray(roomRes.data.member_ids)
          ? roomRes.data.member_ids.map(String)
          : [];
        if (currentMembers.length <= 1 && currentMembers.includes(profileId)) {
          return NextResponse.json(
            { error: "At least one member must remain in the room" },
            { status: 400 }
          );
        }

        const nextMembers = currentMembers.filter((id) => id !== profileId);
        const updatedRoom = await recomputeAndSaveRoomConstraints(
          supabase,
          roomId,
          nextMembers
        );

        return NextResponse.json({
          removedProfileId: profileId,
          ...(updatedRoom ? { room: updatedRoom } : {}),
        });
      }
    }

    return NextResponse.json({ removedProfileId: profileId });
  } catch (err) {
    console.error("[/api/profiles] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to remove profile" },
      { status: 500 }
    );
  }
}
