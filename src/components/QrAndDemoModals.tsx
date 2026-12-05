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
      setJoinUrl(`${origin}${pathname}?join=1`);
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
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Scan to Join and Vote"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1F1A17]/45 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 400, damping: 34 }}
            className="relative z-10 w-full max-w-[440px] md:max-w-lg overflow-hidden rounded-t-3xl md:rounded-3xl border border-[#E8DFD1] bg-white shadow-[0_20px_60px_rgba(31,26,23,0.22)]"
          >
            {/* Mobile grabber */}
            <div className="flex justify-center pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-[#E8DFD1]" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#F2EAE0] px-5 pt-4 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FAD7C8]/70 bg-[#FFF2EC] text-[#E04F26]">
                  <QrCode className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[16px] font-extrabold tracking-tight text-[#1F1A17]">
                    Scan to Join &amp; Vote
                  </h2>
                  <p className="text-[11.5px] text-[#6E6259]">
                    {roomName || "MakanLah!"} · Live group poll
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close QR Join modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] transition-colors hover:bg-[#F2EAE0] hover:text-[#1F1A17]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* QR Card */}
            <div className="flex flex-col items-center bg-[#FAF6F0] px-5 py-6 text-center">
              <div className="rounded-[20px] border border-[#E8DFD1] bg-white p-4 shadow-[0_2px_12px_rgba(31,26,23,0.06)]">
                {joinUrl ? (
                  <QRCodeSVG
                    value={joinUrl}
                    size={196}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#1F1A17"
                  />
                ) : (
                  <div className="flex h-[196px] w-[196px] items-center justify-center text-[#9A8E83]">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-center gap-1.5 text-[13.5px] font-bold text-[#1F1A17]">
                <Smartphone className="h-4 w-4 text-[#E04F26]" />
                <span>Scan to Join &amp; Vote</span>
              </div>
              <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-[#6E6259]">
                Scan the QR code on your phone to choose your profile and vote live.
              </p>

              {/* URL + Copy Button */}
              <div className="mt-4 flex w-full items-center gap-2 rounded-xl border border-[#E8DFD1] bg-white p-1.5 pl-3 shadow-xs">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#6E6259]">
                  {joinUrl || "?join=1"}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-bold transition-all active:scale-95 ${
                    copied
                      ? "bg-[#15803D] text-white"
                      : "bg-[#E04F26] text-white hover:bg-[#C63D19]"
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
                      <span>Copy</span>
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
  showDemoSwitcher?: boolean;
  onToggleDemoSwitcher?: () => void;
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
  showDemoSwitcher = false,
  onToggleDemoSwitcher,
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
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center p-0 md:p-6"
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
            className="fixed inset-0 bg-[#1F1A17]/45 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 400, damping: 34 }}
            className="relative z-10 w-full max-w-[440px] md:max-w-lg overflow-hidden rounded-t-3xl md:rounded-3xl border border-[#E8DFD1] bg-white shadow-[0_20px_60px_rgba(31,26,23,0.22)]"
          >
            {/* Mobile grabber */}
            <div className="flex justify-center pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-[#E8DFD1]" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#F2EAE0] px-5 pt-4 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FAD7C8]/70 bg-[#FFF2EC] text-[#E04F26]">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[16px] font-extrabold tracking-tight text-[#1F1A17]">
                    Demo Controls
                  </h2>
                  <p className="text-[11.5px] text-[#6E6259]">
                    Live status, quick reset &amp; backup poll
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Demo Controls"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E8DFD1] bg-[#FAF6F0] text-[#6E6259] transition-colors hover:bg-[#F2EAE0] hover:text-[#1F1A17]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="bg-[#FAF6F0] px-5 py-4 space-y-4">
              {/* Live System Status Badges */}
              <div>
                <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#9A8E83]">
                  Live Status
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div
                    className={`rounded-xl border p-2.5 ${
                      mode === "supabase"
                        ? "border-[#BBF7D0] bg-[#ECFDF5]"
                        : "border-[#FED7AA] bg-[#FFF7ED]"
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-[#6E6259]">
                      <Database className="h-3 w-3 text-[#15803D]" />
                      <span>Sync</span>
                    </div>
                    <p
                      className={`mt-1 text-[11.5px] font-bold ${
                        mode === "supabase" ? "text-[#15803D]" : "text-[#7C2D12]"
                      }`}
                    >
                      {mode === "supabase" ? "Supabase" : "Local Demo"}
                    </p>
                  </div>

                  <div
                    className={`rounded-xl border p-2.5 ${
                      hasGeminiKey
                        ? "border-[#BBF7D0] bg-[#ECFDF5]"
                        : "border-[#FED7AA] bg-[#FFF7ED]"
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-[#6E6259]">
                      <Sparkles className="h-3 w-3 text-[#E04F26]" />
                      <span>Gemini</span>
                    </div>
                    <p
                      className={`mt-1 text-[11.5px] font-bold ${
                        hasGeminiKey ? "text-[#15803D]" : "text-[#7C2D12]"
                      }`}
                    >
                      {hasGeminiKey ? "Live API" : "Fallback"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E8DFD1] bg-white p-2.5">
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-[#6E6259]">
                      <Globe className="h-3 w-3 text-[#E04F26]" />
                      <span>3D Maps</span>
                    </div>
                    <p className="mt-1 text-[11.5px] font-bold text-[#1F1A17]">
                      {hasGoogleMapsKey ? "Google 3D" : "MapLibre 3D"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2">
                {onToggleDemoSwitcher && (
                  <button
                    type="button"
                    onClick={onToggleDemoSwitcher}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E8DFD1] bg-white px-4 py-3 text-left transition-colors hover:bg-[#FAF6F0] active:scale-[0.99]"
                  >
                    <div>
                      <p className="text-[13px] font-bold text-[#1F1A17]">
                        Multi-Persona Demo Switcher
                      </p>
                      <p className="text-[11px] text-[#6E6259]">
                        Show bottom bar to simulate multiple friends chatting
                      </p>
                    </div>
                    <span
                      className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        showDemoSwitcher ? "bg-[#E04F26]" : "bg-[#DDD2C2]"
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          showDemoSwitcher ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                )}

                {onFireDemoScript && (
                  <button
                    type="button"
                    onClick={handleRunDemoScript}
                    disabled={isFiringScript || isResetting}
                    className="flex w-full items-center gap-3 rounded-2xl bg-[#E04F26] px-4 py-3 text-left text-white shadow-sm transition-colors hover:bg-[#C63D19] active:scale-[0.99] disabled:opacity-50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                      {isFiringScript ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4 fill-current" />
                      )}
                    </div>
                    <div>
                      <p className="text-[13.5px] font-bold">Auto-Play Demo Chat</p>
                      <p className="text-[11px] text-white/80">
                        Sends 4 realistic group messages to fill filters
                      </p>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFallback}
                  disabled={isTriggeringFallback}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-left transition-colors hover:bg-[#FFEDD5] active:scale-[0.99] disabled:opacity-50"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#C2410C] border border-[#FED7AA]">
                    {isTriggeringFallback ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldAlert className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-[#7C2D12]">
                      Drop Cached Demo Poll
                    </p>
                    <p className="text-[11px] text-[#9A3412]/80">
                      Instant Bugis Halal (MUIS) + Lau Pa Sat poll cards
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isResetting}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[#FAD7C8] bg-[#FFF2EC] px-4 py-3 text-left transition-colors hover:bg-[#FFE4D6] active:scale-[0.99] disabled:opacity-50"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#E04F26] border border-[#FAD7C8]">
                    {isResetting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCcw className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-bold text-[#B33714]">Reset Room</p>
                    <p className="text-[11px] text-[#B33714]/75">
                      Clears messages, polls &amp; meal filters
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="border-t border-[#E8DFD1] bg-white px-5 py-2.5 text-center text-[10.5px] text-[#9A8E83]">
              Tip: Triple-tap the MakanLah! header anytime to open Demo Controls
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
