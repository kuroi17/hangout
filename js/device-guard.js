/**
 * hngt — Lightweight Device Fingerprint & IP/Device Ban Guard
 * Computes a salted SHA-256 device hash, checks /api/access (with DB fallback),
 * and displays a minimal 2001 Mac restriction notice if temporarily banned.
 */

(function () {
  "use strict";

  const DEVICE_TOKEN_KEY = "hngt_device_seed_v1";
  let cachedIdentity = { ipHash: null, deviceHash: null };
  let cachedAccessPromise = null;

  async function sha256Hex(input) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function getCanvasSignature() {
    try {
      const c = document.createElement("canvas");
      c.width = 180;
      c.height = 32;
      const ctx = c.getContext("2d");
      if (!ctx) return "no-canvas";
      ctx.textBaseline = "top";
      ctx.font = "14px sans-serif";
      ctx.fillStyle = "#111";
      ctx.fillText("hngt-fp-v1", 2, 2);
      return c.toDataURL().slice(-48);
    } catch (e) {
      return "no-canvas";
    }
  }

  async function computeDeviceHash() {
    if (cachedIdentity.deviceHash) return cachedIdentity.deviceHash;

    let seed = "";
    try {
      seed = window.localStorage.getItem(DEVICE_TOKEN_KEY) || "";
      if (!seed) {
        const bytes = new Uint8Array(12);
        if (window.crypto && window.crypto.getRandomValues) {
          window.crypto.getRandomValues(bytes);
        }
        seed = Array.from(bytes)
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        window.localStorage.setItem(DEVICE_TOKEN_KEY, seed);
      }
    } catch (e) {
      seed = "ephemeral";
    }

    const signals = [
      navigator.platform || "",
      navigator.language || "",
      String(navigator.hardwareConcurrency || ""),
      `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
      Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      getCanvasSignature(),
      seed,
    ].join("|");

    try {
      cachedIdentity.deviceHash = await sha256Hex(signals);
    } catch (e) {
      cachedIdentity.deviceHash = null;
    }
    return cachedIdentity.deviceHash;
  }

  function formatRemaining(expiresAtIso) {
    if (!expiresAtIso) return "";
    const diffMs = Math.max(0, new Date(expiresAtIso).getTime() - Date.now());
    const totalMins = Math.ceil(diffMs / 60000);
    if (totalMins < 60) return `${totalMins}m remaining`;
    const hours = Math.floor(totalMins / 60);
    if (hours < 24) return `${hours}h ${totalMins % 60}m remaining`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h remaining`;
  }

  function renderBanOverlay(banInfo) {
    if (document.getElementById("hngtBanOverlay")) return;
    const remaining = formatRemaining(banInfo && banInfo.expiresAt);
    const reason =
      (banInfo && banInfo.reason) || "multiple community reports";

    const overlay = document.createElement("div");
    overlay.id = "hngtBanOverlay";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:rgba(240,240,242,0.92);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:var(--font-sans,sans-serif);";

    overlay.innerHTML = `
      <div style="width:100%;max-width:400px;background:#ffffff;border:1px solid #a8a8ad;border-radius:8px;box-shadow:0 18px 48px rgba(0,0,0,0.18);overflow:hidden;">
        <div style="height:36px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(180deg,#f3f3f4 0%,#dcdcdf 100%);border-bottom:1px solid #b0b0b6;">
          <div style="display:flex;gap:6px;">
            <span style="width:10px;height:10px;border-radius:50%;background:#ff5f56;border:1px solid #e0443e;"></span>
            <span style="width:10px;height:10px;border-radius:50%;background:#ffbd2e;border:1px solid #dea123;"></span>
            <span style="width:10px;height:10px;border-radius:50%;background:#27c93f;border:1px solid #1aab29;"></span>
          </div>
          <span style="font-size:12px;font-weight:700;color:#111111;">access restricted</span>
          <span style="width:36px;"></span>
        </div>
        <div style="padding:18px 20px;font-size:12.5px;line-height:1.5;color:#222222;">
          <p style="margin:0 0 8px 0;font-weight:700;color:#a8071a;">your access to hngt is temporarily restricted.</p>
          <p style="margin:0 0 8px 0;color:#4a4a4a;">reason: ${String(reason).replace(/</g, "&lt;")}</p>
          ${remaining ? `<p style="margin:0;font-size:11.5px;color:#666666;">${remaining}</p>` : ""}
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
  }

  async function checkAccess() {
    if (cachedAccessPromise) return cachedAccessPromise;

    cachedAccessPromise = (async () => {
      const deviceHash = await computeDeviceHash();

      // Primary check via Vercel serverless /api/access (hashes server-side IP + deviceHash)
      try {
        const res = await fetch("/api/access", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deviceHash }),
        });

        if (res.ok) {
          const data = await res.json();
          if (data && data.ipHash) cachedIdentity.ipHash = data.ipHash;
          const result = {
            banned: Boolean(data && data.banned),
            reason: (data && data.reason) || null,
            expiresAt: (data && data.expiresAt) || null,
            ipHash: cachedIdentity.ipHash,
            deviceHash,
          };
          if (result.banned) renderBanOverlay(result);
          return result;
        }
      } catch (e) {
        // Static local dev server without /api/access: fall back to direct deviceHash RPC
      }

      if (
        deviceHash &&
        window.OpenRoomDB &&
        typeof window.OpenRoomDB.checkClientBan === "function"
      ) {
        try {
          const rpc = await window.OpenRoomDB.checkClientBan(null, deviceHash);
          if (rpc && rpc.banned) {
            const result = {
              banned: true,
              reason: rpc.reason || null,
              expiresAt: rpc.expires_at || null,
              ipHash: null,
              deviceHash,
            };
            renderBanOverlay(result);
            return result;
          }
        } catch (e) {
          // Ignore fallback errors
        }
      }

      return {
        banned: false,
        reason: null,
        expiresAt: null,
        ipHash: cachedIdentity.ipHash,
        deviceHash,
      };
    })();

    return cachedAccessPromise;
  }

  window.HngtGuard = {
    checkAccess,
    computeDeviceHash,
    getIdentity() {
      return { ...cachedIdentity };
    },
    renderBanOverlay,
  };
})();
