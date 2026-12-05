"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  Database,
  Globe,
  Loader2,
  Play,
  QrCode,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";

export interface QrJoinModalProps {
  open: boolean;
  onClose: () => void;
  roomName: string;
}

export function QrJoinModal({ open, onClose, roomName }: QrJoinModalProps) {
  const [joinUrl, setJoinUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const { origin, pathname } = window.location;
      setJoinUrl(`${origin}${pathname}?as=priya`);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleCopy = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy method if clipboard API is unavailable
      const textarea = document.createElement("textarea");
      textarea.value = joinUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Join room via QR code"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="glass-card relative z-10 w-full max-w-[390px] overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            {/* Mobile grabber */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <QrCode className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-slate-50">
                    Join {roomName} Live
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Multi-device realtime sync as ✨ Priya
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close QR Join modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* QR Card */}
            <div className="flex flex-col items-center px-5 py-5 text-center">
              <div className="rounded-2xl bg-white p-4 shadow-[0_0_42px_rgba(16,185,129,0.22)] ring-4 ring-emerald-500/20">
                {joinUrl ? (
                  <QRCodeSVG
                    value={joinUrl}
                    size={196}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#06090e"
                  />
                ) : (
                  <div className="flex h-[196px] w-[196px] items-center justify-center text-slate-500">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-center gap-1.5 text-[13px] font-semibold text-emerald-200">
                <Smartphone className="h-4 w-4 text-emerald-400" />
                <span>Scan on your phone to join live as Priya &amp; vote!</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Opens native guest view locked to Priya&apos;s persona with live votes &amp; 3D
                maps.
              </p>

              {/* URL + Copy Button */}
              <div className="mt-4 flex w-full items-center gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-1.5 pl-3">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">
                  {joinUrl || "?as=priya"}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all active:scale-95 ${
                    copied
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-white/10 text-slate-100 hover:bg-white/15"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export interface DemoControlsModalProps {
  open: boolean;
  onClose: () => void;
  onResetRoom: () => Promise<void>;
  onTriggerFallback: () => Promise<void>;
  onFireDemoScript?: () => Promise<void>;
  mode: "supabase" | "demo_local";
  hasGeminiKey: boolean;
  hasGoogleMapsKey: boolean;
  isResetting: boolean;
  isTriggeringFallback: boolean;
}

export function DemoControlsModal({
  open,
  onClose,
  onResetRoom,
  onTriggerFallback,
  onFireDemoScript,
  mode,
  hasGeminiKey,
  hasGoogleMapsKey,
  isResetting,
  isTriggeringFallback,
}: DemoControlsModalProps) {
  const [isFiringScript, setIsFiringScript] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleRunDemoScript = async () => {
    if (!onFireDemoScript || isFiringScript) return;
    setIsFiringScript(true);
    try {
      onClose();
      await onFireDemoScript();
    } finally {
      setIsFiringScript(false);
    }
  };

  const handleReset = async () => {
    if (isResetting) return;
    await onResetRoom();
    onClose();
  };

  const handleFallback = async () => {
    if (isTriggeringFallback) return;
    await onTriggerFallback();
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Demo Controls"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="glass-card relative z-10 w-full max-w-[410px] overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
          >
            {/* Mobile grabber */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-slate-50">
                    Demo Controls
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Live telemetry, quick reset &amp; Wi-Fi safety net
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Demo Controls"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live System Status Badges */}
            <div className="px-5 pt-4">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                System Telemetry
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div
                  className={`rounded-xl border p-2.5 ${
                    mode === "supabase"
                      ? "border-emerald-400/30 bg-emerald-500/10"
                      : "border-amber-400/30 bg-amber-500/10"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                    <Database className="h-3 w-3 text-emerald-400" />
                    <span>Sync</span>
                  </div>
                  <p
                    className={`mt-1 text-[11px] font-bold ${
                      mode === "supabase" ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {mode === "supabase" ? "Supabase" : "Local Demo"}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-2.5 ${
                    hasGeminiKey
                      ? "border-violet-400/30 bg-violet-500/10"
                      : "border-amber-400/30 bg-amber-500/10"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                    <Sparkles className="h-3 w-3 text-violet-400" />
                    <span>Gemini</span>
                  </div>
                  <p
                    className={`mt-1 text-[11px] font-bold ${
                      hasGeminiKey ? "text-violet-200" : "text-amber-300"
                    }`}
                  >
                    {hasGeminiKey ? "Live API" : "Fallback"}
                  </p>
                </div>

                <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                    <Globe className="h-3 w-3 text-cyan-400" />
                    <span>3D Maps</span>
                  </div>
                  <p className="mt-1 text-[11px] font-bold text-cyan-200">
                    {hasGoogleMapsKey ? "Google 3D" : "MapLibre 3D"}
                  </p>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 px-5 py-4">
              {onFireDemoScript && (
                <button
                  type="button"
                  onClick={handleRunDemoScript}
                  disabled={isFiringScript || isResetting}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/20 to-cyan-500/15 px-4 py-3 text-left transition-all hover:border-emerald-400/60 hover:from-emerald-500/25 hover:to-cyan-500/20 active:scale-[0.99] disabled:opacity-50"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                      {isFiringScript ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4 fill-current" />
                      )}
                    </div>
                    <div>
                      <p className="text-[13px] font-bold text-emerald-100">
                        Auto-Play 4-Message Demo Banter
                      </p>
                      <p className="text-[11px] text-emerald-200/70">
                        Triggers live constraint extraction &amp; &quot;anything lah&quot; loop
                      </p>
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={handleFallback}
                disabled={isTriggeringFallback}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-left transition-all hover:border-amber-400/55 hover:bg-amber-500/15 active:scale-[0.99] disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                    {isTriggeringFallback ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldAlert className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-amber-100">
                      Drop Cached Demo Poll (Wi-Fi Safety Net)
                    </p>
                    <p className="text-[11px] text-amber-200/70">
                      Instantly injects Bugis MUIS + Maxwell Hawker poll cards
                    </p>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={isResetting}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-left transition-all hover:border-rose-400/50 hover:bg-rose-500/15 active:scale-[0.99] disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300">
                    {isResetting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCcw className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-rose-100">Reset Room</p>
                    <p className="text-[11px] text-rose-200/70">
                      Clears messages, polls &amp; constraints (keeps MUIS Halal lock)
                    </p>
                  </div>
                </div>
              </button>
            </div>

            <div className="border-t border-white/[0.06] bg-slate-950/60 px-5 py-2.5 text-center text-[10px] text-slate-500">
              Tip: Triple-tap the room title anytime to open this sheet
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
