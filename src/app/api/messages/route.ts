import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { DEMO_PROFILES, DEMO_ROOM } from "@/lib/demo-fallback";
import { analyzeChatBanter } from "@/lib/gemini";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ActiveConstraints, Message, Profile } from "@/types/makanlah";

interface PostMessageBody {
  roomId?: string;
  senderId?: string;
  content?: string;
  localMessages?: Message[];
  localProfiles?: Profile[];
  prevConstraints?: ActiveConstraints | null;
}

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
          supabase.from("rooms").select("active_constraints").eq("id", roomId).single(),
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

        const profiles: Profile[] =
          Array.isArray(profilesRes.data) && profilesRes.data.length > 0
            ? (profilesRes.data as Profile[])
            : body.localProfiles ?? DEMO_PROFILES;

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

          return NextResponse.json({
            message: insertedMessage,
            activeConstraints,
          });
        }

        return NextResponse.json({
          message: insertedMessage,
          activeConstraints: latestExisting ?? activeConstraints,
        });
      }

      if (insertRes.error) {
        console.error("[/api/messages] Supabase insert failed, falling back locally:", insertRes.error.message);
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
    const activeConstraints = await analyzeChatBanter(
      combinedMessages,
      profiles,
      body.prevConstraints ?? null
    );

    return NextResponse.json({
      message: localMessage,
      activeConstraints: {
        ...activeConstraints,
        last_analyzed_message_at: createdAt,
      },
    });
  } catch (err) {
    console.error("[/api/messages] Error:", err);
    return NextResponse.json(
      { error: "Failed to process message" },
      { status: 500 }
    );
  }
}
