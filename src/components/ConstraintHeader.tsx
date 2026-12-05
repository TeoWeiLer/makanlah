"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, MoreHorizontal, QrCode } from "lucide-react";
import type { ActiveConstraints, KopiMood, Profile } from "@/types/makanlah";
import { KopiMascot } from "./KopiMascot";

export interface ConstraintHeaderProps {
  roomName: string;
  profiles: Profile[];
  constraints: ActiveConstraints;
  kopiMood: KopiMood;
  isAnalyzing: boolean;
  isJudgeView: boolean;
  hideDesktopBrand?: boolean;
  onOpenProfiles: () => void;
  onOpenQr: () => void;
  onOpenDemoControls: () => void;
}

function collectHardConstraints(
  constraints: ActiveConstraints,
  profiles: Profile[]
): Set<string> {
  const set = new Set<string>();
  const addNormalized = (raw: string) => {
    const up = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!up || up === "NONE") return;
    if (up.includes("MUIS") || up.includes("HALAL")) {
      set.add("MUIS_HALAL");
    } else if (up.includes("VEG")) {
      set.add("VEGETARIAN");
    } else if (up.includes("NO_PORK") || up === "PORK_FREE") {
      set.add("NO_PORK");
    } else if (up.includes("NO_BEEF") || up === "BEEF_FREE") {
      set.add("NO_BEEF");
    } else if (up.includes("NO_SEAFOOD") || up === "SEAFOOD_FREE") {
      set.add("NO_SEAFOOD");
    }
  };

  if (Array.isArray(constraints.hard_constraints)) {
    constraints.hard_constraints.forEach((item) => addNormalized(String(item)));
  }

  for (const profile of profiles) {
    if (profile.halal_tier && profile.halal_tier.toUpperCase() !== "NONE") {
      addNormalized(profile.halal_tier);
    }
    const hc = profile.hard_constraints;
    if (Array.isArray(hc)) {
      hc.forEach((item) => addNormalized(String(item)));
    } else if (typeof hc === "string" && hc.trim()) {
      hc.split(",").forEach((item) => addNormalized(item));
    } else if (hc && typeof hc === "object") {
      Object.entries(hc).forEach(([k, v]) => {
        if (v) addNormalized(typeof v === "string" ? v : k);
      });
    }
  }

  return set;
}

