# hngt (`hangouttt.me`)

A lightweight, zero-account public video hangout directory inspired by early 2001 desktop UI. Join, talk, and leave — no sign-up required.

![hngt Banner](assets/banner.png)

## Live Site

- **Main Directory:** [https://hangouttt.me/](https://hangouttt.me/)
- **Study Rooms:** [https://hangouttt.me/study-rooms](https://hangouttt.me/study-rooms)
- **Coding Rooms:** [https://hangouttt.me/coding-rooms](https://hangouttt.me/coding-rooms)
- **Group Video Rooms:** [https://hangouttt.me/random-rooms](https://hangouttt.me/random-rooms)

## Features

- **Zero Accounts:** Browse and join live public video rooms with no sign-up, passwords, or tracking.
- **Instant Embedded Rooms:** Launch peer-to-peer live video rooms directly inside hngt with real-time participant counts, or connect optional Google Meet rooms.
- **Private & Auto-Expiring Rooms:** Optional passcode protection, 15/30/45-minute durations, and evergreen community rooms.
- **Built-in Discovery & Moderation:** Category filters, live search, sorting, one-click Random Meet, community reporting, and automated abuse protection.

## Tech Stack

- **Frontend:** Vanilla HTML, CSS, and JavaScript (no build step required)
- **Backend / Realtime:** Supabase (PostgreSQL, Realtime Presence, RPC)
- **Serverless API:** Vercel Functions (`api/access.js`)
- **Video Rooms:** Self-hosted WebRTC (MiroTalk P2P) + optional Google Meet

## Project Structure

```text
├── api/                 # Vercel serverless endpoints (ban/access guard)
├── assets/              # Site icons, banners, and static media
├── css/                 # Design system, layout, and component stylesheets
├── js/                  # App logic, Supabase client, room manager, validation
├── index.html           # Main public directory
├── room.html            # Embedded live video room wrapper
├── hangout.html         # Direct room landing page
├── about.html           # About & FAQ page
├── privacy.html         # Privacy policy
└── vercel.json          # Routing & security headers
```

## Running Locally

Because the frontend uses vanilla HTML/CSS/JS, you can run it with any static server:

```bash
git clone https://github.com/kuroi17/hangout.git
cd hangout
npx serve .
```

Then open `http://localhost:3000` in your browser.

## Contributing

Contributions, bug reports, and feature ideas are welcome! Please read our [Contributing Guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## Author

Created and maintained by [@kuroi17](https://github.com/kuroi17).

## License & Brand Notice

- **Source Code:** Licensed under the [MIT License](LICENSE).
- **Brand & Visual Assets:** The `hngt` / `hangouttt.me` name, branding, visual identity, and media files in `assets/` remain **All Rights Reserved** and may not be reused to clone or impersonate the service without permission.
