const crypto = require("crypto");

const SUPABASE_URL =
  process.env.SUPABASE_URL || "https://ysfvlehhyhompcsrjjut.supabase.co";
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZnZsZWhoeWhvbXBjc3JqanV0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwMTY5NTYsImV4cCI6MjEwODU5Mjk1Nn0.Tmktd3ZoiN8kqT27GlD3HMM3DwjIFlO9GIBYBNCcmdo";
const BAN_HASH_SALT = process.env.BAN_HASH_SALT || "hngt-ip-ban-salt-v1";

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || "";
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  let deviceHash = null;
  if (req.method === "POST") {
    try {
      const body =
        typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      if (
        typeof body.deviceHash === "string" &&
        /^[a-f0-9]{64}$/i.test(body.deviceHash)
      ) {
        deviceHash = body.deviceHash.toLowerCase();
      }
    } catch (e) {
      // Ignore malformed body
    }
  }

  const rawIp = getClientIp(req);
  const ipHash = rawIp ? sha256(`${rawIp}:${BAN_HASH_SALT}`) : null;

  try {
    const rpcRes = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/check_client_ban`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_ip_hash: ipHash,
          p_device_hash: deviceHash,
        }),
      },
    );

    if (!rpcRes.ok) {
      return res.status(200).json({ banned: false, ipHash });
    }

    const data = await rpcRes.json();
    return res.status(200).json({
      banned: Boolean(data && data.banned),
      reason: (data && data.reason) || null,
      strikeCount: (data && data.strike_count) || 0,
      expiresAt: (data && data.expires_at) || null,
      ipHash,
    });
  } catch (err) {
    // Fail-open so normal visitors are never blocked on transient RPC errors
    return res.status(200).json({ banned: false, ipHash });
  }
};
