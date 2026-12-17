const fs = require("fs");
const path = require("path");

const GAME_META = {
  chess: {
    name: "Chess",
    desc: "Join this live 2-player Chess match on hngt — zero account needed.",
  },
  pong: {
    name: "Ping Pong",
    desc: "Jump into this live Ping Pong rally on hngt — zero account needed.",
  },
  ttt: {
    name: "Tic-Tac-Toe",
    desc: "Play a quick live Tic-Tac-Toe round on hngt — zero account needed.",
  },
  c4: {
    name: "Connect 4",
    desc: "Join this live Connect 4 table on hngt — zero account needed.",
  },
  tetris: {
    name: "Tetris",
    desc: "Join this live Tetris battle on hngt — zero account needed.",
  },
  bomber: {
    name: "Bomb Man",
    desc: "Jump into this live Bomb Man arena on hngt — zero account needed.",
  },
};

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function replaceMeta(html, { title, description, image, url, width = "1200", height = "630" }) {
  const safeTitle = escapeAttr(title);
  const safeDesc = escapeAttr(description);
  const safeImg = escapeAttr(image);
  const safeUrl = escapeAttr(url);

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);

  const setOrInject = (regex, tag) => {
    if (regex.test(out)) {
      out = out.replace(regex, tag);
    } else {
      out = out.replace(/<\/head>/i, `    ${tag}\n  </head>`);
    }
  };

  setOrInject(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+property="og:type"[^>]*>/i, `<meta property="og:type" content="website" />`);
  setOrInject(/<meta\s+property="og:site_name"[^>]*>/i, `<meta property="og:site_name" content="hngt" />`);
  setOrInject(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`);
  setOrInject(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`);
  setOrInject(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${safeImg}" />`);
  setOrInject(/<meta\s+property="og:image:width"[^>]*>/i, `<meta property="og:image:width" content="${width}" />`);
  setOrInject(/<meta\s+property="og:image:height"[^>]*>/i, `<meta property="og:image:height" content="${height}" />`);
  setOrInject(/<meta\s+name="twitter:card"[^>]*>/i, `<meta name="twitter:card" content="summary_large_image" />`);
  setOrInject(/<meta\s+name="twitter:url"[^>]*>/i, `<meta name="twitter:url" content="${safeUrl}" />`);
  setOrInject(/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  setOrInject(/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${safeImg}" />`);

  return out;
}

module.exports = function handler(req, res) {
  const mode = String((req.query && req.query.mode) || "game").toLowerCase();
  const host = (req.headers && req.headers.host) || "hangouttt.me";
  const proto = host.includes("localhost") || host.startsWith("127.") ? "http" : "https";
  const origin = `${proto}://${host}`;

  try {
    if (mode === "room") {
      const htmlPath = path.join(process.cwd(), "room.html");
      const rawHtml = fs.readFileSync(htmlPath, "utf8");
      const rawTitle = String((req.query && req.query.t) || "").trim().slice(0, 32);
      const rawCat = String((req.query && req.query.c) || "").trim().slice(0, 24);
      const slug = String((req.query && req.query.r) || "").trim().slice(0, 64);

      const title = rawTitle ? `${rawTitle} — Live Room on hngt` : "Join Live Video Room — hngt";
      const description = rawCat
        ? `Drop into this live ${rawCat} video hangout on hngt — zero account needed.`
        : "Drop into this instant zero-account live video room on hngt.";
      const url = slug ? `${origin}/room?r=${encodeURIComponent(slug)}` : `${origin}/room`;

      const html = replaceMeta(rawHtml, {
        title,
        description,
        image: `${origin}/assets/og-room.png`,
        url,
      });

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
      res.status(200).send(html);
      return;
    }

    // Default: Game invite link preview (/?game=c4&table=m-xxxxx)
    const htmlPath = path.join(process.cwd(), "index.html");
    const rawHtml = fs.readFileSync(htmlPath, "utf8");
    const gameKey = String((req.query && req.query.game) || "").toLowerCase();
    const table = String((req.query && req.query.table) || "").trim().slice(0, 24);
    const meta = GAME_META[gameKey];

    const title = meta ? `Play ${meta.name} — hngt` : "hngt Game Room — Play Live Mini-Games";
    const description = meta
      ? meta.desc
      : "Play Chess, Ping Pong, Connect 4, Tic-Tac-Toe, Tetris & Bomb Man live — zero account needed.";
    const url = meta
      ? `${origin}/?game=${encodeURIComponent(gameKey)}${table ? `&table=${encodeURIComponent(table)}` : ""}`
      : `${origin}/`;

    const html = replaceMeta(rawHtml, {
      title,
      description,
      image: `${origin}/assets/og-games.png`,
      url,
    });

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
    res.status(200).send(html);
  } catch (err) {
    res.status(500).send("Unable to render preview.");
  }
};
