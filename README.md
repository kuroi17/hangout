# hngt (`hangouttt.me`)

A free, zero-login browser hangout inspired by early 2001 Mac OS X Aqua UI and Notion-style hand-drawn doodles. Sketch an avatar, walk into a shared room, play live multiplayer mini-games, or join open study and video rooms — join, talk, and leave with zero accounts or downloads.

![hngt Banner](assets/banner.png)

## Live Site

- **Interactive Doodle Lobby & Games:** [https://hangouttt.me/](https://hangouttt.me/)
- **Live Video Room Directory:** [https://hangouttt.me/directory](https://hangouttt.me/directory)
- **Game Room:** [https://hangouttt.me/play](https://hangouttt.me/play)
- **Study Rooms:** [https://hangouttt.me/study-rooms](https://hangouttt.me/study-rooms)

## Features

- **Zero Accounts, Instant Drop-In:** Pick a preset Notion-style doodle avatar or draw your own on the sketchpad and walk straight into the lobby in seconds.
- **6 Real-Time Multiplayer Mini-Games:** Play **Tetris**, **Bomb Man**, **Chess**, **Ping Pong**, **Connect 4**, and **Tic-Tac-Toe** live with other visitors (2P via Supabase Broadcast) or solo against built-in bots.
- **Open Video & Study Rooms:** Browse or create instant public/passcode-protected rooms for studying, music & chill, gaming, and casual chat.
- **Multi-Layer Client & Community Safety:**
  - **47.5 KB In-Browser CNN (`js/doodle-guard.js` + `assets/doodle-guard.bin`):** Pure vanilla JS neural network trained on open-source QuickDraw data that checks custom avatar sketches locally in ~40ms before they enter the lobby (zero cloud APIs, zero TF.js bloat).
  - **Chat Profanity & Link Filters, Community Avatar Flagging, Room Reporting, and Passcode-Protected Rooms.**
- **Light & Dark Mode + Ambient Jazz BGM:** Full 2001 Aqua aesthetic in both Light and Dark mode with toggleable background music and sound effects.

## Tech Stack

- **Frontend:** Vanilla HTML, CSS, and JavaScript (no framework, no build step)
- **Realtime & Persistence:** Supabase (Realtime Broadcast + Presence for zero-DB lobby movement & games, PostgreSQL + RLS for room listings)
- **Serverless API:** Vercel Functions (`api/og.js`, `api/access.js`)
- **Video Rooms:** Self-hosted WebRTC (MiroTalk P2P) + optional Google Meet links
- **Client-Side Moderation:** Custom 3-layer BatchNorm-fused CNN (`scripts/train_doodle_guard.py`)

## Project Structure

```text
├── api/                 # Vercel serverless endpoints (dynamic OG tags, ban/access guard)
├── assets/              # Logos, icons, doodle avatars, room artwork, BGM, doodle-guard.bin
├── css/                 # 2001 Aqua design system, lobby, mini-games, dark mode stylesheets
├── js/                  # Lobby engine, multiplayer mini-games, doodle guard, room directory
├── scripts/             # Reproducible CNN training script for doodle-guard.bin
├── index.html           # Interactive virtual doodle lobby & games room
├── directory.html       # Public video & study room directory
├── room.html            # Embedded live video room wrapper
├── hangout.html         # Product overview page
├── about.html           # How hngt works & community guidelines
├── privacy.html         # Privacy policy
└── vercel.json          # Clean URLs, OG rewrites, redirects & security headers
```

## Running Locally

Because the frontend uses vanilla HTML/CSS/JS, run it with any static server:

```bash
git clone https://github.com/kuroi17/hangout.git
cd hangout
npx serve .
```

Then open `http://localhost:3000` in your browser.

## Contributing

Contributions, bug reports, and mini-game ideas are welcome! Please read our [Contributing Guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## Author

Created and maintained by [@kuroi17](https://github.com/kuroi17).

## License & Brand Notice

- **Source Code:** Licensed under the [MIT License](LICENSE).
- **Brand & Visual Assets:** The `hngt` / `hangouttt.me` name, branding, visual identity, and media files in `assets/` remain **All Rights Reserved** and may not be reused to clone or impersonate the service without permission.
