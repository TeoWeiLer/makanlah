"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Lock, ShieldCheck, Sparkles, Users, Utensils, Wallet, X } from "lucide-react";
import type { Profile } from "@/types/makanlah";

export interface GroupProfilesModalProps {
  open: boolean;
  onClose: () => void;
  profiles: Profile[];
}

interface ParsedSoftPrefs {
  bio: string | null;
  typicalBudgetSgd: number | null;
  favoriteCuisines: string[];
  vibePrefs: string[];
  fallbackTags: string[];
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((item) => String(item).trim()).filter(Boolean);
}

function normalizeTagList(
  value: string[] | Record<string, unknown> | string | null | undefined
): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
      }
      if (parsed && typeof parsed === "object") {
        return Object.entries(parsed as Record<string, unknown>)
          .filter(([, v]) => Boolean(v))
          .map(([k, v]) => (typeof v === "string" ? v : k));
      }
    } catch {
      // plain comma-separated or single string
    }
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => (typeof v === "string" ? v : k));
  }
  return [];
}

function parseSoftPrefs(
  value: string[] | Record<string, unknown> | string | null | undefined
): ParsedSoftPrefs {
  const empty: ParsedSoftPrefs = {
    bio: null,
    typicalBudgetSgd: null,
    favoriteCuisines: [],
    vibePrefs: [],
    fallbackTags: [],
  };

  if (!value) return empty;

  let resolved: unknown = value;
  if (typeof resolved === "string") {
    const trimmed = resolved.trim();
    if (!trimmed) return empty;
    try {
      resolved = JSON.parse(trimmed);
    } catch {
      return {
        ...empty,
        fallbackTags: trimmed
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
    }
  }

  if (Array.isArray(resolved)) {
    return {
      ...empty,
      fallbackTags: toStringArray(resolved),
    };
  }

  if (resolved && typeof resolved === "object") {
    const obj = resolved as Record<string, unknown>;
    const bio =
      typeof obj.bio === "string" && obj.bio.trim().length > 0 ? obj.bio.trim() : null;
    const rawBudget = obj.typical_budget_sgd;
    const typicalBudgetSgd =
      typeof rawBudget === "number" && Number.isFinite(rawBudget) && rawBudget > 0
        ? rawBudget
        : typeof rawBudget === "string" && !Number.isNaN(Number(rawBudget)) && Number(rawBudget) > 0
          ? Number(rawBudget)
          : null;
    const favoriteCuisines = toStringArray(obj.favorite_cuisines);
    const vibePrefs = toStringArray(obj.vibe_prefs);

    const knownKeys = new Set([
      "bio",
      "typical_budget_sgd",
      "favorite_cuisines",
      "vibe_prefs",
    ]);
    const fallbackTags: string[] = [];
    for (const [key, val] of Object.entries(obj)) {
      if (knownKeys.has(key) || !val) continue;
      if (Array.isArray(val)) {
        fallbackTags.push(...toStringArray(val));
      } else if (typeof val === "string" && val.trim()) {
        fallbackTags.push(val.trim());
      }
    }

    return {
      bio,
      typicalBudgetSgd,
      favoriteCuisines,
      vibePrefs,
      fallbackTags,
    };
  }

  return empty;
}

function hasMuisLock(profile: Profile): boolean {
  const hardList = normalizeTagList(profile.hard_constraints);
  const halalTier = (profile.halal_tier || "").trim().toLowerCase();
  if (halalTier && halalTier !== "none") {
    if (halalTier.includes("muis") || halalTier.includes("halal")) {
      return true;
    }
  }
  return hardList.some(
    (item) => item.toLowerCase().includes("muis") || item.toLowerCase().includes("halal")
  );
}

function formatHalalTierLabel(halalTier: string | null | undefined): string {
  const normalized = (halalTier || "").trim();
  if (!normalized || normalized.toUpperCase() === "NONE") {
    return "MUIS-Certified Halal";
  }
  if (normalized.toUpperCase() === "MUIS_CERTIFIED_ONLY") {
    return "MUIS-Certified Halal";
  }
  return normalized;
}

export function GroupProfilesModal({
  open,
  onClose,
  profiles,
}: GroupProfilesModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Makan Group Profiles"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Glassmorphic Bottom Sheet / Modal */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="glass-card relative z-10 w-full max-w-[420px] overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            {/* Mobile grabber bar */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-slate-50">
                    Makan Kakis &amp; Silent Locks
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Saved group dietary profiles synced across every search
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close group profiles"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Silent MUIS Lock Explanation Banner */}
            <div className="px-5 pt-3.5">
              <div className="rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-teal-500/10 p-3 shadow-[0_0_24px_rgba(16,185,129,0.12)]">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-emerald-200">
                      🔒 MUIS-Certified Halal (Silent Hard Lock)
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-100/75">
                      Auto-enforced on every search so Marcus never has to speak up. Every
                      shortlisted venue is MUIS-verified or a mixed-group hawker with verified MUIS
                      stalls.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Member Profile Cards */}
            <div className="max-h-[58dvh] space-y-2.5 overflow-y-auto px-5 py-4">
              {profiles.map((profile) => {
                const isMuisAnchor = hasMuisLock(profile);
                const prefs = parseSoftPrefs(profile.soft_prefs);
                const hasStructuredPrefs =
                  prefs.typicalBudgetSgd !== null ||
                  prefs.favoriteCuisines.length > 0 ||
                  prefs.vibePrefs.length > 0 ||
                  prefs.fallbackTags.length > 0;

                return (
                  <div
                    key={profile.id}
                    className={`rounded-2xl border p-3.5 transition-all ${
                      isMuisAnchor
                        ? "border-emerald-400/45 bg-gradient-to-br from-emerald-500/[0.12] via-slate-900/80 to-slate-950/90 shadow-[0_0_24px_rgba(16,185,129,0.14)]"
                        : "border-white/[0.08] bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-lg ${
                            isMuisAnchor
                              ? "bg-emerald-500/20 ring-1 ring-emerald-400/40"
                              : "bg-white/[0.06] ring-1 ring-white/10"
                          }`}
                        >
                          {profile.avatar_emoji}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[14px] font-bold text-slate-50">
                              {profile.name}
                            </span>
                            {profile.role_label && (
                              <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                {profile.role_label}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {isMuisAnchor
                              ? "Dietary hard-lock active"
                              : "Flexible dietary preferences"}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {prefs.typicalBudgetSgd !== null && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                            <Wallet className="h-2.5 w-2.5 text-amber-300" />
                            <span>~${prefs.typicalBudgetSgd}</span>
                          </span>
                        )}
                        {isMuisAnchor && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                            <Lock className="h-2.5 w-2.5" />
                            Hard Lock
                          </span>
                        )}
                      </div>
                    </div>

                    {prefs.bio && (
                      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-300/90">
                        {prefs.bio}
                      </p>
                    )}

                    {isMuisAnchor && (
                      <div className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
                        <span aria-hidden="true">🔒</span>
                        <span>
                          {formatHalalTierLabel(profile.halal_tier)} (Silent Hard Lock)
                        </span>
                      </div>
                    )}

                    {/* Structured Soft Preferences */}
                    {hasStructuredPrefs && (
                      <div className="mt-2.5 space-y-2">
                        {prefs.favoriteCuisines.length > 0 && (
                          <div>
                            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              <Utensils className="h-2.5 w-2.5 text-emerald-400" />
                              <span>Favorite Cuisines</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {prefs.favoriteCuisines.map((cuisine) => (
                                <span
                                  key={cuisine}
                                  className="rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-100"
                                >
                                  {cuisine}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {prefs.vibePrefs.length > 0 && (
                          <div>
                            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              <Sparkles className="h-2.5 w-2.5 text-violet-400" />
                              <span>Vibes</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {prefs.vibePrefs.map((vibe) => (
                                <span
                                  key={vibe}
                                  className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-100"
                                >
                                  {vibe}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {prefs.fallbackTags.length > 0 && (
                          <div>
                            {prefs.favoriteCuisines.length === 0 && prefs.vibePrefs.length === 0 && (
                              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <Sparkles className="h-2.5 w-2.5 text-cyan-400" />
                                <span>Soft Preferences</span>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              {prefs.fallbackTags.map((pref) => (
                                <span
                                  key={pref}
                                  className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-slate-200"
                                >
                                  {pref}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="border-t border-white/[0.08] bg-slate-950/60 px-5 py-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-white/10 py-2.5 text-[13px] font-semibold text-slate-100 transition-colors hover:bg-white/15 active:scale-[0.99]"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export default GroupProfilesModal;
