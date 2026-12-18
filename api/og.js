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

function readTemplate(filename) {
  const candidates = [
    path.join(process.cwd(), filename),
    path.join(__dirname, "..", filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  }
  throw new Error(`Template not found: ${filename}`);
}

function replaceMeta(html, { title, description, image, imageAlt, url, width = "1200", height = "630" }) {
  const safeTitle = escapeAttr(title);
  const safeDesc = escapeAttr(description);
  const safeImg = escapeAttr(image);
  const safeAlt = escapeAttr(imageAlt || title);
  const safeUrl = escapeAttr(url);

  let out = html;

  // Ensure relative CSS/JS/asset URLs always resolve from root even on /play/... or /meet/...
  if (!/<base\s/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n    <base href="/" />`);
  }

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);

  const setOrInject = (regex, tag) => {
    if (regex.test(out)) {
      out = out.replace(regex, tag);
    } else {
      out = out.replace(/<\/head>/i, `    ${tag}\n  </head>`);
    }
  };

  setOrInject(/<link\s+rel="canonical"[^>]*>/i, `<link rel="canonical" href="${safeUrl}" />`);
  setOrInject(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+property="og:type"[^>]*>/i, `<meta property="og:type" content="website" />`);
  setOrInject(/<meta\s+property="og:site_name"[^>]*>/i, `<meta property="og:site_name" content="hngt" />`);
  setOrInject(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`);
  setOrInject(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`);
  setOrInject(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${safeImg}" />`);
  setOrInject(/<meta\s+property="og:image:type"[^>]*>/i, `<meta property="og:image:type" content="image/png" />`);
  setOrInject(/<meta\s+property="og:image:width"[^>]*>/i, `<meta property="og:image:width" content="${width}" />`);
  setOrInject(/<meta\s+property="og:image:height"[^>]*>/i, `<meta property="og:image:height" content="${height}" />`);
  setOrInject(/<meta\s+property="og:image:alt"[^>]*>/i, `<meta property="og:image:alt" content="${safeAlt}" />`);
  setOrInject(/<meta\s+name="twitter:card"[^>]*>/i, `<meta name="twitter:card" content="summary_large_image" />`);
  setOrInject(/<meta\s+name="twitter:url"[^>]*>/i, `<meta name="twitter:url" content="${safeUrl}" />`);
  setOrInject(/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  setOrInject(/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
  setOrInject(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${safeImg}" />`);

  return out;
}

module.exports = function handler(req, res) {
  const mode = String((req.query && req.query.mode) || "game").toLowerCase();
  const forwardedHost = req.headers && req.headers["x-forwarded-host"];
  const host = String(forwardedHost || (req.headers && req.headers.host) || "hangouttt.me").split(",")[0].trim();
  const proto = host.includes("localhost") || host.startsWith("127.") ? "http" : "https";
  const origin = `${proto}://${host}`;

  try {
    if (mode === "room") {
      const rawHtml = readTemplate("room.html");
      const rawTitle = String((req.query && req.query.t) || "").trim().slice(0, 48);
      const rawCat = String((req.query && req.query.c) || "").trim().slice(0, 28);
      const slug = String((req.query && req.query.r) || "").trim().slice(0, 64);

      const title = rawTitle ? `${rawTitle} — Live Room on hngt` : "Join Live Video Room — hngt";
      const description = rawCat
        ? `Drop into this live ${rawCat} video hangout on hngt — zero account needed.`
        : "Drop into this instant zero-account live video room on hngt.";
      const url = slug ? `${origin}/meet/${encodeURIComponent(slug)}` : `${origin}/room`;

      const html = replaceMeta(rawHtml, {
        title,
        description,
        image: `${origin}/assets/og-room.png`,
        imageAlt: title,
        url,
      });

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
      res.status(200).send(html);
      return;
    }

    // Default: Game Room / specific Game invite (/play, /play/chess, /play/chess/m-xxxxx)
    const rawHtml = readTemplate("index.html");
    const gameKey = String((req.query && req.query.game) || "").toLowerCase();
    const table = String((req.query && req.query.table) || "").trim().slice(0, 24);
    const meta = GAME_META[gameKey];

    const title = meta ? `Play ${meta.name} — hngt` : "hngt Game Room — Play Live Mini-Games";
    const description = meta
      ? meta.desc
      : "Play Chess, Ping Pong, Connect 4, Tic-Tac-Toe, Tetris & Bomb Man live — zero account needed.";
    const url = meta
      ? `${origin}/play/${encodeURIComponent(gameKey)}${table ? `/${encodeURIComponent(table)}` : ""}`
      : `${origin}/play`;

    const html = replaceMeta(rawHtml, {
      title,
      description,
      image: `${origin}/assets/og-games.png`,
      imageAlt: title,
      url,
    });

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
    res.status(200).send(html);
  } catch (err) {
    res.status(500).send("Unable to render preview.");
  }
};
