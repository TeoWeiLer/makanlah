"use client";

import React, { useId } from "react";
import { motion, type TargetAndTransition } from "framer-motion";
import type { KopiMood } from "@/types/makanlah";

export interface KopiMascotProps {
  mood: KopiMood;
  size?: number;
  className?: string;
}

const AURA_COLORS: Record<KopiMood, { fill: string; opacity: number }> = {
  idle: { fill: "#FFF2EC", opacity: 0.85 },
  listening: { fill: "#FFE8DE", opacity: 0.9 },
  dizzy: { fill: "#FEF3C7", opacity: 0.85 },
  ready: { fill: "#FFE8DE", opacity: 0.92 },
  searching: { fill: "#FFF2EC", opacity: 0.95 },
  celebrating: { fill: "#DCFCE7", opacity: 0.9 },
};

function getCupAnimation(mood: KopiMood): TargetAndTransition {
  switch (mood) {
    case "listening":
      return {
        y: [0, -2, 0],
        rotate: [-4, -2, -4],
        transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" },
      };
    case "dizzy":
      return {
        y: [0, -1, 0],
        rotate: [-5, 5, -5],
        transition: { duration: 2.0, repeat: Infinity, ease: "easeInOut" },
      };
    case "ready":
      return {
        y: [0, -5, 0],
        scale: [1, 1.03, 1],
        transition: { duration: 1.5, repeat: Infinity, ease: "easeInOut" },
      };
    case "searching":
      return {
        y: [0, -2, 0],
        rotate: [-2, 2, -2],
        transition: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
      };
    case "celebrating":
      return {
        y: [0, -6, 0],
        rotate: [0, -4, 4, 0],
        transition: { duration: 1.25, repeat: Infinity, ease: "easeInOut" },
      };
    case "idle":
    default:
      return {
        y: [0, -2, 0],
        transition: { duration: 3.4, repeat: Infinity, ease: "easeInOut" },
      };
  }
}

