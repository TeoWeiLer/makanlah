"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Loader2,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Utensils,
  X,
} from "lucide-react";
import type { Profile } from "@/types/makanlah";

export interface NewProfileInput {
  name: string;
  avatar_emoji: string;
  favorite_cuisines: string[];
  vibe_prefs: string[];
  silent_requirements: string[];
}

export interface GroupProfilesModalProps {
  open: boolean;
  onClose: () => void;
  profiles: Profile[];
  onAddProfile: (input: NewProfileInput) => Promise<void>;
  onUpdateProfile?: (profileId: string, input: NewProfileInput) => Promise<void>;
  onRemoveProfile?: (profileId: string) => Promise<void>;
  isAddingProfile?: boolean;
}

const EMOJI_OPTIONS = ["🍜", "🌶️", "✨", "🥗", "🍛", "🧋", "🍱", "🥟"] as const;

const CUISINE_OPTIONS = [
  "Malay",
  "Thai",
  "Indian",
  "Chinese",
  "Western",
  "Korean",
  "Japanese",
  "Mediterranean",
  "Indonesian",
] as const;

const VIBE_OPTIONS = [
  "Casual",
  "Cozy",
  "Trendy",
  "Lively",
  "Spicy",
  "Quiet",
  "Air-Con",
  "Good for sharing",
] as const;

const SILENT_REQUIREMENT_OPTIONS = [
  { key: "MUIS_HALAL", label: "Halal (MUIS Certified)", emoji: "🔒", tone: "emerald" as const },
  { key: "VEGETARIAN", label: "Vegetarian", emoji: "🌱", tone: "green" as const },
  { key: "NO_PORK", label: "No Pork", emoji: "🚫", tone: "red" as const },
  { key: "NO_BEEF", label: "No Beef", emoji: "🚫", tone: "red" as const },
  { key: "NO_SEAFOOD", label: "No Seafood", emoji: "🚫", tone: "red" as const },
] as const;

interface ParsedProfilePrefs {
  favoriteCuisines: string[];
  vibePrefs: string[];
  otherTags: string[];
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((item) => String(item).trim()).filter(Boolean);
}

function isBudgetTag(tag: string): boolean {
  const lower = tag.toLowerCase();
  return lower.includes("budget") || /\$ ?\d+/.test(lower);
}

function parseSoftPrefs(
  value: string[] | Record<string, unknown> | string | null | undefined
): ParsedProfilePrefs {
  const empty: ParsedProfilePrefs = {
    favoriteCuisines: [],
    vibePrefs: [],
    otherTags: [],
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
        otherTags: trimmed
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s && !isBudgetTag(s)),
      };
    }
  }

  if (Array.isArray(resolved)) {
    return {
      ...empty,
      otherTags: toStringArray(resolved).filter((s) => !isBudgetTag(s)),
    };
  }

  if (resolved && typeof resolved === "object") {
    const obj = resolved as Record<string, unknown>;
    return {
      favoriteCuisines: toStringArray(obj.favorite_cuisines).filter((s) => !isBudgetTag(s)),
      vibePrefs: toStringArray(obj.vibe_prefs).filter((s) => !isBudgetTag(s)),
      otherTags: [],
    };
  }

  return empty;
}

function getProfileSilentRequirements(profile: Profile): Array<{
  key: string;
  label: string;
  emoji: string;
  tone: "emerald" | "green" | "red";
}> {
  const found = new Set<string>();

  const register = (raw: string) => {
    const up = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!up || up === "NONE") return;
    if (up.includes("MUIS") || up.includes("HALAL")) found.add("MUIS_HALAL");
    else if (up.includes("VEG")) found.add("VEGETARIAN");
    else if (up.includes("NO_PORK") || up === "PORK_FREE") found.add("NO_PORK");
    else if (up.includes("NO_BEEF") || up === "BEEF_FREE") found.add("NO_BEEF");
    else if (up.includes("NO_SEAFOOD") || up === "SEAFOOD_FREE") found.add("NO_SEAFOOD");
  };

  if (profile.halal_tier && profile.halal_tier.toUpperCase() !== "NONE") {
    register(profile.halal_tier);
  }

  const hc = profile.hard_constraints;
  if (Array.isArray(hc)) {
    hc.forEach((item) => register(String(item)));
  } else if (typeof hc === "string" && hc.trim()) {
    hc.split(",").forEach((item) => register(item));
  } else if (hc && typeof hc === "object") {
    Object.entries(hc).forEach(([k, v]) => {
      if (v) register(typeof v === "string" ? v : k);
    });
  }

  return SILENT_REQUIREMENT_OPTIONS.filter((opt) => found.has(opt.key));
}

