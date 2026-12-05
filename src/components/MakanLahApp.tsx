"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  ActiveConstraints,
  KopiMood,
  Message,
  Poll,
  PollOption,
  PollVote,
  Profile,
  Room,
  RoomBootstrapPayload,
  VoteType,
} from "@/types/makanlah";
import {
  DEFAULT_CONSTRAINTS,
  DEMO_PROFILES,
  DEMO_ROOM,
} from "@/lib/demo-fallback";
import { resolveSgZone } from "@/lib/sg-zones";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { KopiMascot } from "./KopiMascot";
import { ConstraintHeader } from "./ConstraintHeader";
import { AiSearchSequence } from "./AiSearchSequence";
import { GroupProfilesModal } from "./GroupProfilesModal";
import { DemoControlsModal, QrJoinModal } from "./QrAndDemoModals";
import { PollCardList } from "./PollCardList";
import { ConsensusBanner } from "./ConsensusBanner";
import { Map3DSheet } from "./Map3DSheet";

const STARTER_CHIPS = [
  "Friday dinner near Bugis? Anything lah",
  "Up to you guys! Just want something spicy 🌶️",
  "Budget under $25, no Japanese pls",
  "Priya needs veg options too 🥗",
  "Hawker also can lah, anything!",
];

const DEMO_SCRIPT_TURNS: Array<{ alias: string; text: string }> = [
  {
    alias: "weilin",
    text: "Friday dinner near Bugis? What do you guys feel like?",
  },
  {
    alias: "marcus",
    text: "Hmm anything lah, maybe something spicy?",
  },
  {
    alias: "priya",
    text: "Up to you guys! Under $25 pls and no Japanese, just had sushi for lunch 😅",
  },
  {
    alias: "weilin",
    text: "Haha okay anything lah, both of you decide!",
  },
];

type ProfileWithSlug = Profile & { slug?: string | null };
type PollWithMeta = Poll & {
  message_id?: string | null;
  winning_option_id?: string | null;
};

