"use client";

import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QrCode, SlidersHorizontal, Sparkles } from "lucide-react";
import type { ActiveConstraints, KopiMood, Profile } from "@/types/makanlah";
import { KopiMascot } from "./KopiMascot";

export interface ConstraintHeaderProps {
  roomName: string;
  profiles: Profile[];
  constraints: ActiveConstraints;
  kopiMood: KopiMood;
  isAnalyzing: boolean;
  isJudgeView: boolean;
  onOpenProfiles: () => void;
  onOpenQr: () => void;
  onOpenDemoControls: () => void;
}

export function ConstraintHeader({
  roomName,
  profiles,
  constraints,
  kopiMood,
  isAnalyzing,
  isJudgeView,
  onOpenProfiles,
  onOpenQr,
  onOpenDemoControls,
}: ConstraintHeaderProps) {
  const tapCountRef = useRef(0);
  const lastTapAtRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  // Supports both snappy single-tap (Profiles) and discreet triple-tap (Demo Controls, even in judge view)
  const handleRoomIdentityTap = () => {
    const now = Date.now();
    if (now - lastTapAtRef.current < 480) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapAtRef.current = now;

    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }

    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      onOpenDemoControls();
      return;
    }

    if (tapCountRef.current === 1) {
      singleTapTimerRef.current = setTimeout(() => {
        if (tapCountRef.current === 1) {
          tapCountRef.current = 0;
          onOpenProfiles();
        }
      }, 210);
    }
  };

  const vetoedCuisines = Array.isArray(constraints.vetoed_cuisines)
    ? constraints.vetoed_cuisines
    : [];
  const desiredVibes = Array.isArray(constraints.desired_vibes)
    ? constraints.desired_vibes
    : [];

  const vegConstraints = constraints as ActiveConstraints & {
    needs_vegetarian?: boolean;
    vegetarian_mode?: "none" | "veg_options" | "fully_vegetarian";
  };

  const isFullyVegetarian = vegConstraints.vegetarian_mode === "fully_vegetarian";
  const hasVegetarianConstraint = Boolean(
    vegConstraints.needs_vegetarian ||
      (vegConstraints.vegetarian_mode && vegConstraints.vegetarian_mode !== "none")
  );

  const hasDynamicConstraints = Boolean(
    constraints.location_anchor ||
      constraints.budget_max_sgd ||
      vetoedCuisines.length > 0 ||
      constraints.wants_hawker ||
      hasVegetarianConstraint ||
      desiredVibes.length > 0
  );

  const rawIndecision =
    typeof constraints.indecision_score === "number"
      ? constraints.indecision_score
      : typeof constraints.decisions?.indecision_score === "number"
        ? constraints.decisions.indecision_score
        : 0;

  const clampedScore = Math.max(0, Math.min(1, rawIndecision));
  const indecisionPct = Math.round(clampedScore * 100);
  const isLoop = Boolean(constraints.passive_loop_detected) || clampedScore >= 0.72;
  const isWaffling = !isLoop && clampedScore >= 0.38;

  const meterGradient = isLoop
    ? "from-amber-400 via-rose-500 to-fuchsia-500"
    : isWaffling
      ? "from-emerald-400 via-amber-400 to-orange-400"
      : "from-emerald-500 to-teal-400";

  const meterLabel = isLoop
    ? "Anything lah loop!"
    : isWaffling
      ? "Waffling..."
      : "Calm banter";

  const meterLabelTone = isLoop
    ? "text-rose-300"
    : isWaffling
      ? "text-amber-300"
      : "text-emerald-300";

  const memberCount = profiles.length || 3;

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-[#080d14]/88 backdrop-blur-xl border-b border-white/[0.08] shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
      {/* Top Row: Room Identity + Actions */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
        <button
          type="button"
          onClick={handleRoomIdentityTap}
          className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-1.5 py-1 text-left transition-colors hover:bg-white/[0.04] active:scale-[0.99]"
          aria-label="Open group profiles"
        >
          <div className="relative flex items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/15 via-slate-900/70 to-cyan-500/10 p-0.5 ring-1 ring-white/10 group-hover:ring-emerald-400/35 transition-all">
            <KopiMascot mood={kopiMood} size={40} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-[15px] font-bold tracking-tight text-slate-50">
                {roomName}
              </h1>
              <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <span className="truncate">{memberCount} makan kakis · tap profiles</span>
              {profiles.length > 0 && (
                <span className="hidden xs:inline-flex items-center -space-x-1 text-[11px]">
                  {profiles.slice(0, 3).map((p) => (
                    <span key={p.id} aria-hidden="true">
                      {p.avatar_emoji}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenQr}
            title="QR Join as Priya"
            aria-label="Open QR Join modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 transition-all hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-emerald-200 active:scale-95"
          >
            <QrCode className="h-4 w-4" />
          </button>

          {!isJudgeView && (
            <button
              type="button"
              onClick={onOpenDemoControls}
              title="Demo Controls"
              aria-label="Open Demo Controls"
              className="group relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-slate-400 transition-all hover:border-cyan-400/35 hover:bg-cyan-500/10 hover:text-cyan-200 active:scale-95"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <Sparkles className="absolute right-1.5 top-1.5 h-2 w-2 text-cyan-400/70 opacity-75 group-hover:opacity-100" />
            </button>
          )}
        </div>
      </div>

      {/* Active Constraints Pill Strip */}
      <div className="px-3.5 pb-2">
        <div
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-0.5"
          aria-label="Active group constraints"
        >
          {/* Permanent Silent Hard-Lock Pill */}
          <motion.span
            layout
            className="animate-neon-pulse inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold tracking-tight text-emerald-200"
          >
            <span aria-hidden="true">🔒</span>
            <span>MUIS Halal (Marcus)</span>
          </motion.span>

          <AnimatePresence mode="popLayout">
            {constraints.location_anchor && (
              <motion.span
                key={`loc-${constraints.location_anchor}`}
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 text-[11px] font-medium text-cyan-200"
              >
                <span aria-hidden="true">📍</span>
                <span>{constraints.location_anchor}</span>
              </motion.span>
            )}

            {typeof constraints.budget_max_sgd === "number" && constraints.budget_max_sgd > 0 && (
              <motion.span
                key={`budget-${constraints.budget_max_sgd}`}
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-200"
              >
                <span aria-hidden="true">💰</span>
                <span>≤${constraints.budget_max_sgd}</span>
              </motion.span>
            )}

            {vetoedCuisines.map((cuisine) => (
              <motion.span
                key={`veto-${cuisine.toLowerCase()}`}
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/12 px-2.5 py-1 text-[11px] font-medium text-rose-200"
              >
                <span aria-hidden="true">🚫</span>
                <span>No {cuisine}</span>
              </motion.span>
            ))}

            {hasVegetarianConstraint && (
              <motion.span
                key={`veg-${isFullyVegetarian ? "full" : "options"}`}
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-lime-400/50 bg-gradient-to-r from-lime-500/20 to-emerald-500/18 px-2.5 py-1 text-[11px] font-semibold text-lime-200 shadow-[0_0_14px_rgba(163,230,53,0.28)]"
              >
                <span aria-hidden="true">{isFullyVegetarian ? "🌱" : "🥗"}</span>
                <span>{isFullyVegetarian ? "100% Veg" : "Veg Options"}</span>
              </motion.span>
            )}

            {constraints.wants_hawker && (
              <motion.span
                key="wants-hawker"
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-400/35 bg-orange-500/12 px-2.5 py-1 text-[11px] font-medium text-orange-200"
              >
                <span aria-hidden="true">🍽️</span>
                <span>Hawker OK</span>
              </motion.span>
            )}

            {desiredVibes.map((vibe) => (
              <motion.span
                key={`vibe-${vibe.toLowerCase()}`}
                layout
                initial={{ opacity: 0, scale: 0.78, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ type: "spring", stiffness: 460, damping: 28 }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/12 px-2.5 py-1 text-[11px] font-medium text-violet-200"
              >
                <span aria-hidden="true">✨</span>
                <span>{vibe}</span>
              </motion.span>
            ))}

            {!hasDynamicConstraints && (
              <motion.span
                key="listening-placeholder"
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-400"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400/80 animate-pulse" />
                <span>Listening to banter...</span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Live Indecision Meter (Gemini Decisions API) */}
      <AnimatePresence initial={false}>
        {(clampedScore > 0.15 || constraints.passive_loop_detected) && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden px-3.5 pb-2.5"
          >
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold">
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="uppercase tracking-wider">Indecision Meter</span>
                  <span className={`font-semibold ${meterLabelTone}`}>· {meterLabel}</span>
                </span>
                <span className={`font-mono tabular-nums ${meterLabelTone}`}>
                  {indecisionPct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                <motion.div
                  className={`h-full rounded-full bg-gradient-to-r ${meterGradient} ${
                    isLoop ? "shadow-[0_0_12px_rgba(244,63,94,0.75)]" : ""
                  }`}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(8, indecisionPct)}%` }}
                  transition={{ type: "spring", stiffness: 120, damping: 20 }}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Listening Beam along bottom edge */}
      <div className="relative h-[2px] w-full overflow-hidden bg-transparent">
        <AnimatePresence>
          {isAnalyzing && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-emerald-500/15"
            >
              <div className="animate-scan-beam h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-emerald-400 via-60% to-cyan-300 shadow-[0_0_14px_rgba(16,185,129,0.9)]" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}

export default ConstraintHeader;
