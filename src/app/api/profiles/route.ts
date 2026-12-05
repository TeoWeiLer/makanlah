import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { DEFAULT_CONSTRAINTS, DEMO_ROOM } from "@/lib/demo-fallback";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ActiveConstraints, Profile, Room } from "@/types/makanlah";

interface CreateProfileBody {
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

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreateProfileBody;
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

    const roleLabel = hardConstraints.includes("MUIS_HALAL")
      ? "MUIS Anchor"
      : hardConstraints.includes("VEGETARIAN")
        ? "Vegetarian"
        : "Makan Kaki";

    const baseSlug = toBaseSlug(name);
    const supabase = getSupabaseServerClient();

    if (supabase) {
      // Check for duplicate slug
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

      // Update room.member_ids and merge hard_constraints into room.active_constraints
      let updatedRoom: Room | null = null;
      const roomRes = await supabase
        .from("rooms")
        .select("*")
        .eq("id", roomId)
        .single();

      if (!roomRes.error && roomRes.data) {
        const roomRow = roomRes.data as Record<string, unknown>;
        const prevMembers = Array.isArray(roomRow.member_ids)
          ? roomRow.member_ids.map(String)
          : [];
        const nextMembers = prevMembers.includes(profile.id)
          ? prevMembers
          : [...prevMembers, profile.id];

        const prevConstraints =
          roomRow.active_constraints && typeof roomRow.active_constraints === "object"
            ? (roomRow.active_constraints as ActiveConstraints)
            : { ...DEFAULT_CONSTRAINTS };

        const mergedHard = dedupeStrings([
          ...(prevConstraints.hard_constraints ?? []),
          ...hardConstraints,
        ]);

        const addsVeg = hardConstraints.includes("VEGETARIAN");
        const nextConstraints: ActiveConstraints = {
          ...DEFAULT_CONSTRAINTS,
          ...prevConstraints,
          hard_constraints: mergedHard,
          needs_vegetarian: Boolean(prevConstraints.needs_vegetarian || addsVeg),
          vegetarian_mode:
            prevConstraints.vegetarian_mode === "fully_vegetarian"
              ? "fully_vegetarian"
              : prevConstraints.needs_vegetarian || addsVeg
                ? "veg_options"
                : "none",
        };

        const updateRoomRes = await supabase
          .from("rooms")
          .update({
            member_ids: nextMembers,
            active_constraints: nextConstraints,
          })
          .eq("id", roomId)
          .select("*")
          .single();

        const rawName =
          typeof roomRow.name === "string" ? roomRow.name.trim() : "";
        const normalizedName =
          !rawName || rawName.toLowerCase().startsWith("dinner tonight lah")
            ? "MakanLah!"
            : rawName;

        updatedRoom = {
          id: String(roomRow.id),
          name: normalizedName,
          member_ids:
            !updateRoomRes.error && Array.isArray(updateRoomRes.data?.member_ids)
              ? updateRoomRes.data.member_ids.map(String)
              : nextMembers,
          active_constraints: nextConstraints,
        };
      }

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
    console.error("[/api/profiles] Error:", err);
    return NextResponse.json(
      { error: "Failed to create profile" },
      { status: 500 }
    );
  }
}
