"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import {
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Footprints,
  Heart,
  MapPin,
  ShieldCheck,
  Utensils,
  X,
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
  onLockSpot?: (pollId: string, optionId: string) => void;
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
  onLockSpot,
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
  onLockSpot?: (pollId: string, optionId: string) => void;
  onOpen3DMap: (option: PollOption, allOptions: PollOption[]) => void;
}) {
  const [hearts, setHearts] = useState<HeartBurst[]>([]);
  const [stallsExpanded, setStallsExpanded] = useState(false);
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
        transition: { duration: 0.36 },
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
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{
        opacity: hasVeto && !isWinner ? 0.62 : 1,
        y: 0,
        scale: 1,
      }}
      transition={{
        opacity: { duration: 0.2 },
        y: { type: "spring", stiffness: 380, damping: 30, delay: index * 0.06 },
        scale: { type: "spring", stiffness: 380, damping: 30, delay: index * 0.06 },
      }}
    >
      <motion.div
        animate={shakeControls}
        className={`relative overflow-hidden rounded-[20px] border bg-white transition-colors ${
          isWinner
            ? "border-emerald-400 shadow-[0_4px_20px_rgba(21,128,61,0.12)] ring-1 ring-emerald-200"
            : hasVeto
              ? "border-[#E8DFD1] bg-[#FAF6F0]"
              : "border-[#EDE4D8] shadow-[0_2px_12px_rgba(31,26,23,0.06)] hover:border-[#DFD4C4]"
        }`}
      >
        {/* Winner Top Strip */}
        {isWinner && (
          <div className="flex items-center justify-between bg-emerald-50 px-3.5 py-1.5 border-b border-emerald-200">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              Selected Spot
            </span>
            <span className="text-[11px] font-medium text-emerald-700">
              Everyone agreed
            </span>
          </div>
        )}

        <div className="p-3.5 space-y-2.5">
          {/* Concise Top Badges */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {option.badge_type === "muis_verified" ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    Halal · MUIS Certified
                  </span>
                  {certNumber && (
                    <span
                      title={`MUIS Halal Certificate ${certNumber}`}
                      className="inline-flex items-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2 py-0.5 font-mono text-[10px] font-medium text-[#6E6259]"
                    >
                      Cert #{certNumber.replace(/^#/, "")}
                    </span>
                  )}
                </>
              ) : option.badge_type === "mixed_hawker" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  <Utensils className="h-3 w-3 text-amber-700" />
                  Mixed Hawker
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E6259]">
                  <MapPin className="h-3 w-3" />
                  {option.badge_label || "Verified"}
                </span>
              )}

              {isFullyVeg ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                  🌱 100% Veg
                </span>
              ) : hasVegOptions ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                  🥗 Veg Options
                </span>
              ) : null}
            </div>

            {typeof fitPct === "number" && (
              <span className="shrink-0 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2 py-0.5 text-[10px] font-semibold text-[#6E6259]">
                {Math.round(fitPct)}% fit
              </span>
            )}
          </div>

          {/* Venue Name & Cuisine */}
          <div>
            <h4 className="text-[15px] font-bold tracking-tight text-[#1F1A17] leading-snug">
              {option.name}
            </h4>
            <p className="text-xs text-[#6E6259] mt-0.5">{option.cuisine}</p>
          </div>

          {/* 1 Tidy Logistics Info Row */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E6259]">
            <span className="font-semibold text-[#1F1A17]">
              {option.price_signal}
            </span>
            {option.opening_hours && (
              <>
                <span className="text-[#C8BCB0]">·</span>
                <span>{option.opening_hours}</span>
              </>
            )}
            {option.nearest_mrt && (
              <>
                <span className="text-[#C8BCB0]">·</span>
                <span>
                  {option.walking_mins ? `${option.walking_mins} min walk` : "Near"}{" "}
                  from {option.nearest_mrt}
                </span>
              </>
            )}
          </div>

          {/* Concise 1-line Reason */}
          {option.why_it_works && (
            <p className="rounded-xl bg-[#FAF6F0] border border-[#EFE7DA] px-3 py-2 text-xs leading-relaxed text-[#463D36]">
              {option.why_it_works}
            </p>
          )}

          {/* Compact Must-Try Chips */}
          {signatureDishes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-[#9A8E83]">
                Must-try:
              </span>
              {signatureDishes.map((dish) => (
                <span
                  key={dish}
                  className="rounded-full border border-[#F0E4D4] bg-[#FFFDF9] px-2 py-0.5 text-[10px] font-medium text-[#6E6259]"
                >
                  {dish}
                </span>
              ))}
            </div>
          )}

          {/* Expandable Hawker Stalls for Mixed Hawker */}
          {option.badge_type === "mixed_hawker" &&
            option.hawker_stalls &&
            option.hawker_stalls.length > 0 && (
              <div className="rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setStallsExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-[#1F1A17] hover:bg-[#F2EAE0] transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Utensils className="h-3 w-3 text-amber-700" />
                    Stalls: {muisStalls.length} Halal (MUIS) ·{" "}
                    {nonHalalStalls.length} Non-Halal
                  </span>
                  {stallsExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5 text-[#6E6259]" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-[#6E6259]" />
                  )}
                </button>

                <AnimatePresence initial={false}>
                  {stallsExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="border-t border-[#E8DFD1] px-3 py-2 space-y-1.5 bg-white"
                    >
                      {option.hawker_stalls.map((stall, sIdx) => (
                        <div
                          key={`${stall.stall_name}-${sIdx}`}
                          className="flex items-start justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {stall.is_muis_halal ? (
                                <span className="inline-flex items-center rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                                  Halal (MUIS)
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded bg-stone-100 border border-stone-200 px-1.5 py-0.5 text-[9px] font-semibold text-stone-600">
                                  Non-Halal
                                </span>
                              )}
                              <span className="font-medium text-[#1F1A17] truncate">
                                {stall.stall_name}
                              </span>
                              {stall.unit_no && (
                                <span className="text-[10px] font-mono text-[#9A8E83]">
                                  {stall.unit_no}
                                </span>
                              )}
                            </div>
                            {stall.signature_dish && (
                              <p className="text-[10px] text-[#6E6259] mt-0.5">
                                {stall.signature_dish}
                              </p>
                            )}
                          </div>
                          {typeof stall.avg_price_sgd === "number" && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#6E6259]">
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

          {/* Clean Action Row: 3D Map, Maps, Walk */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpen3DMap(option, poll.options)}
                className="inline-flex items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-1 text-[11px] font-semibold text-[#E04F26] transition hover:bg-[#FFE6DA] active:scale-95 cursor-pointer"
              >
                <Box className="h-3 w-3" />
                3D Map
              </button>

              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-medium text-[#6E6259] transition hover:border-[#DFD4C4] hover:text-[#1F1A17]"
              >
                <MapPin className="h-3 w-3" />
                Maps
                <ExternalLink className="h-2.5 w-2.5 opacity-60" />
              </a>

              <a
                href={walkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-medium text-[#6E6259] transition hover:border-[#DFD4C4] hover:text-[#1F1A17]"
              >
                <Footprints className="h-3 w-3" />
                Walk
              </a>
            </div>
          </div>

          {/* Tidy Live Voter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#F0E9DE]">
            {profiles.map((profile) => {
              const pv = optionVotes.find((v) => v.user_id === profile.id);
              return (
                <div
                  key={profile.id}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border transition ${
                    pv?.vote === "love"
                      ? "border-[#FAD7C8] bg-[#FFF2EC] text-[#E04F26]"
                      : pv?.vote === "yes"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : pv?.vote === "no"
                          ? "border-stone-200 bg-stone-100 text-stone-500 line-through"
                          : "border-[#EDE4D8] bg-[#FAF6F0] text-[#9A8E83]"
                  }`}
                >
                  <span>{profile.avatar_emoji}</span>
                  <span>{profile.name.split(" ")[0]}</span>
                  {pv?.vote === "love" && <span>❤️</span>}
                  {pv?.vote === "yes" && (
                    <Check className="h-2.5 w-2.5 text-emerald-600" />
                  )}
                  {pv?.vote === "no" && (
                    <X className="h-2.5 w-2.5 text-stone-500" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Grab-Style Tactile 3-Button Vote Bar */}
          <div className="relative grid grid-cols-3 gap-2 pt-0.5">
            {/* Floating heart particles on Love */}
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
                    transition={{
                      duration: 0.85,
                      delay: h.delay,
                      ease: "easeOut",
                    }}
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
                  ? "border-stone-700 bg-stone-700 text-white shadow-sm"
                  : "border-[#E8DFD1] bg-white text-[#6E6259] hover:border-stone-300 hover:bg-stone-50 hover:text-[#1F1A17]"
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
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : "border-[#E8DFD1] bg-white text-[#1F1A17] hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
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
                  ? "border-[#E04F26] bg-[#E04F26] text-white shadow-sm"
                  : "border-[#EDE4D8] bg-white text-[#1F1A17] hover:border-[#FAD7C8] hover:bg-[#FFF2EC] hover:text-[#E04F26]"
              }`}
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  myVote === "love"
                    ? "fill-white text-white"
                    : "text-[#E04F26]"
                }`}
              />
              Love
            </button>
          </div>

          {/* 1-Tap Solo Organizer Lock Button */}
          {!isLocked && onLockSpot && (
            <button
              type="button"
              disabled={isVoting}
              onClick={() => onLockSpot(poll.id, option.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#FAD7C8] bg-[#FFF2EC] py-2 text-xs font-bold text-[#E04F26] transition hover:bg-[#E04F26] hover:border-[#E04F26] hover:text-white active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              Pick Spot ✓
            </button>
          )}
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
  onLockSpot,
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
        <span className="text-xs font-bold text-[#1F1A17]">
          {poll.status === "consensus"
            ? "Spot Locked"
            : poll.status === "rerolled"
              ? "Previous Shortlist"
              : "Vote on a spot"}
        </span>
        <span className="text-[11px] text-[#9A8E83]">
          {poll.options.length} spots
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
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
            isWinner={Boolean(
              consensusOptionId && consensusOptionId === option.id
            )}
            onVote={onVote}
            onLockSpot={onLockSpot}
            onOpen3DMap={onOpen3DMap}
          />
        ))}
      </div>
    </div>
  );
}

export default PollCardList;
