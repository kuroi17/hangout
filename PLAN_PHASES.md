# hangout — Implementation Plan & Phase-by-Phase Roadmap

**Product:** hangout (Lightweight Public Google Meet meet Directory)  
**Stack:** HTML5, CSS3, Vanilla JavaScript (ES6+), Supabase (PostgreSQL + RLS + Functions)  
**Design Theme:** Early Apple Aqua / Mac OS X 2001–2003 Web Portal Aesthetic  
**Typography:** Option 3 — Mac OS X Native System Font (`Lucida Grande` / `Plus Jakarta Sans`)  
**Badges:** Direction 2 — Apple Aqua Bevel / Platinum Micro-Tabs (Zero Emojis, Zero Icons)  
**Structure:** Multi-Page Clean Directory Architecture

---

## 1. Architectural Guardrails & Guiding Principles

1. **Zero Framework Bloat:** Plain HTML5, pure CSS3, and standard Vanilla JavaScript. No React, no Tailwind, no bundler lock-in.
2. **Zero Mandatory Authentication:** No visitor or publisher accounts. meet ownership for deletion is verified exclusively via hashed private management tokens (`crypto.subtle` SHA-256).
3. **External Video Infrastructure:** All audio/video conferencing happens externally in Google Meet. hangout handles discovery and redirection only.
4. **Dead-meet Prevention:** Default short expiration windows (30m, 60m, 120m) paired with a "Freshness / Host Active" indicator (`JUST STARTED`, `ACTIVE`, `EXPIRING SOON`).
5. **Multi-Page Separation of Concerns:**
   - `index.html`: Focused, uncluttered directory feed with centered action buttons, categories, search, and meet grid.
   - `hangout .html`: Dedicated hangout manifesto, platform vision, and core stats overview.
   - `about.html`: Step-by-step meet creation guide, Google Meet host setup instructions, and community guidelines.
6. **Strict Visual Craft:** Authentic 2001–2003 Apple Aqua styling, tactile beveled micro-tabs, and **strictly zero emojis and zero icons**.

---

## 2. Project File Structure

```text
hangout/
├── index.html              # Pure directory page (search, filters, meet listings, modal)
├── hangout .html           # hangout  manifesto & platform story
├── about.html              # How it works, host knock guidance, & community rules
├── css/
│   ├── aqua-system.css     # Option 3 typography, Aqua gel buttons, micro-tabs, design tokens
│   ├── layout.css          # Tab navigation, centered action hero, directory grid, footer
│   └── components.css      # Grounded meet cards, modal window chrome, form controls
├── js/
│   ├── config.js           # Supabase client URL & public anonymous key
│   ├── supabase.js         # Supabase client initialization (via CDN) & database methods
│   ├── app.js              # DOM bindings, search/filtering, modal controller, & mock data
│   ├── validation.js       # (Phase 3) Google Meet URL validation & input sanitization
│   └── meet-manager.js     # (Phase 3/5) Token generation, SHA-256 hashing, deletion handler
├── assets/
│   ├── apple-2001.png      # Design reference (March 2001 Apple portal)
│   └── apple-2003.png      # Design reference (WWDC 2003 / iTunes portal)
├── PRD.md                  # Core product specification
└── PLAN_PHASES.md          # This implementation plan
```

---

## 3. Phase Breakdown & Status

```mermaid
flowchart LR
    P1["Phase 1: Aqua Design System & Multi-Page Layout (DONE)"] --> P2["Phase 2: Supabase Schema, RLS & Client"]
    P2 --> P3["Phase 3: meet Creation & Meet Guidance"]
    P3 --> P4["Phase 4: Live Discovery & Polling"]
    P4 --> P5["Phase 5: Management & Abuse Shield"]
    P5 --> P6["Phase 6: QA & Deployment"]
```

---

### Phase 1: Project Setup, Multi-Page Layout & Aqua Design System (COMPLETED)

**Status:** Completed & Visually Verified  
**Deliverables:**

- Multi-page architecture separating directory (`index.html`), manifesto (`hangout .html`), and documentation (`about.html`).
- Centered, borderless two-button hero on directory page (**"Create a meet"** and **"Browse Directory"**).
- Option 3 Typography (**Lucida Grande / Plus Jakarta Sans**) applied across headlines, titles, status stamps, timestamps, and badges.
- Direction 2 **Apple Aqua Bevel / Platinum Micro-Tabs** (`.micro-tab-badge`) and tactile status stamps (`JUST STARTED`, `ACTIVE`, `EXPIRING SOON`).
- Grounded meet cards with 1px borders, subtle 4px radius, and authentic early-2000s HTML/CSS feel.
- Interactive client-side prototype in `js/app.js` with instant category filtering, real-time search, and Mac OS X styled modal.
- Strictly **zero emojis and zero icons** throughout.

---

### Phase 2: Database Schema & Supabase Configuration (IN PROGRESS)

