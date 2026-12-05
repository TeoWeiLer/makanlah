"use client";

import React, { useId } from "react";
import { motion, type TargetAndTransition } from "framer-motion";
import type { KopiMood } from "@/types/makanlah";

export interface KopiMascotProps {
  mood: KopiMood;
  size?: number;
  className?: string;
}

const HALO_COLORS: Record<KopiMood, { primary: string; secondary: string; opacity: number }> = {
  idle: { primary: "#10b981", secondary: "#06b6d4", opacity: 0.2 },
  listening: { primary: "#10b981", secondary: "#34d399", opacity: 0.36 },
  dizzy: { primary: "#f43f5e", secondary: "#f59e0b", opacity: 0.34 },
  ready: { primary: "#f59e0b", secondary: "#10b981", opacity: 0.44 },
  searching: { primary: "#06b6d4", secondary: "#10b981", opacity: 0.42 },
  celebrating: { primary: "#34d399", secondary: "#fbbf24", opacity: 0.5 },
};

function getCupAnimation(mood: KopiMood): TargetAndTransition {
  switch (mood) {
    case "listening":
      return {
        y: [0, -2.5, 0],
        rotate: [-5, -3, -6, -5],
        scale: [1, 1.02, 1],
        transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" },
      };
    case "dizzy":
      return {
        y: [0, -1.5, 0, -1.5, 0],
        rotate: [-7, 7, -6, 6, -7],
        transition: { duration: 1.9, repeat: Infinity, ease: "easeInOut" },
      };
    case "ready":
      return {
        y: [0, -7, 0, -4, 0],
        scale: [1, 1.05, 0.97, 1.03, 1],
        rotate: [0, -3, 3, 0],
        transition: { duration: 1.35, repeat: Infinity, ease: "easeInOut" },
      };
    case "searching":
      return {
        y: [0, -2, 0],
        x: [-1.5, 1.5, -1.5],
        rotate: [-2, 2, -2],
        transition: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
      };
    case "celebrating":
      return {
        y: [0, -9, 0, -6, 0],
        rotate: [0, -6, 6, -3, 0],
        scale: [1, 1.07, 0.96, 1.04, 1],
        transition: { duration: 1.15, repeat: Infinity, ease: "easeInOut" },
      };
    case "idle":
    default:
      return {
        y: [0, -3, 0],
        rotate: [0, 1, -1, 0],
        transition: { duration: 3.4, repeat: Infinity, ease: "easeInOut" },
      };
  }
}