export function ConstraintHeader({
  roomName,
  profiles,
  constraints,
  kopiMood,
  isJudgeView,
  hideDesktopBrand = false,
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

  const hardSet = useMemo(
    () => collectHardConstraints(constraints, profiles),
    [constraints, profiles]
  );

  const hasMuisLock = hardSet.has("MUIS_HALAL");
  const hasVegLock = hardSet.has("VEGETARIAN");
  const hasNoPork = hardSet.has("NO_PORK");
  const hasNoBeef = hardSet.has("NO_BEEF");
  const hasNoSeafood = hardSet.has("NO_SEAFOOD");

  const isFullyVegetarian =
    hasVegLock || constraints.vegetarian_mode === "fully_vegetarian";
  const hasVegetarian = Boolean(
    hasVegLock ||
      constraints.needs_vegetarian ||
      (constraints.vegetarian_mode && constraints.vegetarian_mode !== "none")
  );

  const vetoedCuisines = Array.isArray(constraints.vetoed_cuisines)
    ? constraints.vetoed_cuisines
    : [];
  const desiredVibes = Array.isArray(constraints.desired_vibes)
    ? constraints.desired_vibes.slice(0, 2)
    : [];

  const hasAnyPills = Boolean(
    hasMuisLock ||
      hasVegetarian ||
      hasNoPork ||
      hasNoBeef ||
      hasNoSeafood ||
      constraints.location_anchor ||
      (typeof constraints.budget_max_sgd === "number" && constraints.budget_max_sgd > 0) ||
      vetoedCuisines.length > 0 ||
      constraints.wants_hawker ||
      desiredVibes.length > 0
  );

  const memberCount = profiles.length || 3;
  const displayTitle = roomName?.trim() || "MakanLah!";

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-white/95 backdrop-blur-md border-b border-[#E8DFD1] shadow-[0_2px_12px_rgba(31,26,23,0.06)]">
      {/* Top Row: Brand Identity + Actions */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 lg:px-6 lg:py-3">
        <button
          type="button"
          onClick={handleRoomIdentityTap}
          className={`group flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-1 py-0.5 text-left transition-colors hover:bg-[#FAF6F0] active:scale-[0.99] ${
            hideDesktopBrand ? "lg:hidden" : ""
          }`}
          aria-label="Open group profiles"
        >
          <div className="flex shrink-0 items-center justify-center rounded-xl bg-[#FFF2EC] p-0.5 border border-[#FAD7C8]">
            <KopiMascot mood={kopiMood} size={36} />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-extrabold tracking-tight text-[#1F1A17] leading-tight">
              {displayTitle}
            </h1>
            <div className="mt-0.5 inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-[#6E6259] group-hover:text-[#E04F26] transition-colors">
              <span>{memberCount} members</span>
              <span aria-hidden="true">·</span>
              <span>Profiles</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </div>
          </div>
        </button>

        {hideDesktopBrand && (
          <div className="hidden lg:flex min-w-0 flex-1 items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-bold tracking-tight text-[#1F1A17]">
                Group Chat &amp; Polls
              </p>
              <button
                type="button"
                onClick={handleRoomIdentityTap}
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#6E6259] hover:text-[#E04F26] transition-colors"
              >
                <span>{memberCount} members</span>
                <span aria-hidden="true">·</span>
                <span>Manage profiles</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenQr}
            title="Scan QR to join & vote"
            aria-label="Open QR Join modal"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E8DFD1] bg-[#FAF6F0] px-3 text-[12px] font-semibold text-[#1F1A17] transition-all hover:border-[#FAD7C8] hover:bg-[#FFF2EC] hover:text-[#E04F26] active:scale-95"
          >
            <QrCode className="h-3.5 w-3.5 text-[#E04F26]" />
            <span>QR</span>
          </button>

          {!isJudgeView && (
            <button
              type="button"
              onClick={onOpenDemoControls}
              title="Demo Controls"
              aria-label="Open Demo Controls"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DFD1] bg-white text-[#6E6259] transition-all hover:border-[#D8CBB8] hover:bg-[#FAF6F0] hover:text-[#1F1A17] active:scale-95"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Clean Scannable Active Meal Filter Strip */}
      {hasAnyPills && (
        <div
          className={`border-t border-[#F2EAE0] bg-[#FAF6F0]/85 px-3.5 py-2 lg:px-6 ${
            hideDesktopBrand ? "lg:hidden" : ""
          }`}
        >
          <div
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
            aria-label="Active meal filters"
          >
            <AnimatePresence mode="popLayout">
              {hasMuisLock && (
                <motion.span
                  key="lock-muis"
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]"
                >
                  <span aria-hidden="true">🔒</span>
                  <span>Halal (MUIS)</span>
                </motion.span>
              )}

              {hasVegetarian && (
                <motion.span
                  key={`veg-${isFullyVegetarian ? "full" : "opts"}`}
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]"
                >
                  <span aria-hidden="true">{isFullyVegetarian ? "🌱" : "🥗"}</span>
                  <span>{isFullyVegetarian ? "100% Veg" : "Veg Options"}</span>
                </motion.span>
              )}

              {hasNoPork && (
                <motion.span
                  key="lock-no-pork"
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]"
                >
                  <span aria-hidden="true">🚫</span>
                  <span>No Pork</span>
                </motion.span>
              )}

              {hasNoBeef && (
                <motion.span
                  key="lock-no-beef"
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]"
                >
                  <span aria-hidden="true">🚫</span>
                  <span>No Beef</span>
                </motion.span>
              )}

              {hasNoSeafood && (
                <motion.span
                  key="lock-no-seafood"
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]"
                >
                  <span aria-hidden="true">🚫</span>
                  <span>No Seafood</span>
                </motion.span>
              )}

              {constraints.location_anchor && (
                <motion.span
                  key={`loc-${constraints.location_anchor}`}
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]"
                >
                  <span aria-hidden="true">📍</span>
                  <span>{constraints.location_anchor}</span>
                </motion.span>
              )}

              {typeof constraints.budget_max_sgd === "number" &&
                constraints.budget_max_sgd > 0 && (
                  <motion.span
                    key={`budget-${constraints.budget_max_sgd}`}
                    layout
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.88 }}
                    transition={{ type: "spring", stiffness: 460, damping: 30 }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#7C2D12]"
                  >
                    <span aria-hidden="true">💰</span>
                    <span>&lt; ${constraints.budget_max_sgd}</span>
                  </motion.span>
                )}

              {vetoedCuisines.map((cuisine) => (
                <motion.span
                  key={`veto-${cuisine.toLowerCase()}`}
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FAD7C8] bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#B33714]"
                >
                  <span aria-hidden="true">🚫</span>
                  <span>No {cuisine}</span>
                </motion.span>
              ))}

              {constraints.wants_hawker && (
                <motion.span
                  key="wants-hawker"
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#7C2D12]"
                >
                  <span aria-hidden="true">🍽️</span>
                  <span>Hawker</span>
                </motion.span>
              )}

              {desiredVibes.map((vibe) => (
                <motion.span
                  key={`vibe-${vibe.toLowerCase()}`}
                  layout
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 460, damping: 30 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#E8DFD1] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#6E6259]"
                >
                  <span aria-hidden="true">✨</span>
                  <span>{vibe}</span>
                </motion.span>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}
    </header>
  );
}

export default ConstraintHeader;
