"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Box,
  Check,
  Copy,
  Eye,
  Footprints,
  MapPin,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import type { PollOption } from "@/types/makanlah";
import {
  buildGoogleMapsPlaceUrl,
  buildStreetViewUrl,
  buildWalkingDirectionsUrl,
} from "@/lib/sg-zones";
import { KopiMascot } from "./KopiMascot";

export interface ConsensusBannerProps {
  winner: PollOption;
  allOptions: PollOption[];
  onOpen3DMap: (option: PollOption, allOptions: PollOption[]) => void;
}

export function ConsensusBanner({
  winner,
  allOptions,
  onOpen3DMap,
}: ConsensusBannerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fireConfetti = async () => {
      try {
        const confettiModule = await import("canvas-confetti");
        const confetti = confettiModule.default;
        if (cancelled || !confetti) return;

        const colors = ["#E04F26", "#15803D", "#F59E0B", "#FB923C", "#FDE68A"];

        confetti({
          particleCount: 65,
          spread: 70,
          origin: { y: 0.62 },
          colors,
          disableForReducedMotion: true,
        });

        window.setTimeout(() => {
          if (cancelled) return;
          confetti({
            particleCount: 30,
            angle: 60,
            spread: 52,
            origin: { x: 0.15, y: 0.68 },
            colors,
            disableForReducedMotion: true,
          });
          confetti({
            particleCount: 30,
            angle: 120,
            spread: 52,
            origin: { x: 0.85, y: 0.68 },
            colors,
            disableForReducedMotion: true,
          });
        }, 220);
      } catch {
        // Ignore confetti errors gracefully
      }
    };

    fireConfetti();
    return () => {
      cancelled = true;
    };
  }, [winner.id]);

  const mapsUrl =
    winner.maps_url ||
    buildGoogleMapsPlaceUrl(winner.name, winner.address, winner.lat, winner.lng);
  const walkUrl = buildWalkingDirectionsUrl(
    winner.name,
    winner.lat,
    winner.lng,
    winner.nearest_mrt
  );
  const streetViewUrl = buildStreetViewUrl(winner.lat, winner.lng);

  const winnerExt = winner as PollOption & {
    is_fully_vegetarian?: boolean;
    has_vegetarian_options?: boolean;
  };
  const isFullyVeg = Boolean(winnerExt.is_fully_vegetarian);
  const hasVegOptions = Boolean(winnerExt.has_vegetarian_options);

  const handleCopyWhatsApp = async () => {
    const badgeNote =
      winner.badge_type === "muis_verified"
        ? "✅ Halal (MUIS Certified)"
        : winner.badge_type === "mixed_hawker"
          ? "🍽️ Mixed Hawker (Halal MUIS stalls available)"
          : "📍 Verified";

    const vegNote = isFullyVeg
      ? " · 🌱 100% Vegetarian"
      : hasVegOptions
        ? " · 🥗 Vegetarian-Friendly"
        : "";

    const mrtLine = winner.nearest_mrt
      ? ` (${winner.walking_mins ?? 5} min walk from ${winner.nearest_mrt})`
      : "";

    const inviteText = [
      `🎉 MakanLah! Spot Locked`,
      `🍽️ ${winner.name}`,
      `${badgeNote}${vegNote} · ${winner.price_signal}`,
      `📍 ${winner.address}${mrtLine}`,
      `🗺️ ${mapsUrl}`,
      ``,
      `See you there! 🇸🇬`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(inviteText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      const el = document.createElement("textarea");
      el.value = inviteText;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 340, damping: 26 }}
      className="overflow-hidden rounded-[20px] border border-[#FAD7C8] bg-white shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
    >
      {/* Top Celebration Header */}
      <div className="flex items-center gap-3 bg-gradient-to-r from-[#FFF2EC] via-[#FAF6F0] to-emerald-50/70 px-4 py-3 border-b border-[#F3E6D8]">
        <div className="shrink-0">
          <KopiMascot mood="celebrating" size={44} />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-extrabold tracking-tight text-[#1F1A17]">
            Spot Locked! 🎉
          </h3>
          <p className="text-xs text-[#6E6259]">
            Everyone&apos;s in — time to makan.
          </p>
        </div>
      </div>

      {/* Winner Details */}
      <div className="p-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {winner.badge_type === "muis_verified" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3 w-3 text-emerald-600" />
                Halal · MUIS Certified
              </span>
            ) : winner.badge_type === "mixed_hawker" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                <Utensils className="h-3 w-3 text-amber-700" />
                Mixed Hawker
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E6259]">
                <MapPin className="h-3 w-3" />
                Verified
              </span>
            )}

            {isFullyVeg ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                🌱 100% Veg
              </span>
            ) : hasVegOptions ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                🥗 Veg Options
              </span>
            ) : null}
          </div>

          <h4 className="text-base font-bold text-[#1F1A17] leading-snug">
            {winner.name}
          </h4>

          <p className="text-xs text-[#6E6259]">
            <span className="font-semibold text-[#1F1A17]">
              {winner.price_signal}
            </span>{" "}
            · {winner.address}
          </p>

          {winner.why_it_works && (
            <p className="rounded-xl bg-[#FAF6F0] border border-[#EFE7DA] px-3 py-2 text-xs text-[#463D36]">
              {winner.why_it_works}
            </p>
          )}
        </div>

        {/* Primary Action Row: Open 3D Map + Directions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpen3DMap(winner, allOptions)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#E04F26] px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C63D19] active:scale-[0.98] cursor-pointer"
          >
            <Box className="h-3.5 w-3.5" />
            Open 3D Map
          </button>

          <a
            href={walkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
          >
            <Footprints className="h-3.5 w-3.5" />
            Directions
          </a>
        </div>

        {/* Secondary Action Row: Street View + Share WhatsApp */}
        <div className="grid grid-cols-2 gap-2">
          <a
            href={streetViewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] px-3 py-2 text-xs font-semibold text-[#1F1A17] transition hover:bg-[#F2EAE0]"
          >
            <Eye className="h-3.5 w-3.5 text-[#6E6259]" />
            Street View
          </a>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] cursor-pointer ${
              copied
                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                : "border-[#EDE4D8] bg-[#FAF6F0] text-[#1F1A17] hover:bg-[#F2EAE0]"
            }`}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#6E6259]" />
            )}
            {copied ? "Copied! ✓" : "Share WhatsApp"}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default ConsensusBanner;
