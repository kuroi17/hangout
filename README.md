# hangout

A lightweight, zero-account public Google Meet directory designed with the classic 2001 Apple Mac OS X Aqua web portal aesthetic.

![hangout Banner](assets/banner.png)

---

## Overview

hangout is built for spontaneous, frictionless video co-working, study halls, coding sessions, and casual discussions. Most online meeting tools require accounts, profiles, algorithmic friend graphs, or complex onboarding. hangout strips all of that away:

- No passwords, usernames, phone numbers, or profiles.
- 1-click automated Google Meet space creation powered by Google Identity Services and Google Calendar API.
- Ephemeral listings that automatically expire in 30, 60, or 120 minutes to prevent dead rooms.
- Cryptographic SHA-256 private management keys generated in your browser so hosts retain deletion power without an account.
- Real-time live room synchronization powered by Supabase Realtime channels.
- Authentic March 2001 Apple web design system with Aqua gel buttons, pinstripe headers, and Lucida Grande typography.

---

## Key Features

### 1. Zero Accounts, Pure Drop-In
Anyone can browse active meetings or publish a new room without registering. Participants join Google Meet calls directly in their browser.

### 2. Automated Google Meet Integration
Publishers do not need to manually create a meeting in another tab, copy links, or configure calendar events. Clicking "Publish & Launch Meet" triggers Google OAuth via Google Identity Services, creates an instant conference with Google Calendar API, and launches the room in a new browser tab.

### 3. Anti-Ghost Town Lifecycles
Rooms are transient by design. Each listing is assigned a lifespan (30 minutes, 60 minutes, or 120 minutes). The client-side directory actively calculates dynamic freshness indicators:
- `JUST STARTED`: Posted within the last 10 minutes.
- `ACTIVE`: Active with sufficient time remaining.
- `EXPIRING SOON`: Less than 15 minutes before listing expiration.
Expired rooms are automatically pruned in real time.

### 4. Hashed Host Deletion Keys
When a host publishes a meeting, the browser uses the native Web Crypto API to generate a cryptographically secure random token and compute its SHA-256 hash. The database stores only the hash. The host receives a private URL (`?manage=TOKEN&id=ID`) allowing them to terminate the listing early at any time without authentication.

### 5. Multi-Layer Abuse Shield
- Category constraints and strict character limits.
- Client and database validation enforcing official `https://meet.google.com/xxx-xxxx-xxx` formats.
- Hidden anti-spam honeypot fields.
- Duplicate active room rejection to prevent meeting link spam.
- Integrated reporting dialog connected directly to Supabase audit tables.

---

## Architecture & Technology Stack

| Component | Technology | Role |
|---|---|---|
| **Frontend** | Semantic HTML5 & CSS3 | Apple 2001 Aqua theme, pinstripe headers, brushed metal banners |
| **Typography** | Lucida Grande / Plus Jakarta Sans | Classic Mac OS X system font fallback stack |
| **Logic** | Vanilla JavaScript (ES6 Modules) | Zero frontend dependencies, fast load times, modular architecture |
| **Cryptography** | Web Crypto API (`crypto.subtle`) | Client-side SHA-256 hashing for host management tokens |
| **Database** | Supabase (PostgreSQL 15) | Relational storage for rooms, expiration indexes, and reports |
| **Realtime** | Supabase Realtime WebSockets | Live directory updates across all connected browsers |
| **Conferencing** | Google Identity Services (GIS) & Google Calendar API | Automated Google Meet space provisioning |
| **Hosting** | Vercel | Global edge CDN deployment |

---

## Project Structure

```
hangout/
├── index.html              # Main public directory & meeting discovery page
├── hangout.html            # Feature overview (Apple March 2001 layout)
├── about.html              # Documentation, host tips, and community guidelines
├── css/
│   ├── aqua-system.css     # Aqua button gradients, pill badges, and form controls
│   ├── layout.css          # Page grid, header tabs, and responsive containers
│   └── components.css      # Cards, modals, titlebars, and window chrome
├── js/
│   ├── config.js           # Client configuration (Supabase & Google Client ID)
│   ├── google-meet.js      # GIS token client & Calendar conference integration
│   ├── supabase.js         # Supabase client, queries, and Realtime subscription
│   ├── validation.js       # Client validation, honeypot check, and XSS sanitization
│   ├── room-manager.js     # Token generation, SHA-256 hashing, and publishing flow
│   └── app.js              # Application controller, modal triggers, and auto-pruning
└── assets/                 # Vintage hardware imagery (monitor, floppy, phone, clock, lock)
```

---

## Local Setup & Development

### 1. Clone the Repository
```bash
git clone https://github.com/kuroi17/hangout.git
cd hangout
```

### 2. Configure Environment Constants
Open `js/config.js` and verify your credentials:
```javascript
window.OPENROOM_CONFIG = {
  APP_URL: "https://hangout-indol-xi.vercel.app",
  SUPABASE_URL: "https://your-project.supabase.co",
  SUPABASE_ANON_KEY: "your-anon-key",
  GOOGLE_CLIENT_ID: "your-client-id.apps.googleusercontent.com"
};
window.HANGOUT_CONFIG = window.OPENROOM_CONFIG;
```

### 3. Run Locally
Because the application uses standard Web APIs, you can run it using any static HTTP server:
```bash
# Using VS Code Live Server extension:
# Right-click index.html -> Open with Live Server (port 5500)

# Or using Python:
python -m http.server 5500
```
Open `http://127.0.0.1:5500` in your web browser.

---

## Production Deployment

The project is configured for static hosting with Vercel:

```bash
vercel --prod
```

Live Production URL: [https://hangout-indol-xi.vercel.app](https://hangout-indol-xi.vercel.app)

---

## Security & Privacy Standards

- **Zero Data Collection:** hangout does not collect or store user emails, names, or passwords.
- **External Video Pipeline:** Audio and video streams flow exclusively through Google Meet's encrypted infrastructure. hangout never intercepts or captures meeting media.
- **One-Way Token Hashing:** Management keys exist only in the host's private link; only SHA-256 hashes are recorded in the database.
- **Auto-Purging Storage:** Expired room records are automatically filtered and pruned.

---

## Author

Created and maintained by [kuroi17](https://github.com/kuroi17).

---

## License

MIT License. Copyright 2001-2003 hangout Directory.
