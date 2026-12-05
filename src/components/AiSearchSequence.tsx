"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { KopiMascot } from "./KopiMascot";

export interface AiSearchSequenceProps {
  locationLabel: string;
  muisCount?: number;
  isReroll?: boolean;
  needsVegetarian?: boolean;
}

export function AiSearchSequence({
  locationLabel,
  muisCount,
  isReroll = false,
  needsVegetarian = false,
}: AiSearchSequenceProps) {
  const [stageIndex, setStageIndex] = useState(0);

  const count = muisCount || 38;
  const zoneLabel = locationLabel?.trim() || "Singapore";

  const stages = [
    {
      id: "muis",
      label: needsVegetarian
        ? `Scanning MUIS + vegetarian-friendly spots near ${zoneLabel}...`
        : `Scanning ${count} MUIS-verified outlets near ${zoneLabel}...`,
      shortLabel: needsVegetarian ? "MUIS + Veg" : "MUIS Registry",
      Icon: ShieldCheck,
      iconClass: "text-emerald-400",
      badgeClass: "bg-emerald-500/15 border-emerald-400/35 text-emerald-200",
      barGradient: "from-emerald-500 via-teal-400 to-cyan-400",
      progress: 34,
    },
    {
      id: "maps",
      label: "Grounding live hours, ratings & vibe on Google Maps...",
      shortLabel: "Google Maps",
      Icon: MapPin,
      iconClass: "text-cyan-400",
      badgeClass: "bg-cyan-500/15 border-cyan-400/35 text-cyan-200",
      barGradient: "from-emerald-400 via-cyan-400 to-sky-400",
      progress: 68,
    },
    {
      id: "gemini",
      label: "Running Gemini Decision match & budget check...",
      shortLabel: "Gemini Decisions",
      Icon: Sparkles,
      iconClass: "text-violet-400",
      badgeClass: "bg-violet-500/15 border-violet-400/35 text-violet-200",
      barGradient: "from-cyan-400 via-violet-400 to-emerald-400",
      progress: 94,
    },
  ] as const;

  useEffect(() => {
    setStageIndex(0);
    const interval = setInterval(() => {
      setStageIndex((prev) => (prev + 1) % stages.length);
    }, 1100);
    return () => clearInterval(interval);
  }, [locationLabel, isReroll, needsVegetarian, stages.length]);

  const currentStage = stages[stageIndex];
  const StageIcon = currentStage.Icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.97 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      className="glass-card relative overflow-hidden rounded-2xl p-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)] ring-1 ring-emerald-400/20"
    >
      {/* Ambient scanning glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 right-0 h-28 w-40 rounded-full bg-cyan-500/15 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 left-0 h-24 w-36 rounded-full bg-emerald-500/15 blur-2xl"
      />

      {/* Top section: Kopi Mascot + Choreographed Stage Text */}
      <div className="relative flex items-center gap-3.5">
        <div className="flex shrink-0 items-center justify-center rounded-2xl bg-slate-950/70 p-1 ring-1 ring-cyan-400/25 shadow-[0_0_24px_rgba(6,182,212,0.18)]">
          <KopiMascot mood="searching" size={56} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
              {isReroll ? "Re-rolling Fresh Picks" : "Kopi AI Search"}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {stageIndex + 1}/3
            </span>
          </div>

          <div className="mt-2 min-h-[38px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentStage.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24 }}
                className="flex items-start gap-2"
              >
                <StageIcon className={`mt-0.5 h-4 w-4 shrink-0 ${currentStage.iconClass}`} />
                <p className="text-[13px] font-medium leading-snug text-slate-100">
                  {currentStage.label}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Smooth Animated Progress Bar */}
      <div className="relative mt-3.5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
          <motion.div
            className={`h-full rounded-full bg-gradient-to-r ${currentStage.barGradient} shadow-[0_0_12px_rgba(16,185,129,0.55)]`}
            initial={{ width: "16%" }}
            animate={{ width: `${currentStage.progress}%` }}
            transition={{ duration: 0.75, ease: "easeInOut" }}
          />
        </div>

        {/* 3 Stage Indicators */}
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {stages.map((stage, idx) => {
            const isActive = idx === stageIndex;
            const isPast = idx < stageIndex;
            const Icon = stage.Icon;
            return (
              <div
                key={stage.id}
                className={`flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-all ${
                  isActive
                    ? stage.badgeClass
                    : isPast
                      ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-300/80"
                      : "border-white/[0.05] bg-white/[0.02] text-slate-500"
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span className="truncate">{stage.shortLabel}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pulsing Shimmer Venue Card Skeleton */}
      <div className="mt-3.5 space-y-2">
        {[0, 1].map((row) => (
          <div
            key={row}
            className="animate-shimmer rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-4 w-20 rounded-full bg-emerald-500/15" />
                <div className="h-4 w-14 rounded-full bg-violet-500/15" />
              </div>
              <div className="h-4 w-12 rounded-full bg-cyan-500/15" />
            </div>
            <div className="mt-2 h-3.5 w-3/5 rounded-md bg-slate-700/60" />
            <div className="mt-1.5 h-2.5 w-4/5 rounded-md bg-slate-800/80" />
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export default AiSearchSequence;