function normalizeKey(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isMuisHalalProfile(profile?: Profile | null): boolean {
  if (!profile) return false;
  if (
    profile.halal_tier &&
    profile.halal_tier.trim().toUpperCase() !== "NONE" &&
    profile.halal_tier.toLowerCase().includes("muis")
  ) {
    return true;
  }
  const hc = profile.hard_constraints;
  if (Array.isArray(hc)) {
    return hc.some((c) => String(c).toLowerCase().includes("muis"));
  }
  if (typeof hc === "string") {
    return hc.toLowerCase().includes("muis");
  }
  if (hc && typeof hc === "object") {
    return JSON.stringify(hc).toLowerCase().includes("muis");
  }
  return false;
}

function resolveProfileByAlias(
  profiles: Profile[],
  alias: string | null | undefined
): Profile | null {
  if (!alias || profiles.length === 0) return null;
  const target = normalizeKey(alias);
  if (!target) return null;

  return (
    profiles.find((p) => {
      const slug = (p as ProfileWithSlug).slug;
      return Boolean(slug && normalizeKey(slug) === target);
    }) ??
    profiles.find((p) => normalizeKey(p.id) === target) ??
    profiles.find((p) => normalizeKey(p.name) === target) ??
    profiles.find((p) => {
      const slug = (p as ProfileWithSlug).slug;
      return Boolean(slug && normalizeKey(slug).startsWith(target));
    }) ??
    profiles.find((p) => normalizeKey(p.name).startsWith(target)) ??
    null
  );
}

function extractPollId(
  content: string,
  polls: Poll[],
  messageId?: string
): string | null {
  if (messageId) {
    const byMsgId = polls.find(
      (p) => (p as PollWithMeta).message_id === messageId
    );
    if (byMsgId) return byMsgId.id;
  }
  const trimmed = content?.trim();
  if (!trimmed) return null;
  if (polls.some((p) => p.id === trimmed)) return trimmed;
  try {
    const parsed = JSON.parse(trimmed) as { poll_id?: string; pollId?: string };
    return parsed.poll_id ?? parsed.pollId ?? null;
  } catch {
    return null;
  }
}

function computeConsensusOptionId(
  poll: Poll,
  allVotes: PollVote[],
  memberCount: number,
  explicitWinnerId?: string | null
): string | null {
  const dbWinningId = (poll as PollWithMeta).winning_option_id;
  const resolvedExplicit = explicitWinnerId ?? dbWinningId ?? null;
  if (resolvedExplicit && poll.options.some((o) => o.id === resolvedExplicit)) {
    return resolvedExplicit;
  }

  const pollVotes = allVotes.filter((v) => v.poll_id === poll.id);
  const required = Math.max(1, memberCount);

  // Instant 3/3 positive consensus with zero vetoes
  for (const opt of poll.options) {
    const optVotes = pollVotes.filter((v) => v.option_id === opt.id);
    const hasVeto = optVotes.some((v) => v.vote === "no");
    if (hasVeto) continue;
    const positiveVoters = new Set(
      optVotes
        .filter((v) => v.vote === "yes" || v.vote === "love")
        .map((v) => v.user_id)
    );
    if (positiveVoters.size >= required) {
      return opt.id;
    }
  }

  // If server already marked poll consensus (e.g. tie-breaker after full ballot)
  if (poll.status === "consensus") {
    let bestId: string | null = null;
    let bestScore = -1;
    for (const opt of poll.options) {
      const optVotes = pollVotes.filter((v) => v.option_id === opt.id);
      if (optVotes.some((v) => v.vote === "no")) continue;
      const score = optVotes.reduce(
        (acc, v) => acc + (v.vote === "love" ? 2 : v.vote === "yes" ? 1 : 0),
        0
      );
      if (score > bestScore) {
        bestScore = score;
        bestId = opt.id;
      }
    }
    return bestId ?? poll.options[0]?.id ?? null;
  }

  return null;
}

function formatTime(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function MakanLahApp() {
  const searchParams = useSearchParams();
  const asParam = searchParams.get("as");

  const [room, setRoom] = useState<Room>(DEMO_ROOM);
  const [profiles, setProfiles] = useState<Profile[]>(DEMO_PROFILES);
  const [messages, setMessages] = useState<Message[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [constraints, setConstraints] =
    useState<ActiveConstraints>(DEFAULT_CONSTRAINTS);
  const [mode, setMode] = useState<"supabase" | "demo_local">("demo_local");
  const [hasGoogleMapsKey, setHasGoogleMapsKey] = useState(
    Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)
  );
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [muisCount, setMuisCount] = useState<number>(38);
  const [outOfZoneNote, setOutOfZoneNote] = useState<string | null>(null);
  const [consensusMap, setConsensusMap] = useState<Record<string, string>>({});

  const [activeUserId, setActiveUserId] = useState<string>(DEMO_PROFILES[0].id);
  const [isJudgeView, setIsJudgeView] = useState<boolean>(Boolean(asParam));
  const [inputText, setInputText] = useState("");

  const [isLoadingRoom, setIsLoadingRoom] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isRerollSearch, setIsRerollSearch] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isTriggeringFallback, setIsTriggeringFallback] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showProfilesModal, setShowProfilesModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showDemoModal, setShowDemoModal] = useState(false);

  // 3D Map Sheet State
  const [map3dOpen, setMap3dOpen] = useState(false);
  const [map3dFocused, setMap3dFocused] = useState<PollOption | null>(null);
  const [map3dOptions, setMap3dOptions] = useState<PollOption[]>([]);

  // Refs for latest state inside async callbacks / demo script
  const messagesRef = useRef<Message[]>(messages);
  const constraintsRef = useRef<ActiveConstraints>(constraints);
  const profilesRef = useRef<Profile[]>(profiles);
  const pollsRef = useRef<Poll[]>(polls);
  const votesRef = useRef<PollVote[]>(votes);
  const roomRef = useRef<Room>(room);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    constraintsRef.current = constraints;
  }, [constraints]);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);
  useEffect(() => {
    pollsRef.current = polls;
  }, [polls]);
  useEffect(() => {
    votesRef.current = votes;
  }, [votes]);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const showToast = useCallback((msg: string, durationMs = 3400) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, durationMs);
  }, []);

  // Bootstrap room from GET /api/room
  const fetchRoomState = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingRoom(true);
    try {
      const res = await fetch("/api/room", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as RoomBootstrapPayload;

      const loadedProfiles =
        data.profiles && data.profiles.length > 0 ? data.profiles : DEMO_PROFILES;
      const loadedRoom = data.room ?? DEMO_ROOM;
      const loadedConstraints: ActiveConstraints = {
        ...DEFAULT_CONSTRAINTS,
        ...(loadedRoom.active_constraints ?? {}),
      };

      setRoom(loadedRoom);
      setProfiles(loadedProfiles);
      setMessages(data.messages ?? []);
      setPolls(data.polls ?? []);
      setVotes(data.votes ?? []);
      const seededConsensus: Record<string, string> = {};
      for (const p of data.polls ?? []) {
        const winId = (p as PollWithMeta).winning_option_id;
        if (winId) {
          seededConsensus[p.id] = winId;
        }
      }
      if (Object.keys(seededConsensus).length > 0) {
        setConsensusMap((prev) => ({ ...seededConsensus, ...prev }));
      }
      setConstraints(loadedConstraints);
      setMode(data.mode ?? "demo_local");
      setHasGoogleMapsKey(
        Boolean(data.hasGoogleMapsKey || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)
      );
      setHasGeminiKey(Boolean(data.hasGeminiKey));
      if (typeof data.muisCount === "number" && data.muisCount > 0) {
        setMuisCount(data.muisCount);
      }
      if (loadedConstraints.out_of_zone_note) {
        setOutOfZoneNote(loadedConstraints.out_of_zone_note);
      } else if ((data.polls ?? []).length === 0) {
        setOutOfZoneNote(null);
      }
    } catch {
      // Keep safe demo defaults
    } finally {
      if (!silent) setIsLoadingRoom(false);
    }
  }, []);

  useEffect(() => {
    fetchRoomState(false);
  }, [fetchRoomState]);

  // Apply ?as=persona URL lock whenever profiles or query param update
  useEffect(() => {
    if (asParam) {
      const matched = resolveProfileByAlias(profiles, asParam);
      if (matched) {
        setActiveUserId(matched.id);
        setIsJudgeView(true);
      }
    } else {
      setIsJudgeView(false);
      // Ensure activeUserId exists in loaded profiles
      if (profiles.length > 0 && !profiles.some((p) => p.id === activeUserId)) {
        setActiveUserId(profiles[0].id);
      }
    }
  }, [asParam, profiles, activeUserId]);

  // Subscribe to Supabase Realtime when mode === "supabase"
  useEffect(() => {
    if (mode !== "supabase") return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`makanlah-room-${room.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const incoming = payload.new as Message;
            if (incoming.room_id && incoming.room_id !== roomRef.current.id) {
              return;
            }
            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              // Replace matching optimistic message if present
              const withoutTemp = prev.filter(
                (m) =>
                  !(
                    m.id.startsWith("temp-") &&
                    m.sender_id === incoming.sender_id &&
                    m.content === incoming.content
                  )
              );
              return [...withoutTemp, incoming];
            });
          } else if (payload.eventType === "DELETE") {
            // Likely a room reset — sync clean state
            fetchRoomState(true);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms" },
        (payload) => {
          const updated = payload.new as Room;
          if (updated.id !== roomRef.current.id) return;
          setRoom(updated);
          if (updated.active_constraints) {
            const incomingConstraints = updated.active_constraints;
            setConstraints((prev) => {
              // Allow reset (when last_analyzed_message_at is cleared) or newer timestamp
              if (
                !incomingConstraints.last_analyzed_message_at ||
                !prev.last_analyzed_message_at ||
                incomingConstraints.last_analyzed_message_at >=
                  prev.last_analyzed_message_at
              ) {
                return { ...DEFAULT_CONSTRAINTS, ...incomingConstraints };
              }
              return prev;
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "polls" },
        (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const incoming = payload.new as Poll;
            if (incoming.room_id && incoming.room_id !== roomRef.current.id) {
              return;
            }
            setPolls((prev) => {
              const exists = prev.some((p) => p.id === incoming.id);
              if (exists) {
                return prev.map((p) => (p.id === incoming.id ? incoming : p));
              }
              return [...prev, incoming];
            });
            const winId = (incoming as PollWithMeta).winning_option_id;
            if (winId) {
              setConsensusMap((prev) => ({ ...prev, [incoming.id]: winId }));
            }
          } else if (payload.eventType === "DELETE") {
            fetchRoomState(true);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "poll_votes" },
        (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const incoming = payload.new as PollVote;
            setVotes((prev) => {
              const filtered = prev.filter(
                (v) =>
                  !(
                    v.poll_id === incoming.poll_id &&
                    v.user_id === incoming.user_id &&
                    v.option_id === incoming.option_id
                  )
              );
              return [...filtered, incoming];
            });
          } else if (payload.eventType === "DELETE") {
            const oldVote = payload.old as Partial<PollVote>;
            if (oldVote.id) {
              setVotes((prev) => prev.filter((v) => v.id !== oldVote.id));
            } else {
              fetchRoomState(true);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [mode, room.id, fetchRoomState]);

  // Derived states
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeUserId) ?? profiles[0],
    [profiles, activeUserId]
  );

  const memberCount = useMemo(
    () => Math.max(profiles.length, room.member_ids?.length || 3),
    [profiles.length, room.member_ids]
  );

  const textMessageCount = useMemo(
    () => messages.filter((m) => m.message_type === "text").length,
    [messages]
  );

  const hasOpenOrConsensusPoll = useMemo(
    () => polls.some((p) => p.status === "open" || p.status === "consensus"),
    [polls]
  );

  const anyConsensusPoll = useMemo(() => {
    for (let i = polls.length - 1; i >= 0; i--) {
      const p = polls[i];
      const winnerId = computeConsensusOptionId(
        p,
        votes,
        memberCount,
        consensusMap[p.id]
      );
      if (winnerId) return { poll: p, winnerId };
    }
    return null;
  }, [polls, votes, memberCount, consensusMap]);

  const showProactiveNudge =
    !isSearching &&
    !hasOpenOrConsensusPoll &&
    (Boolean(constraints.passive_loop_detected) ||
      Boolean(constraints.ready_to_suggest) ||
      textMessageCount >= 4);

  const kopiMood: KopiMood = useMemo(() => {
    if (isSearching) return "searching";
    if (anyConsensusPoll) return "celebrating";
    if (isAnalyzing) return "listening";
    if (constraints.passive_loop_detected) return "dizzy";
    if (constraints.ready_to_suggest || textMessageCount >= 4) return "ready";
    if (textMessageCount > 0) return "listening";
    return "idle";
  }, [
    isSearching,
    anyConsensusPoll,
    isAnalyzing,
    constraints.passive_loop_detected,
    constraints.ready_to_suggest,
    textMessageCount,
  ]);

  const resolvedZone = useMemo(
    () =>
      resolveSgZone(
        constraints.location_anchor,
        constraints.decisions?.location_zone
      ),
    [constraints.location_anchor, constraints.decisions?.location_zone]
  );

  // Auto-scroll smoothly on new messages, polls, search animation, or consensus
  useEffect(() => {
    const timer = window.setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [
    messages.length,
    polls.length,
    isSearching,
    showProactiveNudge,
    anyConsensusPoll?.winnerId,
  ]);

  // Send a chat message (supports custom senderId for Demo Script)
  const sendMessageContent = useCallback(
    async (rawText: string, overrideSenderId?: string) => {
      const content = rawText.trim();
      if (!content) return;

      const senderId = overrideSenderId ?? activeUserId;
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const optimisticMsg: Message = {
        id: tempId,
        room_id: roomRef.current.id,
        sender_id: senderId,
        content,
        message_type: "text",
        created_at: new Date().toISOString(),
      };

      const priorMessages = messagesRef.current;
      const nextLocalMessages = [...priorMessages, optimisticMsg];
      setMessages(nextLocalMessages);
      setIsSending(true);
      setIsAnalyzing(true);

      try {
        const res = await fetch("/api/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: roomRef.current.id,
            senderId,
            content,
            localMessages: priorMessages,
            localProfiles: profilesRef.current,
            prevConstraints: constraintsRef.current,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          message?: Message;
          activeConstraints?: ActiveConstraints;
        };

        if (data.message) {
          const saved = data.message;
          setMessages((prev) => {
            if (prev.some((m) => m.id === saved.id)) {
              return prev.filter((m) => m.id !== tempId);
            }
            return prev.map((m) => (m.id === tempId ? saved : m));
          });
        }

        if (data.activeConstraints) {
          const incomingConstraints = data.activeConstraints;
          setConstraints((prev) => {
            if (
              incomingConstraints.last_analyzed_message_at &&
              prev.last_analyzed_message_at &&
              incomingConstraints.last_analyzed_message_at <
                prev.last_analyzed_message_at
            ) {
              return prev;
            }
            return {
              ...DEFAULT_CONSTRAINTS,
              ...prev,
              ...incomingConstraints,
            };
          });
        }
      } catch {
        showToast("Message saved locally (retrying sync).");
      } finally {
        setIsSending(false);
        setIsAnalyzing(false);
      }
    },
    [activeUserId, showToast]
  );

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isSending) return;
    const toSend = inputText;
    setInputText("");
    await sendMessageContent(toSend);
  };

  // Trigger Step B recommendation (normal, reroll, or cached fallback)
  const handleRecommend = useCallback(
    async (opts?: {
      useFallback?: boolean;
      isReroll?: boolean;
      extraExcludes?: string[];
    }) => {
      if (isSearching) return;
      const useFallback = Boolean(opts?.useFallback);
      const isReroll = Boolean(opts?.isReroll);

      setIsSearching(true);
      setIsRerollSearch(isReroll);
      if (useFallback) setIsTriggeringFallback(true);

      const previousVenueNames = Array.from(
        new Set([
          ...pollsRef.current.flatMap((p) => p.options.map((o) => o.name)),
          ...(opts?.extraExcludes ?? []),
        ])
      );

      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: roomRef.current.id,
            excludeVenues: isReroll || useFallback ? previousVenueNames : [],
            useFallback,
            constraints: constraintsRef.current,
            profiles: profilesRef.current,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          poll?: Poll;
          message?: Message;
          outOfZoneNote?: string | null;
          muisScannedCount?: number;
        };

        if (typeof data.muisScannedCount === "number" && data.muisScannedCount > 0) {
          setMuisCount(data.muisScannedCount);
        }
        if (data.outOfZoneNote !== undefined) {
          setOutOfZoneNote(data.outOfZoneNote);
        }

        if (data.poll) {
          const newPoll = data.poll;
          setPolls((prev) =>
            prev.some((p) => p.id === newPoll.id)
              ? prev.map((p) => (p.id === newPoll.id ? newPoll : p))
              : [...prev, newPoll]
          );
        }

        if (data.message) {
          const newMsg = data.message;
          setMessages((prev) =>
            prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
          );
        }
      } catch {
        showToast("Couldn't fetch fresh spots — try Demo Controls fallback.");
      } finally {
        setIsSearching(false);
        setIsRerollSearch(false);
        setIsTriggeringFallback(false);
      }
    },
    [isSearching, showToast]
  );

  // Vote on a poll option
  const handleVote = useCallback(
    async (pollId: string, optionId: string, vote: VoteType) => {
      const targetPoll = pollsRef.current.find((p) => p.id === pollId);
      if (!targetPoll) return;

      const userId = activeUserId;
      const optimisticVotes = [
        ...votesRef.current.filter(
          (v) =>
            !(
              v.poll_id === pollId &&
              v.user_id === userId &&
              v.option_id === optionId
            )
        ),
        { poll_id: pollId, user_id: userId, option_id: optionId, vote },
      ];
      setVotes(optimisticVotes);
      setIsVoting(true);

      try {
        const res = await fetch("/api/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pollId,
            userId,
            optionId,
            vote,
            memberIds: profilesRef.current.map((p) => p.id),
            currentVotes: optimisticVotes.filter((v) => v.poll_id === pollId),
            options: targetPoll.options,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          votes?: PollVote[];
          status?: string;
          consensusOptionId?: string | null;
          allVetoed?: boolean;
        };

        if (Array.isArray(data.votes)) {
          const serverPollVotes = data.votes;
          setVotes((prev) => [
            ...prev.filter((v) => v.poll_id !== pollId),
            ...serverPollVotes,
          ]);
        }

        if (data.status) {
          setPolls((prev) =>
            prev.map((p) =>
              p.id === pollId ? { ...p, status: data.status! } : p
            )
          );
        }

        if (data.consensusOptionId) {
          setConsensusMap((prev) => ({
            ...prev,
            [pollId]: data.consensusOptionId!,
          }));
        }

        if (data.allVetoed) {
          showToast("Everyone vetoed—Kopi is finding fresh spots asap!", 4200);
          const rejectedNames = targetPoll.options.map((o) => o.name);
          window.setTimeout(() => {
            handleRecommend({ isReroll: true, extraExcludes: rejectedNames });
          }, 550);
        }
      } catch {
        showToast("Vote recorded locally.");
      } finally {
        setIsVoting(false);
      }
    },
    [activeUserId, handleRecommend, showToast]
  );

  // Open 3D Fly-To Map Sheet
  const handleOpen3DMap = useCallback(
    (option: PollOption, allOptions: PollOption[]) => {
      setMap3dFocused(option);
      setMap3dOptions(allOptions.length > 0 ? allOptions : [option]);
      setMap3dOpen(true);
    },
    []
  );

  // Reset room from Demo Controls
  const handleResetRoom = useCallback(async () => {
    setIsResetting(true);
    try {
      await fetch("/api/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: roomRef.current.id }),
      });
      setMessages([]);
      setPolls([]);
      setVotes([]);
      setConsensusMap({});
      setConstraints(DEFAULT_CONSTRAINTS);
      setOutOfZoneNote(null);
      setShowDemoModal(false);
      showToast("Room reset! Marcus's MUIS lock stays active.");
    } catch {
      showToast("Could not reset room.");
    } finally {
      setIsResetting(false);
    }
  }, [showToast]);

  // Cached demo poll fallback
  const handleTriggerFallback = useCallback(async () => {
    setShowDemoModal(false);
    await handleRecommend({ useFallback: true });
  }, [handleRecommend]);

  // Auto-play 4-message demo banter with realistic 700ms spacing
  const handleFireDemoScript = useCallback(async () => {
    for (let i = 0; i < DEMO_SCRIPT_TURNS.length; i++) {
      const turn = DEMO_SCRIPT_TURNS[i];
      const profile =
        resolveProfileByAlias(profilesRef.current, turn.alias) ??
        profilesRef.current[i % profilesRef.current.length];
      if (!profile) continue;

      if (!isJudgeView) {
        setActiveUserId(profile.id);
      }
      await sendMessageContent(turn.text, profile.id);
      if (i < DEMO_SCRIPT_TURNS.length - 1) {
        await new Promise((r) => window.setTimeout(r, 700));
      }
    }
  }, [isJudgeView, sendMessageContent]);

  // Track which polls are already rendered via message_type === "poll"
  const renderedPollIds = useMemo(() => {
    const ids = new Set<string>();
    for (const msg of messages) {
      if (msg.message_type === "poll") {
        const pid = extractPollId(msg.content, polls, msg.id);
        if (pid) ids.add(pid);
      }
    }
    return ids;
  }, [messages, polls]);

  const orphanPolls = useMemo(
    () => polls.filter((p) => !renderedPollIds.has(p.id)),
    [polls, renderedPollIds]
  );

  const renderPollBlock = (poll: Poll) => {
    const winnerId = computeConsensusOptionId(
      poll,
      votes,
      memberCount,
      consensusMap[poll.id]
    );
    const winnerOption = winnerId
      ? poll.options.find((o) => o.id === winnerId) ?? null
      : null;

    return (
      <div key={`poll-block-${poll.id}`} className="space-y-3">
        {outOfZoneNote && poll.id === polls[polls.length - 1]?.id && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-300" />
            <span>{outOfZoneNote}</span>
          </div>
        )}

        <PollCardList
          poll={poll}
          votes={votes}
          profiles={profiles}
          activeUserId={activeUserId}
          isVoting={isVoting}
          onVote={handleVote}
          onOpen3DMap={handleOpen3DMap}
          consensusOptionId={winnerId}
        />

        {winnerOption && (
          <ConsensusBanner
            winner={winnerOption}
            allOptions={poll.options}
            onOpen3DMap={handleOpen3DMap}
          />
        )}
      </div>
    );
  };

  return (
    <main className="relative flex min-h-[100dvh] w-full items-center justify-center bg-[#06090e] text-slate-100 overflow-hidden">
      {/* Subtle ambient background glow on desktop */}
      <div className="pointer-events-none fixed inset-0 hidden md:block">
        <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-emerald-500/10 blur-[120px]" />
        <div className="absolute -bottom-32 right-1/4 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      {/* Centered Mobile-First Phone Bezel on Desktop, Full-Bleed on Phones */}
      <div className="relative z-10 flex h-[100dvh] w-full max-w-[440px] flex-col overflow-hidden bg-[#080d14] md:mx-auto md:my-auto md:h-[min(860px,94dvh)] md:rounded-[32px] md:border md:border-white/10 md:shadow-[0_32px_90px_rgba(0,0,0,0.85)]">
        {/* Sticky Header with Kopi Mascot, Live Constraints & Indecision Meter */}
        <ConstraintHeader
          roomName={room.name}
          profiles={profiles}
          constraints={constraints}
          kopiMood={kopiMood}
          isAnalyzing={isAnalyzing}
          isJudgeView={isJudgeView}
          onOpenProfiles={() => setShowProfilesModal(true)}
          onOpenQr={() => setShowQrModal(true)}
          onOpenDemoControls={() => setShowDemoModal(true)}
        />

        {/* Judge-mode persona indicator pill */}
        {isJudgeView && activeProfile && (
          <div className="flex items-center justify-between border-b border-emerald-400/15 bg-emerald-500/[0.08] px-3.5 py-1.5 text-[11px] text-emerald-200">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span>{activeProfile.avatar_emoji}</span>
              Joined live as <strong>{activeProfile.name}</strong>
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Sync
            </span>
          </div>
        )}

        {/* Toast Banner */}
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              className="pointer-events-none absolute left-3 right-3 top-[138px] z-30 flex justify-center"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-slate-950/95 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-md">
                <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                <span>{toastMessage}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Chat + Poll Timeline */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3 scroll-smooth">
          {isLoadingRoom ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-400">
              <KopiMascot mood="searching" size={56} />
              <p className="text-xs font-medium">Brewing your makan room...</p>
            </div>
          ) : (
            <>
              {/* Friendly Empty-State Welcome Card */}
              {messages.length === 0 && polls.length === 0 && !isSearching && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="my-4 rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900/90 to-slate-950/80 p-5 text-center space-y-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)]"
                >
                  <div className="flex justify-center">
                    <KopiMascot mood="idle" size={64} />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-white">
                      Jio your kakis! 🇸🇬
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Marcus&apos;s{" "}
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-300">
                        <ShieldCheck className="h-3 w-3 inline" /> MUIS Halal lock
                      </span>{" "}
                      is active automatically. Just chat naturally — Kopi catches
                      location, budget, vetoes &amp; &ldquo;anything lah&rdquo;
                      loops.
                    </p>
                  </div>

                  {/* Quick-Tap Singlish Starter Chips */}
                  <div className="pt-1 space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Quick-tap banter starters
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {STARTER_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => sendMessageContent(chip)}
                          disabled={isSending}
                          className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-emerald-400/45 hover:bg-emerald-500/15 hover:text-white active:scale-95 cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Message & Poll Stream */}
              <AnimatePresence initial={false}>
                {messages.map((msg) => {
                  if (msg.message_type === "poll") {
                    const pid = extractPollId(msg.content, polls, msg.id);
                    const matchedPoll = pid
                      ? polls.find((p) => p.id === pid)
                      : null;
                    if (!matchedPoll) return null;
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 360, damping: 28 }}
                      >
                        {renderPollBlock(matchedPoll)}
                      </motion.div>
                    );
                  }

                  const sender =
                    profiles.find((p) => p.id === msg.sender_id) ??
                    resolveProfileByAlias(profiles, msg.sender_id);
                  const isMine =
                    msg.sender_id === activeUserId ||
                    (sender && sender.id === activeUserId);

                  return (
                    <motion.div
                      key={msg.id}
                      layout="position"
                      initial={{ opacity: 0, y: 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 30 }}
                      className={`flex flex-col ${
                        isMine ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`flex items-end gap-2 max-w-[84%] ${
                          isMine ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        {!isMine && (
                          <div
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-slate-800/90 text-sm shadow-sm"
                            title={sender?.name ?? msg.sender_id}
                          >
                            {sender?.avatar_emoji ?? "💬"}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-md ${
                            isMine
                              ? "rounded-br-md bg-gradient-to-br from-emerald-600/90 via-teal-600/90 to-emerald-700/95 text-white border border-emerald-400/30"
                              : "rounded-bl-md bg-slate-900/90 text-slate-100 border border-white/10 backdrop-blur-md"
                          }`}
                        >
                          {!isMine && (
                            <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-emerald-300/90">
                              <span>{sender?.name ?? msg.sender_id}</span>
                              {isMuisHalalProfile(sender) && (
                                <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] text-emerald-300">
                                  MUIS
                                </span>
                              )}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words">
                            {msg.content}
                          </p>
                          <div
                            className={`mt-1 text-[9px] ${
                              isMine
                                ? "text-emerald-100/70 text-right"
                                : "text-slate-500"
                            }`}
                          >
                            {formatTime(msg.created_at)}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {/* Render any polls not linked to a poll message */}
              {orphanPolls.map((poll) => renderPollBlock(poll))}

              {/* Proactive In-Thread AI Nudge CTA */}
              <AnimatePresence>
                {showProactiveNudge && (
                  <motion.div
                    initial={{ opacity: 0, y: 16, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 360, damping: 26 }}
                    className={`rounded-2xl border p-3.5 backdrop-blur-md shadow-xl ${
                      constraints.passive_loop_detected
                        ? "border-amber-400/45 bg-gradient-to-br from-amber-950/60 via-slate-900/90 to-rose-950/45 shadow-[0_0_28px_rgba(245,158,11,0.2)]"
                        : "border-emerald-400/45 bg-gradient-to-br from-emerald-950/60 via-slate-900/90 to-cyan-950/50 shadow-[0_0_28px_rgba(16,185,129,0.2)]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="shrink-0">
                        <KopiMascot
                          mood={
                            constraints.passive_loop_detected ? "dizzy" : "ready"
                          }
                          size={48}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          <Sparkles className="h-3 w-3" />
                          {constraints.passive_loop_detected
                            ? "Passive Loop Detected!"
                            : "Kopi Got Your Vibe!"}
                        </div>
                        <p className="text-xs text-slate-200 mt-0.5 leading-snug">
                          {constraints.passive_loop_detected
                            ? `Classic SG "anything lah" spiral — let Kopi pull MUIS-verified spots near ${resolvedZone.label}.`
                            : `Constraints locked for ${resolvedZone.label}. Ready to shortlist verified MUIS spots!`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRecommend({ useFallback: false })}
                      className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition active:scale-[0.98] cursor-pointer ${
                        constraints.passive_loop_detected
                          ? "bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 text-slate-950 shadow-[0_0_22px_rgba(245,158,11,0.35)] hover:brightness-110"
                          : "bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 shadow-[0_0_22px_rgba(16,185,129,0.38)] hover:brightness-110"
                      }`}
                    >
                      <span>
                        {constraints.passive_loop_detected
                          ? '✨ Break the "anything lah" loop →'
                          : "🍜 Ready! See MUIS-verified spots →"}
                      </span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Choreographed AI Search Sequence */}
              <AnimatePresence>
                {isSearching && (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                  >
                    <AiSearchSequence
                      locationLabel={resolvedZone.label}
                      muisCount={muisCount}
                      isReroll={isRerollSearch}
                      needsVegetarian={Boolean(
                        (
                          constraints as ActiveConstraints & {
                            needs_vegetarian?: boolean;
                            vegetarian_mode?: string;
                          }
                        ).needs_vegetarian ||
                          ((
                            constraints as ActiveConstraints & {
                              vegetarian_mode?: string;
                            }
                          ).vegetarian_mode &&
                            (
                              constraints as ActiveConstraints & {
                                vegetarian_mode?: string;
                              }
                            ).vegetarian_mode !== "none")
                      )}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <div ref={scrollEndRef} className="h-1" />
            </>
          )}
        </div>

        {/* Bottom Composer + Animated Demo Switcher */}
        <div className="shrink-0 border-t border-white/10 bg-[#080d16]/95 px-3 pt-2.5 pb-3 backdrop-blur-xl space-y-2.5">
          {/* Quick manual "Suggest Spots" mini link when user has at least 1 message & no nudge yet */}
          {!showProactiveNudge &&
            !hasOpenOrConsensusPoll &&
            !isSearching &&
            textMessageCount > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] text-slate-500">
                  Kopi is listening to constraints live...
                </span>
                <button
                  type="button"
                  onClick={() => handleRecommend({ useFallback: false })}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 transition cursor-pointer"
                >
                  Suggest now
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

          {/* Chat Input Form */}
          <form onSubmit={handleSubmitForm} className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={`Message as ${activeProfile?.name ?? "Wei Lin"}...`}
                className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-[13px] text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:bg-white/[0.07] focus:outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.35)] transition hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Animated Demo Switcher (Hidden when ?as=... Judge View is active) */}
          {!isJudgeView && profiles.length > 0 && (
            <div className="flex items-center gap-1 rounded-2xl border border-white/8 bg-white/[0.03] p-1">
              {profiles.map((profile) => {
                const isActive = profile.id === activeUserId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => setActiveUserId(profile.id)}
                    className={`relative flex flex-1 items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      isActive
                        ? "text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="active-persona-pill"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 32,
                        }}
                        className="absolute inset-0 rounded-xl border border-emerald-400/40 bg-emerald-500/20 shadow-[0_0_14px_rgba(16,185,129,0.22)]"
                      />
                    )}
                    <span className="relative z-10">{profile.avatar_emoji}</span>
                    <span className="relative z-10 truncate">
                      {profile.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modals & 3D Map Sheet */}
      <GroupProfilesModal
        open={showProfilesModal}
        onClose={() => setShowProfilesModal(false)}
        profiles={profiles}
      />

      <QrJoinModal
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        roomName={room.name}
      />

      <DemoControlsModal
        open={showDemoModal}
        onClose={() => setShowDemoModal(false)}
        onResetRoom={handleResetRoom}
        onTriggerFallback={handleTriggerFallback}
        onFireDemoScript={handleFireDemoScript}
        mode={mode}
        hasGeminiKey={hasGeminiKey}
        hasGoogleMapsKey={hasGoogleMapsKey}
        isResetting={isResetting}
        isTriggeringFallback={isTriggeringFallback}
      />

      <Map3DSheet
        open={map3dOpen}
        onClose={() => setMap3dOpen(false)}
        focusedOption={map3dFocused}
        allOptions={map3dOptions}
        hasGoogleMapsKey={hasGoogleMapsKey}
      />
    </main>
  );
}

export default MakanLahApp;
