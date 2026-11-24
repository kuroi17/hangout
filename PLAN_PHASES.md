# OpenRoom — Implementation Plan & Phase-by-Phase Roadmap

**Product:** OpenRoom (Lightweight Public Google Meet Room Directory)  
**Stack:** HTML5, CSS3, Vanilla JavaScript (ES6+), Supabase (PostgreSQL + RLS + Functions)  
**Design Theme:** Early Apple Aqua / Mac OS X 2001–2003 Web Portal Aesthetic  
**Typography:** Option 3 — Mac OS X Native System Font (`Lucida Grande` / `Plus Jakarta Sans`)  
**Badges:** Direction 2 — Apple Aqua Bevel / Platinum Micro-Tabs (Zero Emojis, Zero Icons)  
**Structure:** Multi-Page Clean Directory Architecture  

---

## 1. Architectural Guardrails & Guiding Principles

1. **Zero Framework Bloat:** Plain HTML5, pure CSS3, and standard Vanilla JavaScript. No React, no Tailwind, no bundler lock-in.
2. **Zero Mandatory Authentication:** No visitor or publisher accounts. Room ownership for deletion is verified exclusively via hashed private management tokens (`crypto.subtle` SHA-256).
3. **External Video Infrastructure:** All audio/video conferencing happens externally in Google Meet. OpenRoom handles discovery and redirection only.
4. **Dead-Room Prevention:** Default short expiration windows (30m, 60m, 120m) paired with a "Freshness / Host Active" indicator (`JUST STARTED`, `ACTIVE`, `EXPIRING SOON`).
5. **Multi-Page Separation of Concerns:**
   - `index.html`: Focused, uncluttered directory feed with centered action buttons, categories, search, and room grid.
   - `openroom.html`: Dedicated OpenRoom manifesto, platform vision, and core stats overview.
   - `about.html`: Step-by-step room creation guide, Google Meet host setup instructions, and community guidelines.
6. **Strict Visual Craft:** Authentic 2001–2003 Apple Aqua styling, tactile beveled micro-tabs, and **strictly zero emojis and zero icons**.

---

## 2. Project File Structure

```text
hangout/
├── index.html              # Pure directory page (search, filters, room listings, modal)
├── openroom.html           # OpenRoom manifesto & platform story
├── about.html              # How it works, host knock guidance, & community rules
├── css/
│   ├── aqua-system.css     # Option 3 typography, Aqua gel buttons, micro-tabs, design tokens
│   ├── layout.css          # Tab navigation, centered action hero, directory grid, footer
│   └── components.css      # Grounded room cards, modal window chrome, form controls
├── js/
│   ├── config.js           # Supabase client URL & public anonymous key
│   ├── supabase.js         # Supabase client initialization (via CDN) & database methods
│   ├── app.js              # DOM bindings, search/filtering, modal controller, & mock data
│   ├── validation.js       # (Phase 3) Google Meet URL validation & input sanitization
│   └── room-manager.js     # (Phase 3/5) Token generation, SHA-256 hashing, deletion handler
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
    P2 --> P3["Phase 3: Room Creation & Meet Guidance"]
    P3 --> P4["Phase 4: Live Discovery & Polling"]
    P4 --> P5["Phase 5: Management & Abuse Shield"]
    P5 --> P6["Phase 6: QA & Deployment"]
```

---

### Phase 1: Project Setup, Multi-Page Layout & Aqua Design System (COMPLETED)

**Status:** Completed & Visually Verified  
**Deliverables:**
- Multi-page architecture separating directory (`index.html`), manifesto (`openroom.html`), and documentation (`about.html`).
- Centered, borderless two-button hero on directory page (**"Create a Room"** and **"Browse Directory"**).
- Option 3 Typography (**Lucida Grande / Plus Jakarta Sans**) applied across headlines, titles, status stamps, timestamps, and badges.
- Direction 2 **Apple Aqua Bevel / Platinum Micro-Tabs** (`.micro-tab-badge`) and tactile status stamps (`JUST STARTED`, `ACTIVE`, `EXPIRING SOON`).
- Grounded room cards with 1px borders, subtle 4px radius, and authentic early-2000s HTML/CSS feel.
- Interactive client-side prototype in `js/app.js` with instant category filtering, real-time search, and Mac OS X styled modal.
- Strictly **zero emojis and zero icons** throughout.

---

### Phase 2: Database Schema & Supabase Configuration (IN PROGRESS)

**Goal:** Configure PostgreSQL tables, Row Level Security (RLS) policies, and connect the frontend to Supabase via CDN.

#### Tasks:
1. **Supabase PostgreSQL Schema:**
   - **Table `rooms`:**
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
     - `room_id UUID REFERENCES public.rooms(id) ON DELETE CASCADE`
     - `reason VARCHAR(50) NOT NULL`
     - `details VARCHAR(255)`
     - `created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`
   - Indexes on `expires_at`, `created_at`, and `category`.
2. **Row Level Security (RLS) Policies:**
   - `rooms` SELECT: Public read for active listings only (`expires_at > NOW()`).
   - `rooms` INSERT: Public insert with column constraints.
   - `rooms` DELETE: Protected via `SECURITY DEFINER` stored procedure `delete_room_with_token(target_room_id, token_hash)`.
   - `reports` INSERT: Public insert; public read disabled.
3. **Client Configuration (`js/config.js` & `js/supabase.js`):**
   - Connect Supabase JS library via CDN script tag (`@supabase/supabase-js`).
   - Store public `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `js/config.js`.

---

### Phase 3: Room Creation Flow & Google Meet Knock Guidance

**Goal:** Implement real-time room publishing to Supabase with client-side SHA-256 token hashing and host knock guidance.

#### Tasks:
1. **Publish Form Validation (`js/validation.js`):**
   - Title <= 60 chars, Category in official 5, Description <= 160 chars.
   - Google Meet link regex: `^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$`
   - Honeypot bot protection field.
2. **Host Knock Guidance Notice:**
   - Clean guidance callout instructing hosts to enable *Quick Access* in Google Meet Host Controls.
3. **Secret Token Management Flow (`js/room-manager.js`):**
   - Generate `crypto.randomUUID()`.
   - Compute SHA-256 hash using Web Crypto API (`crypto.subtle.digest`).
   - Insert room record with hashed token into Supabase `rooms`.
   - Present publisher with one-time private deletion key/URL.

---

### Phase 4: Live Discovery, Real-time Querying & Freshness

**Goal:** Replace mock dataset with live queries from Supabase, category filters, and active pruning.

#### Tasks:
1. Fetch active rooms ordered by `created_at DESC`.
2. Category tab and search queries mapped to Supabase or client state cache.
3. Compute dynamic freshness badges (`JUST STARTED`, `ACTIVE`, `EXPIRING SOON`) based on `created_at` and `expires_at`.
4. Client-side 30s interval pruning expired listings automatically.

---

### Phase 5: Room Management, Reporting & Abuse Shield

**Goal:** Enable self-service room deletion via secret token and user reporting.

#### Tasks:
1. Parse URL query params (`?manage=TOKEN&id=ROOM_ID`) to show management banner.
2. Call `delete_room_with_token` RPC function on deletion confirmation.
3. Report room modal sending reason and details to Supabase `reports` table.
4. Auto-flagging logic for rooms exceeding report thresholds.

---

### Phase 6: Visual Polish, Cross-Device QA & Static Deployment

**Goal:** Final cross-browser testing and live static hosting deployment (Vercel / Cloudflare Pages / GitHub Pages).
