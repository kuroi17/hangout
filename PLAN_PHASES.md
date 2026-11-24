# OpenRoom — Implementation Plan & Phase-by-Phase Roadmap

**Product:** OpenRoom (Lightweight Public Google Meet Room Directory)  
**Stack:** HTML5, CSS3, Vanilla JavaScript (ES6+), Supabase (PostgreSQL + RLS + Edge Functions)  
**Design Theme:** Early Apple Aqua / Mac OS X 2001–2003 Web Portal Aesthetic  
**Target Delivery:** Phased, zero-bloat MVP  

---

## 1. Architectural Guardrails & Guiding Principles

1. **Zero Framework Bloat:** Plain HTML5, pure CSS3, and standard Vanilla JavaScript. No React, no Tailwind, no bundler lock-in unless explicitly required later.
2. **Zero Mandatory Authentication:** No visitor or publisher accounts. Room ownership for deletion is verified exclusively via hashed private management tokens (`crypto.subtle` SHA-256).
3. **No Embedded Video Infrastructure:** All audio/video conferencing happens externally in Google Meet. OpenRoom handles discovery and redirection only.
4. **Dead-Room Prevention:** Default short expiration windows (30m, 60m, 120m) paired with a "Freshness / Host Active" indicator to ensure visitors never land in abandoned meetings.
5. **Apple 2001–2003 Aqua Identity:** Gelatinous glossy buttons, brushed metal pill bars, subtle pinstripes, classic typography (Apple Garamond / Georgia serif headlines + Lucida Grande / system sans body), and beveled inputs.

---

## 2. Project File Structure

```text
hangout/
├── index.html              # Main single-page application & directory
├── css/
│   ├── aqua-system.css     # 2001-2003 Apple Aqua design tokens, gradients, & UI chrome
│   ├── layout.css          # Header, hero, directory grid, & footer layout
│   └── components.css      # Room cards, modals, form inputs, & notification toasts
├── js/
│   ├── config.js           # Supabase client credentials & application constants
│   ├── supabase.js         # Supabase client initialization (via CDN) & DB queries
│   ├── validation.js       # Google Meet link parsing & field constraint checks
│   ├── room-manager.js     # Room creation, token hashing, and deletion handler
│   └── app.js              # DOM bindings, search/filtering, and state rendering
├── assets/
│   ├── icons/              # Category icons & classic Mac/Aqua SVG glyphs
│   ├── apple-2001.png      # Design reference (March 2001 Apple portal)
│   └── apple-2003.png      # Design reference (WWDC 2003 / iTunes portal)
├── PRD.md                  # Core product specification
└── PLAN_PHASES.md          # This implementation plan
```

---

## 3. Phase Breakdown & Milestones

```mermaid
flowchart LR
    P1["Phase 1: Aqua Design System & Layout"] --> P2["Phase 2: Supabase Schema & Security"]
    P2 --> P3["Phase 3: Room Creation & Meet Guidance"]
    P3 --> P4["Phase 4: Discovery, Filtering & Freshness"]
    P4 --> P5["Phase 5: Management, Reporting & Abuse Shield"]
    P5 --> P6["Phase 6: QA, Polish & Deployment"]
```

---

### Phase 1: Project Setup & Aqua Design System (Foundation)

**Goal:** Establish the directory structure and implement the early-2000s Apple Aqua design system and responsive page layout with realistic mock room data.

#### Tasks:
1. **Initialize Workspace & File Structure:**
   - Create directories: `css/`, `js/`, `assets/icons/`.
   - Set up `index.html` with viewport, semantic tags, and Google Fonts (`Space Grotesk` or fallback serif `Georgia`/`Apple Garamond` and `Inter`/system sans).
