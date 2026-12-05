import { NextResponse } from "next/server";
import { DEFAULT_CONSTRAINTS, DEMO_ROOM } from "@/lib/demo-fallback";
import { getSupabaseServerClient } from "@/lib/supabase/server";

interface ResetBody {
  roomId?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as ResetBody;
    const roomId = body.roomId?.trim() || DEMO_ROOM.id;

    const resetConstraints = {
      ...DEFAULT_CONSTRAINTS,
      hard_constraints: ["MUIS_HALAL"],
    };

    const supabase = getSupabaseServerClient();
    if (supabase) {
      const pollsRes = await supabase
        .from("polls")
        .select("id")
        .eq("room_id", roomId);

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
