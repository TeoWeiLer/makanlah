# MakanLah ☕🍜

**Turn a messy Singapore *"anything lah"* group chat into a MUIS-verified, vegetarian-friendly, consensus-locked makan spot in under 90 seconds.**

Built for the **JustBuildLah Buildathon** using Next.js (App Router), Supabase Realtime, **Gemini Decisions API (`gemini-decision-1`)**, **Gemini 4 Hydrogen + Google Maps Grounding**, and **Google Cloud Run**.

---

## Highlights

- **Silent Hard Locks (`🔒 MUIS Halal`):** Marcus's MUIS-certified Halal requirement is enforced automatically from second one—no one has to speak up and apologize.
- **Live Singlish Banter Decoder (Step A):** Runs **Gemini Decisions API (`gemini-decision-1`, `v1beta`)** in parallel with `gemini-3.5-flash-lite` structured output on every message to detect:
  - *"Anything lah"* passive loops (`passive_loop_detected` + live **Indecision Meter**)
  - Proactive readiness (`ready_to_suggest` even when nobody says *"anything lah"*)
  - Location zone, budget tier, cuisine vetoes, hawker interest, and **Vegetarian** requirements (`needs_vegetarian`).
- **Verified-First Recommender (Step B):** Queries Supabase `curated_restaurants` (MUIS + vegetarian flags + signature dishes), `muis_establishments` (3,747 Singapore-wide MUIS-verified outlets with real certificate numbers), and `hawker_stalls` (70 stalls across 11 iconic hawker centres) **first**—then enriches with **`gemini-4-hydrogen` + Google Maps Grounding** and verifies every candidate via **`gemini-decision-1`** (`fits_budget`, `respects_vetoes`, `fits_vegetarian`, calibrated `% Match`).
- **In-Thread Live Consensus & Auto-Reroll:** Instant 3/3 consensus with confetti, WhatsApp invite copy, and automatic non-repeating reroll if all cards are vetoed.
- **3D Singapore Fly-To Map Sheet:** Supports **Google Maps Photorealistic 3D Tiles (`<gmp-map-3d>`)** with an automatic zero-key **MapLibre GL 3D** dark-mode fallback.
- **Reactive Kopi Mascot & Multi-Phone QR Join:** Expressive animated Singapore kopitiam coffee cup mascot (`idle`, `listening`, `dizzy`, `ready`, `searching`, `celebrating`) + QR code (`?as=priya`) for judges to join and vote live.

---

## Local Development

1. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies and start the dev server:
   ```bash
   npm install --legacy-peer-deps
   npm run dev
   ```
3. Open [http://localhost:3000](http://localhost:3000).

---

## Deploy to Google Cloud Run (Singapore)

```bash
gcloud run deploy makanlah \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated
```