2. **Build `aqua-system.css` Design Tokens:**
   - **Pinstripe Texture:** Subtle light-gray horizontal line repeating background pattern (`repeating-linear-gradient`).
   - **Brushed Metal Pill Header:** Gradient bar (`#E0E0E0` to `#CCCCCC`) with 1px highlight and drop shadow, matching the classic *"Hot News Headlines"* bar.
   - **Aqua Gel Buttons & Tabs:**
     - High-gloss pill buttons with two-stop curved gloss overlay (`linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.1) 50%, rgba(0,0,0,0.05) 51%, rgba(0,0,0,0.15) 100%)`).
     - Blue Aqua primary accent (`#4A90E2` / `#357ABD`) and Graphite/Platinum secondary buttons.
     - Gelatinous active/pressed state with inset shadows.
   - **Window Chrome & Card Frames:**
     - Rounded rectangular cards (6px–8px radius) with crisp 1px borders (`#D1D1D1`), white surfaces (`#FFFFFF`), and soft diffused drop-shadows.
     - Mac OS X classic traffic light accents (close/minimize/zoom dots) for modals and alerts.
3. **Build Core Page Sections in `index.html`:**
   - **Top Navigation Bar:** Apple-style top navigation tabs (Home, Categories, Create Room).
   - **Metal Announcement Banner:** "Hot Rooms / Spontaneous Conversations Happening Now".
   - **Hero Section:** "Find your people." — Compact, non-oversized, with immediate "Explore Rooms" and "Create a Room" CTAs.
   - **Category Tab Bar:** Predefined categories:
     - 📚 *Study Together*
     - 💻 *Coding Buddies*
     - ☕ *Meet New People*
     - 🎮 *Gaming*
     - 💬 *Casual Conversations*
   - **Search & Filter Bar:** Beveled search text input with classic Aqua "Search" button.
   - **Directory Grid Container:** Multi-column responsive grid container for Room Cards.
   - **Classic Footer:** About, Community Guidelines, and copyright info.

#### Deliverable:
A fully responsive, pixel-polished static layout rendered with mock room cards and authentic 2001–2003 Apple Aqua styling.

---

### Phase 2: Database Schema & Supabase Configuration

**Goal:** Configure PostgreSQL tables, Row Level Security (RLS) policies, and secure client-side queries in Supabase.

#### Tasks:
1. **Supabase Schema Creation:**
   - **Table `rooms`:**
     ```sql
     CREATE TABLE public.rooms (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       title VARCHAR(60) NOT NULL,
       description VARCHAR(160),
       category VARCHAR(32) NOT NULL,
       meet_url TEXT NOT NULL,
       management_token_hash VARCHAR(64) NOT NULL,
       created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
       expires_at TIMESTAMPTZ NOT NULL,
       is_reported BOOLEAN DEFAULT FALSE NOT NULL
     );

     CREATE INDEX idx_rooms_active ON public.rooms (expires_at, created_at DESC);
     CREATE INDEX idx_rooms_category ON public.rooms (category, expires_at);
     ```
   - **Table `reports`:**
     ```sql
     CREATE TABLE public.reports (
       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       room_id UUID REFERENCES public.rooms(id) ON DELETE CASCADE,
       reason VARCHAR(50) NOT NULL,
       details VARCHAR(255),
       created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
     );
     ```
2. **Row Level Security (RLS) Setup:**
   - **Rooms Read Policy:** Anyone can read rooms that have not expired (`expires_at > NOW()`).
   - **Management Token Protection:** Never return `management_token_hash` in public queries. Create a Postgres View or select column projection excluding the hash.
   - **Rooms Insert Policy:** Anyone can insert a room subject to column length checks and valid expiration (maximum 3 hours from `NOW()`).
   - **Room Deletion RPC Function:**
     ```sql
     CREATE OR REPLACE FUNCTION delete_room_with_token(target_room_id UUID, token_hash TEXT)
     RETURNS BOOLEAN AS $$
     DECLARE
       deleted_count INT;
     BEGIN
       DELETE FROM public.rooms 
       WHERE id = target_room_id AND management_token_hash = token_hash;
       GET DIAGNOSTICS deleted_count = ROW_COUNT;
       RETURN deleted_count > 0;
     END;
     $$ LANGUAGE plpgsql SECURITY DEFINER;
     ```
   - **Reports Insert Policy:** Anyone can submit a report. Public select is disabled.
