import { NextResponse } from "next/server";
import { DEFAULT_CONSTRAINTS, DEMO_ROOM } from "@/lib/demo-fallback";
import { extractHardConstraints } from "@/lib/gemini";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ActiveConstraints, Profile } from "@/types/makanlah";

interface ResetBody {
  roomId?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as ResetBody;
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;

    let resetConstraints: ActiveConstraints = {
      ...DEFAULT_CONSTRAINTS,
      hard_constraints: ["MUIS_HALAL"],
      needs_vegetarian: false,
      vegetarian_mode: "none",
    };

    const supabase = getSupabaseServerClient();
    if (supabase) {
      const [pollsRes, profilesRes] = await Promise.all([
        supabase.from("polls").select("id").eq("room_id", roomId),
        supabase.from("profiles").select("*"),
      ]);

      if (!profilesRes.error && Array.isArray(profilesRes.data) && profilesRes.data.length > 0) {
        const hard = extractHardConstraints(profilesRes.data as Profile[]);
        const hasVeg = hard.includes("VEGETARIAN");
        resetConstraints = {
          ...DEFAULT_CONSTRAINTS,
          hard_constraints: hard.length > 0 ? hard : ["MUIS_HALAL"],
          needs_vegetarian: hasVeg,
          vegetarian_mode: hasVeg ? "veg_options" : "none",
        };
      }

      if (!pollsRes.error && Array.isArray(pollsRes.data) && pollsRes.data.length > 0) {
        const pollIds = pollsRes.data.map((p) => String((p as Record<string, unknown>).id));
        await supabase.from("poll_votes").delete().in("poll_id", pollIds);
      }

      await supabase.from("polls").delete().eq("room_id", roomId);
      await supabase.from("messages").delete().eq("room_id", roomId);
      await supabase
        .from("rooms")
        .update({ active_constraints: resetConstraints })
        .eq("id", roomId);
    }

    return NextResponse.json({
      ok: true,
      roomId,
      activeConstraints: resetConstraints,
    });
  } catch (err) {
    console.error("[/api/reset] Error:", err);
    return NextResponse.json(
      { error: "Failed to reset room" },
      { status: 500 }
    );
  }
}