**Goal:** Configure PostgreSQL tables, Row Level Security (RLS) policies, and connect the frontend to Supabase via CDN.

#### Tasks:

1. **Supabase PostgreSQL Schema:**
   - **Table `meets`:**
     - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
     - `title VARCHAR(60) NOT NULL`
     - `description VARCHAR(160)`
     - `category VARCHAR(32) NOT NULL`
     - `meet_url TEXT NOT NULL`
     - `management_token_hash VARCHAR(64) NOT NULL`
     - `created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`
     - `expires_at TIMESTAMPTZ NOT NULL`
     - `is_reported BOOLEAN DEFAULT FALSE NOT NULL`
   - **Table `reports`:**
     - `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
     - `meet_id UUID REFERENCES public.meets(id) ON DELETE CASCADE`
     - `reason VARCHAR(50) NOT NULL`
     - `details VARCHAR(255)`
     - `created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`
   - Indexes on `expires_at`, `created_at`, and `category`.
2. **Row Level Security (RLS) Policies:**
   - `meets` SELECT: Public read for active listings only (`expires_at > NOW()`).
   - `meets` INSERT: Public insert with column constraints.
   - `meets` DELETE: Protected via `SECURITY DEFINER` stored procedure `delete_meet_with_token(target_meet_id, token_hash)`.
   - `reports` INSERT: Public insert; public read disabled.
3. **Client Configuration (`js/config.js` & `js/supabase.js`):**
   - Connect Supabase JS library via CDN script tag (`@supabase/supabase-js`).
   - Store public `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `js/config.js`.

---

### Phase 3: Automated Google Meet Creation & Room Publishing (COMPLETED)

**Status:** Completed & Verified  
**Deliverables:**

- Automated Google Meet generation via Google Identity Services (GIS) token client and Google Calendar API (`POST /calendar/v3/calendars/primary/events?conferenceDataVersion=1`).
- Client-side configuration in `js/config.js` with Google OAuth Web Client ID.
- Seamless publication flow in `js/google-meet.js` and `js/room-manager.js`:
  - Automatically provisions Google Meet space.
  - Automatically launches the created Google Meet in a new browser tab for the host.
  - Generates private cryptographic management key (`crypto.subtle` SHA-256).
  - Inserts room listing into Supabase `rooms` table.
- Simplified creation modal in `index.html`:
  - Removed manual link requirement from default view.
  - Clear, elegant Apple Aqua guidance card with host Quick Access tips.
  - Expandable optional fallback for pasting custom Meet links manually.
  - Primary action button: **"Publish & Launch Meet"**.
- Mac OS X styled **Publication Success Dialog** with one-click copy button, full deletion URL (`?manage=TOKEN&id=ROOM_ID`), and account-free recovery warnings.
- Host self-service room deletion banner (`?manage=TOKEN&id=ROOM_ID`) calling `delete_room_with_token` RPC.
- Strictly **zero emojis and zero icons**, preserving Option 3 typography and Apple Aqua bevels.

---

### Phase 4: Live Discovery, Real-time Querying & Freshness (COMPLETED)

**Status:** Completed & Verified  
**Deliverables:**

- Live discovery engine fetching active rooms from Supabase PostgreSQL database ordered by `created_at DESC`.
- Supabase Realtime channel subscription listening to `postgres_changes` on `public.rooms` (INSERT, UPDATE, DELETE).
- Dynamic freshness computation engine:
  - `JUST STARTED` (< 10 minutes old)
  - `ACTIVE` (standard active window)
  - `EXPIRING SOON` (< 15 minutes before expiration)
- Automatic 15-second interval dynamic pruning of expired rooms without page reload.
- Instant client-side search and category filtering across active rooms with zero UI lag.
- Fallback resilience guaranteeing zero empty-screen states during connection hiccups.

---

### Phase 5: Room Management, Reporting & Abuse Shield (COMPLETED)

**Status:** Completed & Verified  
**Deliverables:**

- Self-service room deletion using the secret token (`?manage=TOKEN&id=ROOM_ID`) via `delete_room_with_token` RPC.
- Dedicated Apple Aqua styled Host Management banner with instant room deletion controls.
- Mac OS X styled **Report Room Modal Dialog** (`#reportModal`) with reason categories and additional context input.
- Database reporting channel logging user reports directly to Supabase `public.reports` table.
- Subtle, clean per-card report action links maintaining the authentic early-2000s web aesthetic with zero icons and zero emojis.

---

### Phase 6: Visual Polish, Cross-Device QA & Static Deployment (COMPLETED)

**Status:** Completed & Verified  
**Deliverables:**

- Automated Vercel production deployment configuration (`vercel.json`) with security headers and asset caching.
- Cross-browser validation verifying responsive layout, Apple Aqua window chrome, and zero emojis/icons.
- Multi-page navigation tested across Directory (`index.html`), Manifesto (`openroom.html`), and Guidance (`about.html`).
- Incremental, segregated Git commits for all project phases.
- Production deployment live on Vercel.