export function KopiMascot({ mood, size = 40, className = "" }: KopiMascotProps) {
  const uid = useId().replace(/:/g, "");
  const aura = AURA_COLORS[mood] ?? AURA_COLORS.idle;
  const steamSpeed = mood === "searching" ? 1.2 : 2.3;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`MakanLah kopi cup mascot (${mood})`}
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
          <linearGradient id={`cupBody-${uid}`} x1="22" y1="42" x2="90" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="58%" stopColor="#FDF9F2" />
            <stop offset="100%" stopColor="#EDE3D4" />
          </linearGradient>

          <linearGradient id={`saucerGrad-${uid}`} x1="18" y1="90" x2="102" y2="106" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFDF9" />
            <stop offset="65%" stopColor="#F3EBDD" />
            <stop offset="100%" stopColor="#E1D5C3" />
          </linearGradient>

          <radialGradient id={`kopiLiquid-${uid}`} cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#854D27" />
            <stop offset="58%" stopColor="#52260F" />
            <stop offset="100%" stopColor="#2E1306" />
          </radialGradient>

          <clipPath id={`cupClip-${uid}`}>
            <path d="M24 44 C24 72 34 91 56 91 C78 91 88 72 88 44 Z" />
          </clipPath>
        </defs>

        {/* Clean warm soft backdrop circle */}
        <circle cx="58" cy="64" r="48" fill={aura.fill} fillOpacity={aura.opacity} />

        {/* Subtle celebrating sparkles */}
        {mood === "celebrating" && (
          <g>
            {[
              { cx: 18, cy: 28, color: "#E04F26", delay: 0 },
              { cx: 98, cy: 26, color: "#15803D", delay: 0.2 },
              { cx: 102, cy: 62, color: "#F59E0B", delay: 0.1 },
            ].map((sp, i) => (
              <motion.path
                key={i}
                d={`M ${sp.cx} ${sp.cy - 5} L ${sp.cx + 1.6} ${sp.cy - 1.6} L ${sp.cx + 5} ${sp.cy} L ${sp.cx + 1.6} ${sp.cy + 1.6} L ${sp.cx} ${sp.cy + 5} L ${sp.cx - 1.6} ${sp.cy + 1.6} L ${sp.cx - 5} ${sp.cy} L ${sp.cx - 1.6} ${sp.cy - 1.6} Z`}
                fill={sp.color}
                animate={{ scale: [0.5, 1.15, 0.5], opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 1.2, delay: sp.delay, repeat: Infinity, ease: "easeInOut" }}
                style={{ transformOrigin: `${sp.cx}px ${sp.cy}px` }}
              />
            ))}
          </g>
        )}

        {/* Soft warm shadow beneath saucer */}
        <ellipse cx="58" cy="105" rx="34" ry="5" fill="#8C7B6B" fillOpacity="0.22" />

        {/* Animated Kopitiam Cup & Saucer */}
        <motion.g animate={getCupAnimation(mood)} style={{ transformOrigin: "58px 78px" }}>
          {/* Warm rising steam wisps */}
          <g>
            {[
              { d: "M43 35 C40 29 46 24 42 18", delay: 0 },
              { d: "M56 33 C53 26 60 21 56 14", delay: 0.45 },
              { d: "M69 35 C66 29 72 24 68 18", delay: 0.9 },
            ].map((wisp, idx) => (
              <motion.path
                key={idx}
                d={wisp.d}
                stroke={mood === "searching" ? "#E04F26" : "#A69584"}
                strokeWidth={idx === 1 ? "2.4" : "1.9"}
                strokeLinecap="round"
                fill="none"
                animate={{
                  y: [3, -6, -9],
                  opacity: [0, 0.65, 0],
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

          {/* Traditional Kopitiam Saucer with heritage red & green bands */}
          <g>
            <ellipse
              cx="58"
              cy="96"
              rx="41"
              ry="10.5"
              fill={`url(#saucerGrad-${uid})`}
              stroke="#C9B9A5"
              strokeWidth="1.5"
            />
            <ellipse
              cx="58"
              cy="95.2"
              rx="35"
              ry="7.6"
              fill="none"
              stroke="#E04F26"
              strokeWidth="1.7"
              strokeOpacity="0.82"
            />
            <ellipse cx="58" cy="95" rx="23" ry="4.6" fill="#DDD0BF" fillOpacity="0.55" />
          </g>

          {/* Ceramic Cup Handle */}
          <path
            d="M84 52 C101 51 103 73 83 75"
            stroke="#F6EFE5"
            strokeWidth="7.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M84 52 C101 51 103 73 83 75"
            stroke="#C9B9A5"
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M92 58 C95 61 95 66 91 69"
            stroke="#E04F26"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.78"
          />

          {/* Cup Base Foot */}
          <ellipse cx="56" cy="91.5" rx="18" ry="4.5" fill="#DFD3C2" />

          {/* Main Cream Porcelain Cup Body */}
          <path
            d="M24 44 C24 72 34 91 56 91 C78 91 88 72 88 44 Z"
            fill={`url(#cupBody-${uid})`}
            stroke="#C9B9A5"
            strokeWidth="1.6"
          />

          {/* Heritage Kopitiam Red & Green Floral Motifs */}
          <g clipPath={`url(#cupClip-${uid})`}>
            {/* Top classic kopitiam double rim bands (terracotta red + heritage green) */}
            <path d="M22 48.5 Q56 54.5 90 48.5" stroke="#E04F26" strokeWidth="2.3" fill="none" strokeOpacity="0.9" />
            <path d="M22 52 Q56 57.5 90 52" stroke="#15803D" strokeWidth="1.2" fill="none" strokeOpacity="0.7" />

            {/* Left traditional floral cluster (terracotta blossom + green leaf) */}
            <g transform="translate(30, 77) rotate(-14)" opacity="0.88">
              <circle cx="0" cy="0" r="2" fill="#B33714" />
              <ellipse cx="0" cy="-4" rx="1.7" ry="2.8" fill="#E04F26" />
              <ellipse cx="3.8" cy="-1.1" rx="2.8" ry="1.7" transform="rotate(-18 3.8 -1.1)" fill="#E04F26" />
              <ellipse cx="-3.8" cy="-1.1" rx="2.8" ry="1.7" transform="rotate(18 -3.8 -1.1)" fill="#E04F26" />
              <ellipse cx="2.4" cy="3.4" rx="1.6" ry="2.6" transform="rotate(-35 2.4 3.4)" fill="#F16A43" />
              <ellipse cx="-2.4" cy="3.4" rx="1.6" ry="2.6" transform="rotate(35 -2.4 3.4)" fill="#F16A43" />
              <path d="M5.5 2 Q9 0 10.5 -3" stroke="#15803D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            </g>

            {/* Right traditional floral cluster */}
            <g transform="translate(82, 77) rotate(14)" opacity="0.88">
              <circle cx="0" cy="0" r="2" fill="#B33714" />
              <ellipse cx="0" cy="-4" rx="1.7" ry="2.8" fill="#E04F26" />
              <ellipse cx="3.8" cy="-1.1" rx="2.8" ry="1.7" transform="rotate(-18 3.8 -1.1)" fill="#E04F26" />
              <ellipse cx="-3.8" cy="-1.1" rx="2.8" ry="1.7" transform="rotate(18 -3.8 -1.1)" fill="#E04F26" />
              <ellipse cx="2.4" cy="3.4" rx="1.6" ry="2.6" transform="rotate(-35 2.4 3.4)" fill="#F16A43" />
              <ellipse cx="-2.4" cy="3.4" rx="1.6" ry="2.6" transform="rotate(35 -2.4 3.4)" fill="#F16A43" />
              <path d="M-5.5 2 Q-9 0 -10.5 -3" stroke="#15803D" strokeWidth="1.5" strokeLinecap="round" fill="none" />
            </g>

            {/* Bottom green rim band */}
            <path d="M32 88 Q56 92 80 88" stroke="#15803D" strokeWidth="1.7" fill="none" strokeOpacity="0.6" />

            {/* Soft porcelain sheen */}
            <path
              d="M30 50 C29 63 32 76 38 84"
              stroke="#FFFFFF"
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeOpacity="0.7"
            />
          </g>

          {/* Cup Top Rim & Rich Kopi + Creamy Foam */}
          <ellipse cx="56" cy="44" rx="32" ry="8.5" fill="#FFFDF9" stroke="#C9B9A5" strokeWidth="1.5" />
          <ellipse cx="56" cy="44.2" rx="28.5" ry="6.4" fill={`url(#kopiLiquid-${uid})`} />
          <path
            d="M42 44.5 C46 41.2 54 41.2 57 43.8 C60 46.2 68 45.8 71 43.4"
            stroke="#E8C39E"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.9"
            fill="none"
          />

          {/* Warm Rosy Cheeks */}
          <ellipse
            cx="39"
            cy="70.5"
            rx="4.4"
            ry="2.5"
            fill="#F87171"
            fillOpacity={mood === "celebrating" || mood === "ready" ? 0.5 : 0.34}
          />
          <ellipse
            cx="73"
            cy="70.5"
            rx="4.4"
            ry="2.5"
            fill="#F87171"
            fillOpacity={mood === "celebrating" || mood === "ready" ? 0.5 : 0.34}
          />

          {/* Clean Kawaii Expressions */}
          {mood === "idle" && (
            <g>
              <motion.g
                animate={{ scaleY: [1, 1, 1, 0.1, 1] }}
                transition={{ duration: 4.4, times: [0, 0.86, 0.9, 0.94, 1], repeat: Infinity }}
                style={{ transformOrigin: "56px 65px" }}
              >
                <circle cx="45.5" cy="65" r="3.5" fill="#1F1A17" />
                <circle cx="44.4" cy="63.8" r="1.25" fill="#FFFFFF" />
                <circle cx="66.5" cy="65" r="3.5" fill="#1F1A17" />
                <circle cx="65.4" cy="63.8" r="1.25" fill="#FFFFFF" />
              </motion.g>
              <path d="M51.5 71 Q56 75 60.5 71" stroke="#1F1A17" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "listening" && (
            <g>
              <circle cx="45.5" cy="64.5" r="3.8" fill="#1F1A17" />
              <circle cx="44.3" cy="63.1" r="1.35" fill="#FFFFFF" />
              <circle cx="66.5" cy="64.5" r="3.8" fill="#1F1A17" />
              <circle cx="65.3" cy="63.1" r="1.35" fill="#FFFFFF" />
              <path d="M52.5 71.5 Q56 74.2 59.5 71.5" stroke="#1F1A17" strokeWidth="2" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "dizzy" && (
            <g>
              {[45.5, 66.5].map((cx, i) => (
                <motion.g
                  key={i}
                  animate={{ rotate: i === 0 ? 360 : -360 }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: "linear" }}
                  style={{ transformOrigin: `${cx}px 65px` }}
                >
                  <path
                    d={`M ${cx} 65 m -0.5 0 a 1.3 1.3 0 1 1 2.2 0.8 a 2.5 2.5 0 1 1 -4.4 -0.8 a 3.6 3.6 0 1 1 6.4 1.1`}
                    stroke="#1F1A17"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    fill="none"
                  />
                </motion.g>
              ))}
              <path
                d="M50.5 72.5 Q53.2 70.5 56 72.5 Q58.8 74.5 61.5 72.5"
                stroke="#1F1A17"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {mood === "ready" && (
            <g>
              <circle cx="45.5" cy="64.5" r="3.9" fill="#1F1A17" />
              <circle cx="44.2" cy="63" r="1.45" fill="#FFFFFF" />
              <circle cx="47.2" cy="66" r="0.7" fill="#FFFFFF" />
              <circle cx="66.5" cy="64.5" r="3.9" fill="#1F1A17" />
              <circle cx="65.2" cy="63" r="1.45" fill="#FFFFFF" />
              <circle cx="68.2" cy="66" r="0.7" fill="#FFFFFF" />
              <path d="M50.5 70.8 Q56 77.5 61.5 70.8 Z" fill="#1F1A17" />
              <path d="M53 74 Q56 75.8 59 74" stroke="#EF4444" strokeWidth="1.9" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "searching" && (
            <g>
              <motion.g
                animate={{ x: [-1.8, 2, -1.8] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              >
                <circle cx="45.5" cy="65" r="3.4" fill="#1F1A17" />
                <circle cx="44.6" cy="63.8" r="1.2" fill="#FFFFFF" />
                <circle cx="66.5" cy="65" r="3.4" fill="#1F1A17" />
                <circle cx="65.6" cy="63.8" r="1.2" fill="#FFFFFF" />
              </motion.g>
              <path d="M52.5 72 Q56 74 59.5 72" stroke="#1F1A17" strokeWidth="1.9" strokeLinecap="round" fill="none" />

              {/* Clean terracotta-rimmed magnifying glass */}
              <motion.g
                animate={{ x: [-9, 10, -9], y: [1, -2.5, 1] }}
                transition={{ duration: 2.0, repeat: Infinity, ease: "easeInOut" }}
                style={{ transformOrigin: "56px 67px" }}
              >
                <line
                  x1="65"
                  y1="74"
                  x2="74"
                  y2="83"
                  stroke="#B33714"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
                <circle
                  cx="56"
                  cy="65"
                  r="10.8"
                  fill="#FFFFFF"
                  fillOpacity="0.45"
                  stroke="#E04F26"
                  strokeWidth="2.8"
                />
                <path
                  d="M50 60.8 A 6.8 6.8 0 0 1 56.5 57.6"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </motion.g>
            </g>
          )}

          {mood === "celebrating" && (
            <g>
              <path d="M40.5 66.5 Q45.5 60 50.5 66.5" stroke="#1F1A17" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <path d="M61.5 66.5 Q66.5 60 71.5 66.5" stroke="#1F1A17" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <path d="M49.5 70.5 Q56 78.5 62.5 70.5 Z" fill="#1F1A17" />
              <path d="M52.5 74.5 Q56 76.6 59.5 74.5" stroke="#EF4444" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            </g>
          )}
        </motion.g>
      </svg>
    </div>
  );
}

export default KopiMascot;
