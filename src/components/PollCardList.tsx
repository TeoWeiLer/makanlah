"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import {
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Footprints,
  Heart,
  MapPin,
  ShieldCheck,
  Sparkles,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import type { Poll, PollOption, PollVote, Profile, VoteType } from "@/types/makanlah";
import { buildGoogleMapsPlaceUrl, buildWalkingDirectionsUrl } from "@/lib/sg-zones";

export interface PollCardListProps {
  poll: Poll;
  votes: PollVote[];
  profiles: Profile[];
  activeUserId: string;
  isVoting: boolean;
  onVote: (pollId: string, optionId: string, vote: VoteType) => void;
  onOpen3DMap: (option: PollOption, allOptions: PollOption[]) => void;
  consensusOptionId?: string | null;
}

interface HeartBurst {
  id: number;
  x: number;
  rotate: number;
  scale: number;
  delay: number;
}

function PollOptionCard({
  option,
  index,
  poll,
  optionVotes,
  profiles,
  activeUserId,
  isVoting,
  isWinner,
  onVote,
  onOpen3DMap,
}: {
  option: PollOption;
  index: number;
  poll: Poll;
  optionVotes: PollVote[];
  profiles: Profile[];
  activeUserId: string;
  isVoting: boolean;
  isWinner: boolean;
  onVote: (pollId: string, optionId: string, vote: VoteType) => void;
  onOpen3DMap: (option: PollOption, allOptions: PollOption[]) => void;
}) {
  const [hearts, setHearts] = useState<HeartBurst[]>([]);
  const [stallsExpanded, setStallsExpanded] = useState(true);
  const shakeControls = useAnimationControls();

  const myVote = useMemo(
    () => optionVotes.find((v) => v.user_id === activeUserId)?.vote ?? null,
    [optionVotes, activeUserId]
  );

  const hasVeto = useMemo(
    () => optionVotes.some((v) => v.vote === "no"),
    [optionVotes]
  );

  const isLocked = poll.status === "consensus" || poll.status === "rerolled";

  const mapsHref =
    option.maps_url ||
    buildGoogleMapsPlaceUrl(option.name, option.address, option.lat, option.lng);

  const walkHref = buildWalkingDirectionsUrl(
    option.name,
    option.lat,
    option.lng,
    option.nearest_mrt
  );

  const handleVoteClick = (vote: VoteType) => {
    if (isVoting || isLocked) return;

    if (vote === "love") {
      const base = Date.now();
      const burst: HeartBurst[] = Array.from({ length: 6 }, (_, i) => ({
        id: base + i,
        x: (i - 2.5) * 18 + (Math.random() * 10 - 5),
        rotate: Math.random() * 44 - 22,
        scale: 0.8 + Math.random() * 0.55,
        delay: i * 0.04,
      }));
      setHearts(burst);
      window.setTimeout(() => {
        setHearts((prev) => prev.filter((h) => h.id < base));
      }, 950);
    }

    if (vote === "no") {
      void shakeControls.start({
        x: [0, -7, 7, -5, 5, -2, 0],
        transition: { duration: 0.38 },
      });
    }

    onVote(poll.id, option.id, vote);
  };

  const muisStalls = useMemo(
    () => (option.hawker_stalls ?? []).filter((s) => s.is_muis_halal),
    [option.hawker_stalls]
  );
  const nonHalalStalls = useMemo(
    () => (option.hawker_stalls ?? []).filter((s) => !s.is_muis_halal),
    [option.hawker_stalls]
  );

  const fitPct = option.decision_verification?.group_fit_pct;
  const optionExt = option as PollOption & {
    muis_cert_number?: string | null;
    is_fully_vegetarian?: boolean;
    has_vegetarian_options?: boolean;
    signature_dishes?: string[];
  };
  const certNumber = optionExt.muis_cert_number?.trim();
  const isFullyVeg = Boolean(optionExt.is_fully_vegetarian);
  const hasVegOptions = Boolean(optionExt.has_vegetarian_options);
  const signatureDishes = Array.isArray(optionExt.signature_dishes)
    ? optionExt.signature_dishes.map((d) => d.trim()).filter(Boolean).slice(0, 3)
    : [];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{
        opacity: hasVeto && !isWinner ? 0.62 : 1,
        y: 0,
        scale: 1,
      }}
      transition={{
        opacity: { duration: 0.25 },
        y: { type: "spring", stiffness: 360, damping: 28, delay: index * 0.08 },
        scale: { type: "spring", stiffness: 360, damping: 28, delay: index * 0.08 },
      }}
    >
      <motion.div
        animate={shakeControls}
        className={`relative overflow-hidden rounded-2xl border backdrop-blur-md transition-colors ${
          isWinner
            ? "border-emerald-400/70 bg-gradient-to-b from-emerald-950/60 via-slate-900/90 to-slate-950/95 shadow-[0_0_28px_rgba(16,185,129,0.28)]"
            : hasVeto
              ? "border-rose-500/25 bg-slate-950/75"
              : "border-white/10 bg-slate-900/80 hover:border-white/20 shadow-[0_8px_30px_rgba(0,0,0,0.35)]"
        }`}
      >
      {/* Winner ribbon */}
      {isWinner && (
        <div className="flex items-center justify-between bg-gradient-to-r from-emerald-500/25 via-teal-500/20 to-cyan-500/20 px-3.5 py-1.5 border-b border-emerald-400/25">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-emerald-300 uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            Consensus Winner
          </span>
          <span className="text-[11px] font-medium text-emerald-200/90">
            All kakis locked in
          </span>
        </div>
      )}

      <div className="p-3.5 space-y-2.5">
        {/* Top Badge Row */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {option.badge_type === "muis_verified" ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.28)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  MUIS Verified
                </span>
                {certNumber && (
                  <span
                    title={`MUIS Certificate ${certNumber}`}
                    className="inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-950/65 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300/90"
                  >
                    Cert #{certNumber.replace(/^#/, "")}
                  </span>
                )}
              </>
            ) : option.badge_type === "mixed_hawker" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]">
                <Utensils className="h-3 w-3 text-amber-300" />
                Mixed-Group Hawker
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                <MapPin className="h-3 w-3" />
                {option.badge_label || "Maps Grounded"}
              </span>
            )}

            {isFullyVeg ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-lime-400/50 bg-lime-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-lime-200 shadow-[0_0_12px_rgba(132,204,22,0.28)]">
                🌱 100% Vegetarian
              </span>
            ) : hasVegOptions ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/40 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-lime-200 shadow-[0_0_10px_rgba(20,184,166,0.2)]">
                🥗 Veg Options
              </span>
            ) : null}

            {typeof fitPct === "number" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                <Zap className="h-3 w-3 text-amber-300" />
                {Math.round(fitPct)}% Match
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpen3DMap(option, poll.options)}
            className="inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 shadow-[0_0_14px_rgba(6,182,212,0.25)] transition hover:bg-cyan-400/25 hover:text-white active:scale-95 cursor-pointer"
          >
            <Box className="h-3 w-3 text-cyan-300" />
            3D View
          </button>
        </div>

        {/* Venue Header */}
        <div>
          <h4 className="text-[15px] font-bold tracking-tight text-white leading-snug">
            {option.name}
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">{option.cuisine}</p>
        </div>

        {/* Key Logistics Meta Row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
            {option.price_signal}
          </span>
          {option.nearest_mrt && (
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Footprints className="h-3 w-3 text-cyan-400" />
              {option.walking_mins ? `${option.walking_mins}m walk` : "Near"}{" "}
              <span className="text-slate-400">· {option.nearest_mrt}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-slate-400">
            <Clock className="h-3 w-3 text-slate-500" />
            {option.opening_hours}
          </span>
        </div>

        {/* Vibe Tags */}
        {option.vibe_tags && option.vibe_tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {option.vibe_tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/8 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-slate-300"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Signature Dishes ("Must-try:") */}
        {signatureDishes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
              Must-try:
            </span>
            {signatureDishes.map((dish) => (
              <span
                key={dish}
                className="rounded-full border border-amber-400/20 bg-amber-500/[0.08] px-2 py-0.5 text-[10px] font-medium text-amber-100/95"
              >
                {dish}
              </span>
            ))}
          </div>
        )}

        {/* Highlighted "Why this works for everyone" Callout */}
        <div className="rounded-xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/[0.09] via-teal-500/[0.05] to-transparent p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 mb-1">
            <Sparkles className="h-3 w-3" />
            Why this works for everyone
          </div>
          <p className="text-xs leading-relaxed text-slate-200">
            {option.why_it_works}
          </p>
        </div>

        {/* Mixed-Group Hawker Stall Breakdown */}
        {option.badge_type === "mixed_hawker" &&
          option.hawker_stalls &&
          option.hawker_stalls.length > 0 && (
            <div className="rounded-xl border border-amber-400/20 bg-amber-950/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setStallsExpanded((v) => !v)}
                className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[11px] font-semibold text-amber-200 hover:bg-white/[0.03] transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Utensils className="h-3 w-3 text-amber-400" />
                  Stall Split: {muisStalls.length} MUIS Halal ·{" "}
                  {nonHalalStalls.length} Non-Halal
                </span>
                {stallsExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-amber-300" />
                )}
              </button>

              <AnimatePresence initial={false}>
                {stallsExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="border-t border-amber-400/15 px-2.5 py-2 space-y-1.5"
                  >
                    {option.hawker_stalls.map((stall, sIdx) => (
                      <div
                        key={`${stall.stall_name}-${sIdx}`}
                        className="flex items-start justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {stall.is_muis_halal ? (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                                ✅ MUIS
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded bg-slate-700/70 border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                                Non-Halal
                              </span>
                            )}
                            <span className="font-medium text-slate-100 truncate">
                              {stall.stall_name}
                            </span>
                            {stall.unit_no && (
                              <span className="text-[10px] font-mono text-slate-400">
                                {stall.unit_no}
                              </span>
                            )}
                          </div>
                          {stall.signature_dish && (
                            <p className="text-[10px] text-slate-400 mt-0.5 pl-1">
                              Try: {stall.signature_dish}
                            </p>
                          )}
                        </div>
                        {typeof stall.avg_price_sgd === "number" && (
                          <span className="shrink-0 font-mono text-[10px] text-amber-200/90">
                            ~${stall.avg_price_sgd.toFixed(0)}
                          </span>
                        )}
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

        {/* Google Maps Attribution & Walking Link Row */}
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <div className="flex items-center gap-3">
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-sky-300 hover:text-sky-200 transition"
            >
              <MapPin className="h-3 w-3" />
              Google Maps
              <ExternalLink className="h-2.5 w-2.5 opacity-75" />
            </a>
            <a
              href={walkHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-300 hover:text-white transition"
            >
              <Footprints className="h-3 w-3 text-emerald-400" />
              Walk from MRT
            </a>
          </div>

          {option.muis_cert_type && option.badge_type === "muis_verified" && (
            <span className="text-[10px] text-emerald-400/75 truncate max-w-[130px]">
              {option.muis_cert_type}
            </span>
          )}
        </div>

        {/* Live Voter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/8">
          {profiles.map((profile) => {
            const pv = optionVotes.find((v) => v.user_id === profile.id);
            const isMe = profile.id === activeUserId;
            return (
              <div
                key={profile.id}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border transition ${
                  pv?.vote === "love"
                    ? "border-pink-400/45 bg-pink-500/15 text-pink-200"
                    : pv?.vote === "yes"
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                      : pv?.vote === "no"
                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200 line-through decoration-rose-400/60"
                        : "border-white/8 bg-white/[0.03] text-slate-400"
                }`}
              >
                <span>{profile.avatar_emoji}</span>
                <span>{profile.name.split(" ")[0]}</span>
                {pv?.vote === "love" && <span>❤️</span>}
                {pv?.vote === "yes" && <Check className="h-2.5 w-2.5 text-emerald-300" />}
                {pv?.vote === "no" && <X className="h-2.5 w-2.5 text-rose-300" />}
                {!pv && (
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-600" title={isMe ? "Your turn" : "Waiting"} />
                )}
              </div>
            );
          })}
        </div>

        {/* Tactile 3-Button Voting Bar */}
        <div className="relative grid grid-cols-3 gap-2 pt-1">
          {/* Floating heart particles */}
          <div className="pointer-events-none absolute right-6 bottom-8 z-20">
            <AnimatePresence>
              {hearts.map((h) => (
                <motion.span
                  key={h.id}
                  initial={{ opacity: 0, y: 0, x: 0, scale: 0.4 }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    y: -72,
                    x: h.x,
                    rotate: h.rotate,
                    scale: h.scale,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.85, delay: h.delay, ease: "easeOut" }}
                  className="absolute text-base select-none"
                >
                  ❤️
                </motion.span>
              ))}
            </AnimatePresence>
          </div>

          <button
            type="button"
            disabled={isVoting || isLocked}
            onClick={() => handleVoteClick("no")}
            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              myVote === "no"
                ? "border-rose-400/70 bg-rose-500/25 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.28)]"
                : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
            }`}
          >
            <X className="h-3.5 w-3.5" />
            Nope
          </button>

          <button
            type="button"
            disabled={isVoting || isLocked}
            onClick={() => handleVoteClick("yes")}
            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              myVote === "yes"
                ? "border-emerald-400/70 bg-emerald-500/25 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.28)]"
                : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-200"
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            Yes
          </button>

          <button
            type="button"
            disabled={isVoting || isLocked}
            onClick={() => handleVoteClick("love")}
            className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold transition active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              myVote === "love"
                ? "border-pink-400/75 bg-gradient-to-r from-pink-500/30 to-rose-500/30 text-pink-100 shadow-[0_0_18px_rgba(236,72,153,0.35)]"
                : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-pink-400/45 hover:bg-pink-500/15 hover:text-pink-200"
            }`}
          >
            <Heart
              className={`h-3.5 w-3.5 ${
                myVote === "love" ? "fill-pink-400 text-pink-300" : "text-pink-400"
              }`}
            />
            Love it
          </button>
        </div>
      </div>
      </motion.div>
    </motion.div>
  );
}

