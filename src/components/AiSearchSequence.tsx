"use client";

import React from "react";
import { motion } from "framer-motion";
import { KopiMascot } from "./KopiMascot";

export interface AiSearchSequenceProps {
  locationLabel: string;
  muisCount?: number;
  isReroll?: boolean;
  needsVegetarian?: boolean;
}

export function AiSearchSequence({
  locationLabel,
  isReroll = false,
  needsVegetarian = false,
}: AiSearchSequenceProps) {
  const zoneLabel = locationLabel?.trim() || "Singapore";

  const label = isReroll
    ? needsVegetarian
      ? `Finding fresh Halal + vegetarian spots near ${zoneLabel}...`
      : `Finding fresh Halal spots near ${zoneLabel}...`
    : needsVegetarian
      ? `Finding verified Halal + vegetarian spots near ${zoneLabel}...`
      : `Finding verified Halal spots near ${zoneLabel}...`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.22 }}
      className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
    >
      {/* Compact Header Row */}
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 items-center justify-center rounded-xl bg-[#FFF2EC] p-0.5 border border-[#FAD7C8]">
          <KopiMascot mood="searching" size={40} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-[#1F1A17] leading-snug">
            {label}
          </p>
          {/* Clean Terracotta Progress Indicator */}
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#F2EAE0]">
            <motion.div
              className="h-full w-2/5 rounded-full bg-[#E04F26]"
              animate={{ x: ["-100%", "260%"] }}
              transition={{ duration: 1.35, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
        </div>
      </div>

      {/* 2 Clean Light Skeleton Cards */}
      <div className="mt-3 space-y-2">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="animate-shimmer rounded-2xl border border-[#E8DFD1] bg-[#FAF6F0] p-3"
          >
            <div className="flex items-center gap-2">
              <div className="h-4 w-20 rounded-full bg-[#E8DFD1]" />
              <div className="h-4 w-14 rounded-full bg-[#EFE7DA]" />
            </div>
            <div className="mt-2.5 h-3.5 w-3/5 rounded-md bg-[#E4D9C8]" />
            <div className="mt-1.5 h-2.5 w-4/5 rounded-md bg-[#EFE7DA]" />
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export default AiSearchSequence;
