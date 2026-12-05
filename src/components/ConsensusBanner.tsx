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
  Sparkles,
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

        const colors = ["#10b981", "#f59e0b", "#06b6d4", "#ec4899", "#a7f3d0"];

        confetti({
          particleCount: 70,
          spread: 72,
          origin: { y: 0.62 },
          colors,
          disableForReducedMotion: true,
        });

        window.setTimeout(() => {
          if (cancelled) return;
          confetti({
            particleCount: 35,
            angle: 60,
            spread: 55,
            origin: { x: 0.15, y: 0.68 },
            colors,
            disableForReducedMotion: true,
          });
          confetti({
            particleCount: 35,
            angle: 120,
            spread: 55,
            origin: { x: 0.85, y: 0.68 },
            colors,
            disableForReducedMotion: true,
          });
        }, 220);
      } catch {
        // Ignore confetti load errors gracefully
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
        ? "✅ MUIS-Verified Halal"
        : winner.badge_type === "mixed_hawker"
          ? "🍽️ Mixed-Group Hawker (MUIS Halal stalls verified)"
          : "📍 Google Maps Verified";

    const vegNote = isFullyVeg
      ? " · 🌱 100% Vegetarian"
      : hasVegOptions
        ? " · 🥗 Vegetarian-Friendly Options"
        : "";

    const mrtLine = winner.nearest_mrt
      ? ` (${winner.walking_mins ?? 5} min walk from ${winner.nearest_mrt})`
      : "";

    const inviteText = [
      `🎉 MakanLah Consensus Locked!`,
      `🍽️ ${winner.name}`,
      `${badgeNote}${vegNote} · ${winner.price_signal}`,
      `📍 ${winner.address}${mrtLine}`,
      `🗺️ Google Maps: ${mapsUrl}`,
      ``,
      `See you kakis there! 🇸🇬`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(inviteText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback copy via textarea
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
      initial={{ opacity: 0, y: 20, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="relative overflow-hidden rounded-2xl border border-emerald-400/50 bg-gradient-to-br from-emerald-950/90 via-slate-900/95 to-cyan-950/80 p-4 shadow-[0_0_40px_rgba(16,185,129,0.28)]"
    >
      {/* Ambient top shimmer */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/80 to-transparent" />

      {/* Header row with Kopi celebrating */}
      <div className="flex items-center gap-3">
        <div className="shrink-0">
          <KopiMascot mood="celebrating" size={52} />
        </div>
        <div className="min-w-0">
          <h3 className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
            Consensus Reached! 🎉
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Everyone&apos;s locked in — zero &ldquo;anything lah&rdquo; drama.
          </p>
        </div>
      </div>

      {/* Winner Summary Box */}
      <div className="mt-3 rounded-xl border border-white/10 bg-black/35 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[15px] text-white leading-tight">
            {winner.name}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {winner.badge_type === "muis_verified" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                <ShieldCheck className="h-3 w-3 text-emerald-300" />
                MUIS Verified
              </span>
            ) : winner.badge_type === "mixed_hawker" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                <Utensils className="h-3 w-3 text-amber-300" />
                Mixed-Group Hawker
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                <MapPin className="h-3 w-3" />
                Maps Grounded
              </span>
            )}

            {isFullyVeg ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-lime-400/50 bg-lime-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-lime-200">
                🌱 100% Vegetarian
              </span>
            ) : hasVegOptions ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/45 bg-teal-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-lime-200">
                🥗 Veg Options
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-300">
          <span className="font-semibold text-emerald-300">{winner.price_signal}</span>
          <span>·</span>
          <span className="text-slate-300">{winner.address}</span>
        </div>

        <p className="text-xs leading-relaxed text-emerald-100/90 flex items-start gap-1.5 pt-0.5">
          <Sparkles className="h-3.5 w-3.5 text-emerald-300 shrink-0 mt-0.5" />
          <span>{winner.why_it_works}</span>
        </p>
      </div>

      {/* Primary Action: Fly-To 3D Map */}
      <div className="mt-3 space-y-2">
        <button
          type="button"
          onClick={() => onOpen3DMap(winner, allOptions)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.45)] transition hover:brightness-110 active:scale-[0.98] cursor-pointer"
        >
          <Box className="h-4 w-4" />
          Fly-To 3D Map
        </button>

        {/* Secondary Maps & Invite Actions */}
        <div className="grid grid-cols-3 gap-2">
          <a
            href={walkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.05] px-2 py-2 text-center text-[11px] font-semibold text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white"
          >
            <Footprints className="h-3.5 w-3.5 text-emerald-300" />
            <span className="leading-tight">Walk Dir</span>
          </a>

          <a
            href={streetViewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.05] px-2 py-2 text-center text-[11px] font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-white"
          >
            <Eye className="h-3.5 w-3.5 text-cyan-300" />
            <span className="leading-tight">Street View</span>
          </a>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center text-[11px] font-semibold transition active:scale-95 cursor-pointer ${
              copied
                ? "border-emerald-400/60 bg-emerald-500/25 text-emerald-100"
                : "border-white/10 bg-white/[0.05] text-slate-200 hover:border-amber-400/40 hover:bg-amber-500/15 hover:text-white"
            }`}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-amber-300" />
            )}
            <span className="leading-tight">
              {copied ? "Copied! ✓" : "WhatsApp"}
            </span>
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default ConsensusBanner;
