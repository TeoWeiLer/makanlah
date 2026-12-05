# MakanLah! ☕🍽️

**Turn a messy Singapore *"anything lah"* group chat into a Halal-certified, vegetarian-friendly, group-approved restaurant in under 90 seconds.**

🌐 **Live Demo (Google Cloud Run — Singapore):** https://makanlah-211463042721.asia-southeast1.run.app

---

## What Problem Does MakanLah! Solve?

Deciding where to eat with a mixed group of friends in Singapore usually gets stuck in two painful loops:
1. **The *"anything lah"* loop:** Everyone says *"up to you"* until someone gives up.
2. **The awkward dietary reminder:** Muslim or vegetarian friends constantly have to interrupt the group chat to say *"sorry, I can't eat there."*

**MakanLah!** fixes both in one simple chat screen:
- **Silent Dietary Locks:** Each friend can save their permanent dietary needs once (like **Halal (MUIS Certified)** — official Halal certification by the Islamic Religious Council of Singapore — or **Vegetarian**, **No Pork**, **No Beef**, **No Seafood**). They stay quietly active at the top of the screen on every search without anyone having to bring them up. *(Budget is intentionally kept out of profiles because budgets change every meal!)*
- **Live Chat Filters:** As friends type naturally in Singlish or English (*"near Bugis tonight"*, *"just had sushi, under $25 pls"*, *"need veg options"*), clean filter pills appear automatically at the top (`📍 Bugis`, `💰 < $25`, `🚫 No Japanese`, `🥗 Veg Options`).
- **Verified-First Food Picks:** Instead of guessing Halal status from random web results, MakanLah! queries our verified Singapore database first (**3,747 MUIS Halal-certified outlets**, **186 curated Halal & vegetarian-friendly restaurants**, and **70 stalls across 11 hawker centres**), then enriches the top matches with live Google Maps hours, links, and group-fit checks.
- **Instant Consensus & 3D Fly-To Map:** Friends vote **`Nope`**, **`Yes`**, or **`❤️ Love`** right inside the chat (or scan a QR code on their phone to pick their profile and vote live). The moment everyone agrees, **Spot Locked! 🎉** fires with a **3D Google Maps Fly-To**, walking directions, Street View, and a 1-tap WhatsApp invite.

---

## Key Features

- **🛡️ Smart Halal Swap ("Awkwardness Shield"):** If someone suggests a non-Halal spot in chat (like *"How about Swee Choon?"*), `gemini-decision-1` spots the restaurant name, checks all **3,747 MUIS certificates** deterministically, and quietly drops **2 verified Halal same-vibe swaps** with a 1-tap **"Vote on These Swaps →"** button—before anyone has to awkwardly say *"sorry, I can't eat there."*
- **Solo Organizer OR Live Multi-Phone Voting:** One person can add/edit friends' profiles, chat naturally as themselves, and lock a spot in 1 tap (**`Pick Spot ✓`**)—or share the **QR code (`?join=1`)** so friends scan, pick their profile, and vote live via Supabase Realtime.
- **Responsive Mobile & Desktop Experience:** Native full-bleed mobile chat on phones, and a spacious 2-column desktop workspace (sidebar for filters, profiles & QR join + roomy main chat & poll grid) on laptops.
- **Add Friends Anytime:** Tap **Profiles** at the top to add new group members with their favourite cuisines, vibes, and silent dietary requirements.
- **QR Code Join & Voter Picker (`?join=1`):** Friends or demo judges scan the QR code, choose who they are (or add themselves), and vote live via Supabase Realtime.
- **3D Singapore Fly-To Map:** Uses Google Maps Photorealistic 3D Tiles (`<gmp-map-3d>`) with an automatic zero-key MapLibre 3D fallback.

---

## How It Works (Simple Architecture)

| Layer | Technology | Role |
|---|---|---|
| **Web App** | Next.js 15 (App Router) + Tailwind CSS + Framer Motion | Responsive mobile & desktop chat UI |
| **Database & Live Sync** | Supabase (Postgres + Realtime) | Stores profiles, chat messages, polls, live votes, and verified Halal/vegetarian restaurant tables |
| **Live Chat Analysis** | Gemini Decisions API (`gemini-decision-1`) + `gemini-3.5-flash-lite` | Detects when to suggest places and extracts location, budget, cuisine vetoes, and vegetarian needs |
| **Food Ranking & Maps** | `gemini-4-hydrogen` + Google Maps Grounding + `gemini-decision-1` | Picks the best verified restaurants, adds live hours & Maps links, and verifies budget/dietary fit |
| **Hosting** | Google Cloud Run (`asia-southeast1`, Singapore) | Containerized standalone Next.js app that scales to zero when idle |

---

## Getting Started (Beginner-Friendly Local Setup)

### 1. Prerequisites
- [Node.js 20+](https://nodejs.org/)
- A free [Gemini API key](https://aistudio.google.com/apikey)
- *(Optional)* A [Supabase](https://supabase.com/) project (if skipped, the app still runs cleanly in local demo mode!)
- *(Optional)* A Google Maps JavaScript API key for Photorealistic 3D tiles (if skipped, an interactive 3D MapLibre fallback runs automatically)

### 2. Clone & Install
```bash
git clone https://github.com/TeoWeiLer/makanlah.git
cd makanlah
npm install --legacy-peer-deps
```

### 3. Configure Environment Variables
Copy the template file and paste your keys into `.env.local` (this file is ignored by git and never committed):
```bash
cp .env.example .env.local
```

```env
GEMINI_API_KEY=your_gemini_api_key
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=optional_service_role_key
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=optional_maps_3d_key
```

### 4. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser!

---

## Deploying to Google Cloud Run (Singapore)

1. Install and sign in to the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install):
   ```bash
   gcloud auth login
   gcloud config set project YOUR_GCP_PROJECT_ID
   ```
2. Build & deploy from the `Dockerfile` (scales to 0 when idle):
   ```bash
   gcloud run deploy makanlah \
     --source . \
     --region asia-southeast1 \
     --allow-unauthenticated \
     --min-instances=0 \
     --max-instances=2 \
     --memory=512Mi
   ```

---

## Built For
**JustBuildLah Buildathon (December 5, 2026)** — crafted in Singapore with ☕ Kopi & Gemini 4.