3. **Client Configuration (`js/config.js` & `js/supabase.js`):**
   - Connect Supabase JavaScript library via CDN script tag (`@supabase/supabase-js`).
   - Store public `SUPABASE_URL` and `SUPABASE_ANON_KEY` cleanly in `js/config.js`.

#### Deliverable:
Ready-to-use Supabase backend with tested RLS policies, indexing for fast filtering, and secured token deletion RPC.

---

### Phase 3: Room Creation Flow & Google Meet Knock Guidance

**Goal:** Implement the "Create Room" modal, link validation, token generation, and the Google Meet guest-access guidance guide.

#### Tasks:
1. **Aqua Modal Component:**
   - Classic Mac OS X sheet/modal styled with brushed metal header, traffic-light button, and smooth fade/slide animation.
2. **Publish Form Fields & Constraints:**
   - Title: Required, max 60 chars (character counter indicator).
   - Category: Dropdown/radio selection restricted to the 5 official categories.
   - Description: Optional, max 160 chars.
   - Google Meet Link: Required. Client validation regex:
     `^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$`
   - Expiration Duration: Required choices:
     - 30 Minutes (Recommended for fast casual drop-ins)
     - 1 Hour
     - 2 Hours
   - Spam Honeypot: Hidden input field `name="website_url"` to discard automated bot submissions.
3. **Google Meet "Knock-Free" Instructions Card:**
   - Embedded collapsible guidance box inside the modal:
     > **💡 Important Google Meet Tip:**  
     > To let visitors join directly without getting stuck at *"Ask to join"*, ensure your meeting's **Host Controls → Quick Access** (or *"Let everyone join without asking"*) is turned ON before sharing.
4. **Token Generation & Submission Flow (`js/room-manager.js`):**
   - Generate secure random token: `crypto.randomUUID()`.
   - Compute SHA-256 hash in-browser using Web Crypto API (`crypto.subtle.digest`).
   - Submit room details + `management_token_hash` to Supabase.
   - On success: Display the **Room Success Dialog** showing:
     - Direct link to the room.
     - **Private Management / Delete Link** (e.g., `https://openroom.site/?manage=TOKEN&id=ROOM_ID`).
     - "Copy Management Key" one-click button with warning: *"Save this link! You'll need it if you want to delete your room early."*

#### Deliverable:
Working room creation pipeline with validation, honeypot protection, Google Meet host guidance, and client-side token generation.

---

### Phase 4: Room Discovery, Filtering, Search & Freshness Indicators

**Goal:** Deliver real-time room discovery with instant category filtering, client search, and dead-room prevention visual cues.

#### Tasks:
1. **Room Fetch & Render Engine (`js/app.js`):**
   - Query Supabase for non-expired rooms (`expires_at > NOW()`), sorted by `created_at DESC`.
   - Render Room Cards with:
     - Category badge (with 2001-style pixel/mac icon).
     - Room title and truncated description.
     - **Freshness Indicator:**
       - 🟢 *Just Started* (< 15 mins ago)
       - 🟡 *Active* (15–45 mins ago)
       - ⏱️ *Expiring Soon* (< 15 mins remaining)
     - Expiration countdown timer (e.g., "Ends in 24m").
     - **"Join Room" Aqua Button:** Opens the Google Meet URL in a new browser tab (`target="_blank"`, `rel="noopener noreferrer"`).
2. **Category Filtering & Active Tab State:**
   - Instant filtering upon clicking category tabs without page reload.
   - Visual active tab indicator (brushed metal depressed tab / Aqua glow).
3. **Instant Search:**
   - Real-time client-side search across room title and description.
4. **Empty State Component:**
   - Classic retro placeholder when no rooms are available in a category:
     > *"No rooms open in this category yet. Be the first to start a conversation!"*
     > [Create a Room Now] (Aqua Button)