export function GroupProfilesModal({
  open,
  onClose,
  profiles,
  onAddProfile,
  onUpdateProfile,
  onRemoveProfile,
  isAddingProfile = false,
}: GroupProfilesModalProps) {
  const [view, setView] = useState<"list" | "form">("list");
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [avatarEmoji, setAvatarEmoji] = useState<string>("🍜");
  const [favoriteCuisines, setFavoriteCuisines] = useState<string[]>([]);
  const [customCuisine, setCustomCuisine] = useState("");
  const [vibePrefs, setVibePrefs] = useState<string[]>([]);
  const [silentRequirements, setSilentRequirements] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetForm = () => {
    setEditingProfileId(null);
    setName("");
    setAvatarEmoji("🍜");
    setFavoriteCuisines([]);
    setCustomCuisine("");
    setVibePrefs([]);
    setSilentRequirements([]);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!open) {
      setView("list");
      setEditingProfileId(null);
      setRemovingId(null);
      setErrorMsg(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const openAddForm = () => {
    resetForm();
    setView("form");
  };

  const openEditForm = (profile: Profile) => {
    const prefs = parseSoftPrefs(profile.soft_prefs);
    const cuisines = [...prefs.favoriteCuisines];
    const vibes = [...prefs.vibePrefs];

    if (prefs.otherTags.length > 0) {
      for (const tag of prefs.otherTags) {
        const matchedVibe = VIBE_OPTIONS.find(
          (v) => v.toLowerCase() === tag.toLowerCase() || tag.toLowerCase().includes(v.toLowerCase())
        );
        if (matchedVibe) {
          if (!vibes.includes(matchedVibe)) vibes.push(matchedVibe);
        } else if (!cuisines.some((c) => c.toLowerCase() === tag.toLowerCase())) {
          cuisines.push(tag);
        }
      }
    }

    setEditingProfileId(profile.id);
    setName(profile.name);
    setAvatarEmoji(profile.avatar_emoji || "🍜");
    setFavoriteCuisines(cuisines);
    setCustomCuisine("");
    setVibePrefs(vibes);
    setSilentRequirements(getProfileSilentRequirements(profile).map((r) => r.key));
    setErrorMsg(null);
    setView("form");
  };

  const toggleItem = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    item: string
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleAddCustomCuisine = () => {
    const trimmed = customCuisine.trim();
    if (!trimmed) return;
    if (!favoriteCuisines.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setFavoriteCuisines((prev) => [...prev, trimmed]);
    }
    setCustomCuisine("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("Please enter a name.");
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload: NewProfileInput = {
        name: trimmedName,
        avatar_emoji: avatarEmoji,
        favorite_cuisines: favoriteCuisines,
        vibe_prefs: vibePrefs,
        silent_requirements: silentRequirements,
      };
      if (editingProfileId && onUpdateProfile) {
        await onUpdateProfile(editingProfileId, payload);
      } else {
        await onAddProfile(payload);
      }
      resetForm();
      setView("list");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save profile. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (profileId: string) => {
    if (!onRemoveProfile || profiles.length <= 1 || removingId) return;
    setErrorMsg(null);
    setRemovingId(profileId);
    try {
      await onRemoveProfile(profileId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not remove profile.");
    } finally {
      setRemovingId(null);
    }
  };

  const isBusy = submitting || isAddingProfile;
  const isEditing = Boolean(editingProfileId);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Group Profiles"
        >
          {/* Warm Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1F1A17]/45 backdrop-blur-[2px]"
          />

          {/* Foodie.Id Crisp White Bottom Sheet (Mobile) / Centered Dialog (Desktop) */}
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 400, damping: 34 }}
            className="relative z-10 flex max-h-[88dvh] w-full max-w-[440px] md:max-w-lg flex-col overflow-hidden rounded-t-3xl md:rounded-3xl border border-[#E8DFD1] bg-white shadow-[0_20px_60px_rgba(31,26,23,0.22)]"
          >
            {/* Mobile grabber bar */}
            <div className="flex justify-center pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-[#E8DFD1]" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#F2EAE0] px-5 pt-3.5 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {view === "form" ? (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setView("list");
                    }}
                    aria-label="Back to profiles"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E8DFD1] bg-[#FAF6F0] text-[#1F1A17] hover:bg-[#F2EAE0]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF2EC] text-[#E04F26] border border-[#FAD7C8]/70">
                    <Users className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="truncate text-[16px] font-extrabold tracking-tight text-[#1F1A17]">
                    {view === "form"
                      ? isEditing
                        ? "Edit Profile"
                        : "Add Profile"
                      : "Group Profiles"}
                  </h2>
                  <p className="truncate text-[11.5px] text-[#6E6259]">
                    {view === "form"
                      ? isEditing
                        ? "Update dietary locks & food preferences"
                        : "Save dietary locks & food preferences"
                      : `${profiles.length} ${profiles.length === 1 ? "member" : "members"} in this group`}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {view === "list" && (
                  <button
                    type="button"
                    onClick={openAddForm}
                    className="inline-flex items-center gap-1 rounded-full bg-[#E04F26] px-3 py-1.5 text-[12px] font-bold text-white shadow-xs transition-colors hover:bg-[#C63D19] active:scale-95"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>+ Add Profile</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close group profiles"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] transition-colors hover:bg-[#F2EAE0] hover:text-[#1F1A17]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            {view === "list" ? (
              <>
                <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAF6F0] px-4 py-4">
                  {/* Compact Silent Lock Explainer */}
                  <div className="flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-2 text-[11.5px] font-medium text-[#15803D]">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                      Silent requirements are enforced automatically on every search.
                    </span>
                  </div>

                  {errorMsg && (
                    <p className="rounded-xl border border-[#FAD7C8] bg-[#FFF2EC] px-3 py-2 text-[12px] font-semibold text-[#B33714]">
                      {errorMsg}
                    </p>
                  )}

                  {profiles.map((profile) => {
                    const silentLocks = getProfileSilentRequirements(profile);
                    const prefs = parseSoftPrefs(profile.soft_prefs);
                    const hasAnyPrefs =
                      prefs.favoriteCuisines.length > 0 ||
                      prefs.vibePrefs.length > 0 ||
                      prefs.otherTags.length > 0;
                    const isRemovingThis = removingId === profile.id;
                    const disableRemove = profiles.length <= 1 || Boolean(removingId);

                    return (
                      <div
                        key={profile.id}
                        className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E8DFD1] bg-[#FAF6F0] text-lg">
                              {profile.avatar_emoji}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[14.5px] font-bold text-[#1F1A17]">
                                  {profile.name}
                                </span>
                                {profile.role_label && (
                                  <span className="rounded-full bg-[#FAF6F0] border border-[#E8DFD1] px-2 py-0.5 text-[10px] font-semibold text-[#6E6259]">
                                    {profile.role_label}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Subtle Edit & Remove Actions */}
                          {(onUpdateProfile || onRemoveProfile) && (
                            <div className="flex shrink-0 items-center gap-1">
                              {onUpdateProfile && (
                                <button
                                  type="button"
                                  onClick={() => openEditForm(profile)}
                                  aria-label={`Edit ${profile.name}`}
                                  title={`Edit ${profile.name}`}
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E8DFD1] bg-[#FAF6F0] px-2.5 text-[11px] font-semibold text-[#6E6259] transition-colors hover:border-[#FAD7C8] hover:bg-[#FFF2EC] hover:text-[#E04F26] active:scale-95"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                              )}

                              {onRemoveProfile && (
                                <button
                                  type="button"
                                  onClick={() => handleRemove(profile.id)}
                                  disabled={disableRemove}
                                  aria-label={`Remove ${profile.name}`}
                                  title={
                                    profiles.length <= 1
                                      ? "At least 1 member required"
                                      : `Remove ${profile.name}`
                                  }
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DFD1] bg-white text-[#9A8E83] transition-colors hover:border-[#FAD7C8] hover:bg-[#FFF2EC] hover:text-[#E04F26] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  {isRemovingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E04F26]" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Silent Requirements */}
                        {silentLocks.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {silentLocks.map((lock) => (
                              <span
                                key={lock.key}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  lock.tone === "emerald"
                                    ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                                    : lock.tone === "green"
                                      ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                                      : "border-[#FAD7C8] bg-[#FFF2EC] text-[#B33714]"
                                }`}
                              >
                                <span aria-hidden="true">{lock.emoji}</span>
                                <span>{lock.label}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Favourite Cuisines & Vibes (NO budget shown!) */}
                        {hasAnyPrefs && (
                          <div className="mt-2.5 space-y-2 border-t border-[#F2EAE0] pt-2.5">
                            {prefs.favoriteCuisines.length > 0 && (
                              <div>
                                <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9A8E83]">
                                  <Utensils className="h-2.5 w-2.5 text-[#E04F26]" />
                                  <span>Favourite Cuisines</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {prefs.favoriteCuisines.map((c) => (
                                    <span
                                      key={c}
                                      className="rounded-full border border-[#FAD7C8]/80 bg-[#FFF2EC] px-2.5 py-0.5 text-[11px] font-medium text-[#B33714]"
                                    >
                                      {c}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {prefs.vibePrefs.length > 0 && (
                              <div>
                                <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#9A8E83]">
                                  <Sparkles className="h-2.5 w-2.5 text-[#7C2D12]" />
                                  <span>Vibes</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {prefs.vibePrefs.map((v) => (
                                    <span
                                      key={v}
                                      className="rounded-full border border-[#E8DFD1] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6259]"
                                    >
                                      {v}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {prefs.otherTags.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {prefs.otherTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded-full border border-[#E8DFD1] bg-[#FAF6F0] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6259]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="border-t border-[#E8DFD1] bg-white px-5 py-3">
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-xl border border-[#E8DFD1] bg-[#FAF6F0] py-2.5 text-[13px] font-bold text-[#1F1A17] transition-colors hover:bg-[#F2EAE0] active:scale-[0.99]"
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              /* Add / Edit Profile Form */
              <form
                onSubmit={handleSubmit}
                className="flex flex-1 flex-col overflow-hidden"
              >
                <div className="flex-1 space-y-4 overflow-y-auto bg-[#FAF6F0] px-5 py-4">
                  {/* Name + Emoji */}
                  <div className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)] space-y-3">
                    <div>
                      <label
                        htmlFor="new-profile-name"
                        className="block text-[11.5px] font-bold uppercase tracking-wider text-[#6E6259]"
                      >
                        Name
                      </label>
                      <input
                        id="new-profile-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Aisha or Daniel"
                        maxLength={32}
                        autoFocus
                        className="mt-1.5 w-full rounded-xl border border-[#E8DFD1] bg-[#FAF6F0] px-3.5 py-2.5 text-[14px] font-medium text-[#1F1A17] placeholder:text-[#9A8E83] focus:border-[#E04F26] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <span className="block text-[11.5px] font-bold uppercase tracking-wider text-[#6E6259]">
                        Avatar
                      </span>
                      <div className="mt-1.5 grid grid-cols-8 gap-1.5">
                        {EMOJI_OPTIONS.map((emoji) => {
                          const selected = avatarEmoji === emoji;
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => setAvatarEmoji(emoji)}
                              className={`flex h-9 items-center justify-center rounded-xl border text-lg transition-all active:scale-95 ${
                                selected
                                  ? "border-[#E04F26] bg-[#FFF2EC] ring-2 ring-[#E04F26]/20"
                                  : "border-[#E8DFD1] bg-[#FAF6F0] hover:bg-white"
                              }`}
                            >
                              {emoji}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Silent Requirements (NO budget option!) */}
                  <div className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)]">
                    <div className="flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-[#15803D]" />
                      <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#6E6259]">
                        Silent Requirements
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9A8E83]">
                      Always enforced automatically on every meal search.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {SILENT_REQUIREMENT_OPTIONS.map((req) => {
                        const active = silentRequirements.includes(req.key);
                        return (
                          <button
                            key={req.key}
                            type="button"
                            onClick={() =>
                              toggleItem(silentRequirements, setSilentRequirements, req.key)
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-all active:scale-95 ${
                              active
                                ? req.tone === "emerald" || req.tone === "green"
                                  ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                                  : "border-[#E04F26] bg-[#FFF2EC] text-[#E04F26]"
                                : "border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] hover:bg-white"
                            }`}
                          >
                            <span aria-hidden="true">{req.emoji}</span>
                            <span>{req.label}</span>
                            {active && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Favourite Cuisines */}
                  <div className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)]">
                    <div className="flex items-center gap-1.5">
                      <Utensils className="h-3.5 w-3.5 text-[#E04F26]" />
                      <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#6E6259]">
                        Favourite Cuisines
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {[
                        ...CUISINE_OPTIONS,
                        ...favoriteCuisines.filter(
                          (c) => !(CUISINE_OPTIONS as readonly string[]).includes(c)
                        ),
                      ].map((cuisine) => {
                        const active = favoriteCuisines.includes(cuisine);
                        return (
                          <button
                            key={cuisine}
                            type="button"
                            onClick={() =>
                              toggleItem(favoriteCuisines, setFavoriteCuisines, cuisine)
                            }
                            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-semibold transition-all active:scale-95 ${
                              active
                                ? "border-[#E04F26] bg-[#FFF2EC] text-[#E04F26]"
                                : "border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] hover:bg-white"
                            }`}
                          >
                            <span>{cuisine}</span>
                            {active && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom cuisine add */}
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={customCuisine}
                        onChange={(e) => setCustomCuisine(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddCustomCuisine();
                          }
                        }}
                        placeholder="Add another cuisine..."
                        className="min-w-0 flex-1 rounded-xl border border-[#E8DFD1] bg-[#FAF6F0] px-3 py-1.5 text-[12.5px] text-[#1F1A17] placeholder:text-[#9A8E83] focus:border-[#E04F26] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomCuisine}
                        disabled={!customCuisine.trim()}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[#E8DFD1] bg-white px-2.5 text-[12px] font-semibold text-[#1F1A17] hover:border-[#E04F26] hover:text-[#E04F26] disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>

                  {/* Vibes */}
                  <div className="rounded-[20px] border border-[#E8DFD1] bg-white p-3.5 shadow-[0_2px_12px_rgba(31,26,23,0.06)]">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#7C2D12]" />
                      <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#6E6259]">
                        Vibes
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {VIBE_OPTIONS.map((vibe) => {
                        const active = vibePrefs.includes(vibe);
                        return (
                          <button
                            key={vibe}
                            type="button"
                            onClick={() => toggleItem(vibePrefs, setVibePrefs, vibe)}
                            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-semibold transition-all active:scale-95 ${
                              active
                                ? "border-[#E04F26] bg-[#FFF2EC] text-[#E04F26]"
                                : "border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] hover:bg-white"
                            }`}
                          >
                            <span>{vibe}</span>
                            {active && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {errorMsg && (
                    <p className="rounded-xl border border-[#FAD7C8] bg-[#FFF2EC] px-3 py-2 text-[12px] font-semibold text-[#B33714]">
                      {errorMsg}
                    </p>
                  )}
                </div>

                {/* Sticky Save Footer */}
                <div className="border-t border-[#E8DFD1] bg-white px-5 py-3">
                  <button
                    type="submit"
                    disabled={isBusy || !name.trim()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E04F26] py-3 text-[14px] font-bold text-white shadow-sm transition-colors hover:bg-[#C63D19] active:scale-[0.99] disabled:opacity-50"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{isEditing ? "Saving Changes..." : "Saving Profile..."}</span>
                      </>
                    ) : (
                      <span>{isEditing ? "Save Changes" : "Save Profile"}</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export default GroupProfilesModal;
