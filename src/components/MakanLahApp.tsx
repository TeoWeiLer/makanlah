"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Check,
  MoreHorizontal,
  QrCode,
  RefreshCw,
  Send,
  Smartphone,
  UserPlus,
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
import {
  GroupProfilesModal,
  type NewProfileInput,
} from "./GroupProfilesModal";
import { DemoControlsModal, QrJoinModal } from "./QrAndDemoModals";
import { PollCardList } from "./PollCardList";
import { ConsensusBanner } from "./ConsensusBanner";
import { Map3DSheet } from "./Map3DSheet";
import { VenueShieldCard, type VenueShieldData } from "./VenueShieldCard";

const STARTER_CHIPS = [
  "How about Swee Choon? 🥟",
  "Near Bugis tonight",
  "Under $25 pls",
  "Need veg options",
  "Anything lah",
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
type MessageWithMetadata = Message & {
  metadata?: Record<string, unknown> | null;
};

function extractShieldEvent(msg: Message): VenueShieldData | null {
  const metaShield = (msg as MessageWithMetadata).metadata?.shield;
  if (
    metaShield &&
    typeof metaShield === "object" &&
    "venue_name" in metaShield &&
    "status" in metaShield
  ) {
    return metaShield as VenueShieldData;
  }

  const trimmed = msg.content?.trim();
  if (!trimmed || !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as { shield?: VenueShieldData };
    if (
      parsed.shield &&
      typeof parsed.shield === "object" &&
      "venue_name" in parsed.shield &&
      "status" in parsed.shield
    ) {
      return parsed.shield;
    }
  } catch {
    return null;
  }
  return null;
}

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

function recomputeHardConstraintsFromProfiles(profiles: Profile[]): string[] {
  const set = new Set<string>();
  for (const p of profiles) {
    if (isMuisHalalProfile(p)) set.add("MUIS_HALAL");
    const hc = p.hard_constraints;
    if (Array.isArray(hc)) {
      for (const item of hc) {
        const s = String(item).trim().toUpperCase();
        if (s) set.add(s);
      }
    } else if (typeof hc === "string" && hc.trim()) {
      set.add(hc.trim().toUpperCase());
    }
  }
  return Array.from(set);
}

function getProfileQuickTags(profile: Profile): string[] {
  const tags: string[] = [];
  if (isMuisHalalProfile(profile)) {
    tags.push("Halal (MUIS)");
  }
  const hc = profile.hard_constraints;
  const hcList: string[] = Array.isArray(hc)
    ? hc.map((x) => String(x).toUpperCase())
    : typeof hc === "string"
      ? [hc.toUpperCase()]
      : [];
  if (hcList.some((x) => x.includes("VEGETARIAN"))) tags.push("Vegetarian");
  if (hcList.some((x) => x.includes("NO_PORK"))) tags.push("No Pork");
  if (hcList.some((x) => x.includes("NO_BEEF"))) tags.push("No Beef");
  if (hcList.some((x) => x.includes("NO_SEAFOOD"))) tags.push("No Seafood");

  const sp = profile.soft_prefs;
  if (sp && typeof sp === "object" && !Array.isArray(sp)) {
    const favs = (sp as { favorite_cuisines?: unknown }).favorite_cuisines;
    if (Array.isArray(favs)) {
      for (const c of favs.slice(0, 2)) {
        const s = String(c).trim();
        if (s && !tags.includes(s)) tags.push(s);
      }
    }
  } else if (Array.isArray(sp)) {
    for (const c of sp.slice(0, 2)) {
      const s = String(c).trim();
      if (s && !s.toLowerCase().includes("budget") && !tags.includes(s)) {
        tags.push(s);
      }
    }
  }

  return tags.slice(0, 3);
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
  const joinParam = searchParams.get("join");
  const isJoinUrl = Boolean(joinParam && joinParam !== "0" && joinParam !== "false");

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
  const [isJudgeView, setIsJudgeView] = useState<boolean>(
    Boolean(asParam || isJoinUrl)
  );
  const [showJoinPicker, setShowJoinPicker] = useState<boolean>(
    Boolean(isJoinUrl && !asParam)
  );
  const [hasPickedJoinProfile, setHasPickedJoinProfile] = useState<boolean>(false);
  const [inputText, setInputText] = useState("");

  const [isLoadingRoom, setIsLoadingRoom] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isRerollSearch, setIsRerollSearch] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isTriggeringFallback, setIsTriggeringFallback] = useState(false);
  const [isAddingProfile, setIsAddingProfile] = useState(false);
  const [isStartingSwapPoll, setIsStartingSwapPoll] = useState(false);
  const [showDemoSwitcher, setShowDemoSwitcher] = useState(false);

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

  const showToast = useCallback((msg: string, durationMs = 3000) => {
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

  // Apply ?as=persona or ?join=1 URL handling
  useEffect(() => {
    if (asParam) {
      const matched = resolveProfileByAlias(profiles, asParam);
      if (matched) {
        setActiveUserId(matched.id);
        setIsJudgeView(true);
        setShowJoinPicker(false);
      }
    } else if (isJoinUrl) {
      setIsJudgeView(true);
      if (!hasPickedJoinProfile) {
        setShowJoinPicker(true);
      }
      if (profiles.length > 0 && !profiles.some((p) => p.id === activeUserId)) {
        setActiveUserId(profiles[0].id);
      }
    } else {
      setIsJudgeView(false);
      setShowJoinPicker(false);
      if (profiles.length > 0 && !profiles.some((p) => p.id === activeUserId)) {
        setActiveUserId(profiles[0].id);
      }
    }
  }, [asParam, isJoinUrl, hasPickedJoinProfile, profiles, activeUserId]);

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
          const prevMemberCount = roomRef.current.member_ids?.length ?? 0;
          const nextMemberCount = updated.member_ids?.length ?? 0;
          setRoom(updated);
          if (updated.active_constraints) {
            const incomingConstraints = updated.active_constraints;
            setConstraints((prev) => {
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
          // If another device added a new member to the room, refresh profiles cleanly
          if (nextMemberCount !== prevMemberCount) {
            fetchRoomState(true);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "profiles" },
        (payload) => {
          const incoming = payload.new as Profile;
          setProfiles((prev) =>
            prev.some((p) => p.id === incoming.id) ? prev : [...prev, incoming]
          );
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

  // Add a new profile to the group via POST /api/profiles
  const handleAddProfile = useCallback(
    async (input: NewProfileInput) => {
      setIsAddingProfile(true);
      try {
        const res = await fetch("/api/profiles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: roomRef.current.id,
            ...input,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          profile?: Profile;
          room?: Room;
        };

        if (data.profile) {
          const newProfile = data.profile;
          setProfiles((prev) =>
            prev.some((p) => p.id === newProfile.id)
              ? prev
              : [...prev, newProfile]
          );
          setActiveUserId(newProfile.id);

          if (data.room) {
            setRoom(data.room);
            if (data.room.active_constraints) {
              setConstraints((prev) => ({
                ...DEFAULT_CONSTRAINTS,
                ...prev,
                ...data.room!.active_constraints,
              }));
            }
          } else {
            // Local demo sync of hard_constraints & member_ids
            const addedHard = input.silent_requirements ?? [];
            setRoom((prev) => ({
              ...prev,
              member_ids: prev.member_ids.includes(newProfile.id)
                ? prev.member_ids
                : [...prev.member_ids, newProfile.id],
            }));
            if (addedHard.length > 0) {
              setConstraints((prev) => {
                const mergedHard = Array.from(
                  new Set([...(prev.hard_constraints ?? []), ...addedHard])
                );
                const needsVeg =
                  Boolean(prev.needs_vegetarian) ||
                  mergedHard.some((h) => h.toUpperCase().includes("VEGETARIAN"));
                return {
                  ...prev,
                  hard_constraints: mergedHard,
                  needs_vegetarian: needsVeg,
                };
              });
            }
          }

          if (isJoinUrl || showJoinPicker) {
            setHasPickedJoinProfile(true);
            setShowJoinPicker(false);
            setIsJudgeView(true);
          }
          setShowProfilesModal(false);
          showToast(`Added ${newProfile.avatar_emoji} ${newProfile.name}`);
        }
      } catch {
        showToast("Couldn't save profile — try again.");
      } finally {
        setIsAddingProfile(false);
      }
    },
    [isJoinUrl, showJoinPicker, showToast]
  );

  // Edit an existing member profile via PATCH /api/profiles
  const handleUpdateProfile = useCallback(
    async (profileId: string, input: NewProfileInput) => {
      setIsAddingProfile(true);
      try {
        const res = await fetch("/api/profiles", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId,
            roomId: roomRef.current.id,
            ...input,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          profile?: Profile;
          room?: Room;
        };

        const updatedProfile: Profile = data.profile ?? {
          ...(profilesRef.current.find((p) => p.id === profileId) ?? {
            id: profileId,
            name: input.name,
            avatar_emoji: input.avatar_emoji,
            hard_constraints: input.silent_requirements,
            halal_tier: input.silent_requirements.includes("MUIS_HALAL")
              ? "MUIS_CERTIFIED_ONLY"
              : "NONE",
            soft_prefs: {
              favorite_cuisines: input.favorite_cuisines,
              vibe_prefs: input.vibe_prefs,
            },
          }),
          name: input.name,
          avatar_emoji: input.avatar_emoji,
          hard_constraints: input.silent_requirements,
          halal_tier: input.silent_requirements.includes("MUIS_HALAL")
            ? "MUIS_CERTIFIED_ONLY"
            : "NONE",
          soft_prefs: {
            favorite_cuisines: input.favorite_cuisines,
            vibe_prefs: input.vibe_prefs,
          },
        };

        const nextProfiles = profilesRef.current.map((p) =>
          p.id === profileId ? updatedProfile : p
        );
        setProfiles(nextProfiles);

        if (data.room) {
          setRoom(data.room);
          if (data.room.active_constraints) {
            setConstraints((prev) => ({
              ...DEFAULT_CONSTRAINTS,
              ...prev,
              ...data.room!.active_constraints,
            }));
          }
        } else {
          const hardLocks = recomputeHardConstraintsFromProfiles(nextProfiles);
          setConstraints((prev) => ({
            ...prev,
            hard_constraints: hardLocks,
            needs_vegetarian: hardLocks.includes("VEGETARIAN"),
          }));
        }

        showToast(`Updated ${updatedProfile.avatar_emoji} ${updatedProfile.name}`);
      } catch {
        showToast("Couldn't update profile — try again.");
      } finally {
        setIsAddingProfile(false);
      }
    },
    [showToast]
  );

  // Remove a member profile from the room via DELETE /api/profiles
  const handleRemoveProfile = useCallback(
    async (profileId: string) => {
      if (profilesRef.current.length <= 1) return;
      setIsAddingProfile(true);
      try {
        const res = await fetch(
          `/api/profiles?profileId=${encodeURIComponent(
            profileId
          )}&roomId=${encodeURIComponent(roomRef.current.id)}`,
          { method: "DELETE" }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          room?: Room;
          removedProfileId?: string;
        };

        const removed = profilesRef.current.find((p) => p.id === profileId);
        const nextProfiles = profilesRef.current.filter(
          (p) => p.id !== profileId
        );
        setProfiles(nextProfiles);

        if (activeUserId === profileId && nextProfiles[0]) {
          setActiveUserId(nextProfiles[0].id);
        }

        if (data.room) {
          setRoom(data.room);
          if (data.room.active_constraints) {
            setConstraints((prev) => ({
              ...DEFAULT_CONSTRAINTS,
              ...prev,
              ...data.room!.active_constraints,
            }));
          }
        } else {
          const hardLocks = recomputeHardConstraintsFromProfiles(nextProfiles);
          setRoom((prev) => ({
            ...prev,
            member_ids: prev.member_ids.filter((id) => id !== profileId),
          }));
          setConstraints((prev) => ({
            ...prev,
            hard_constraints: hardLocks,
            needs_vegetarian: hardLocks.includes("VEGETARIAN"),
          }));
        }

        if (removed) {
          showToast(`Removed ${removed.name}`);
        }
      } catch {
        showToast("Couldn't remove profile — try again.");
      } finally {
        setIsAddingProfile(false);
      }
    },
    [activeUserId, showToast]
  );

  // Send a chat message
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
          shieldMessage?: Message | null;
          shieldEvent?: VenueShieldData | null;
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

        if (data.shieldMessage) {
          const incomingShield = data.shieldMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === incomingShield.id)
              ? prev
              : [...prev, incomingShield]
          );
        } else if (data.shieldEvent) {
          const localShieldMsg: MessageWithMetadata = {
            id: `shield-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            room_id: roomRef.current.id,
            sender_id: senderId,
            content: JSON.stringify({ shield: data.shieldEvent }),
            message_type: "ai_nudge",
            created_at: new Date().toISOString(),
            metadata: { shield: data.shieldEvent },
          };
          setMessages((prev) => [...prev, localShieldMsg]);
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
        showToast("Message saved locally.");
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

  // Trigger recommendation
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
        showToast("Couldn't load spots — try Demo Controls.");
      } finally {
        setIsSearching(false);
        setIsRerollSearch(false);
        setIsTriggeringFallback(false);
      }
    },
    [isSearching, showToast]
  );

  // Launch an instant live poll from Awkwardness Shield swap options
  const handleStartSwapPoll = useCallback(
    async (options: PollOption[]) => {
      if (isStartingSwapPoll || options.length === 0) return;
      setIsStartingSwapPoll(true);
      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomId: roomRef.current.id,
            customOptions: options,
            constraints: constraintsRef.current,
            profiles: profilesRef.current,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          poll?: Poll;
          message?: Message;
        };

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
        showToast("Couldn't start swap poll — try again.");
      } finally {
        setIsStartingSwapPoll(false);
      }
    },
    [isStartingSwapPoll, showToast]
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
          showToast("Finding fresh spots...", 3200);
          const rejectedNames = targetPoll.options.map((o) => o.name);
          window.setTimeout(() => {
            handleRecommend({ isReroll: true, extraExcludes: rejectedNames });
          }, 450);
        }
      } catch {
        showToast("Vote saved locally.");
      } finally {
        setIsVoting(false);
      }
    },
    [activeUserId, handleRecommend, showToast]
  );

  // 1-Tap Solo Organizer Spot Lock
  const handleLockSpot = useCallback(
    async (pollId: string, optionId: string) => {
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
        {
          poll_id: pollId,
          user_id: userId,
          option_id: optionId,
          vote: "love" as VoteType,
        },
      ];
      setVotes(optimisticVotes);
      setPolls((prev) =>
        prev.map((p) =>
          p.id === pollId
            ? { ...p, status: "consensus", winning_option_id: optionId }
            : p
        )
      );
      setConsensusMap((prev) => ({ ...prev, [pollId]: optionId }));
      setIsVoting(true);

      try {
        const res = await fetch("/api/vote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pollId,
            userId,
            optionId,
            vote: "love",
            lockImmediately: true,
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
        };

        if (Array.isArray(data.votes)) {
          setVotes((prev) => [
            ...prev.filter((v) => v.poll_id !== pollId),
            ...data.votes!,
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
      } catch {
        // Optimistic lock already applied locally
      } finally {
        setIsVoting(false);
      }
    },
    [activeUserId]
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
      showToast("Room reset.");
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

  // Auto-play 4-message demo banter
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

  const handleSelectJoinProfile = (profile: Profile) => {
    setActiveUserId(profile.id);
    setHasPickedJoinProfile(true);
    setShowJoinPicker(false);
    setIsJudgeView(true);
  };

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
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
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
          onLockSpot={handleLockSpot}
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

  const constraintsExt = constraints as ActiveConstraints & {
    needs_vegetarian?: boolean;
    vegetarian_mode?: "none" | "veg_options" | "fully_vegetarian" | string;
  };
  const needsVeg = Boolean(
    constraintsExt.needs_vegetarian ||
      (constraintsExt.vegetarian_mode &&
        constraintsExt.vegetarian_mode !== "none")
  );
  const hardLocksUpper = useMemo(
    () => (constraints.hard_constraints ?? []).map((h) => String(h).toUpperCase()),
    [constraints.hard_constraints]
  );
  const hasMuisLock =
    hardLocksUpper.some((h) => h.includes("MUIS") || h.includes("HALAL")) ||
    profiles.some((p) => isMuisHalalProfile(p));
  const hasVegLock =
    needsVeg || hardLocksUpper.some((h) => h.includes("VEGETARIAN"));
  const vegModeLabel =
    constraintsExt.vegetarian_mode === "fully_vegetarian"
      ? "🌱 100% Veg"
      : "🥗 Veg Options";
  const extraSilentLocks = useMemo(() => {
    const locks: string[] = [];
    if (hardLocksUpper.some((h) => h.includes("NO_PORK"))) locks.push("🚫 No Pork");
    if (hardLocksUpper.some((h) => h.includes("NO_BEEF"))) locks.push("🚫 No Beef");
    if (hardLocksUpper.some((h) => h.includes("NO_SEAFOOD")))
      locks.push("🚫 No Seafood");
    return locks;
  }, [hardLocksUpper]);

  const activeFilterSummary = useMemo(() => {
    const items: string[] = [];
    if (hasMuisLock) items.push("Halal (MUIS)");
    if (hasVegLock)
      items.push(
        constraintsExt.vegetarian_mode === "fully_vegetarian"
          ? "100% Veg"
          : "Veg Options"
      );
    if (constraints.location_anchor) items.push(constraints.location_anchor);
    if (constraints.budget_max_sgd) items.push(`< $${constraints.budget_max_sgd}`);
    return items.join(" · ");
  }, [
    hasMuisLock,
    hasVegLock,
    constraintsExt.vegetarian_mode,
    constraints.location_anchor,
    constraints.budget_max_sgd,
  ]);

  return (
    <main className="relative flex min-h-[100dvh] w-full items-center justify-center bg-[#F2EAE0] text-[#1F1A17] lg:p-5 overflow-hidden">
      {/* Mobile: Full-Bleed Single Column | Desktop (lg+): Spacious 2-Column Foodie.Id Web App */}
      <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#FAF6F0] lg:mx-auto lg:my-auto lg:grid lg:h-[min(92vh,880px)] lg:max-w-[1280px] lg:grid-cols-[330px_1fr] lg:rounded-[28px] lg:border lg:border-[#E8DFD1] lg:shadow-[0_12px_40px_rgba(31,26,23,0.08)]">
        {/* LEFT DESKTOP SIDEBAR (lg+) */}
        <aside className="hidden lg:flex flex-col border-r border-[#E8DFD1] bg-white p-5 gap-5 overflow-y-auto">
          {/* Brand Block */}
          <div className="flex items-center gap-3">
            <div className="shrink-0">
              <KopiMascot mood={kopiMood} size={44} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold tracking-tight text-[#1F1A17] truncate">
                {room.name || "MakanLah!"}
              </h1>
              <p className="text-xs text-[#6E6259]">Group dining, sorted.</p>
            </div>
          </div>

          {/* Active Meal Filters Card */}
          <div className="rounded-[20px] border border-[#EDE4D8] bg-[#FAF6F0] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E6259]">
                Active Meal Filters
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {hasMuisLock && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  🔒 Halal (MUIS)
                </span>
              )}
              {hasVegLock && (
                <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-700">
                  {vegModeLabel}
                </span>
              )}
              {extraSilentLocks.map((lock) => (
                <span
                  key={lock}
                  className="inline-flex items-center rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-1 text-[11px] font-semibold text-[#B33714]"
                >
                  {lock}
                </span>
              ))}
              {constraints.location_anchor && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-1 text-[11px] font-semibold text-[#B33714]">
                  📍 {constraints.location_anchor}
                </span>
              )}
              {typeof constraints.budget_max_sgd === "number" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-1 text-[11px] font-semibold text-[#B33714]">
                  💰 &lt; ${constraints.budget_max_sgd}
                </span>
              )}
              {constraints.wants_hawker && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                  🍽️ Hawker
                </span>
              )}
              {(constraints.vetoed_cuisines ?? []).map((veto) => (
                <span
                  key={veto}
                  className="inline-flex items-center rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6E6259]"
                >
                  🚫 No {veto}
                </span>
              ))}
              {(constraints.desired_vibes ?? []).slice(0, 2).map((vibe) => (
                <span
                  key={vibe}
                  className="inline-flex items-center rounded-full border border-[#EDE4D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#6E6259]"
                >
                  ✨ {vibe}
                </span>
              ))}
            </div>
          </div>

          {/* Group Members Inline List */}
          <div className="flex-1 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E6259]">
                Group Members ({profiles.length})
              </span>
              <button
                type="button"
                onClick={() => setShowProfilesModal(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[#FFF2EC] border border-[#FAD7C8] px-2.5 py-1 text-[11px] font-bold text-[#E04F26] transition hover:bg-[#FFE6DA] cursor-pointer"
              >
                <UserPlus className="h-3 w-3" />
                Add Profile
              </button>
            </div>

            <div className="space-y-2">
              {profiles.map((profile) => {
                const tags = getProfileQuickTags(profile);
                const isCurrent = profile.id === activeUserId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => {
                      if (!isJudgeView && showDemoSwitcher) {
                        setActiveUserId(profile.id);
                      } else {
                        setShowProfilesModal(true);
                      }
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-[18px] border p-2.5 text-left transition cursor-pointer ${
                      isCurrent
                        ? "border-[#FAD7C8] bg-[#FFF2EC]/65"
                        : "border-[#EDE4D8] bg-white hover:bg-[#FAF6F0]"
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] text-base">
                      {profile.avatar_emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[#1F1A17] truncate">
                          {profile.name}
                        </span>
                        {isCurrent && (
                          <span className="shrink-0 rounded-full bg-[#E04F26] px-1.5 py-0.5 text-[9px] font-bold text-white">
                            Active
                          </span>
                        )}
                      </div>
                      {tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                tag === "Halal (MUIS)"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : tag === "Vegetarian"
                                    ? "bg-green-50 text-green-700 border border-green-200"
                                    : "bg-[#FAF6F0] text-[#6E6259] border border-[#EDE4D8]"
                              }`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Join on Phone Bottom Card */}
          <div className="mt-auto rounded-[20px] border border-[#EDE4D8] bg-[#FAF6F0] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#E04F26]" />
                <span className="text-xs font-bold text-[#1F1A17]">
                  Join on Phone
                </span>
              </div>
              {!isJudgeView && (
                <button
                  type="button"
                  onClick={() => setShowDemoModal(true)}
                  title="Demo Controls"
                  aria-label="Open Demo Controls"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[#EDE4D8] bg-white text-[#6E6259] hover:text-[#1F1A17] hover:bg-[#F2EAE0] transition cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="text-[11px] leading-snug text-[#6E6259]">
              Scan the live QR code so friends can pick their profile &amp; vote
              together.
            </p>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E04F26] px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#C63D19] active:scale-[0.98] cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              Show Live QR Code
            </button>
            {!isJudgeView && (
              <button
                type="button"
                onClick={() => setShowDemoSwitcher((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-[#EDE4D8] bg-white px-3 py-1.5 text-[11px] font-medium text-[#6E6259] hover:text-[#1F1A17] transition cursor-pointer"
              >
                <span>Demo Persona Switcher</span>
                <span
                  className={`font-bold ${
                    showDemoSwitcher ? "text-[#E04F26]" : "text-[#9A8E83]"
                  }`}
                >
                  {showDemoSwitcher ? "On" : "Off"}
                </span>
              </button>
            )}
          </div>
        </aside>

        {/* RIGHT MAIN CHAT & POLL WORKSPACE (Full-bleed on Mobile, Main Column on Desktop) */}
        <div className="relative flex flex-1 flex-col min-w-0 h-full bg-[#FAF6F0] overflow-hidden">
          {/* Mobile Sticky Header (< lg) */}
          <div className="lg:hidden">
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
          </div>

          {/* Clean Compact Desktop Top Bar (lg+) */}
          <header className="hidden lg:flex shrink-0 items-center justify-between gap-4 border-b border-[#E8DFD1] bg-white/90 px-6 py-3.5 backdrop-blur-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#1F1A17]">
                  Group Chat &amp; Shortlist
                </span>
                {activeProfile && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]">
                    <span>{activeProfile.avatar_emoji}</span>
                    {isJudgeView ? "Voting" : "Chatting"} as{" "}
                    {activeProfile.name}
                  </span>
                )}
              </div>
              {activeFilterSummary && (
                <p className="text-[11px] text-[#6E6259] mt-0.5 truncate">
                  {activeFilterSummary}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isJudgeView && (
                <button
                  type="button"
                  onClick={() => setShowJoinPicker(true)}
                  className="rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-3 py-1.5 text-xs font-bold text-[#E04F26] hover:bg-[#FFE6DA] transition cursor-pointer"
                >
                  Switch Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#1F1A17] hover:bg-[#F2EAE0] transition cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 text-[#E04F26]" />
                QR Join
              </button>
              {!isJudgeView && (
                <button
                  type="button"
                  onClick={() => setShowDemoModal(true)}
                  aria-label="Demo Controls"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] text-[#6E6259] hover:text-[#1F1A17] hover:bg-[#F2EAE0] transition cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              )}
            </div>
          </header>

          {/* Compact Mobile Voter Bar when joined via QR / direct link */}
          {isJudgeView && activeProfile && !showJoinPicker && (
            <div className="lg:hidden flex items-center justify-between border-b border-[#EFE7DA] bg-[#FFF2EC]/80 px-3.5 py-1.5 text-[11px] text-[#1F1A17]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span>{activeProfile.avatar_emoji}</span>
                Voting as <strong>{activeProfile.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => setShowJoinPicker(true)}
                className="font-semibold text-[#E04F26] hover:text-[#C63D19] transition cursor-pointer"
              >
                Switch
              </button>
            </div>
          )}

          {/* Toast Banner */}
          <AnimatePresence>
            {toastMessage && (
              <motion.div
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="pointer-events-none absolute left-3 right-3 top-[118px] lg:top-[72px] z-30 flex justify-center"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E8DFD1] bg-[#1F1A17] px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg">
                  <RefreshCw className="h-3.5 w-3.5 text-[#FDE68A]" />
                  <span>{toastMessage}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Scrollable Chat + Poll Timeline */}
          <div className="flex-1 overflow-y-auto scroll-smooth">
            <div className="max-w-3xl mx-auto w-full px-4 lg:px-6 py-4 space-y-3.5">
          {isLoadingRoom ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-[#6E6259]">
              <KopiMascot mood="searching" size={48} />
              <p className="text-xs font-medium">Loading MakanLah!...</p>
            </div>
          ) : (
            <>
              {/* Clean Foodie.Id Empty State */}
              {messages.length === 0 && polls.length === 0 && !isSearching && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="my-5 rounded-[20px] border border-[#EDE4D8] bg-white p-5 text-center space-y-4 shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
                >
                  <div className="flex justify-center">
                    <KopiMascot mood="idle" size={52} />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-base font-extrabold text-[#1F1A17]">
                      Where to makan?
                    </h2>
                    <p className="text-xs text-[#6E6259]">
                      Drop what you&apos;re craving — we&apos;ll find verified
                      spots everyone can eat at.
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => sendMessageContent(chip)}
                        disabled={isSending}
                        className="rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-3 py-1.5 text-xs font-medium text-[#1F1A17] transition hover:border-[#FAD7C8] hover:bg-[#FFF2EC] hover:text-[#E04F26] active:scale-95 cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* Message & Poll Stream */}
              <AnimatePresence initial={false}>
                {messages.map((msg) => {
                  if (msg.message_type === "ai_nudge") {
                    const shield = extractShieldEvent(msg);
                    if (!shield) return null;
                    return (
                      <div key={msg.id}>
                        <VenueShieldCard
                          shield={shield}
                          onOpen3DMap={handleOpen3DMap}
                          onStartSwapPoll={handleStartSwapPoll}
                          isStartingPoll={isStartingSwapPoll}
                        />
                      </div>
                    );
                  }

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
                      initial={{ opacity: 0, y: 10, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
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
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#E8DFD1] bg-white text-sm shadow-xs"
                            title={sender?.name ?? msg.sender_id}
                          >
                            {sender?.avatar_emoji ?? "💬"}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-[0_2px_10px_rgba(31,26,23,0.05)] ${
                            isMine
                              ? "rounded-br-md bg-[#E04F26] text-white"
                              : "rounded-bl-md bg-white text-[#1F1A17] border border-[#EDE4D8]"
                          }`}
                        >
                          {!isMine && (
                            <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold text-[#6E6259]">
                              <span>{sender?.name ?? msg.sender_id}</span>
                              {isMuisHalalProfile(sender) && (
                                <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-700">
                                  Halal (MUIS)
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
                                ? "text-white/75 text-right"
                                : "text-[#9A8E83]"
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

              {/* Clean, Simple In-Thread Recommendation CTA */}
              <AnimatePresence>
                {showProactiveNudge && (
                  <motion.div
                    initial={{ opacity: 0, y: 12, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 380, damping: 28 }}
                    className="flex justify-center py-1"
                  >
                    <button
                      type="button"
                      onClick={() => handleRecommend({ useFallback: false })}
                      className="inline-flex items-center gap-2 rounded-full bg-[#E04F26] px-5 py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(224,79,38,0.28)] transition hover:bg-[#C63D19] active:scale-95 cursor-pointer"
                    >
                      <span>Find Makan Spots</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Clean Grab-Style Loading Card */}
              <AnimatePresence>
                {isSearching && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                  >
                    <AiSearchSequence
                      locationLabel={resolvedZone.label}
                      muisCount={muisCount}
                      isReroll={isRerollSearch}
                      needsVegetarian={needsVeg}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <div ref={scrollEndRef} className="h-1" />
            </>
          )}
            </div>
          </div>

          {/* Bottom Composer + Optional Demo Persona Switcher */}
          <div className="shrink-0 border-t border-[#E8DFD1] bg-white px-3 lg:px-6 pt-2.5 pb-3">
            <div className="max-w-3xl mx-auto w-full space-y-2">
              {/* Always-Ready Find Makan Spots CTA right above composer once >= 1 message sent */}
              {!hasOpenOrConsensusPoll &&
                !isSearching &&
                textMessageCount >= 1 && (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => handleRecommend({ useFallback: false })}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E04F26] px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C63D19] active:scale-95 cursor-pointer"
                    >
                      <span>Find Makan Spots</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

          {/* Chat Input Form */}
          <form onSubmit={handleSubmitForm} className="flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`Message as ${activeProfile?.name ?? "Wei Lin"}...`}
              className="flex-1 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-4 py-2.5 text-[13px] text-[#1F1A17] placeholder:text-[#9A8E83] focus:border-[#E04F26] focus:bg-white focus:outline-none transition"
            />

            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E04F26] text-white shadow-sm transition hover:bg-[#C63D19] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Horizontal Scrollable Persona Switcher (Hidden by default; opt-in via Demo Persona Switcher toggle) */}
          {!isJudgeView && showDemoSwitcher && profiles.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {profiles.map((profile) => {
                const isActive = profile.id === activeUserId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => setActiveUserId(profile.id)}
                    className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      isActive
                        ? "text-[#E04F26]"
                        : "text-[#6E6259] hover:text-[#1F1A17]"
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
                        className="absolute inset-0 rounded-full border border-[#FAD7C8] bg-[#FFF2EC]"
                      />
                    )}
                    <span className="relative z-10">{profile.avatar_emoji}</span>
                    <span className="relative z-10 whitespace-nowrap">
                      {profile.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
            </div>
          </div>
        </div>

        {/* QR Join Persona Picker Overlay (?join=1 or "Switch") */}
        <AnimatePresence>
          {showJoinPicker && !isLoadingRoom && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 flex items-end sm:items-center justify-center bg-[#1F1A17]/45 backdrop-blur-sm p-3"
            >
              <motion.div
                initial={{ y: 36, opacity: 0, scale: 0.96 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 36, opacity: 0, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 360, damping: 28 }}
                className="w-full max-w-[390px] overflow-hidden rounded-3xl border border-[#EDE4D8] bg-[#FAF6F0] shadow-2xl"
              >
                <div className="bg-white px-5 pt-5 pb-4 border-b border-[#EDE4D8] text-center space-y-2">
                  <div className="flex justify-center">
                    <KopiMascot mood="idle" size={44} />
                  </div>
                  <h3 className="text-base font-extrabold text-[#1F1A17]">
                    Choose your profile to vote
                  </h3>
                  <p className="text-xs text-[#6E6259]">
                    Tap your name below to join {room.name} live.
                  </p>
                </div>

                <div className="p-4 space-y-2 max-h-[52dvh] overflow-y-auto">
                  {profiles.map((profile) => {
                    const quickTags = getProfileQuickTags(profile);
                    const isSelected =
                      hasPickedJoinProfile && profile.id === activeUserId;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => handleSelectJoinProfile(profile)}
                        className={`flex w-full items-center justify-between gap-3 rounded-[20px] border bg-white px-3.5 py-3 text-left shadow-[0_2px_12px_rgba(31,26,23,0.06)] transition active:scale-[0.98] cursor-pointer ${
                          isSelected
                            ? "border-[#E04F26] ring-1 ring-[#FAD7C8]"
                            : "border-[#EDE4D8] hover:border-[#E04F26]/50 hover:bg-[#FFFDF9]"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FAF6F0] border border-[#EDE4D8] text-lg">
                            {profile.avatar_emoji}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#1F1A17] truncate">
                              {profile.name}
                            </div>
                            {quickTags.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {quickTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      tag === "Halal (MUIS)"
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : tag === "Vegetarian"
                                          ? "bg-green-50 text-green-700 border border-green-200"
                                          : "bg-[#FAF6F0] text-[#6E6259] border border-[#EDE4D8]"
                                    }`}
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {isSelected ? (
                          <Check className="h-4 w-4 text-[#E04F26] shrink-0" />
                        ) : (
                          <ArrowRight className="h-4 w-4 text-[#9A8E83] shrink-0" />
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setShowProfilesModal(true)}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-[20px] border border-dashed border-[#FAD7C8] bg-[#FFF2EC] px-4 py-3 text-xs font-bold text-[#E04F26] transition hover:bg-[#FFE6DA] active:scale-[0.98] cursor-pointer"
                  >
                    <UserPlus className="h-4 w-4" />
                    + Add yourself
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Modals & 3D Map Sheet */}
      <GroupProfilesModal
        open={showProfilesModal}
        onClose={() => setShowProfilesModal(false)}
        profiles={profiles}
        onAddProfile={handleAddProfile}
        onUpdateProfile={handleUpdateProfile}
        onRemoveProfile={handleRemoveProfile}
        isAddingProfile={isAddingProfile}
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