export function KopiMascot({ mood, size = 48, className = "" }: KopiMascotProps) {
  const uid = useId().replace(/:/g, "");
  const halo = HALO_COLORS[mood] ?? HALO_COLORS.idle;
  const steamSpeed = mood === "searching" ? 1.05 : mood === "celebrating" || mood === "ready" ? 1.45 : 2.3;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Kopi mascot feeling ${mood}`}
    >
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          <radialGradient id={`halo-${uid}`} cx="50%" cy="52%" r="50%">
            <stop offset="0%" stopColor={halo.primary} stopOpacity={halo.opacity} />
            <stop offset="60%" stopColor={halo.secondary} stopOpacity={halo.opacity * 0.45} />
            <stop offset="100%" stopColor={halo.secondary} stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`cupBody-${uid}`} x1="22" y1="42" x2="90" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#f3f7f4" />
            <stop offset="100%" stopColor="#d7e4dc" />
          </linearGradient>

          <linearGradient id={`saucerGrad-${uid}`} x1="18" y1="90" x2="102" y2="106" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f8faf9" />
            <stop offset="65%" stopColor="#e2ece6" />
            <stop offset="100%" stopColor="#c4d6cc" />
          </linearGradient>

          <radialGradient id={`kopiLiquid-${uid}`} cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#7c421d" />
            <stop offset="55%" stopColor="#4a220c" />
            <stop offset="100%" stopColor="#261005" />
          </radialGradient>

          <linearGradient id={`lensGrad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.22" />
          </linearGradient>

          <clipPath id={`cupClip-${uid}`}>
            <path d="M24 44 C24 72 34 91 56 91 C78 91 88 72 88 44 Z" />
          </clipPath>
        </defs>

        {/* Ambient mood halo */}
        <motion.circle
          cx="58"
          cy="64"
          r="50"
          fill={`url(#halo-${uid})`}
          animate={
            mood === "ready" || mood === "celebrating" || mood === "searching"
              ? { scale: [0.94, 1.09, 0.94], opacity: [0.85, 1, 0.85] }
              : { scale: [0.97, 1.03, 0.97], opacity: [0.75, 0.95, 0.75] }
          }
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformOrigin: "58px 64px" }}
        />

        {/* Listening emerald pulse rings */}
        {mood === "listening" && (
          <g>
            {[0, 0.9].map((delay, idx) => (
              <motion.circle
                key={idx}
                cx="58"
                cy="64"
                r="38"
                stroke="#34d399"
                strokeWidth="2"
                fill="none"
                initial={{ scale: 0.75, opacity: 0.7 }}
                animate={{ scale: 1.38, opacity: 0 }}
                transition={{
                  duration: 1.8,
                  delay,
                  repeat: Infinity,
                  ease: "easeOut",
                }}
                style={{ transformOrigin: "58px 64px" }}
              />
            ))}
          </g>
        )}

        {/* Ready glowing halo ring */}
        {mood === "ready" && (
          <motion.circle
            cx="58"
            cy="64"
            r="44"
            stroke="#fbbf24"
            strokeWidth="1.75"
            strokeDasharray="6 6"
            fill="none"
            animate={{ rotate: 360, opacity: [0.45, 0.85, 0.45] }}
            transition={{
              rotate: { duration: 10, repeat: Infinity, ease: "linear" },
              opacity: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
            }}
            style={{ transformOrigin: "58px 64px" }}
          />
        )}

        {/* Celebrating bursting sparkles */}
        {mood === "celebrating" && (
          <g>
            {[
              { cx: 18, cy: 28, color: "#34d399", delay: 0 },
              { cx: 98, cy: 26, color: "#fbbf24", delay: 0.2 },
              { cx: 14, cy: 64, color: "#38bdf8", delay: 0.35 },
              { cx: 105, cy: 60, color: "#f472b6", delay: 0.15 },
              { cx: 58, cy: 10, color: "#fde047", delay: 0.4 },
            ].map((sp, i) => (
              <motion.g
                key={i}
                initial={{ scale: 0.3, opacity: 0 }}
                animate={{
                  scale: [0.35, 1.2, 0.35],
                  opacity: [0.15, 1, 0.15],
                  rotate: [0, 45, 90],
                }}
                transition={{
                  duration: 1.15,
                  delay: sp.delay,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                style={{ transformOrigin: `${sp.cx}px ${sp.cy}px` }}
              >
                <path
                  d={`M ${sp.cx} ${sp.cy - 6} L ${sp.cx + 1.8} ${sp.cy - 1.8} L ${sp.cx + 6} ${sp.cy} L ${sp.cx + 1.8} ${sp.cy + 1.8} L ${sp.cx} ${sp.cy + 6} L ${sp.cx - 1.8} ${sp.cy + 1.8} L ${sp.cx - 6} ${sp.cy} L ${sp.cx - 1.8} ${sp.cy - 1.8} Z`}
                  fill={sp.color}
                />
              </motion.g>
            ))}
          </g>
        )}

        {/* Soft ground shadow beneath saucer */}
        <motion.ellipse
          cx="58"
          cy="106"
          rx="36"
          ry="5.5"
          fill="#000000"
          fillOpacity="0.45"
          animate={
            mood === "celebrating" || mood === "ready"
              ? { scaleX: [1, 0.82, 1], opacity: [0.45, 0.25, 0.45] }
              : { scaleX: [1, 0.95, 1], opacity: [0.42, 0.35, 0.42] }
          }
          transition={{ duration: mood === "celebrating" ? 1.15 : 2.5, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformOrigin: "58px 106px" }}
        />

        {/* Animated cup + saucer + steam assembly */}
        <motion.g animate={getCupAnimation(mood)} style={{ transformOrigin: "58px 78px" }}>
          {/* Rising Kopi Steam Wisps */}
          <g>
            {[
              { d: "M42 35 C39 29 45 24 41 17", delay: 0 },
              { d: "M56 33 C52 25 61 20 56 12", delay: 0.45 },
              { d: "M70 35 C67 28 73 24 69 17", delay: 0.9 },
            ].map((wisp, idx) => (
              <motion.path
                key={idx}
                d={wisp.d}
                stroke={mood === "searching" ? "#67e8f9" : "#e2f5ec"}
                strokeWidth={idx === 1 ? "2.6" : "2.1"}
                strokeLinecap="round"
                fill="none"
                animate={{
                  y: [4, -7, -11],
                  x: mood === "dizzy" ? [-2, 3, -2] : [0, idx === 1 ? 1.5 : -1.5, 0],
                  opacity: [0, 0.78, 0],
                }}
                transition={{
                  duration: steamSpeed,
                  delay: wisp.delay,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            ))}
          </g>

          {/* Traditional Kopitiam Saucer */}
          <g>
            <ellipse cx="58" cy="96" rx="41" ry="10.5" fill={`url(#saucerGrad-${uid})`} stroke="#a7c4b5" strokeWidth="1.2" />
            {/* Emerald kopitiam green accent ring on saucer */}
            <ellipse cx="58" cy="95.2" rx="35.5" ry="7.8" fill="none" stroke="#15803d" strokeWidth="1.8" strokeOpacity="0.82" />
            <ellipse cx="58" cy="95" rx="23" ry="4.8" fill="#cbdcd2" fillOpacity="0.65" />
          </g>

          {/* Rounded Ceramic Cup Handle */}
          <path
            d="M84 52 C101 51 103 73 83 75"
            stroke="#e8f0ec"
            strokeWidth="7.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M85 52 C98 52 100 71 84 74"
            stroke="#b6cec1"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
          />
          {/* Tiny emerald stripe on handle */}
          <path
            d="M92 58 C95 61 95 66 91 69"
            stroke="#15803d"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />

          {/* Cup Base Foot */}
          <ellipse cx="56" cy="91.5" rx="18" ry="4.5" fill="#c7d8ce" />

          {/* Main Kopitiam Porcelain Cup Body */}
          <path
            d="M24 44 C24 72 34 91 56 91 C78 91 88 72 88 44 Z"
            fill={`url(#cupBody-${uid})`}
            stroke="#bcd1c5"
            strokeWidth="1.4"
          />

          {/* Clipped traditional kopitiam emerald floral motifs & glaze shine */}
          <g clipPath={`url(#cupClip-${uid})`}>
            {/* Top emerald rim stripes */}
            <path d="M22 48.5 Q56 54.5 90 48.5" stroke="#15803d" strokeWidth="2.4" fill="none" strokeOpacity="0.88" />
            <path d="M22 52 Q56 57.5 90 52" stroke="#10b981" strokeWidth="1" fill="none" strokeOpacity="0.65" />

            {/* Left kopitiam emerald floral cluster */}
            <g transform="translate(30, 77) rotate(-14)" opacity="0.82">
              <circle cx="0" cy="0" r="2.2" fill="#047857" />
              <ellipse cx="0" cy="-4.3" rx="1.8" ry="3" fill="#10b981" />
              <ellipse cx="4.1" cy="-1.2" rx="3" ry="1.8" transform="rotate(-18 4.1 -1.2)" fill="#10b981" />
              <ellipse cx="-4.1" cy="-1.2" rx="3" ry="1.8" transform="rotate(18 -4.1 -1.2)" fill="#10b981" />
              <ellipse cx="2.6" cy="3.6" rx="1.7" ry="2.8" transform="rotate(-35 2.6 3.6)" fill="#059669" />
              <ellipse cx="-2.6" cy="3.6" rx="1.7" ry="2.8" transform="rotate(35 -2.6 3.6)" fill="#059669" />
              <path d="M5.5 2 Q9 0 10.5 -3" stroke="#15803d" strokeWidth="1.3" strokeLinecap="round" fill="none" />
            </g>

            {/* Right kopitiam emerald floral cluster */}
            <g transform="translate(82, 77) rotate(14)" opacity="0.82">
              <circle cx="0" cy="0" r="2.2" fill="#047857" />
              <ellipse cx="0" cy="-4.3" rx="1.8" ry="3" fill="#10b981" />
              <ellipse cx="4.1" cy="-1.2" rx="3" ry="1.8" transform="rotate(-18 4.1 -1.2)" fill="#10b981" />
              <ellipse cx="-4.1" cy="-1.2" rx="3" ry="1.8" transform="rotate(18 -4.1 -1.2)" fill="#10b981" />
              <ellipse cx="2.6" cy="3.6" rx="1.7" ry="2.8" transform="rotate(-35 2.6 3.6)" fill="#059669" />
              <ellipse cx="-2.6" cy="3.6" rx="1.7" ry="2.8" transform="rotate(35 -2.6 3.6)" fill="#059669" />
              <path d="M-5.5 2 Q-9 0 -10.5 -3" stroke="#15803d" strokeWidth="1.3" strokeLinecap="round" fill="none" />
            </g>

            {/* Bottom emerald rim accent */}
            <path d="M32 88 Q56 92 80 88" stroke="#15803d" strokeWidth="1.8" fill="none" strokeOpacity="0.65" />

            {/* Glossy ceramic highlight on left side */}
            <path
              d="M30 50 C29 63 32 76 38 84"
              stroke="#ffffff"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeOpacity="0.6"
            />
          </g>

          {/* Cup Top Rim & Rich Kopi + Creamy Foam */}
          <ellipse cx="56" cy="44" rx="32" ry="8.5" fill="#f6faf8" stroke="#b9d0c3" strokeWidth="1.4" />
          <ellipse cx="56" cy="44.2" rx="28.5" ry="6.4" fill={`url(#kopiLiquid-${uid})`} />
          {/* Creamy Kopi C / Kopi foam swirl */}
          <path
            d="M42 44.5 C46 41.2 54 41.2 57 43.8 C60 46.2 68 45.8 71 43.4"
            stroke="#e8c39e"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeOpacity="0.88"
            fill="none"
          />
          <ellipse cx="48" cy="42.4" rx="5.5" ry="1.6" fill="#f8e5cf" fillOpacity="0.65" />

          {/* Kawaii Rosy Cheeks */}
          <ellipse
            cx="39"
            cy="70.5"
            rx="4.6"
            ry="2.6"
            fill="#fb7185"
            fillOpacity={mood === "celebrating" || mood === "ready" ? 0.58 : 0.4}
          />
          <ellipse
            cx="73"
            cy="70.5"
            rx="4.6"
            ry="2.6"
            fill="#fb7185"
            fillOpacity={mood === "celebrating" || mood === "ready" ? 0.58 : 0.4}
          />

          {/* Mood-Specific Kawaii Face */}
          {mood === "idle" && (
            <g>
              {/* Blinking happy eyes */}
              <motion.g
                animate={{ scaleY: [1, 1, 1, 0.1, 1] }}
                transition={{ duration: 4.2, times: [0, 0.86, 0.9, 0.94, 1], repeat: Infinity }}
                style={{ transformOrigin: "56px 65px" }}
              >
                <circle cx="45.5" cy="65" r="3.6" fill="#1e293b" />
                <circle cx="44.3" cy="63.7" r="1.35" fill="#ffffff" />
                <circle cx="46.8" cy="66.2" r="0.65" fill="#ffffff" />

                <circle cx="66.5" cy="65" r="3.6" fill="#1e293b" />
                <circle cx="65.3" cy="63.7" r="1.35" fill="#ffffff" />
                <circle cx="67.8" cy="66.2" r="0.65" fill="#ffffff" />
              </motion.g>
              {/* Cute tiny smile */}
              <path d="M51.5 71 Q56 75.2 60.5 71" stroke="#1e293b" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "listening" && (
            <g>
              {/* Attentive wide sparkly eyes */}
              <circle cx="45.5" cy="64.5" r="4.1" fill="#0f172a" />
              <circle cx="44.2" cy="63" r="1.5" fill="#ffffff" />
              <circle cx="47.2" cy="65.8" r="0.8" fill="#6ee7b7" />

              <circle cx="66.5" cy="64.5" r="4.1" fill="#0f172a" />
              <circle cx="65.2" cy="63" r="1.5" fill="#ffffff" />
              <circle cx="68.2" cy="65.8" r="0.8" fill="#6ee7b7" />

              {/* Raised attentive eyebrows */}
              <path d="M41.5 58.2 Q45.5 56.2 49 58.2" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M63 58.2 Q66.5 56.2 70.5 58.2" stroke="#1e293b" strokeWidth="1.5" strokeLinecap="round" fill="none" />

              {/* Perked little mouth */}
              <path d="M52.5 71.5 Q56 74.5 59.5 71.5" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "dizzy" && (
            <g>
              {/* Swirly @_@ spiral eyes */}
              {[45.5, 66.5].map((cx, i) => (
                <motion.g
                  key={i}
                  animate={{ rotate: i === 0 ? 360 : -360 }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
                  style={{ transformOrigin: `${cx}px 65px` }}
                >
                  <path
                    d={`M ${cx} 65 m -0.5 0 a 1.3 1.3 0 1 1 2.2 0.8 a 2.5 2.5 0 1 1 -4.4 -0.8 a 3.8 3.8 0 1 1 6.8 1.2`}
                    stroke="#1e293b"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    fill="none"
                  />
                </motion.g>
              ))}
              {/* Wavy confused mouth */}
              <path
                d="M50 72.5 Q53 70 56 72.5 Q59 75 62 72.5"
                stroke="#1e293b"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
              {/* Animated sweat drop */}
              <motion.path
                d="M80 51 C80 51 84.5 56.5 84.5 59.2 C84.5 61.6 82.5 63.4 80 63.4 C77.5 63.4 75.5 61.6 75.5 59.2 C75.5 56.5 80 51 80 51 Z"
                fill="#38bdf8"
                stroke="#e0f2fe"
                strokeWidth="1"
                animate={{ y: [-1, 3.5, -1], opacity: [0.95, 0.7, 0.95] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
              />
            </g>
          )}

          {mood === "ready" && (
            <g>
              {/* Starry excited eyes */}
              {[45.5, 66.5].map((cx, idx) => (
                <motion.path
                  key={idx}
                  d={`M ${cx} 59.5 L ${cx + 1.6} 63.4 L ${cx + 5.5} 65 L ${cx + 1.6} 66.6 L ${cx} 70.5 L ${cx - 1.6} 66.6 L ${cx - 5.5} 65 L ${cx - 1.6} 63.4 Z`}
                  fill="#0f172a"
                  stroke="#f59e0b"
                  strokeWidth="1"
                  animate={{ scale: [0.9, 1.15, 0.9] }}
                  transition={{ duration: 0.9, delay: idx * 0.15, repeat: Infinity, ease: "easeInOut" }}
                  style={{ transformOrigin: `${cx}px 65px` }}
                />
              ))}
              {/* Eager open smile */}
              <path d="M50.5 70.8 Q56 78 61.5 70.8 Z" fill="#1e293b" />
              <path d="M53 74.2 Q56 76.2 59 74.2" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "searching" && (
            <g>
              {/* Eyes scanning left-to-right */}
              <motion.g
                animate={{ x: [-2, 2.2, -2] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              >
                <circle cx="45.5" cy="65" r="3.6" fill="#0f172a" />
                <circle cx="44.6" cy="63.8" r="1.25" fill="#67e8f9" />

                <circle cx="66.5" cy="65" r="3.6" fill="#0f172a" />
                <circle cx="65.6" cy="63.8" r="1.25" fill="#67e8f9" />
              </motion.g>
              {/* Focused little mouth */}
              <ellipse cx="56" cy="72.5" rx="2.8" ry="2.1" fill="#1e293b" />

              {/* Cute gliding magnifying glass */}
              <motion.g
                animate={{ x: [-11, 12, -11], y: [1, -3, 1], rotate: [-8, 8, -8] }}
                transition={{ duration: 2.1, repeat: Infinity, ease: "easeInOut" }}
                style={{ transformOrigin: "56px 67px" }}
              >
                {/* Handle */}
                <line
                  x1="65"
                  y1="74"
                  x2="75"
                  y2="84"
                  stroke="#0f766e"
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
                <line
                  x1="65"
                  y1="74"
                  x2="75"
                  y2="84"
                  stroke="#2dd4bf"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                {/* Glass lens */}
                <circle
                  cx="56"
                  cy="65"
                  r="11.5"
                  fill={`url(#lensGrad-${uid})`}
                  stroke="#06b6d4"
                  strokeWidth="2.8"
                />
                {/* Lens shine */}
                <path
                  d="M49.5 60.5 A 7.5 7.5 0 0 1 56.5 57.2"
                  stroke="#ffffff"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeOpacity="0.85"
                />
              </motion.g>
            </g>
          )}

          {mood === "celebrating" && (
            <g>
              {/* Joyful ^ ^ eyes */}
              <path d="M40.5 66.5 Q45.5 60 50.5 66.5" stroke="#1e293b" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <path d="M61.5 66.5 Q66.5 60 71.5 66.5" stroke="#1e293b" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              {/* Big cheerful open laugh */}
              <path d="M49.5 70.5 Q56 79.5 62.5 70.5 Z" fill="#1e293b" />
              <path d="M52.5 74.8 Q56 77.2 59.5 74.8" stroke="#fb7185" strokeWidth="2.3" strokeLinecap="round" fill="none" />
            </g>
          )}
        </motion.g>
      </svg>
    </div>
  );
}

export default KopiMascot;
