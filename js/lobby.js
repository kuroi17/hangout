/**
 * hngt — Interactive 2D B&W Lobby Controller
 * Zero-DB ephemeral presence + click-to-move Broadcast + Notion-style doodle sketchpad.
 * Isolated on dedicated Realtime channel ("public:lobby:v1") to optimize Supabase free tier.
 */

(function () {
  "use strict";

  const PROFILE_STORAGE_KEY = "hngt_lobby_profile_v1";
  const LOBBY_CHANNEL_NAME = "public:lobby:v1";
  const FLOOR_BOUNDS = { minX: 12, maxX: 88, minY: 24, maxY: 84 };
  const MOVE_COOLDOWN_MS = 350;
  const PRESENCE_SYNC_DEBOUNCE_MS = 2800;
  const CHAT_COOLDOWN_MS = 2200;
  const BUBBLE_DURATION_MS = 7500;
  const MAX_CUSTOM_AVATAR_BYTES = 3800;
  const ROOMS_CACHE_TTL_MS = 30000;

  const PRESET_SOURCES = {
    "preset:bean": "assets/avatar-bean.png",
    "preset:headphones": "assets/avatar-headphones.png",
  };

  const SECONDARY_EVERGREEN_TITLES = new Set([
    "late night cram",
    "ship & chill",
    "random talk",
    "co-op lobby",
    "coffee & chat",
  ]);

  const EVERGREEN_VIBE_PROMPTS = {
    "quiet study": "mic off, cam optional — lock in",
    "coding sesh": "building or debugging — drop in",
    "say hi": "drop in & say hi — no pressure",
    "chill gaming": "looking for a duo or quick squad",
    "chill & chat": "study break — yap or unwind",
  };

  // DOM References
  const stageEl = document.getElementById("lobbyStage");
  const avatarsLayer = document.getElementById("lobbyAvatarsLayer");
  const lobbyCountText = document.getElementById("lobbyCountText");
  const editAvatarBtn = document.getElementById("editAvatarBtn");
  const chatForm = document.getElementById("lobbyChatForm");
  const chatInput = document.getElementById("lobbyChatInput");

  const zonePopover = document.getElementById("zonePopover");
  const zonePopoverTitle = document.getElementById("zonePopoverTitle");
  const zonePopoverList = document.getElementById("zonePopoverList");
  const zonePopoverClose = document.getElementById("zonePopoverClose");
  const zoneBrowseAllLink = document.getElementById("zoneBrowseAllLink");

  const avatarActionMenu = document.getElementById("avatarActionMenu");
  const avatarActionName = document.getElementById("avatarActionName");
  const avatarHideDoodleBtn = document.getElementById("avatarHideDoodleBtn");
  const avatarMuteBtn = document.getElementById("avatarMuteBtn");

  const setupModal = document.getElementById("avatarSetupModal");
  const setupForm = document.getElementById("avatarSetupForm");
  const avatarCloseDot = document.getElementById("avatarCloseDot");
  const avatarCancelBtn = document.getElementById("avatarCancelBtn");
  const avatarNameInput = document.getElementById("avatarNameInput");
  const presetBtns = Array.from(document.querySelectorAll(".avatar-preset-btn"));
  const sketchpadFrame = document.getElementById("sketchpadFrame");
  const sketchpadCanvas = document.getElementById("sketchpadCanvas");
  const sketchpadPlaceholder = document.getElementById("sketchpadPlaceholder");
  const toolDrawBtn = document.getElementById("toolDrawBtn");
  const toolEraseBtn = document.getElementById("toolEraseBtn");
  const toolClearBtn = document.getElementById("toolClearBtn");

  // Runtime State
  const state = {
    selfId: "",
    profile: null, // { name, avatar }
    selfPos: { x: 50, y: 58 },
    users: new Map(), // id -> { id, name, avatar, x, y, el, walkTimer, bubbleTimer }
    hiddenDoodles: new Set(),
    mutedUsers: new Set(),
    selectedActionUserId: null,
    channel: null,
    channelReady: false,
    supabaseClient: null,
    lastMoveSentAt: 0,
    lastChatSentAt: 0,
    presenceSyncTimer: null,
    roomsCache: { fetchedAt: 0, rooms: [] },
    activeZoneCategory: null,
    hasEnteredLobby: false,
  };

  // Sketchpad State
  const sketch = {
    ctx: sketchpadCanvas ? sketchpadCanvas.getContext("2d") : null,
    mode: "draw", // "draw" | "erase"
    isDrawing: false,
    hasStrokes: false,
    selectedSource: "preset:bean", // "preset:bean" | "preset:headphones" | "custom"
    lastPt: null,
  };

  // =========================================================================
  // Utilities
  // =========================================================================

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function escapeHTML(str) {
    if (!str) return "";
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function censorText(str) {
    const raw = (str || "").trim();
    if (
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.censorProfanity === "function"
    ) {
      return window.OpenRoomValidation.censorProfanity(raw);
    }
    return raw;
  }

  function randomGuestName() {
    const num = Math.floor(100 + Math.random() * 899);
    return `guest-${num}`;
  }

  function randomSpawnPos() {
    return {
      x: Math.round(36 + Math.random() * 28),
      y: Math.round(46 + Math.random() * 26),
    };
  }

  function isValidAvatarValue(val) {
    if (typeof val !== "string" || !val) return false;
    if (PRESET_SOURCES[val]) return true;
    return (
      (val.startsWith("data:image/png;base64,") ||
        val.startsWith("data:image/webp;base64,")) &&
      val.length <= MAX_CUSTOM_AVATAR_BYTES + 1200
    );
  }

  function resolveAvatarSrc(user) {
    if (!user) return PRESET_SOURCES["preset:bean"];
    if (state.hiddenDoodles.has(user.id)) {
      return PRESET_SOURCES["preset:bean"];
    }
    if (PRESET_SOURCES[user.avatar]) {
      return PRESET_SOURCES[user.avatar];
    }
    if (isValidAvatarValue(user.avatar)) {
      return user.avatar;
    }
    return PRESET_SOURCES["preset:bean"];
  }

  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !isValidAvatarValue(parsed.avatar)) return null;
      return {
        name: censorText(String(parsed.name || "")).slice(0, 14) || randomGuestName(),
        avatar: parsed.avatar,
      };
    } catch (e) {
      return null;
    }
  }

  function saveProfile(profile) {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch (e) {
      // Ignore private-mode storage failure
    }
  }

  async function resolveSelfId() {
    try {
      if (
        window.HngtGuard &&
        typeof window.HngtGuard.getIdentity === "function"
      ) {
        const idObj = await window.HngtGuard.getIdentity();
        if (idObj && idObj.deviceHash) {
          return "d-" + idObj.deviceHash.slice(0, 16);
        }
      }
    } catch (e) {
      // Fallback below
    }
    try {
      let sid = localStorage.getItem("hngt_lobby_sid_v1") || "";
      if (!sid) {
        sid = "l-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem("hngt_lobby_sid_v1", sid);
      }
      return sid;
    } catch (e) {
      return "l-" + Math.random().toString(36).slice(2, 10);
    }
  }

  function getSupabaseClient() {
    if (state.supabaseClient) return state.supabaseClient;
    if (
      window.OpenRoomDB &&
      typeof window.OpenRoomDB.getClient === "function"
    ) {
      state.supabaseClient = window.OpenRoomDB.getClient();
      if (state.supabaseClient) return state.supabaseClient;
    }
    const config = window.OPENROOM_CONFIG || window.HANGOUT_CONFIG;
    if (window.supabase && config && config.SUPABASE_URL && config.SUPABASE_ANON_KEY) {
      state.supabaseClient = window.supabase.createClient(
        config.SUPABASE_URL,
        config.SUPABASE_ANON_KEY
      );
      return state.supabaseClient;
    }
    return null;
  }

  // =========================================================================
  // Sketchpad (1-Bit B&W Draw Yourself)
  // =========================================================================

  function setSketchSelection(source) {
    sketch.selectedSource = source;
    presetBtns.forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.preset === source);
    });
    if (sketchpadFrame) {
      sketchpadFrame.classList.toggle("is-selected", source === "custom");
    }
  }

  function setSketchTool(mode) {
    sketch.mode = mode;
    if (toolDrawBtn) toolDrawBtn.classList.toggle("is-active", mode === "draw");
    if (toolEraseBtn) toolEraseBtn.classList.toggle("is-active", mode === "erase");
  }

  function clearSketchpad() {
    if (!sketch.ctx || !sketchpadCanvas) return;
    sketch.ctx.clearRect(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
    sketch.hasStrokes = false;
    if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = false;
  }

  function loadImageOntoSketchpad(dataUrl) {
    if (!sketch.ctx || !sketchpadCanvas || !dataUrl) return;
    const img = new Image();
    img.onload = () => {
      sketch.ctx.clearRect(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
      sketch.ctx.drawImage(img, 0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
      sketch.hasStrokes = true;
      if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = true;
    };
    img.src = dataUrl;
  }

  function getCanvasPoint(e) {
    const rect = sketchpadCanvas.getBoundingClientRect();
    const scaleX = sketchpadCanvas.width / rect.width;
    const scaleY = sketchpadCanvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function exportCompressedDoodle() {
    if (!sketchpadCanvas || !sketch.hasStrokes) return null;
    // Downscale to crisp 64x64 transparent B&W PNG/WebP (<= 3.8 KB)
    const sizes = [64, 48];
    for (const dim of sizes) {
      const tmp = document.createElement("canvas");
      tmp.width = dim;
      tmp.height = dim;
      const tctx = tmp.getContext("2d");
      if (!tctx) continue;
      tctx.drawImage(sketchpadCanvas, 0, 0, dim, dim);

      // Quantize to pure 1-bit black ink + transparent background for tiny payload
      const imgData = tctx.getImageData(0, 0, dim, dim);
      const d = imgData.data;
      let inkPixels = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 60) {
          d[i] = 17;
          d[i + 1] = 17;
          d[i + 2] = 17;
          d[i + 3] = 255;
          inkPixels += 1;
        } else {
          d[i + 3] = 0;
        }
      }
      if (inkPixels < 6) return null;
      tctx.putImageData(imgData, 0, 0);

      const webpUrl = tmp.toDataURL("image/webp", 0.72);
      if (webpUrl.startsWith("data:image/webp") && webpUrl.length <= MAX_CUSTOM_AVATAR_BYTES) {
        return webpUrl;
      }
      const pngUrl = tmp.toDataURL("image/png");
      if (pngUrl.length <= MAX_CUSTOM_AVATAR_BYTES) {
        return pngUrl;
      }
    }
    return null;
  }

  function setupSketchpad() {
    if (!sketchpadCanvas || !sketch.ctx) return;

    const ctx = sketch.ctx;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    sketchpadCanvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      sketchpadCanvas.setPointerCapture(e.pointerId);
      sketch.isDrawing = true;
      sketch.lastPt = getCanvasPoint(e);
      if (sketch.mode === "draw") {
        sketch.hasStrokes = true;
        if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = true;
        setSketchSelection("custom");
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "#111111";
        ctx.beginPath();
        ctx.arc(sketch.lastPt.x, sketch.lastPt.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(sketch.lastPt.x, sketch.lastPt.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    sketchpadCanvas.addEventListener("pointermove", (e) => {
      if (!sketch.isDrawing || !sketch.lastPt) return;
      e.preventDefault();
      const pt = getCanvasPoint(e);
      ctx.beginPath();
      ctx.moveTo(sketch.lastPt.x, sketch.lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      if (sketch.mode === "draw") {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = "#111111";
        ctx.lineWidth = 6.5;
      } else {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = 18;
      }
      ctx.stroke();
      sketch.lastPt = pt;
    });

    const endStroke = () => {
      sketch.isDrawing = false;
      sketch.lastPt = null;
      ctx.globalCompositeOperation = "source-over";
    };
    sketchpadCanvas.addEventListener("pointerup", endStroke);
    sketchpadCanvas.addEventListener("pointercancel", endStroke);

    presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        setSketchSelection(btn.dataset.preset || "preset:bean");
      });
    });

    if (toolDrawBtn) toolDrawBtn.addEventListener("click", () => setSketchTool("draw"));
    if (toolEraseBtn) toolEraseBtn.addEventListener("click", () => setSketchTool("erase"));
    if (toolClearBtn) {
      toolClearBtn.addEventListener("click", () => {
        clearSketchpad();
        if (sketch.selectedSource === "custom") {
          setSketchSelection("preset:bean");
        }
      });
    }
  }

  // =========================================================================
  // Avatar Modal Controller
  // =========================================================================

  function openAvatarModal() {
    if (!setupModal) return;
    if (state.profile) {
      if (avatarNameInput) {
        avatarNameInput.value = state.profile.name.startsWith("guest-")
          ? ""
          : state.profile.name;
        avatarNameInput.placeholder = state.profile.name;
      }
      if (PRESET_SOURCES[state.profile.avatar]) {
        setSketchSelection(state.profile.avatar);
      } else if (isValidAvatarValue(state.profile.avatar)) {
        setSketchSelection("custom");
        loadImageOntoSketchpad(state.profile.avatar);
      }
    } else if (avatarNameInput) {
      avatarNameInput.placeholder = randomGuestName();
    }
    setupModal.classList.add("is-open");
  }

  function closeAvatarModal(navigateBackIfFirst) {
    if (!setupModal) return;
    if (navigateBackIfFirst && !state.hasEnteredLobby) {
      window.location.href = "index.html";
      return;
    }
    setupModal.classList.remove("is-open");
  }

  function setupAvatarModal() {
    if (avatarCloseDot) {
      avatarCloseDot.addEventListener("click", () => closeAvatarModal(true));
    }
    if (avatarCancelBtn) {
      avatarCancelBtn.addEventListener("click", () => closeAvatarModal(true));
    }
    if (editAvatarBtn) {
      editAvatarBtn.addEventListener("click", () => openAvatarModal());
    }
    if (setupModal) {
      setupModal.addEventListener("click", (e) => {
        if (e.target === setupModal && state.hasEnteredLobby) {
          closeAvatarModal(false);
        }
      });
    }
    if (setupForm) {
      setupForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const rawName = avatarNameInput ? avatarNameInput.value.trim() : "";
        const fallbackName =
          (state.profile && state.profile.name) ||
          (avatarNameInput && avatarNameInput.placeholder) ||
          randomGuestName();
        const finalName = (censorText(rawName) || fallbackName).slice(0, 14);

        let finalAvatar = "preset:bean";
        if (sketch.selectedSource === "custom") {
          const exported = exportCompressedDoodle();
          finalAvatar = exported || "preset:bean";
        } else if (PRESET_SOURCES[sketch.selectedSource]) {
          finalAvatar = sketch.selectedSource;
        }

        state.profile = { name: finalName, avatar: finalAvatar };
        saveProfile(state.profile);
        state.hasEnteredLobby = true;
        closeAvatarModal(false);

        upsertAvatar(
          state.selfId,
          state.profile.name,
          state.profile.avatar,
          state.selfPos.x,
          state.selfPos.y,
          false
        );

        if (!state.channel) {
          connectLobbyRealtime();
        } else {
          trackSelfPresence();
        }
      });
    }
  }

  // =========================================================================
  // Avatars DOM + Speech Bubbles + Anti-Troll Menu
  // =========================================================================

  function updateLobbyCountBadge() {
    if (!lobbyCountText) return;
    const count = Math.max(1, state.users.size);
    lobbyCountText.textContent = `${count} in lobby`;
  }

  function upsertAvatar(id, name, avatar, x, y, animateMove) {
    if (!avatarsLayer || !id) return;
    const clampedX = clamp(Number(x) || 50, FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxX);
    const clampedY = clamp(Number(y) || 58, FLOOR_BOUNDS.minY, FLOOR_BOUNDS.maxY);
    const safeName = censorText(String(name || "guest")).slice(0, 14) || "guest";
    const safeAvatar = isValidAvatarValue(avatar) ? avatar : "preset:bean";

    let user = state.users.get(id);
    if (!user) {
      const el = document.createElement("div");
      el.className = "lobby-avatar" + (id === state.selfId ? " is-self" : "");
      el.dataset.userId = id;
      el.style.left = `${clampedX}%`;
      el.style.top = `${clampedY}%`;
      el.style.zIndex = String(10 + Math.round(clampedY));

      const spriteWrap = document.createElement("div");
      spriteWrap.className = "lobby-avatar-sprite-wrap";

      const img = document.createElement("img");
      img.className = "lobby-avatar-img";
      img.alt = safeName;

      const label = document.createElement("span");
      label.className = "lobby-avatar-name";
      label.textContent = safeName;

      spriteWrap.appendChild(img);
      el.appendChild(spriteWrap);
      el.appendChild(label);

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (id === state.selfId) {
          openAvatarModal();
        } else {
          openAvatarActionMenu(id, el);
        }
      });

      avatarsLayer.appendChild(el);
      user = {
        id,
        name: safeName,
        avatar: safeAvatar,
        x: clampedX,
        y: clampedY,
        el,
        imgEl: img,
        nameEl: label,
        walkTimer: null,
        bubbleEl: null,
        bubbleTimer: null,
      };
      state.users.set(id, user);
      img.src = resolveAvatarSrc(user);
      updateLobbyCountBadge();
      return;
    }

    // Update existing user metadata
    user.name = safeName;
    user.avatar = safeAvatar;
    if (user.nameEl) user.nameEl.textContent = safeName;
    if (user.imgEl) {
      const nextSrc = resolveAvatarSrc(user);
      if (user.imgEl.getAttribute("src") !== nextSrc) {
        user.imgEl.src = nextSrc;
      }
    }

    // Move smoothly if position changed
    const dx = clampedX - user.x;
    const dy = clampedY - user.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.5) {
      user.x = clampedX;
      user.y = clampedY;
      const walkMs = animateMove ? Math.round(clamp(dist * 16, 260, 1300)) : 0;
      user.el.style.setProperty("--walk-ms", `${walkMs}ms`);
      user.el.style.left = `${clampedX}%`;
      user.el.style.top = `${clampedY}%`;
      user.el.style.zIndex = String(10 + Math.round(clampedY));

      if (animateMove && walkMs > 0) {
        user.el.classList.add("is-walking");
        if (user.walkTimer) clearTimeout(user.walkTimer);
        user.walkTimer = setTimeout(() => {
          user.el.classList.remove("is-walking");
        }, walkMs);
      }
    }
  }

  function removeAvatar(id) {
    const user = state.users.get(id);
    if (!user) return;
    if (user.walkTimer) clearTimeout(user.walkTimer);
    if (user.bubbleTimer) clearTimeout(user.bubbleTimer);
    if (user.el && user.el.parentNode) user.el.parentNode.removeChild(user.el);
    state.users.delete(id);
    if (state.selectedActionUserId === id) closeAvatarActionMenu();
    updateLobbyCountBadge();
  }

  function showSpeechBubble(userId, rawText) {
    if (state.mutedUsers.has(userId)) return;
    const user = state.users.get(userId);
    if (!user || !user.el) return;
    const text = censorText(String(rawText || "")).slice(0, 80);
    if (!text) return;

    if (user.bubbleTimer) clearTimeout(user.bubbleTimer);
    if (user.bubbleEl && user.bubbleEl.parentNode) {
      user.bubbleEl.parentNode.removeChild(user.bubbleEl);
    }

    const bubble = document.createElement("div");
    bubble.className = "lobby-bubble";
    bubble.textContent = text;
    user.el.appendChild(bubble);
    user.bubbleEl = bubble;

    user.bubbleTimer = setTimeout(() => {
      bubble.classList.add("is-fading");
      setTimeout(() => {
        if (bubble.parentNode) bubble.parentNode.removeChild(bubble);
        if (user.bubbleEl === bubble) user.bubbleEl = null;
      }, 360);
    }, BUBBLE_DURATION_MS);
  }

  function spawnWalkRipple(xPct, yPct) {
    if (!stageEl) return;
    const dot = document.createElement("span");
    dot.className = "lobby-walk-ripple";
    dot.style.left = `${xPct}%`;
    dot.style.top = `${yPct}%`;
    stageEl.appendChild(dot);
    setTimeout(() => {
      if (dot.parentNode) dot.parentNode.removeChild(dot);
    }, 480);
  }

  function openAvatarActionMenu(userId, targetEl) {
    if (!avatarActionMenu || !stageEl) return;
    const user = state.users.get(userId);
    if (!user) return;
    state.selectedActionUserId = userId;
    if (avatarActionName) avatarActionName.textContent = user.name;
    if (avatarHideDoodleBtn) {
      avatarHideDoodleBtn.textContent = state.hiddenDoodles.has(userId)
        ? "show doodle"
        : "hide doodle";
    }
    if (avatarMuteBtn) {
      avatarMuteBtn.textContent = state.mutedUsers.has(userId)
        ? "unmute chat"
        : "mute chat";
    }
    const leftPct = clamp(user.x, 12, 74);
    const topPct = clamp(user.y - 16, 8, 72);
    avatarActionMenu.style.left = `${leftPct}%`;
    avatarActionMenu.style.top = `${topPct}%`;
    avatarActionMenu.hidden = false;
  }

  function closeAvatarActionMenu() {
    if (avatarActionMenu) avatarActionMenu.hidden = true;
    state.selectedActionUserId = null;
  }

  function setupAvatarActionMenu() {
    if (avatarHideDoodleBtn) {
      avatarHideDoodleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const uid = state.selectedActionUserId;
        if (!uid) return;
        if (state.hiddenDoodles.has(uid)) {
          state.hiddenDoodles.delete(uid);
        } else {
          state.hiddenDoodles.add(uid);
        }
        const user = state.users.get(uid);
        if (user && user.imgEl) user.imgEl.src = resolveAvatarSrc(user);
        closeAvatarActionMenu();
      });
    }
    if (avatarMuteBtn) {
      avatarMuteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const uid = state.selectedActionUserId;
        if (!uid) return;
        if (state.mutedUsers.has(uid)) {
          state.mutedUsers.delete(uid);
        } else {
          state.mutedUsers.add(uid);
          const user = state.users.get(uid);
          if (user && user.bubbleEl && user.bubbleEl.parentNode) {
            user.bubbleEl.parentNode.removeChild(user.bubbleEl);
            user.bubbleEl = null;
          }
        }
        closeAvatarActionMenu();
      });
    }
  }

  // =========================================================================
  // Supabase Realtime ("public:lobby:v1" — Ephemeral Presence + Broadcast)
  // =========================================================================

  function trackSelfPresence() {
    if (!state.channel || !state.profile) return;
    try {
      state.channel.track({
        id: state.selfId,
        name: state.profile.name,
        avatar: state.profile.avatar,
        x: Math.round(state.selfPos.x),
        y: Math.round(state.selfPos.y),
      });
    } catch (e) {
      // Ignore transient track error
    }
  }

  function schedulePresencePositionSync() {
    if (state.presenceSyncTimer) return;
    state.presenceSyncTimer = setTimeout(() => {
      state.presenceSyncTimer = null;
      trackSelfPresence();
    }, PRESENCE_SYNC_DEBOUNCE_MS);
  }

  function connectLobbyRealtime() {
    const db = getSupabaseClient();
    if (!db || !state.profile || state.channel) return;

    const channel = db.channel(LOBBY_CHANNEL_NAME, {
      config: {
        presence: { key: state.selfId },
        broadcast: { self: false },
      },
    });

    channel.on("presence", { event: "sync" }, () => {
      const pState = channel.presenceState() || {};
      const activeIds = new Set([state.selfId]);

      Object.keys(pState).forEach((key) => {
        const metas = pState[key];
        if (!Array.isArray(metas) || !metas.length) return;
        const meta = metas[metas.length - 1];
        if (!meta || !meta.id) return;
        activeIds.add(meta.id);
        if (meta.id === state.selfId) return;
        const existing = state.users.get(meta.id);
        upsertAvatar(
          meta.id,
          meta.name,
          meta.avatar,
          existing ? existing.x : meta.x,
          existing ? existing.y : meta.y,
          false
        );
      });

      // Remove departed avatars
      Array.from(state.users.keys()).forEach((uid) => {
        if (!activeIds.has(uid)) {
          removeAvatar(uid);
        }
      });
      updateLobbyCountBadge();
    });

    channel.on("broadcast", { event: "move" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      const existing = state.users.get(payload.id);
      if (!existing) return;
      upsertAvatar(
        existing.id,
        existing.name,
        existing.avatar,
        payload.x,
        payload.y,
        true
      );
    });

    channel.on("broadcast", { event: "chat" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      showSpeechBubble(payload.id, payload.text);
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        state.channelReady = true;
        trackSelfPresence();
      } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
        state.channelReady = false;
      }
    });

    state.channel = channel;
  }

  function disconnectLobbyRealtime() {
    state.channelReady = false;
    if (state.presenceSyncTimer) {
      clearTimeout(state.presenceSyncTimer);
      state.presenceSyncTimer = null;
    }
    if (state.channel && state.supabaseClient) {
      try {
        state.supabaseClient.removeChannel(state.channel);
      } catch (e) {
        // Ignore teardown error
      }
    }
    state.channel = null;
  }

  // =========================================================================
  // Stage Click-to-Walk & Chat Submission
  // =========================================================================

  function setupStageInteraction() {
    if (!stageEl) return;

    stageEl.addEventListener("click", (e) => {
      closeAvatarActionMenu();
      if (e.target.closest(".lobby-zone") || e.target.closest(".lobby-avatar")) {
        return;
      }
      closeZonePopover();
      if (!state.profile) {
        openAvatarModal();
        return;
      }

      const rect = stageEl.getBoundingClientRect();
      const xPct = clamp(((e.clientX - rect.left) / rect.width) * 100, FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxX);
      const yPct = clamp(((e.clientY - rect.top) / rect.height) * 100, FLOOR_BOUNDS.minY, FLOOR_BOUNDS.maxY);

      state.selfPos = { x: xPct, y: yPct };
      spawnWalkRipple(xPct, yPct);
      upsertAvatar(
        state.selfId,
        state.profile.name,
        state.profile.avatar,
        xPct,
        yPct,
        true
      );

      // Throttled broadcast (max 1 msg per 350ms -> protects Supabase Realtime free tier)
      const now = Date.now();
      if (state.channel && state.channelReady && now - state.lastMoveSentAt >= MOVE_COOLDOWN_MS) {
        state.lastMoveSentAt = now;
        state.channel.send({
          type: "broadcast",
          event: "move",
          payload: {
            id: state.selfId,
            x: Math.round(xPct),
            y: Math.round(yPct),
          },
        });
        schedulePresencePositionSync();
      }
    });

    if (chatForm && chatInput) {
      chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const now = Date.now();
        if (now - state.lastChatSentAt < CHAT_COOLDOWN_MS) return;

        const cleaned = censorText(chatInput.value).slice(0, 80);
        if (!cleaned) return;

        state.lastChatSentAt = now;
        chatInput.value = "";
        showSpeechBubble(state.selfId, cleaned);

        if (state.channel && state.channelReady) {
          state.channel.send({
            type: "broadcast",
            event: "chat",
            payload: { id: state.selfId, text: cleaned },
          });
        }
      });
    }
  }

  // =========================================================================
  // Interactive Furniture Zones -> Live Video Rooms Popover
  // =========================================================================

  function getEmbeddedRoomSlug(url) {
    if (typeof url !== "string") return null;
    const match = url.match(/hangouttt\.me\/room\?r=([a-z0-9][a-z0-9_-]{2,64})/i);
    if (match && match[1]) return match[1].toLowerCase();
    const miro = url.match(/(?:hngt-meet\.onrender\.com|p2p\.mirotalk\.com)\/join\/([a-z0-9][a-z0-9_-]{2,64})/i);
    return miro && miro[1] ? miro[1].toLowerCase() : null;
  }

  function getRoomHref(room) {
    if (room.is_locked) {
      return `index.html?room=${encodeURIComponent(room.id)}`;
    }
    const slug = getEmbeddedRoomSlug(room.meet_url);
    if (slug) {
      return `room.html?r=${encodeURIComponent(slug)}&t=${encodeURIComponent(room.title || "")}&c=${encodeURIComponent(room.category || "")}`;
    }
    return room.meet_url || "index.html";
  }

  async function fetchCachedRooms() {
    const now = Date.now();
    if (now - state.roomsCache.fetchedAt < ROOMS_CACHE_TTL_MS && state.roomsCache.rooms.length) {
      return state.roomsCache.rooms;
    }
    if (!window.OpenRoomDB || typeof window.OpenRoomDB.fetchActiveRooms !== "function") {
      return [];
    }
    const { data } = await window.OpenRoomDB.fetchActiveRooms("all");
    const rows = Array.isArray(data) ? data : [];
    state.roomsCache = { fetchedAt: now, rooms: rows };
    return rows;
  }

  function closeZonePopover() {
    if (zonePopover) zonePopover.hidden = true;
    state.activeZoneCategory = null;
    document.querySelectorAll(".lobby-zone.is-active").forEach((z) => {
      z.classList.remove("is-active");
    });
  }

  async function openZonePopover(category, zoneBtn) {
    if (!zonePopover || !zonePopoverList || !zonePopoverTitle) return;
    closeAvatarActionMenu();

    document.querySelectorAll(".lobby-zone.is-active").forEach((z) => {
      z.classList.remove("is-active");
    });
    if (zoneBtn) zoneBtn.classList.add("is-active");

    state.activeZoneCategory = category;
    zonePopoverTitle.textContent = category.toLowerCase();
    if (zoneBrowseAllLink) {
      zoneBrowseAllLink.href = `index.html?category=${encodeURIComponent(category)}`;
    }
    zonePopoverList.innerHTML = `<div class="zone-room-sub">loading rooms...</div>`;
    zonePopover.hidden = false;

    const allRooms = await fetchCachedRooms();
    const matching = allRooms
      .filter((r) => {
        if (r.category !== category) return false;
        const lowerTitle = (r.title || "").trim().toLowerCase();
        if (!r.description && SECONDARY_EVERGREEN_TITLES.has(lowerTitle)) {
          return false;
        }
        return true;
      })
      .slice(0, 4);

    if (!matching.length) {
      zonePopoverList.innerHTML = `<div class="zone-room-sub">no rooms open here yet — start one!</div>`;
      return;
    }

    zonePopoverList.innerHTML = matching
      .map((room) => {
        const title = escapeHTML(room.title || "live room");
        const lowerTitle = (room.title || "").trim().toLowerCase();
        const desc = escapeHTML(
          room.description || EVERGREEN_VIBE_PROMPTS[lowerTitle] || "open room"
        );
        const href = escapeHTML(getRoomHref(room));
        const targetAttr = room.is_locked ? "" : ` target="_blank" rel="noopener noreferrer"`;
        return `
          <div class="zone-room-row">
            <div class="zone-room-info">
              <div class="zone-room-title">${title}</div>
              <div class="zone-room-sub">${desc}</div>
            </div>
            <a href="${href}"${targetAttr} class="aqua-button aqua-button-blue zone-room-join">join</a>
          </div>
        `;
      })
      .join("");
  }

  function setupZones() {
    document.querySelectorAll(".lobby-zone").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cat = btn.dataset.zoneCategory || "Study Together";
        if (state.activeZoneCategory === cat && zonePopover && !zonePopover.hidden) {
          closeZonePopover();
        } else {
          openZonePopover(cat, btn);
        }
      });
    });

    if (zonePopoverClose) {
      zonePopoverClose.addEventListener("click", (e) => {
        e.stopPropagation();
        closeZonePopover();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeZonePopover();
        closeAvatarActionMenu();
        if (setupModal && setupModal.classList.contains("is-open") && state.hasEnteredLobby) {
          closeAvatarModal(false);
        }
      }
    });
  }

  // =========================================================================
  // Boot
  // =========================================================================

  async function init() {
    if (window.HngtGuard && typeof window.HngtGuard.checkAccess === "function") {
      const access = await window.HngtGuard.checkAccess();
      if (access && access.banned) return;
    }

    state.selfId = await resolveSelfId();
    state.selfPos = randomSpawnPos();

    setupSketchpad();
    setupAvatarModal();
    setupAvatarActionMenu();
    setupStageInteraction();
    setupZones();

    // Warm up room cache silently (single lightweight REST query)
    fetchCachedRooms();

    const saved = loadSavedProfile();
    if (saved) {
      state.profile = saved;
      state.hasEnteredLobby = true;
      upsertAvatar(
        state.selfId,
        saved.name,
        saved.avatar,
        state.selfPos.x,
        state.selfPos.y,
        false
      );
      if (!document.hidden) {
        connectLobbyRealtime();
      }
    } else {
      openAvatarModal();
    }

    // Conserve Supabase Realtime free-tier connections when tab is backgrounded
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        disconnectLobbyRealtime();
      } else if (state.hasEnteredLobby && state.profile) {
        connectLobbyRealtime();
      }
    });

    window.addEventListener("beforeunload", () => {
      disconnectLobbyRealtime();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