5. **Periodic Auto-Refresh / Pruning:**
   - Run a 30-second interval check on the client to remove expired rooms from the DOM without full page refresh.

#### Deliverable:
Interactive directory where visitors can search, filter by category, check meeting freshness, and join meetings in one click.

---

### Phase 5: Room Management, Reporting & Abuse Shield

**Goal:** Allow room creators to delete rooms via their secret link and provide visitors with reporting tools and basic rate limiting.

#### Tasks:
1. **Private Room Deletion Flow:**
   - On page load, detect URL parameters: `?id=...&manage=...`.
   - If present, display a top management banner or modal:
     *"You are managing this room: [Room Title]. [Delete Room Now]"*
   - On "Delete Room": Hash the provided token, call Supabase RPC `delete_room_with_token(id, hash)`.
   - Upon confirmation, immediately remove the room and display an Aqua notification banner.
2. **Room Reporting Mechanism:**
   - Add a subtle *"Report"* link on each room card.
   - Report Modal with predefined reasons:
     - *Inappropriate behavior / offensive content*
     - *Dead link / Host not present*
     - *Spam or commercial advertising*
     - *Other*
   - Save report to Supabase `reports` table.
   - Flag room if report threshold is reached (auto-hide after 3 unique reports pending admin check).
3. **Client-Side Abuse Shields:**
   - Rate limit room submissions using `localStorage` timestamp (e.g., max 1 room creation per 5 minutes per browser).
   - Sanitize all text before DOM rendering to prevent XSS (use `textContent` or strict text nodes).

#### Deliverable:
Secure self-service room deletion for hosts, user reporting flow, and anti-abuse safeguards.

---

### Phase 6: Visual Polish, Cross-Device QA & Static Deployment

**Goal:** Fine-tune the Apple Aqua aesthetic, verify cross-browser responsiveness, and deploy to static hosting.

#### Tasks:
1. **Visual Fidelity Polish (Matching Apple 2001–2003 References):**
   - Calibrate colors against [apple-2001.png](file:///c:/Users/HP%20LAPTOP%2015s/hangout/apple-2001.png) and [apple-2003.png](file:///c:/Users/HP%20LAPTOP%2015s/hangout/apple-2003.png).
   - Ensure pixel-perfect border radii, highlight lines, drop-shadows, and Aqua button press states.
   - Validate typography hierarchy: Garamond/Georgia for memorable display titles, system sans for functional readability.
2. **Cross-Device & Accessibility Testing:**
   - Test layout across Desktop (1920px, 1440px), Tablet (768px), and Mobile (375px–414px).
   - Ensure all touch targets on mobile (Aqua buttons, category pills) are at least 44x44px.
   - Verify keyboard navigability (tab focus states with subtle Aqua glow).
3. **Deployment:**
   - Configure hosting on Vercel, Cloudflare Pages, or GitHub Pages.
   - Set up custom domain and SSL.
   - Verify Supabase production environment variables and rate limits.

#### Deliverable:
Live, production-ready, frictionless OpenRoom web application.

---

## 4. Phase Verification & Acceptance Checklist

| Phase | Milestone | Verification Gate |
|---|---|---|
| **Phase 1** | Aqua Design & Layout | Layout matches 2001/2003 Apple look; fully responsive on mobile & desktop. |
| **Phase 2** | Database & Security | `rooms` and `reports` tables created; RLS prevents token leaks; RPC deletion works. |
| **Phase 3** | Room Creation Flow | User can submit a valid Meet link, sees host guidance, and receives secret deletion URL. |
| **Phase 4** | Discovery & Freshness | Rooms filter dynamically; search works instantly; expired rooms disappear automatically. |
| **Phase 5** | Management & Abuse | Host can delete room using their secret link; visitors can submit reports; spam honeypot blocks bots. |
| **Phase 6** | Deployment & QA | Hosted statically with SSL, sub-second load times, and zero console errors. |
