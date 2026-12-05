import { NextResponse } from "next/server";
import { DEMO_ROOM } from "@/lib/demo-fallback";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { PollOption, PollVote, VoteType } from "@/types/makanlah";

interface VoteBody {
  pollId?: string;
  userId?: string;
  optionId?: string;
  vote?: VoteType;
  lockImmediately?: boolean;
  memberIds?: string[];
  currentVotes?: PollVote[];
  options?: PollOption[];
}

function isValidVote(val: unknown): val is VoteType {
  return val === "yes" || val === "no" || val === "love";
}

function evaluateConsensus(params: {
  votes: PollVote[];
  memberIds: string[];
  optionIds: string[];
}): {
  status: "open" | "consensus" | "rerolled";
  consensusOptionId: string | null;
  allVetoed: boolean;
} {
  const { votes, memberIds, optionIds } = params;
  const effectiveMembers = memberIds.length > 0 ? memberIds : DEMO_ROOM.member_ids;

  const uniqueOptionIds =
    optionIds.length > 0
      ? optionIds
      : Array.from(new Set(votes.map((v) => v.option_id)));

  // Deduplicate latest vote per (user_id, option_id)
  const latestMap = new Map<string, PollVote>();
  for (const v of votes) {
    latestMap.set(`${v.user_id}::${v.option_id}`, v);
  }
  const normalizedVotes = Array.from(latestMap.values());

  // 1. Instant consensus: ANY option with positive votes ("yes" | "love") from ALL members and 0 "no" votes
  let instantWinner: { optionId: string; score: number } | null = null;
  for (const optId of uniqueOptionIds) {
    const optVotes = normalizedVotes.filter((v) => v.option_id === optId);
    const hasNo = optVotes.some((v) => v.vote === "no");
    if (hasNo) continue;

    const positiveMemberCount = effectiveMembers.filter((mId) =>
      optVotes.some(
        (v) => v.user_id === mId && (v.vote === "yes" || v.vote === "love")
      )
    ).length;

    if (positiveMemberCount >= effectiveMembers.length && effectiveMembers.length > 0) {
      const score = optVotes.reduce(
        (acc, v) => acc + (v.vote === "love" ? 2 : v.vote === "yes" ? 1 : 0),
        0
      );
      if (!instantWinner || score > instantWinner.score) {
        instantWinner = { optionId: optId, score };
      }
    }
  }

  if (instantWinner) {
    return {
      status: "consensus",
      consensusOptionId: instantWinner.optionId,
      allVetoed: false,
    };
  }

  // 2. All vetoed: EVERY option in the poll has at least one "no" vote
  if (
    uniqueOptionIds.length > 0 &&
    uniqueOptionIds.every((optId) =>
      normalizedVotes.some((v) => v.option_id === optId && v.vote === "no")
    )
  ) {
    return {
      status: "rerolled",
      consensusOptionId: null,
      allVetoed: true,
    };
  }

  // 3. Full ballot tie-breaker: every member voted on every option, pick highest score among 0-"no" options
  const allMembersVotedAllOptions =
    uniqueOptionIds.length > 0 &&
    effectiveMembers.length > 0 &&
    effectiveMembers.every((mId) =>
      uniqueOptionIds.every((optId) => latestMap.has(`${mId}::${optId}`))
    );

  if (allMembersVotedAllOptions) {
    let bestTieBreak: { optionId: string; score: number } | null = null;
    for (const optId of uniqueOptionIds) {
      const optVotes = normalizedVotes.filter((v) => v.option_id === optId);
      if (optVotes.some((v) => v.vote === "no")) continue;
      const score = optVotes.reduce(
        (acc, v) => acc + (v.vote === "love" ? 2 : v.vote === "yes" ? 1 : 0),
        0
      );
      if (!bestTieBreak || score > bestTieBreak.score) {
        bestTieBreak = { optionId: optId, score };
      }
    }
    if (bestTieBreak) {
      return {
        status: "consensus",
        consensusOptionId: bestTieBreak.optionId,
        allVetoed: false,
      };
    }
  }

  return {
    status: "open",
    consensusOptionId: null,
    allVetoed: false,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as VoteBody;
    const pollId = body.pollId?.trim();
    const userId = body.userId?.trim();
    const optionId = body.optionId?.trim();
    const lockImmediately = Boolean(body.lockImmediately);
    const vote: VoteType | undefined = lockImmediately
      ? isValidVote(body.vote)
        ? body.vote
        : "love"
      : body.vote;

    if (!pollId || !userId || !optionId || !isValidVote(vote)) {
      return NextResponse.json(
        { error: "pollId, userId, optionId, and valid vote ('yes' | 'no' | 'love') are required" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    let votes: PollVote[] = [];
    let memberIds: string[] = Array.isArray(body.memberIds) && body.memberIds.length > 0
      ? body.memberIds
      : DEMO_ROOM.member_ids;
    let optionIds: string[] = Array.isArray(body.options)
      ? body.options.map((o) => o.id)
      : [];

    if (supabase) {
      const upsertRes = await supabase
        .from("poll_votes")
        .upsert(
          {
            poll_id: pollId,
            user_id: userId,
            option_id: optionId,
            vote,
          },
          { onConflict: "poll_id,user_id,option_id" }
        );

      if (upsertRes.error) {
        // Fallback if composite unique constraint does not exist on (poll_id, user_id, option_id)
        await supabase
          .from("poll_votes")
          .delete()
          .match({ poll_id: pollId, user_id: userId, option_id: optionId });

        const insertRes = await supabase.from("poll_votes").insert({
          poll_id: pollId,
          user_id: userId,
          option_id: optionId,
          vote,
        });

        if (insertRes.error) {
          console.error("[/api/vote] Supabase vote write failed:", insertRes.error.message);
        }
      }

      const [votesRes, pollRes] = await Promise.all([
        supabase.from("poll_votes").select("*").eq("poll_id", pollId),
        supabase.from("polls").select("room_id, options").eq("id", pollId).single(),
      ]);

      if (!votesRes.error && Array.isArray(votesRes.data)) {
        votes = (votesRes.data as Record<string, unknown>[]).map((v) => ({
          id: v.id ? String(v.id) : undefined,
          poll_id: String(v.poll_id),
          user_id: String(v.user_id),
          option_id: String(v.option_id),
          vote: isValidVote(v.vote) ? v.vote : "yes",
        }));
      }

      if (!pollRes.error && pollRes.data) {
        if (optionIds.length === 0 && Array.isArray(pollRes.data.options)) {
          optionIds = (pollRes.data.options as PollOption[]).map((o) => o.id);
        }
        if (!body.memberIds?.length && pollRes.data.room_id) {
          const roomRes = await supabase
            .from("rooms")
            .select("member_ids")
            .eq("id", String(pollRes.data.room_id))
            .single();
          if (!roomRes.error && Array.isArray(roomRes.data?.member_ids) && roomRes.data.member_ids.length > 0) {
            memberIds = roomRes.data.member_ids.map(String);
          }
        }
      }
    }

    // If Supabase wasn't configured or returned empty due to local-only poll
    if (votes.length === 0) {
      const existing = (body.currentVotes ?? []).filter(
        (v) => !(v.poll_id === pollId && v.user_id === userId && v.option_id === optionId)
      );
      votes = [
        ...existing,
        {
          poll_id: pollId,
          user_id: userId,
          option_id: optionId,
          vote,
        },
      ];
    }

    const evaluation = lockImmediately
      ? {
          status: "consensus" as const,
          consensusOptionId: optionId,
          allVetoed: false,
        }
      : evaluateConsensus({
          votes: votes.filter((v) => v.poll_id === pollId),
          memberIds,
          optionIds,
        });

    if (supabase && (evaluation.status === "consensus" || evaluation.status === "rerolled")) {
      const updatePayload: Record<string, unknown> = { status: evaluation.status };
      if (evaluation.status === "consensus" && evaluation.consensusOptionId) {
        updatePayload.winning_option_id = evaluation.consensusOptionId;
      }
      const updateRes = await supabase
        .from("polls")
        .update(updatePayload)
        .eq("id", pollId);

      if (updateRes.error && "winning_option_id" in updatePayload) {
        await supabase
          .from("polls")
          .update({ status: evaluation.status })
          .eq("id", pollId);
      }
    }

    return NextResponse.json({
      votes,
      status: evaluation.status,
      consensusOptionId: evaluation.consensusOptionId,
      allVetoed: evaluation.allVetoed,
    });
  } catch (err) {
    console.error("[/api/vote] Error:", err);
    return NextResponse.json(
      { error: "Failed to record vote" },
      { status: 500 }
    );
  }
}