export function PollCardList({
  poll,
  votes,
  profiles,
  activeUserId,
  isVoting,
  onVote,
  onOpen3DMap,
  consensusOptionId,
}: PollCardListProps) {
  const pollVotes = useMemo(
    () => votes.filter((v) => v.poll_id === poll.id),
    [votes, poll.id]
  );

  return (
    <div className="space-y-2.5 my-1">
      <div className="flex items-center justify-between px-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
          <Sparkles className="h-3.5 w-3.5" />
          {poll.status === "consensus"
            ? "Consensus Locked"
            : poll.status === "rerolled"
              ? "Shortlist Rerolled"
              : "Kopi's Verified Shortlist · Vote below"}
        </div>
        <span className="text-[10px] text-slate-400">
          {poll.options.length} spots · MUIS-first
        </span>
      </div>

      <div className="space-y-2.5">
        {poll.options.map((option, idx) => (
          <PollOptionCard
            key={option.id}
            option={option}
            index={idx}
            poll={poll}
            optionVotes={pollVotes.filter((v) => v.option_id === option.id)}
            profiles={profiles}
            activeUserId={activeUserId}
            isVoting={isVoting}
            isWinner={Boolean(consensusOptionId && consensusOptionId === option.id)}
            onVote={onVote}
            onOpen3DMap={onOpen3DMap}
          />
        ))}
      </div>
    </div>
  );
}

export default PollCardList;
