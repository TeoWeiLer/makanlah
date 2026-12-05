"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Box,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { PollOption } from "@/types/makanlah";
import { buildGoogleMapsPlaceUrl } from "@/lib/sg-zones";

export interface VenueShieldData {
  venue_name: string;
  status: "verified_ok" | "needs_swap";
  reason: string;
  cert_number?: string | null;
  swap_options?: PollOption[];
  triggered_by_message_id?: string;
}

export interface VenueShieldCardProps {
  shield: VenueShieldData;
  onOpen3DMap: (option: PollOption, allOptions: PollOption[]) => void;
  onStartSwapPoll: (options: PollOption[]) => Promise<void>;
  isStartingPoll?: boolean;
}

export function VenueShieldCard({
  shield,
  onOpen3DMap,
  onStartSwapPoll,
  isStartingPoll = false,
}: VenueShieldCardProps) {
  if (shield.status === "verified_ok") {
    const cert = shield.cert_number?.trim();
    return (
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        className="rounded-[20px] border border-emerald-200 bg-white px-4 py-3 shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
      >
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-emerald-800">
                ✅ Verified Halal (MUIS)
              </span>
              {cert && (
                <span className="inline-flex items-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2 py-0.5 font-mono text-[10px] font-medium text-[#6E6259]">
                  Cert #{cert.replace(/^#/, "")}
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[#463D36]">
              {shield.reason}
            </p>
          </div>
        </div>
      </motion.div>
    );
  }

  const swapOptions = Array.isArray(shield.swap_options)
    ? shield.swap_options
    : [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      className="overflow-hidden rounded-[20px] border border-amber-200/90 bg-white shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
    >
      {/* Diplomatic Amber/Cream Header */}
      <div className="border-b border-amber-200/70 bg-[#FFF9EE] px-4 py-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-100/80 text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-extrabold tracking-tight text-amber-950">
              Smart Halal Swap
            </span>
          </div>
          <span className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-amber-900 truncate max-w-[160px]">
            {shield.venue_name}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-[#463D36]">{shield.reason}</p>
      </div>

      {/* Verified Same-Vibe Swap Mini-Cards */}
      {swapOptions.length > 0 && (
        <div className="bg-[#FAF6F0]/65 p-3.5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {swapOptions.map((opt) => {
              const cert = opt.muis_cert_number?.trim();
              const mapsHref =
                opt.maps_url ||
                buildGoogleMapsPlaceUrl(opt.name, opt.address, opt.lat, opt.lng);

              return (
                <div
                  key={opt.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#EDE4D8] bg-white p-3 space-y-2 shadow-[0_1px_6px_rgba(31,26,23,0.04)]"
                >
                  <div className="space-y-1.5">
                    {/* Badges */}
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <ShieldCheck className="h-3 w-3 text-emerald-600" />
                        Halal · MUIS Certified
                      </span>
                      {cert && (
                        <span className="inline-flex items-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#6E6259]">
                          Cert #{cert.replace(/^#/, "")}
                        </span>
                      )}
                      {opt.is_fully_vegetarian ? (
                        <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                          🌱 100% Veg
                        </span>
                      ) : opt.has_vegetarian_options ? (
                        <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                          🥗 Veg Options
                        </span>
                      ) : null}
                    </div>

                    {/* Venue Name + Price & Walk */}
                    <div>
                      <h4 className="text-sm font-bold text-[#1F1A17] leading-snug">
                        {opt.name}
                      </h4>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#6E6259]">
                        <span className="font-semibold text-[#1F1A17]">
                          {opt.price_signal}
                        </span>
                        {opt.nearest_mrt && (
                          <>
                            <span className="text-[#C8BCB0]">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Footprints className="h-3 w-3 text-[#9A8E83]" />
                              {opt.walking_mins ?? 5} min · {opt.nearest_mrt}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Concise 1-line Vibe Match Reason */}
                    {opt.why_it_works && (
                      <p className="text-xs leading-relaxed text-[#463D36]">
                        {opt.why_it_works}
                      </p>
                    )}
                  </div>

                  {/* Quick 3D Map & Maps Actions */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpen3DMap(opt, swapOptions)}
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
                  </div>
                </div>
              );
            })}
          </div>

          {/* 1-Tap Launch Poll CTA */}
          <button
            type="button"
            disabled={isStartingPoll}
            onClick={() => onStartSwapPoll(swapOptions)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E04F26] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C63D19] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isStartingPoll ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Starting Vote...
              </>
            ) : (
              <>
                <span>Vote on These Swaps</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </motion.div>
  );
}

export default VenueShieldCard;
