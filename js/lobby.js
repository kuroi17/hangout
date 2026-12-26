/**
 * hngt — Interactive 2D B&W Lobby Controller
 * Zero-DB ephemeral presence + click/WASD movement + right chat panel + 1-click video room invites
 * + live furniture occupancy badges + hover-to-flag moderation + 3-min chat auto-vanish + Mac OS SFX.
 */

(function () {
  "use strict";

  const PROFILE_STORAGE_KEY = "hngt_lobby_profile_v1";
  const SKETCH_HD_STORAGE_KEY = "hngt_lobby_sketch_hd_v1";
  const SFX_MUTE_KEY = "hngt_lobby_sfx_muted_v1";
  const BGM_MUTE_KEY = "hngt_lobby_bgm_muted_v1";
  const LOBBY_CHANNEL_NAME = "public:lobby:v1";
  const FLOOR_BOUNDS = { minX: 12, maxX: 88, minY: 24, maxY: 84 };
  const MOVE_COOLDOWN_MS = 180;
  const PRESENCE_SYNC_DEBOUNCE_MS = 2200;
  const HIDDEN_DISCONNECT_GRACE_MS = 75000; // 75s grace so Alt-Tab & quick tab switches stay live
  const CHAT_COOLDOWN_MS = 1000;
  const INVITE_COOLDOWN_MS = 6000;
  const BUBBLE_DURATION_MS = 7500;
  const CHAT_VANISH_MS = 3 * 60 * 1000; // 3 minutes auto-vanish in chat panel
  const MAX_CHAT_CHARS = 55;
  const MAX_CUSTOM_AVATAR_BYTES = 2200; // Guaranteed safely under Supabase Presence payload cap
  const ROOMS_CACHE_TTL_MS = 30000;
  const MAX_CHAT_HISTORY = 40;
  const KEY_WALK_SPEED = 27;

  const PRESET_LIST = [
    { key: "preset:bean", src: "assets/avatar-bean.png", alt: "Sweater buddy" },
    { key: "preset:headphones", src: "assets/avatar-headphones.png", alt: "Headphones buddy" },
    { key: "preset:matcha", src: "assets/avatar-matcha.png", alt: "Matcha hoodie buddy" },
    { key: "preset:beanie", src: "assets/avatar-beanie.png", alt: "Beanie buddy" },
    { key: "preset:cap", src: "assets/avatar-cap.png", alt: "Night owl buddy" },
  ];

  const PRESET_SOURCES = PRESET_LIST.reduce((acc, item) => {
    acc[item.key] = item.src;
    return acc;
  }, {});

  const REACTION_SOURCES = {
    wave: "assets/emoji-wave.png",
    heart: "assets/emoji-heart.png",
    music: "assets/emoji-music.png",
    zzz: "assets/emoji-zzz.png",
    tree: "assets/emoji-tree.svg",
  };

  const REACTION_KEYS = {
    "1": "wave",
    "2": "heart",
    "3": "music",
    "4": "zzz",
    "5": "tree",
  };

  const REACTION_COOLDOWN_MS = 1400;

  // Cozy furniture seating spots -> gentle snap + 1-word status pill
  const SEAT_SPOTS = [
    { x: 22, y: 36, status: "studying", radius: 11 },
    { x: 78, y: 36, status: "vibing", radius: 11 },
    { x: 24, y: 68, status: "chilling", radius: 11 },
    { x: 77, y: 69, status: "gaming", radius: 11 },
  ];

  const SECONDARY_EVERGREEN_TITLES = new Set([
    "late night cram",
    "ship & chill",
    "say hi",
    "random talk",
    "co-op lobby",
    "coffee & chat",
  ]);

  const EVERGREEN_VIBE_PROMPTS = {
    "quiet study": "mic off, cam optional — lock in",
    "music & chill": "share playlists, study tunes, or vibe",
    "coding sesh": "share playlists, study tunes, or vibe",
    "chill gaming": "looking for a duo or quick squad",
    "chill & chat": "drop in, yap, or meet new people",
  };

  function normalizeRoomCategory(cat) {
    if (
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.normalizeCategory === "function"
    ) {
      return window.OpenRoomValidation.normalizeCategory(cat);
    }
    if (cat === "Coding Buddies") return "Music & Chill";
    if (cat === "Casual Conversations" || cat === "Meet New People") {
      return "Casual Chat";
    }
    return cat;
  }

  const FLAG_ICON_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>`;

  // DOM References
  const stageEl = document.getElementById("lobbyStage");
  const avatarsLayer = document.getElementById("lobbyAvatarsLayer");
  const lobbyCountText = document.getElementById("lobbyCountText");
  const lobbyRoomSwitch = document.getElementById("lobbyRoomSwitch");
  const roomCountLounge = document.getElementById("roomCountLounge");
  const roomCountGames = document.getElementById("roomCountGames");
  const shareDoodleBtn = document.getElementById("shareDoodleBtn");
  const editAvatarBtn = document.getElementById("editAvatarBtn");
  const sfxToggleBtn = document.getElementById("sfxToggleBtn");
  const sfxIconOn = document.getElementById("sfxIconOn");
  const sfxIconOff = document.getElementById("sfxIconOff");
  const reactionBarEl = document.getElementById("lobbyReactionBar");
  const chatMessagesEl = document.getElementById("lobbyChatMessages");
  const chatEmptyEl = document.getElementById("lobbyChatEmpty");
  const chatForm = document.getElementById("lobbyChatForm");
  const chatInput = document.getElementById("lobbyChatInput");

  const inviteBtn = document.getElementById("lobbyInviteBtn");
  const inviteIconVideo = document.getElementById("inviteIconVideo");
  const inviteIconGame = document.getElementById("inviteIconGame");
  const invitePopover = document.getElementById("invitePopover");
  const invitePopoverTitle = document.getElementById("invitePopoverTitle");
  const inviteVideoSection = document.getElementById("inviteVideoSection");
  const inviteGameSection = document.getElementById("inviteGameSection");
  const invitePopoverClose = document.getElementById("invitePopoverClose");
  const inviteInstantToggleBtn = document.getElementById("inviteInstantToggleBtn");
  const inviteCreateForm = document.getElementById("inviteCreateForm");
  const inviteRoomTitleInput = document.getElementById("inviteRoomTitleInput");
  const inviteRoomCatSelect = document.getElementById("inviteRoomCatSelect");
  const inviteCreateSubmitBtn = document.getElementById("inviteCreateSubmitBtn");
  const inviteActiveList = document.getElementById("inviteActiveList");

  const GAME_INVITE_LABELS = {
    chess: "chess",
    pong: "ping pong",
    ttt: "tic-tac-toe",
    c4: "connect 4",
    tetris: "tetris",
    bomber: "bomb man",
  };

  const zonePopover = document.getElementById("zonePopover");
  const zonePopoverTitle = document.getElementById("zonePopoverTitle");
  const zonePopoverList = document.getElementById("zonePopoverList");
  const zonePopoverClose = document.getElementById("zonePopoverClose");

  const setupModal = document.getElementById("avatarSetupModal");
  const setupForm = document.getElementById("avatarSetupForm");
  const avatarCloseDot = document.getElementById("avatarCloseDot");
  const avatarNameInput = document.getElementById("avatarNameInput");
  const avatarCarousel = document.getElementById("avatarCarousel");
  const carouselPrevBtn = document.getElementById("carouselPrevBtn");
  const carouselNextBtn = document.getElementById("carouselNextBtn");
  const avatarCarouselStage = document.getElementById("avatarCarouselStage");
  const carouselAvatarImg = document.getElementById("carouselAvatarImg");
  const carouselDots = Array.from(document.querySelectorAll(".carousel-dot"));
  const sketchpadFrame = document.getElementById("sketchpadFrame");
  const sketchpadCanvas = document.getElementById("sketchpadCanvas");
  const sketchpadPlaceholder = document.getElementById("sketchpadPlaceholder");
  const toolDrawBtn = document.getElementById("toolDrawBtn");
  const toolFillBtn = document.getElementById("toolFillBtn");
  const toolEraseBtn = document.getElementById("toolEraseBtn");
  const toolUndoBtn = document.getElementById("toolUndoBtn");
  const toolRedoBtn = document.getElementById("toolRedoBtn");
  const toolClearBtn = document.getElementById("toolClearBtn");
  const sketchColorPicker = document.getElementById("sketchColorPicker");
  const sketchColorDot = document.getElementById("sketchColorDot");
  const sketchSwatchBtns = Array.from(document.querySelectorAll(".sketch-swatch"));

  const reportModal = document.getElementById("lobbyReportModal");
  const reportForm = document.getElementById("lobbyReportForm");
  const reportQuote = document.getElementById("lobbyReportQuote");
  const reportReason = document.getElementById("lobbyReportReason");
  const reportCloseDot = document.getElementById("lobbyReportCloseDot");
  const reportCancelBtn = document.getElementById("lobbyReportCancelBtn");
  const reportSubmitBtn = document.getElementById("lobbyReportSubmitBtn");

  // =========================================================================
  // Classic Mac OS Vibes Web Audio Micro-SFX (0 KB assets, zero network calls)
  // =========================================================================

  const MacSfx = (() => {
    let ctx = null;
    let muted = false;
    let lastStepAt = 0;

    try {
      muted = localStorage.getItem(SFX_MUTE_KEY) === "1";
    } catch (e) {
      muted = false;
    }

    function ensureContext() {
      if (muted) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playTone(freqStart, freqEnd, durationSec, peakGain, type, delaySec = 0) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime + delaySec;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
    }

    return {
      isMuted() {
        return muted;
      },
      setMuted(val) {
        muted = Boolean(val);
        try {
          localStorage.setItem(SFX_MUTE_KEY, muted ? "1" : "0");
        } catch (e) {
          // Ignore storage failure
        }
      },
      click() {
        playTone(1040, 620, 0.028, 0.14, "triangle");
        playTone(1560, 920, 0.018, 0.055, "sine");
      },
      step() {
        const now = performance.now();
        if (now - lastStepAt < 250) return;
        lastStepAt = now;
        const jitter = 0.94 + Math.random() * 0.12;
        playTone(255 * jitter, 120 * jitter, 0.04, 0.13, "triangle");
      },
      send() {
        playTone(620, 760, 0.065, 0.15, "sine", 0);
        playTone(932, 1046, 0.085, 0.14, "sine", 0.048);
      },
      receive() {
        playTone(784, 622, 0.08, 0.14, "sine", 0);
        playTone(587, 523, 0.07, 0.09, "sine", 0.05);
      },
      arrive() {
        playTone(523, 659, 0.085, 0.13, "sine", 0);
        playTone(784, 880, 0.09, 0.1, "sine", 0.055);
      },
      reject() {
        playTone(220, 155, 0.08, 0.15, "triangle", 0);
      },
      pongHit() {
        playTone(680, 520, 0.032, 0.14, "triangle", 0);
      },
      pongWall() {
        playTone(360, 290, 0.024, 0.1, "sine", 0);
      },
      win() {
        playTone(523, 523, 0.08, 0.13, "sine", 0);
        playTone(659, 659, 0.08, 0.13, "sine", 0.075);
        playTone(784, 1046, 0.14, 0.14, "sine", 0.15);
      },
    };
  })();

  // =========================================================================
  // Cozy Café Jazz BGM Player (delegates to shared js/bgm.js for seamless page handoff)
  // =========================================================================

  const LobbyBgm = window.HngtBgm || {
    isMuted() { return MacSfx.isMuted(); },
    unlock() {},
    pause() {},
    resume() {},
    setMuted() {},
  };

  // Runtime State
  const state = {
    selfId: "",
    profile: null,
    selfHdSketch: null,
    currentRoom: "lounge", // "lounge" | "games"
    pendingDeepLinkGame: null, // { game, matchId } from ?game=chess&table=m-xxx
    selfPos: { x: 50, y: 58 },
    selfStatus: "",
    selfGameStatus: "",
    users: new Map(),
    gameListeners: [],
    watchListeners: [],
    presenceListeners: [],
    channelReadyListeners: [],
    selfChatListeners: [],
    selfReactionListeners: [],
    roomChangeListeners: [],
    enterListeners: [],
    privateRoomSlug: "",
    bgmSuppressed: false,
    roomsRefreshTimer: null,
    unknownSlugCheckedAt: {},
    hiddenDoodles: new Set(),
    avatarFlagReports: new Map(), // targetId -> Set(reporterIds)
    mutedUsers: new Set(),
    guardStrikes: 0,
    guardCooldownUntil: 0,
    pendingReport: null, // { userId, userName, text }
    channel: null,
    channelReady: false,
    hasSyncedPresence: false,
    roomCountsChannel: null,
    roomPresenceCounts: {}, // slug -> live count
    supabaseClient: null,
    lastMoveSentAt: 0,
    pendingMoveTimer: null,
    hiddenDisconnectTimer: null,
    lastChatSentAt: 0,
    lastInviteSentAt: 0,
    lastReactionSentAt: 0,
    presenceSyncTimer: null,
    roomsCache: { fetchedAt: 0, rooms: [] },
    activeZoneCategory: null,
    hasEnteredLobby: false,
    heldKeys: new Set(),
    keyRafId: null,
    keyLastTime: 0,
  };

  // Sketchpad State
  const MAX_SKETCH_HISTORY = 25;
  const sketch = {
    ctx: sketchpadCanvas ? sketchpadCanvas.getContext("2d") : null,
    mode: "draw", // "draw" | "fill" | "erase"
    color: "#111111",
    isDrawing: false,
    hasStrokes: false,
    presetIndex: 0,
    selectedSource: "preset:bean",
    lastPt: null,
    history: [],
    historyIndex: -1,
  };

  // =========================================================================
  // Utilities & Content Guardrails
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

  function collapseRepeats(str) {
    if (
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.collapseRepeats === "function"
    ) {
      return window.OpenRoomValidation.collapseRepeats(str);
    }
    return String(str || "").replace(/(.)\1{3,}/g, "$1$1$1").replace(/\s{2,}/g, " ");
  }

  function isGibberishSpam(str) {
    if (
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.isGibberishSpam === "function"
    ) {
      return window.OpenRoomValidation.isGibberishSpam(str);
    }
    return false;
  }

  function censorText(str) {
    const raw = collapseRepeats(String(str || "")).trim();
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
      x: Math.round(38 + Math.random() * 24),
      y: Math.round(46 + Math.random() * 24),
    };
  }

  function generateInstantSlug() {
    const bytes = new Uint8Array(8);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return `hngt-${hex}`;
  }

  function isValidAvatarValue(val) {
    if (typeof val !== "string" || !val) return false;
    if (PRESET_SOURCES[val]) return true;
    return (
      (val.startsWith("data:image/png;base64,") ||
        val.startsWith("data:image/webp;base64,")) &&
      val.length <= 8000
    );
  }

  function compactAvatarDataUrl(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl || PRESET_SOURCES[dataUrl] || dataUrl.length <= MAX_CUSTOM_AVATAR_BYTES) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        for (const dim of [48, 36]) {
          const tmp = document.createElement("canvas");
          tmp.width = dim;
          tmp.height = dim;
          const tctx = tmp.getContext("2d");
          if (!tctx) continue;
          tctx.drawImage(img, 0, 0, dim, dim);
          for (const q of [0.68, 0.5, 0.35]) {
            const url = tmp.toDataURL("image/webp", q);
            if (url.startsWith("data:image/webp") && url.length <= MAX_CUSTOM_AVATAR_BYTES) {
              resolve(url);
              return;
            }
          }
        }
        resolve("preset:bean");
      };
      img.onerror = () => resolve("preset:bean");
      img.src = dataUrl;
    });
  }

  function resolveAvatarSrc(user) {
    if (!user) return PRESET_SOURCES["preset:bean"];
    if (state.hiddenDoodles.has(user.id)) {
      return PRESET_SOURCES["preset:bean"];
    }
    if (PRESET_SOURCES[user.avatar]) {
      return PRESET_SOURCES[user.avatar];
    }
    if (user.id === state.selfId && state.selfHdSketch) {
      return state.selfHdSketch;
    }
    if (isValidAvatarValue(user.avatar)) {
      return user.avatar;
    }
    return PRESET_SOURCES["preset:bean"];
  }

  function loadSavedHdSketch() {
    try {
      const raw = localStorage.getItem(SKETCH_HD_STORAGE_KEY);
      if (
        typeof raw === "string" &&
        raw.startsWith("data:image/png;base64,") &&
        raw.length <= 180000
      ) {
        return raw;
      }
    } catch (e) {
      // Ignore storage failure
    }
    return null;
  }

  function saveHdSketch(dataUrl) {
    try {
      if (dataUrl && dataUrl.startsWith("data:image/png;base64,") && dataUrl.length <= 180000) {
        localStorage.setItem(SKETCH_HD_STORAGE_KEY, dataUrl);
      } else {
        localStorage.removeItem(SKETCH_HD_STORAGE_KEY);
      }
    } catch (e) {
      // Ignore storage failure
    }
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
  // Sound Toggle Control
  // =========================================================================

  function setSvgVisible(el, visible) {
    if (!el) return;
    el.toggleAttribute("hidden", !visible);
    el.style.display = visible ? "" : "none";
  }

  function renderSfxToggle() {
    const isMuted = MacSfx.isMuted();
    setSvgVisible(sfxIconOn, !isMuted);
    setSvgVisible(sfxIconOff, isMuted);
    if (sfxToggleBtn) {
      sfxToggleBtn.classList.toggle("is-muted", isMuted);
      sfxToggleBtn.setAttribute("aria-pressed", String(!isMuted));
      sfxToggleBtn.title = isMuted ? "unmute sound & music" : "mute sound & music";
    }
  }

  function setupSfxToggle() {
    renderSfxToggle();
    if (sfxToggleBtn) {
      sfxToggleBtn.addEventListener("click", () => {
        const nextMuted = !MacSfx.isMuted();
        MacSfx.setMuted(nextMuted);
        LobbyBgm.setMuted(nextMuted);
        renderSfxToggle();
        if (!nextMuted) MacSfx.click();
      });
    }
    // Start calm jazz BGM automatically on first user gesture (respects master mute & autoplay)
    const unlockBgmOnce = () => {
      LobbyBgm.unlock();
      window.removeEventListener("pointerdown", unlockBgmOnce);
      window.removeEventListener("keydown", unlockBgmOnce);
    };
    window.addEventListener("pointerdown", unlockBgmOnce, { passive: true });
    window.addEventListener("keydown", unlockBgmOnce, { passive: true });
  }

  // =========================================================================
  // Sketchpad (HD Draw Yourself + 5-Avatar Horizontal Carousel)
  // =========================================================================

  function renderCarousel() {
    const item = PRESET_LIST[sketch.presetIndex] || PRESET_LIST[0];
    if (carouselAvatarImg && item) {
      carouselAvatarImg.src = item.src;
      carouselAvatarImg.alt = item.alt;
    }
    carouselDots.forEach((dot, i) => {
      dot.classList.toggle("is-active", i === sketch.presetIndex);
    });
  }

  function selectPresetByIndex(idx) {
    const total = PRESET_LIST.length;
    sketch.presetIndex = ((idx % total) + total) % total;
    renderCarousel();
    setSketchSelection(PRESET_LIST[sketch.presetIndex].key);
  }

  function setSketchSelection(source) {
    sketch.selectedSource = source;
    const isPreset = Boolean(PRESET_SOURCES[source]);
    if (isPreset) {
      const idx = PRESET_LIST.findIndex((p) => p.key === source);
      if (idx >= 0) {
        sketch.presetIndex = idx;
        renderCarousel();
      }
    }
    if (avatarCarousel) {
      avatarCarousel.classList.toggle("is-selected", isPreset);
    }
    if (sketchpadFrame) {
      sketchpadFrame.classList.toggle("is-selected", source === "custom");
    }
  }

  function setSketchTool(mode) {
    sketch.mode = mode;
    if (toolDrawBtn) toolDrawBtn.classList.toggle("is-active", mode === "draw");
    if (toolFillBtn) toolFillBtn.classList.toggle("is-active", mode === "fill");
    if (toolEraseBtn) toolEraseBtn.classList.toggle("is-active", mode === "erase");
  }

  function setSketchColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return;
    sketch.color = hex.toLowerCase();
    if (sketchColorPicker && sketchColorPicker.value.toLowerCase() !== sketch.color) {
      sketchColorPicker.value = sketch.color;
    }
    if (sketchColorDot) {
      sketchColorDot.style.background = sketch.color;
    }
    sketchSwatchBtns.forEach((btn) => {
      btn.classList.toggle(
        "is-selected",
        (btn.dataset.color || "").toLowerCase() === sketch.color
      );
    });
    if (sketch.mode === "erase") {
      setSketchTool("draw");
    }
  }

  function hexToRgba(hex) {
    const clean = (hex || "#111111").replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
      255,
    ];
  }

  function floodFillCanvas(startX, startY, fillHex) {
    if (!sketch.ctx || !sketchpadCanvas) return false;
    const w = sketchpadCanvas.width;
    const h = sketchpadCanvas.height;
    const sx = clamp(Math.floor(startX), 0, w - 1);
    const sy = clamp(Math.floor(startY), 0, h - 1);
    const imgData = sketch.ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const startOffset = (sy * w + sx) * 4;
    const tr = d[startOffset];
    const tg = d[startOffset + 1];
    const tb = d[startOffset + 2];
    const ta = d[startOffset + 3];
    const [fr, fg, fb, fa] = hexToRgba(fillHex);

    if (ta > 200 && Math.abs(tr - fr) < 8 && Math.abs(tg - fg) < 8 && Math.abs(tb - fb) < 8) {
      return false;
    }

    const tol = 56;
    const isTransparentTarget = ta < 40;
    const maxFillPixels = Math.floor(w * h * 0.72);
    const visited = new Uint8Array(w * h);
    const filledIndices = [];
    const stack = [sx + sy * w];

    while (stack.length) {
      const idx = stack.pop();
      if (visited[idx]) continue;
      visited[idx] = 1;
      const x = idx % w;
      const y = (idx - x) / w;
      const off = idx * 4;
      const a = d[off + 3];

      let matches = false;
      if (isTransparentTarget) {
        matches = a < 110;
      } else {
        matches =
          Math.abs(d[off] - tr) <= tol &&
          Math.abs(d[off + 1] - tg) <= tol &&
          Math.abs(d[off + 2] - tb) <= tol &&
          Math.abs(a - ta) <= tol;
      }
      if (!matches) continue;

      filledIndices.push(off);
      // Only block flooding an empty unenclosed canvas (>72% area); allow shapes touching canvas edge!
      if (isTransparentTarget && filledIndices.length > maxFillPixels) {
        return false;
      }

      if (x > 0 && !visited[idx - 1]) stack.push(idx - 1);
      if (x + 1 < w && !visited[idx + 1]) stack.push(idx + 1);
      if (y > 0 && !visited[idx - w]) stack.push(idx - w);
      if (y + 1 < h && !visited[idx + w]) stack.push(idx + w);
    }

    if (!filledIndices.length) return false;

    for (let i = 0; i < filledIndices.length; i++) {
      const off = filledIndices[i];
      d[off] = fr;
      d[off + 1] = fg;
      d[off + 2] = fb;
      d[off + 3] = fa;
    }
    sketch.ctx.putImageData(imgData, 0, 0);
    return true;
  }

  function updateUndoRedoButtons() {
    if (toolUndoBtn) toolUndoBtn.disabled = sketch.historyIndex <= 0;
    if (toolRedoBtn) {
      toolRedoBtn.disabled =
        sketch.historyIndex < 0 || sketch.historyIndex >= sketch.history.length - 1;
    }
  }

  function snapshotHasInk(imgData) {
    if (!imgData || !imgData.data) return false;
    const d = imgData.data;
    for (let i = 3; i < d.length; i += 16) {
      if (d[i] > 16) return true;
    }
    return false;
  }

  function resetSketchHistory() {
    if (!sketch.ctx || !sketchpadCanvas) return;
    const snap = sketch.ctx.getImageData(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
    sketch.history = [snap];
    sketch.historyIndex = 0;
    updateUndoRedoButtons();
  }

  function pushSketchSnapshot() {
    if (!sketch.ctx || !sketchpadCanvas) return;
    const snap = sketch.ctx.getImageData(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
    if (sketch.historyIndex < sketch.history.length - 1) {
      sketch.history = sketch.history.slice(0, sketch.historyIndex + 1);
    }
    sketch.history.push(snap);
    if (sketch.history.length > MAX_SKETCH_HISTORY) {
      sketch.history.shift();
    }
    sketch.historyIndex = sketch.history.length - 1;
    updateUndoRedoButtons();
  }

  function restoreSketchAtIndex(idx) {
    if (!sketch.ctx || !sketchpadCanvas) return false;
    if (idx < 0 || idx >= sketch.history.length) return false;
    const snap = sketch.history[idx];
    sketch.ctx.putImageData(snap, 0, 0);
    sketch.historyIndex = idx;
    const hasInk = snapshotHasInk(snap);
    sketch.hasStrokes = hasInk;
    if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = hasInk;
    if (hasInk) {
      setSketchSelection("custom");
    } else if (sketch.selectedSource === "custom") {
      setSketchSelection(PRESET_LIST[sketch.presetIndex].key);
    }
    updateUndoRedoButtons();
    return true;
  }

  function undoSketch() {
    if (restoreSketchAtIndex(sketch.historyIndex - 1)) {
      MacSfx.click();
    }
  }

  function redoSketch() {
    if (restoreSketchAtIndex(sketch.historyIndex + 1)) {
      MacSfx.click();
    }
  }

  function clearSketchpad(recordHistory = true) {
    if (!sketch.ctx || !sketchpadCanvas) return;
    const hadInk = sketch.hasStrokes;
    sketch.ctx.clearRect(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
    sketch.hasStrokes = false;
    if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = false;
    if (recordHistory && hadInk) {
      pushSketchSnapshot();
    }
  }

  function loadImageOntoSketchpad(dataUrl) {
    if (!sketch.ctx || !sketchpadCanvas || !dataUrl) return;
    const img = new Image();
    img.onload = () => {
      sketch.ctx.clearRect(0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
      sketch.ctx.drawImage(img, 0, 0, sketchpadCanvas.width, sketchpadCanvas.height);
      sketch.hasStrokes = true;
      if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = true;
      resetSketchHistory();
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

  function buildOpaqueInteriorCanvas(sourceCanvas) {
    if (!sourceCanvas) return null;
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const octx = out.getContext("2d");
    if (!octx) return sourceCanvas;

    // 1. Build a gap-bridged silhouette mask (bridges <= 18px hand-drawn gaps & creates crisp Notion sticker backing)
    const mask = document.createElement("canvas");
    mask.width = w;
    mask.height = h;
    const mctx = mask.getContext("2d");
    if (!mctx) {
      octx.drawImage(sourceCanvas, 0, 0);
      return out;
    }

    const rOuter = Math.max(4, Math.round(w * 0.055)); // ~11px on 192x192
    const rInner = Math.max(2, Math.round(rOuter * 0.5));
    mctx.drawImage(sourceCanvas, 0, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mctx.drawImage(sourceCanvas, Math.round(Math.cos(a) * rInner), Math.round(Math.sin(a) * rInner));
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      mctx.drawImage(sourceCanvas, Math.round(Math.cos(a) * rOuter), Math.round(Math.sin(a) * rOuter));
    }

    const maskData = mctx.getImageData(0, 0, w, h).data;
    const total = w * h;
    const exterior = new Uint8Array(total);
    const stack = [];

    // 2. Flood-fill exterior transparent region from all 4 borders on the gap-bridged mask
    for (let x = 0; x < w; x++) {
      const topIdx = x;
      if (maskData[topIdx * 4 + 3] < 24 && !exterior[topIdx]) {
        exterior[topIdx] = 1;
        stack.push(topIdx);
      }
      const botIdx = (h - 1) * w + x;
      if (maskData[botIdx * 4 + 3] < 24 && !exterior[botIdx]) {
        exterior[botIdx] = 1;
        stack.push(botIdx);
      }
    }
    for (let y = 1; y < h - 1; y++) {
      const leftIdx = y * w;
      if (maskData[leftIdx * 4 + 3] < 24 && !exterior[leftIdx]) {
        exterior[leftIdx] = 1;
        stack.push(leftIdx);
      }
      const rightIdx = y * w + (w - 1);
      if (maskData[rightIdx * 4 + 3] < 24 && !exterior[rightIdx]) {
        exterior[rightIdx] = 1;
        stack.push(rightIdx);
      }
    }

    while (stack.length) {
      const idx = stack.pop();
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) {
        const n = idx - 1;
        if (!exterior[n] && maskData[n * 4 + 3] < 24) {
          exterior[n] = 1;
          stack.push(n);
        }
      }
      if (x + 1 < w) {
        const n = idx + 1;
        if (!exterior[n] && maskData[n * 4 + 3] < 24) {
          exterior[n] = 1;
          stack.push(n);
        }
      }
      if (y > 0) {
        const n = idx - w;
        if (!exterior[n] && maskData[n * 4 + 3] < 24) {
          exterior[n] = 1;
          stack.push(n);
        }
      }
      if (y + 1 < h) {
        const n = idx + w;
        if (!exterior[n] && maskData[n * 4 + 3] < 24) {
          exterior[n] = 1;
          stack.push(n);
        }
      }
    }

    // 3. Paint opaque solid #FFFFFF sticker backing for all interior + stroke-halo pixels, then draw crisp strokes on top
    const bgImg = octx.createImageData(w, h);
    const bd = bgImg.data;
    for (let idx = 0; idx < total; idx++) {
      if (exterior[idx]) continue;
      const off = idx * 4;
      bd[off] = 255;
      bd[off + 1] = 255;
      bd[off + 2] = 255;
      bd[off + 3] = 255;
    }
    octx.putImageData(bgImg, 0, 0);
    octx.drawImage(sourceCanvas, 0, 0);
    return out;
  }

  function upgradeSavedDoodleBacking(dataUrl) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = 192;
        c.height = 192;
        const cctx = c.getContext("2d");
        if (!cctx) {
          resolve(null);
          return;
        }
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = "high";
        cctx.drawImage(img, 0, 0, 192, 192);
        const opaque = buildOpaqueInteriorCanvas(c);
        const exported = exportCompressedDoodle(opaque, true);
        resolve(exported ? { hd: opaque.toDataURL("image/png"), avatar: exported } : null);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function exportCompressedDoodle(sourceCanvas, skipStrokeCheck = false) {
    const src = sourceCanvas || sketchpadCanvas;
    if (!src || (!skipStrokeCheck && !sketch.hasStrokes)) return null;
    // Try crisp 72x72 first, then 56/48/36 fallback WebP <= 2.2 KB so Supabase Presence never drops it
    const sizes = [72, 56, 48, 36];
    for (const dim of sizes) {
      const tmp = document.createElement("canvas");
      tmp.width = dim;
      tmp.height = dim;
      const tctx = tmp.getContext("2d");
      if (!tctx) continue;
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = "high";
      tctx.drawImage(src, 0, 0, dim, dim);

      const imgData = tctx.getImageData(0, 0, dim, dim);
      const d = imgData.data;
      let inkPixels = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 28) {
          inkPixels += 1;
        } else {
          d[i + 3] = 0;
        }
      }
      if (inkPixels < 5) return null;
      tctx.putImageData(imgData, 0, 0);

      for (const q of [0.78, 0.64, 0.5, 0.36]) {
        const webpUrl = tmp.toDataURL("image/webp", q);
        if (webpUrl.startsWith("data:image/webp") && webpUrl.length <= MAX_CUSTOM_AVATAR_BYTES) {
          return webpUrl;
        }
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
      const pt = getCanvasPoint(e);

      if (sketch.mode === "fill") {
        const filled = floodFillCanvas(pt.x, pt.y, sketch.color);
        if (filled) {
          MacSfx.click();
          sketch.hasStrokes = true;
          if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = true;
          setSketchSelection("custom");
          pushSketchSnapshot();
        } else {
          MacSfx.reject();
        }
        return;
      }

      sketchpadCanvas.setPointerCapture(e.pointerId);
      sketch.isDrawing = true;
      sketch.lastPt = pt;
      if (sketch.mode === "draw") {
        sketch.hasStrokes = true;
        if (sketchpadPlaceholder) sketchpadPlaceholder.hidden = true;
        setSketchSelection("custom");
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = sketch.color;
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
        ctx.strokeStyle = sketch.color;
        ctx.lineWidth = 6.5;
      } else {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = 18;
      }
      ctx.stroke();
      sketch.lastPt = pt;
    });

    const endStroke = () => {
      if (!sketch.isDrawing) return;
      sketch.isDrawing = false;
      sketch.lastPt = null;
      ctx.globalCompositeOperation = "source-over";
      pushSketchSnapshot();
    };
    sketchpadCanvas.addEventListener("pointerup", endStroke);
    sketchpadCanvas.addEventListener("pointercancel", endStroke);
    resetSketchHistory();

    if (carouselPrevBtn) {
      carouselPrevBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        selectPresetByIndex(sketch.presetIndex - 1);
      });
    }
    if (carouselNextBtn) {
      carouselNextBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        selectPresetByIndex(sketch.presetIndex + 1);
      });
    }
    if (avatarCarouselStage) {
      avatarCarouselStage.addEventListener("click", () => {
        MacSfx.click();
        selectPresetByIndex(sketch.presetIndex);
      });
    }
    carouselDots.forEach((dot) => {
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        const idx = Number(dot.dataset.presetIdx) || 0;
        selectPresetByIndex(idx);
      });
    });
    renderCarousel();

    if (toolDrawBtn) {
      toolDrawBtn.addEventListener("click", () => {
        MacSfx.click();
        setSketchTool("draw");
      });
    }
    if (toolFillBtn) {
      toolFillBtn.addEventListener("click", () => {
        MacSfx.click();
        setSketchTool("fill");
      });
    }
    if (toolEraseBtn) {
      toolEraseBtn.addEventListener("click", () => {
        MacSfx.click();
        setSketchTool("erase");
      });
    }
    if (toolUndoBtn) {
      toolUndoBtn.addEventListener("click", () => undoSketch());
    }
    if (toolRedoBtn) {
      toolRedoBtn.addEventListener("click", () => redoSketch());
    }
    if (toolClearBtn) {
      toolClearBtn.addEventListener("click", () => {
        MacSfx.click();
        clearSketchpad(true);
        if (sketch.selectedSource === "custom") {
          setSketchSelection(PRESET_LIST[sketch.presetIndex].key);
        }
      });
    }

    // Keyboard Undo / Redo while Pick or Draw Yourself modal is open
    window.addEventListener("keydown", (e) => {
      if (!setupModal || !setupModal.classList.contains("is-open")) return;
      if (isTypingInField()) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = String(e.key || "").toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undoSketch();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        redoSketch();
      }
    });
    if (sketchColorPicker) {
      sketchColorPicker.addEventListener("input", () => {
        setSketchColor(sketchColorPicker.value);
      });
    }
    sketchSwatchBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        MacSfx.click();
        setSketchColor(btn.dataset.color || "#111111");
      });
    });
  }

  // =========================================================================
  // Avatar Modal Controller
  // =========================================================================

  function showSketchGuardWarning(msg) {
    const warnEl = document.getElementById("sketchGuardWarning");
    if (warnEl) {
      warnEl.textContent = msg || "";
      warnEl.hidden = !msg;
    }
    if (sketchpadFrame) {
      sketchpadFrame.classList.toggle("is-rejected", Boolean(msg));
    }
  }

  function openAvatarModal() {
    if (!setupModal) return;
    stopKeyboardWalk();
    showSketchGuardWarning("");
    if (window.HngtDoodleGuard && typeof window.HngtDoodleGuard.preload === "function") {
      window.HngtDoodleGuard.preload();
    }
    if (avatarCloseDot) {
      const canClose = Boolean(state.hasEnteredLobby);
      avatarCloseDot.disabled = !canClose;
      avatarCloseDot.classList.toggle("is-disabled", !canClose);
    }
    if (state.profile) {
      if (avatarNameInput) {
        avatarNameInput.value = state.profile.name.startsWith("guest-")
          ? ""
          : state.profile.name;
        avatarNameInput.placeholder = state.profile.name;
      }
      if (PRESET_SOURCES[state.profile.avatar]) {
        setSketchSelection(state.profile.avatar);
        resetSketchHistory();
      } else if (isValidAvatarValue(state.profile.avatar)) {
        setSketchSelection("custom");
        loadImageOntoSketchpad(state.selfHdSketch || state.profile.avatar);
      }
    } else {
      if (avatarNameInput) {
        avatarNameInput.placeholder = randomGuestName();
      }
      resetSketchHistory();
    }
    setupModal.classList.add("is-open");
  }

  function closeAvatarModal() {
    if (!setupModal || !state.hasEnteredLobby) return;
    setupModal.classList.remove("is-open");
  }

  function setupAvatarModal() {
    if (avatarNameInput) {
      avatarNameInput.addEventListener("input", () => {
        const next = collapseRepeats(avatarNameInput.value);
        if (next !== avatarNameInput.value) avatarNameInput.value = next;
      });
    }
    if (avatarCloseDot) {
      avatarCloseDot.addEventListener("click", () => {
        if (!state.hasEnteredLobby) return;
        MacSfx.click();
        closeAvatarModal();
      });
    }
    if (editAvatarBtn) {
      editAvatarBtn.addEventListener("click", () => {
        MacSfx.click();
        openAvatarModal();
      });
    }
    if (setupModal) {
      setupModal.addEventListener("click", (e) => {
        if (e.target === setupModal && state.hasEnteredLobby) {
          closeAvatarModal(false);
        }
      });
    }
    if (setupForm) {
      setupForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        showSketchGuardWarning("");
        const rawName = avatarNameInput ? avatarNameInput.value.trim() : "";
        const fallbackName =
          (state.profile && state.profile.name) ||
          (avatarNameInput && avatarNameInput.placeholder) ||
          randomGuestName();
        const cleanedName = isGibberishSpam(rawName) ? "" : censorText(rawName);
        const finalName = (cleanedName || fallbackName).slice(0, 14);

        let finalAvatar = PRESET_LIST[sketch.presetIndex].key;
        if (sketch.selectedSource === "custom") {
          const nowTs = Date.now();
          if (state.guardCooldownUntil > nowTs) {
            const secs = Math.max(1, Math.ceil((state.guardCooldownUntil - nowTs) / 1000));
            MacSfx.reject();
            showSketchGuardWarning(`sketchpad paused (${secs}s) — pick a preset avatar instead`);
            return;
          }
          if (window.HngtDoodleGuard && typeof window.HngtDoodleGuard.checkCanvas === "function") {
            const check = await window.HngtDoodleGuard.checkCanvas(sketchpadCanvas);
            if (check && check.safe === false) {
              state.guardStrikes += 1;
              MacSfx.reject();
              if (state.guardStrikes >= 3) {
                state.guardCooldownUntil = Date.now() + 2 * 60 * 1000;
                state.guardStrikes = 0;
                showSketchGuardWarning("keep doodles friendly — sketchpad paused 2m, pick a preset");
              } else {
                showSketchGuardWarning("keep doodles friendly — redraw your avatar or pick a preset");
              }
              return;
            }
          }
          const opaqueCanvas = buildOpaqueInteriorCanvas(sketchpadCanvas);
          const exported = exportCompressedDoodle(opaqueCanvas);
          if (exported && opaqueCanvas) {
            const hdUrl = opaqueCanvas.toDataURL("image/png");
            state.selfHdSketch = hdUrl;
            saveHdSketch(hdUrl);
            finalAvatar = exported;
          } else {
            finalAvatar = PRESET_LIST[sketch.presetIndex].key;
          }
        } else if (PRESET_SOURCES[sketch.selectedSource]) {
          finalAvatar = sketch.selectedSource;
        }

        MacSfx.click();
        state.profile = { name: finalName, avatar: finalAvatar, opaqueV2: true };
        saveProfile(state.profile);
        const firstEntry = !state.hasEnteredLobby;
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
        if (firstEntry) {
          state.enterListeners.forEach((fn) => {
            try {
              fn(state.profile);
            } catch (err) {
              // Ignore listener error
            }
          });
        }
      });
    }
  }

  // =========================================================================
  // Chat Panel (3-min Auto-Vanish + Hover Flag Icon + System Join + Invite Card)
  // =========================================================================

  function syncChatEmptyState() {
    if (!chatMessagesEl || !chatEmptyEl) return;
    const hasEntries = Boolean(
      chatMessagesEl.querySelector(".lobby-chat-row, .lobby-chat-system, .lobby-invite-card")
    );
    chatEmptyEl.hidden = hasEntries;
  }

  function scheduleChatEntryVanish(entryEl) {
    setTimeout(() => {
      if (!entryEl || !entryEl.parentNode) return;
      entryEl.classList.add("is-vanishing");
      setTimeout(() => {
        if (entryEl.parentNode) entryEl.parentNode.removeChild(entryEl);
        syncChatEmptyState();
      }, 360);
    }, CHAT_VANISH_MS);
  }

  function trimChatHistory() {
    if (!chatMessagesEl) return;
    const entries = chatMessagesEl.querySelectorAll(
      ".lobby-chat-row, .lobby-chat-system, .lobby-invite-card"
    );
    if (entries.length > MAX_CHAT_HISTORY) {
      entries[0].remove();
    }
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  function appendSystemLine(text) {
    if (!chatMessagesEl || !text) return;
    const line = document.createElement("div");
    line.className = "lobby-chat-system";
    line.textContent = text;
    chatMessagesEl.appendChild(line);
    syncChatEmptyState();
    trimChatHistory();
    scheduleChatEntryVanish(line);
  }

  function appendChatPanelMessage(userId, authorName, text) {
    if (!chatMessagesEl || state.mutedUsers.has(userId)) return;

    const row = document.createElement("div");
    row.className = "lobby-chat-row";
    row.dataset.userId = userId;

    const textWrap = document.createElement("div");
    textWrap.className = "lobby-chat-text-wrap";

    const isNpc = isNpcId(userId);
    const nameSpan = document.createElement("span");
    nameSpan.className =
      "lobby-chat-author" + (userId === state.selfId ? " is-self" : "") + (isNpc ? " is-bot" : "");
    nameSpan.textContent = authorName;
    if (isNpc) {
      const tag = document.createElement("span");
      tag.className = "lobby-bot-tag";
      tag.textContent = "bot";
      nameSpan.appendChild(tag);
    }
    nameSpan.appendChild(document.createTextNode(":"));

    const msgSpan = document.createElement("span");
    msgSpan.textContent = text;

    textWrap.appendChild(nameSpan);
    textWrap.appendChild(msgSpan);
    row.appendChild(textWrap);

    // Hover-only flag/report icon strictly on OTHER real users' messages
    if (userId !== state.selfId && !isNpc) {
      const flagBtn = document.createElement("button");
      flagBtn.type = "button";
      flagBtn.className = "lobby-chat-flag-btn";
      flagBtn.title = "flag message";
      flagBtn.setAttribute("aria-label", `Flag message from ${authorName}`);
      flagBtn.innerHTML = FLAG_ICON_SVG;
      flagBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        openLobbyReportModal(userId, authorName, text);
      });
      row.appendChild(flagBtn);
    }

    chatMessagesEl.appendChild(row);
    syncChatEmptyState();
    trimChatHistory();
    scheduleChatEntryVanish(row);
  }

  function appendInviteCard(userId, authorName, roomTitle, roomHref) {
    if (!chatMessagesEl || state.mutedUsers.has(userId)) return;
    if (!roomHref || !roomTitle) return;

    const card = document.createElement("div");
    card.className = "lobby-invite-card";
    card.dataset.userId = userId;

    const copy = document.createElement("div");
    copy.className = "lobby-invite-copy";

    const who = document.createElement("div");
    who.className = "lobby-invite-who";
    who.textContent = `${authorName} invited to video room`;

    const title = document.createElement("div");
    title.className = "lobby-invite-title";
    title.textContent = roomTitle;

    copy.appendChild(who);
    copy.appendChild(title);

    const joinLink = document.createElement("a");
    joinLink.className = "aqua-button aqua-button-blue lobby-invite-join";
    joinLink.href = roomHref;
    joinLink.target = "_blank";
    joinLink.rel = "noopener noreferrer";
    joinLink.textContent = "join";
    joinLink.addEventListener("click", () => MacSfx.click());

    card.appendChild(copy);
    card.appendChild(joinLink);
    chatMessagesEl.appendChild(card);

    syncChatEmptyState();
    trimChatHistory();
    scheduleChatEntryVanish(card);
  }

  function appendGameInviteCard(userId, authorName, gameKey, matchId) {
    if (!chatMessagesEl || state.mutedUsers.has(userId)) return;
    const gameLabel = GAME_INVITE_LABELS[gameKey];
    if (!gameLabel) return;
    const safeMatchId =
      typeof matchId === "string" && /^[a-z0-9_-]{2,24}$/i.test(matchId)
        ? matchId
        : "main";

    const card = document.createElement("div");
    card.className = "lobby-invite-card";
    card.dataset.userId = userId;

    const copy = document.createElement("div");
    copy.className = "lobby-invite-copy";

    const who = document.createElement("div");
    who.className = "lobby-invite-who";
    who.textContent = `${authorName} invited to game`;

    const title = document.createElement("div");
    title.className = "lobby-invite-title";
    title.textContent = gameLabel;

    copy.appendChild(who);
    copy.appendChild(title);

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "aqua-button aqua-button-blue lobby-invite-join";
    playBtn.textContent = "play";
    playBtn.addEventListener("click", () => {
      MacSfx.click();
      if (!state.profile) {
        openAvatarModal();
        return;
      }
      if (state.currentRoom !== "games") {
        switchLobbyRoom("games");
      }
      if (window.HngtGames && typeof window.HngtGames.openGame === "function") {
        window.HngtGames.openGame(gameKey, safeMatchId, { autoJoin: true });
      }
    });

    card.appendChild(copy);
    card.appendChild(playBtn);
    chatMessagesEl.appendChild(card);

    syncChatEmptyState();
    trimChatHistory();
    scheduleChatEntryVanish(card);
  }

  function isNpcId(id) {
    return typeof id === "string" && id.startsWith("npc:");
  }

  function appendBotGameInviteCard(botId, botName, gameKey) {
    if (!chatMessagesEl) return;
    const gameLabel = GAME_INVITE_LABELS[gameKey];
    if (!gameLabel) return;

    const card = document.createElement("div");
    card.className = "lobby-invite-card";
    card.dataset.userId = botId;

    const copy = document.createElement("div");
    copy.className = "lobby-invite-copy";

    const who = document.createElement("div");
    who.className = "lobby-invite-who";
    who.textContent = `${botName} (bot) challenged you`;

    const title = document.createElement("div");
    title.className = "lobby-invite-title";
    title.textContent = gameLabel;

    copy.appendChild(who);
    copy.appendChild(title);

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "aqua-button aqua-button-blue lobby-invite-join";
    playBtn.textContent = "play";
    playBtn.addEventListener("click", () => {
      MacSfx.click();
      if (!state.profile) {
        openAvatarModal();
        return;
      }
      if (state.currentRoom !== "games") {
        switchLobbyRoom("games");
      }
      if (window.HngtGames && typeof window.HngtGames.openGameVsBot === "function") {
        window.HngtGames.openGameVsBot(gameKey, `${botName} (bot)`);
      } else if (window.HngtGames && typeof window.HngtGames.openGame === "function") {
        window.HngtGames.openGame(gameKey, "main");
      }
    });

    card.appendChild(copy);
    card.appendChild(playBtn);
    chatMessagesEl.appendChild(card);

    syncChatEmptyState();
    trimChatHistory();
    scheduleChatEntryVanish(card);
  }

  // =========================================================================
  // Hover Flag / Report Modal Controller
  // =========================================================================

  function openLobbyReportModal(userId, userName, text) {
    if (!reportModal) return;
    stopKeyboardWalk();
    state.pendingReport = { userId, userName, text };
    if (reportQuote) {
      reportQuote.textContent = `${userName}: "${text}"`;
    }
    if (reportSubmitBtn) {
      reportSubmitBtn.disabled = false;
      reportSubmitBtn.textContent = "flag & mute";
    }
    reportModal.classList.add("is-open");
  }

  function closeLobbyReportModal() {
    if (!reportModal) return;
    reportModal.classList.remove("is-open");
    state.pendingReport = null;
  }

  function setupReportModal() {
    if (reportCloseDot) {
      reportCloseDot.addEventListener("click", () => {
        MacSfx.click();
        closeLobbyReportModal();
      });
    }
    if (reportCancelBtn) {
      reportCancelBtn.addEventListener("click", () => {
        MacSfx.click();
        closeLobbyReportModal();
      });
    }
    if (reportModal) {
      reportModal.addEventListener("click", (e) => {
        if (e.target === reportModal) closeLobbyReportModal();
      });
    }
    if (reportForm) {
      reportForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!state.pendingReport) return;
        const { userId, userName, text } = state.pendingReport;
        const reason = reportReason ? reportReason.value : "Other";

        if (reportSubmitBtn) {
          reportSubmitBtn.disabled = true;
          reportSubmitBtn.textContent = "flagging...";
        }

        // Mute user & hide custom doodle immediately on client
        state.mutedUsers.add(userId);
        state.hiddenDoodles.add(userId);
        const target = state.users.get(userId);
        if (target) {
          if (target.imgEl) target.imgEl.src = resolveAvatarSrc(target);
          if (target.bubbleEl && target.bubbleEl.parentNode) {
            target.bubbleEl.parentNode.removeChild(target.bubbleEl);
            target.bubbleEl = null;
          }
        }
        if (chatMessagesEl) {
          chatMessagesEl
            .querySelectorAll(`[data-user-id="${CSS.escape(userId)}"]`)
            .forEach((el) => el.remove());
          syncChatEmptyState();
        }

        if (
          window.OpenRoomDB &&
          typeof window.OpenRoomDB.reportLobbyMessage === "function"
        ) {
          try {
            await window.OpenRoomDB.reportLobbyMessage({
              targetId: userId,
              targetName: userName,
              reason,
              messageSnippet: text,
            });
          } catch (err) {
            // Keep local mute active even if network fails
          }
        }

        MacSfx.click();
        closeLobbyReportModal();
        appendSystemLine(`flagged & muted ${userName}`);
      });
    }
  }

  // =========================================================================
  // Avatars DOM + Facing Flip + Speech Bubbles + Anti-Troll Menu
  // =========================================================================

  function updateLobbyCountBadge() {
    if (lobbyCountText) {
      const count = Math.max(1, state.users.size);
      lobbyCountText.textContent = `${count} in lobby`;
    }
    let loungeCount = 0;
    let gamesCount = 0;
    state.users.forEach((u) => {
      if (u.room === "games") gamesCount += 1;
      else loungeCount += 1;
    });
    if (roomCountLounge) {
      roomCountLounge.textContent = loungeCount > 0 ? String(loungeCount) : "";
      roomCountLounge.hidden = state.currentRoom === "lounge" || loungeCount === 0;
    }
    if (roomCountGames) {
      roomCountGames.textContent = gamesCount > 0 ? String(gamesCount) : "";
      roomCountGames.hidden = state.currentRoom === "games" || gamesCount === 0;
    }
  }

  function syncInviteControlForRoom(room) {
    const isGames = room === "games";
    setSvgVisible(inviteIconVideo, !isGames);
    setSvgVisible(inviteIconGame, isGames);
    if (inviteBtn) {
      inviteBtn.title = isGames ? "invite to game" : "invite to video room";
      inviteBtn.setAttribute(
        "aria-label",
        isGames ? "Invite lobby to a game" : "Invite lobby to a video room"
      );
    }
  }

  function switchLobbyRoom(nextRoom) {
    const target = nextRoom === "games" ? "games" : "lounge";
    if (target === state.currentRoom) return;
    const prevRoom = state.currentRoom;
    stopKeyboardWalk();
    closeZonePopover();
    closeInvitePopover();
    if (
      prevRoom === "games" &&
      target !== "games" &&
      window.HngtGames &&
      typeof window.HngtGames.onLeaveGamesRoom === "function"
    ) {
      window.HngtGames.onLeaveGamesRoom();
    }
    state.currentRoom = target;
    syncInviteControlForRoom(target);
    state.selfStatus = "";
    state.selfPos = target === "games" ? { x: 50, y: 50 } : { x: 50, y: 72 };

    if (stageEl) {
      stageEl.dataset.room = target;
    }
    document.querySelectorAll("[data-room-zone]").forEach((el) => {
      el.hidden = el.getAttribute("data-room-zone") !== target;
    });
    if (lobbyRoomSwitch) {
      lobbyRoomSwitch.querySelectorAll(".lobby-room-tab").forEach((tab) => {
        const active = tab.getAttribute("data-room-target") === target;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
    }

    const selfUser = state.users.get(state.selfId);
    if (selfUser) {
      selfUser.room = target;
      upsertAvatar(
        state.selfId,
        state.profile ? state.profile.name : selfUser.name,
        state.profile ? state.profile.avatar : selfUser.avatar,
        state.selfPos.x,
        state.selfPos.y,
        false,
        false,
        "",
        target
      );
    }

    state.users.forEach((u) => {
      if (u.el) u.el.hidden = (u.room || "lounge") !== target;
    });

    updateLobbyCountBadge();
    trackSelfPresence();
    broadcastSelfMove(true);
    state.roomChangeListeners.forEach((fn) => {
      try {
        fn(target);
      } catch (err) {
        // Ignore listener error
      }
    });
  }

  function flagCustomAvatar(targetId, targetName) {
    if (!targetId || targetId === state.selfId || isNpcId(targetId)) return;
    if (state.hiddenDoodles.has(targetId)) return;
    state.hiddenDoodles.add(targetId);
    const target = state.users.get(targetId);
    if (target) {
      if (target.el) target.el.classList.remove("has-custom-doodle");
      if (target.imgEl) target.imgEl.src = resolveAvatarSrc(target);
    }
    MacSfx.click();
    appendSystemLine(`hid custom doodle for ${targetName || "guest"}`);
    if (state.channel && state.channelReady) {
      state.channel.send({
        type: "broadcast",
        event: "avatar_flag",
        payload: { targetId, fromId: state.selfId },
      });
    }
  }

  function renderAvatarNameLabel(labelEl, id, safeName, isCustomDoodle) {
    if (!labelEl) return;
    labelEl.textContent = safeName;
    if (isNpcId(id)) {
      const tag = document.createElement("span");
      tag.className = "lobby-bot-tag";
      tag.textContent = "bot";
      labelEl.appendChild(tag);
      return;
    }
    if (isCustomDoodle && id !== state.selfId && !state.hiddenDoodles.has(id)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lobby-avatar-flag-btn";
      btn.title = "hide & flag doodle";
      btn.setAttribute("aria-label", `Hide and flag doodle from ${safeName}`);
      btn.innerHTML = FLAG_ICON_SVG;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        flagCustomAvatar(id, safeName);
      });
      labelEl.appendChild(btn);
    }
  }

  function upsertAvatar(
    id,
    name,
    avatar,
    x,
    y,
    animateMove,
    playSteps = false,
    status = undefined,
    room = undefined
  ) {
    if (!avatarsLayer || !id) return;
    const clampedX = clamp(Number(x) || 50, FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxX);
    const clampedY = clamp(Number(y) || 58, FLOOR_BOUNDS.minY, FLOOR_BOUNDS.maxY);
    const safeName = censorText(String(name || "guest")).slice(0, 14) || "guest";
    const safeAvatar = isValidAvatarValue(avatar) ? avatar : "preset:bean";
    const safeStatus = typeof status === "string" ? status.trim().slice(0, 20) : undefined;
    const safeRoom = room === "games" || room === "lounge" ? room : undefined;

    let user = state.users.get(id);
    if (!user) {
      const isNpc = isNpcId(id);
      const isCustomDoodle = !PRESET_SOURCES[safeAvatar] && !state.hiddenDoodles.has(id);
      const el = document.createElement("div");
      el.className =
        "lobby-avatar" +
        (id === state.selfId ? " is-self" : "") +
        (isNpc ? " is-bot" : "") +
        (isCustomDoodle ? " has-custom-doodle" : "");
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
      renderAvatarNameLabel(label, id, safeName, isCustomDoodle);

      const statusEl = document.createElement("span");
      statusEl.className = "lobby-avatar-status";
      if (safeStatus) {
        statusEl.textContent = safeStatus;
      } else {
        statusEl.hidden = true;
      }

      spriteWrap.appendChild(img);
      el.appendChild(spriteWrap);
      el.appendChild(label);
      el.appendChild(statusEl);

      avatarsLayer.appendChild(el);
      const initialRoom = safeRoom || (id === state.selfId ? state.currentRoom : "lounge");
      el.hidden = initialRoom !== state.currentRoom;
      user = {
        id,
        name: safeName,
        avatar: safeAvatar,
        status: safeStatus || "",
        room: initialRoom,
        x: clampedX,
        y: clampedY,
        el,
        imgEl: img,
        nameEl: label,
        statusEl,
        walkTimer: null,
        stepInterval: null,
        bubbleEl: null,
        bubbleTimer: null,
        leaveTimer: null,
        lastBroadcastAt: 0,
      };
      state.users.set(id, user);
      img.src = resolveAvatarSrc(user);
      updateLobbyCountBadge();
      return;
    }

    if (user.leaveTimer) {
      clearTimeout(user.leaveTimer);
      user.leaveTimer = null;
    }
    user.name = safeName;
    user.avatar = safeAvatar;
    if (safeRoom !== undefined) {
      user.room = safeRoom;
      if (user.el) user.el.hidden = user.room !== state.currentRoom;
      updateLobbyCountBadge();
    }
    if (safeStatus !== undefined) {
      user.status = safeStatus;
      if (user.statusEl) {
        if (safeStatus) {
          user.statusEl.textContent = safeStatus;
          user.statusEl.hidden = false;
        } else {
          user.statusEl.hidden = true;
        }
      }
    }
    const isCustomDoodle = !PRESET_SOURCES[safeAvatar] && !state.hiddenDoodles.has(id);
    if (user.el) {
      user.el.classList.toggle("has-custom-doodle", isCustomDoodle);
    }
    if (user.nameEl) {
      renderAvatarNameLabel(user.nameEl, id, safeName, isCustomDoodle);
    }
    if (user.imgEl) {
      const nextSrc = resolveAvatarSrc(user);
      if (user.imgEl.getAttribute("src") !== nextSrc) {
        user.imgEl.src = nextSrc;
      }
    }

    const dx = clampedX - user.x;
    const dy = clampedY - user.y;
    // Flip avatar horizontally to face left/right movement direction
    if (dx < -0.15) {
      user.el.classList.add("is-facing-left");
    } else if (dx > 0.15) {
      user.el.classList.remove("is-facing-left");
    }

    const dist = Math.hypot(dx, dy);
    if (dist > 0.05) {
      user.x = clampedX;
      user.y = clampedY;
      const walkMs = animateMove ? Math.round(clamp(dist * 16, 220, 1250)) : 0;
      user.el.style.setProperty("--walk-ms", `${walkMs}ms`);
      user.el.style.left = `${clampedX}%`;
      user.el.style.top = `${clampedY}%`;
      user.el.style.zIndex = String(10 + Math.round(clampedY));

      if (animateMove && walkMs > 0) {
        user.el.classList.add("is-walking");
        if (user.walkTimer) clearTimeout(user.walkTimer);
        if (user.stepInterval) clearInterval(user.stepInterval);
        if (playSteps && id === state.selfId) {
          MacSfx.step();
          user.stepInterval = setInterval(() => MacSfx.step(), 270);
        }
        user.walkTimer = setTimeout(() => {
          user.el.classList.remove("is-walking");
          if (user.stepInterval) {
            clearInterval(user.stepInterval);
            user.stepInterval = null;
          }
        }, walkMs);
      }
    }
  }

  function removeAvatar(id) {
    const user = state.users.get(id);
    if (!user) return;
    if (user.walkTimer) clearTimeout(user.walkTimer);
    if (user.stepInterval) clearInterval(user.stepInterval);
    if (user.bubbleTimer) clearTimeout(user.bubbleTimer);
    if (user.leaveTimer) clearTimeout(user.leaveTimer);
    if (user.el && user.el.parentNode) user.el.parentNode.removeChild(user.el);
    state.users.delete(id);
    updateLobbyCountBadge();
  }

  function resolveSeatSnap(xPct, yPct, snapToSeat) {
    for (const seat of SEAT_SPOTS) {
      if (Math.hypot(xPct - seat.x, yPct - seat.y) <= seat.radius) {
        return {
          x: snapToSeat ? seat.x : xPct,
          y: snapToSeat ? seat.y : yPct,
          status: seat.status,
        };
      }
    }
    return { x: xPct, y: yPct, status: "" };
  }

  function showReactionFloat(userId, reactionKey) {
    if (state.mutedUsers.has(userId)) return;
    const src = REACTION_SOURCES[reactionKey];
    const user = state.users.get(userId);
    if (!src || !user || !user.el) return;

    const img = document.createElement("img");
    img.className = "lobby-reaction-float";
    img.src = src;
    img.alt = reactionKey;
    user.el.appendChild(img);
    setTimeout(() => {
      if (img.parentNode) img.parentNode.removeChild(img);
    }, 2150);
  }

  function triggerSelfReaction(reactionKey) {
    if (!REACTION_SOURCES[reactionKey] || !state.profile) return;
    const now = Date.now();
    if (now - state.lastReactionSentAt < REACTION_COOLDOWN_MS) return;
    state.lastReactionSentAt = now;

    MacSfx.arrive();
    showReactionFloat(state.selfId, reactionKey);

    if (state.channel && state.channelReady) {
      state.channel.send({
        type: "broadcast",
        event: "reaction",
        payload: { id: state.selfId, reaction: reactionKey },
      });
    }
    state.selfReactionListeners.forEach((fn) => {
      try {
        fn(reactionKey);
      } catch (err) {
        // Ignore listener error
      }
    });
  }

  function setupReactions() {
    if (reactionBarEl) {
      reactionBarEl.addEventListener("click", (e) => {
        const btn = e.target.closest(".lobby-reaction-btn");
        if (!btn) return;
        e.stopPropagation();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        triggerSelfReaction(btn.dataset.reaction || "wave");
      });
    }
  }

  // =========================================================================
  // 1-Click "Share My Doodle" Retro Mac Square Card (1080x1080 PNG)
  // =========================================================================

  function downloadDoodleCard() {
    if (!state.profile) {
      openAvatarModal();
      return;
    }
    MacSfx.click();
    const avatarSrc = resolveAvatarSrc({
      id: state.selfId,
      avatar: state.profile.avatar,
    });
    const avatarImg = new Image();
    avatarImg.crossOrigin = "anonymous";
    avatarImg.onload = () => {
      const size = 1080;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // 1. Classic 2001 Mac OS X Pinstripe Background
      ctx.fillStyle = "#f4f4f4";
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#e8e8e8";
      for (let y = 0; y < size; y += 6) {
        ctx.fillRect(0, y, size, 2);
      }

      function roundRectPath(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      }

      // 2. Centered Mac Window
      const wx = 110;
      const wy = 110;
      const ww = 860;
      const wh = 860;
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.16)";
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 16;
      roundRectPath(wx, wy, ww, wh, 18);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();

      roundRectPath(wx, wy, ww, wh, 18);
      ctx.strokeStyle = "#b0b0b6";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Titlebar
      ctx.save();
      roundRectPath(wx, wy, ww, wh, 18);
      ctx.clip();
      const grad = ctx.createLinearGradient(0, wy, 0, wy + 72);
      grad.addColorStop(0, "#f4f4f5");
      grad.addColorStop(1, "#dcdcdf");
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, 72);
      ctx.strokeStyle = "#b0b0b6";
      ctx.beginPath();
      ctx.moveTo(wx, wy + 72);
      ctx.lineTo(wx + ww, wy + 72);
      ctx.stroke();
      ctx.restore();

      // Traffic-light dots
      const dots = [
        { x: wx + 36, c: "#ff5f56" },
        { x: wx + 68, c: "#ffbd2e" },
        { x: wx + 100, c: "#27c93f" },
      ];
      dots.forEach((d) => {
        ctx.beginPath();
        ctx.arc(d.x, wy + 36, 10, 0, Math.PI * 2);
        ctx.fillStyle = d.c;
        ctx.fill();
      });

      // Title text
      ctx.fillStyle = "#111111";
      ctx.font = "700 24px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("hngt — lobby", size / 2, wy + 37);

      // Hand-drawn Notion-style minimal rug oval
      ctx.save();
      roundRectPath(240, 390, 600, 310, 120);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();

      // Drawn / Selected Avatar big & crisp on the rug
      const avSize = 310;
      ctx.drawImage(
        avatarImg,
        (size - avSize) / 2,
        305,
        avSize,
        avSize
      );

      // Nickname Aqua pill
      const nameText = state.profile.name || "guest";
      ctx.font = "700 32px -apple-system, BlinkMacSystemFont, sans-serif";
      const textW = ctx.measureText(nameText).width;
      const pillW = Math.max(170, textW + 56);
      const pillX = (size - pillW) / 2;
      const pillY = 640;
      roundRectPath(pillX, pillY, pillW, 56, 28);
      ctx.fillStyle = "#f4f9ff";
      ctx.fill();
      ctx.strokeStyle = "#9cc0ef";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#1c52a4";
      ctx.fillText(nameText, size / 2, pillY + 29);

      // Clean lowercase footer inside window
      ctx.fillStyle = "#66666e";
      ctx.font = "600 26px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("hangouttt.me", size / 2, wy + wh - 56);

      const link = document.createElement("a");
      link.download = `hngt-${nameText.replace(/[^a-z0-9_-]/gi, "") || "doodle"}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    avatarImg.src = avatarSrc;
  }

  function setupShareDoodleBtn() {
    if (shareDoodleBtn) {
      shareDoodleBtn.addEventListener("click", () => downloadDoodleCard());
    }
  }

  function showSpeechBubble(userId, rawText, addToPanel = true) {
    if (state.mutedUsers.has(userId)) return;
    const user = state.users.get(userId);
    if (!user || !user.el) return;
    const maxLen = isNpcId(userId) ? 120 : MAX_CHAT_CHARS;
    const text = censorText(String(rawText || "")).slice(0, maxLen).trim();
    if (!text || (!isNpcId(userId) && isGibberishSpam(text))) return;

    if (addToPanel) {
      appendChatPanelMessage(userId, user.name, text);
    }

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

  // =========================================================================
  // Supabase Realtime ("public:lobby:v1") + Live Room Occupancy Badges
  // =========================================================================

  async function trackSelfPresence() {
    if (!state.channel || !state.channelReady || !state.profile) return;
    if (state.presenceSyncTimer) {
      clearTimeout(state.presenceSyncTimer);
      state.presenceSyncTimer = null;
    }
    const avatarPayload =
      typeof state.profile.avatar === "string" &&
      state.profile.avatar.length <= MAX_CUSTOM_AVATAR_BYTES
        ? state.profile.avatar
        : "preset:bean";
    const meta = {
      id: state.selfId,
      name: state.profile.name,
      avatar: avatarPayload,
      x: Math.round(state.selfPos.x),
      y: Math.round(state.selfPos.y),
      status: state.selfStatus || "",
      room: state.currentRoom,
    };
    try {
      const status = await state.channel.track(meta);
      if (status !== "ok" && avatarPayload !== "preset:bean") {
        // Fallback if Presence ever rejects custom doodle payload so user is never invisible
        await state.channel.track({ ...meta, avatar: "preset:bean" });
      }
    } catch (e) {
      if (avatarPayload !== "preset:bean") {
        try {
          await state.channel.track({ ...meta, avatar: "preset:bean" });
        } catch (err) {
          // Ignore transient error
        }
      }
    }
  }

  function schedulePresencePositionSync() {
    if (state.presenceSyncTimer) return;
    state.presenceSyncTimer = setTimeout(() => {
      state.presenceSyncTimer = null;
      trackSelfPresence();
    }, PRESENCE_SYNC_DEBOUNCE_MS);
  }

  function sendMoveBroadcastNow() {
    if (!state.channel || !state.channelReady || !state.profile) return;
    state.lastMoveSentAt = Date.now();
    state.channel.send({
      type: "broadcast",
      event: "move",
      payload: {
        id: state.selfId,
        name: state.profile.name,
        x: Math.round(state.selfPos.x),
        y: Math.round(state.selfPos.y),
        status: state.selfStatus || "",
        room: state.currentRoom,
      },
    });
    schedulePresencePositionSync();
  }

  function broadcastSelfMove(force = false) {
    if (!state.channel || !state.channelReady) return;
    const now = Date.now();
    const elapsed = now - state.lastMoveSentAt;
    if (force || elapsed >= MOVE_COOLDOWN_MS) {
      if (state.pendingMoveTimer) {
        clearTimeout(state.pendingMoveTimer);
        state.pendingMoveTimer = null;
      }
      sendMoveBroadcastNow();
      return;
    }
    // Trailing-edge schedule: never drop the latest destination coordinate
    if (!state.pendingMoveTimer) {
      state.pendingMoveTimer = setTimeout(() => {
        state.pendingMoveTimer = null;
        sendMoveBroadcastNow();
      }, Math.max(20, MOVE_COOLDOWN_MS - elapsed));
    }
  }

  function connectLobbyRealtime() {
    const db = getSupabaseClient();
    if (!db || !state.profile || state.channel) return;

    const activeChannelName = state.privateRoomSlug
      ? `${LOBBY_CHANNEL_NAME}:p:${state.privateRoomSlug}`
      : LOBBY_CHANNEL_NAME;
    const channel = db.channel(activeChannelName, {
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
        const isNewArrival = !existing && state.hasSyncedPresence;
        const freshBroadcast =
          existing && Date.now() - (existing.lastBroadcastAt || 0) < 3500;
        const nextStatus = freshBroadcast
          ? existing.status
          : typeof meta.status === "string"
            ? meta.status
            : "";
        const nextRoom = freshBroadcast
          ? existing.room
          : meta.room === "games"
            ? "games"
            : "lounge";
        upsertAvatar(
          meta.id,
          meta.name,
          meta.avatar,
          existing ? existing.x : meta.x,
          existing ? existing.y : meta.y,
          false,
          false,
          nextStatus,
          nextRoom
        );

        if (isNewArrival && !state.mutedUsers.has(meta.id)) {
          const safeName = censorText(String(meta.name || "guest")).slice(0, 14) || "guest";
          appendSystemLine(`${safeName} walked in`);
          MacSfx.arrive();
        }
      });

      Array.from(state.users.keys()).forEach((uid) => {
        if (!activeIds.has(uid) && !isNpcId(uid)) {
          const u = state.users.get(uid);
          if (u && !u.leaveTimer) {
            u.leaveTimer = setTimeout(() => {
              u.leaveTimer = null;
              const pNow = channel.presenceState() || {};
              if (pNow[uid] && pNow[uid].length) return;
              removeAvatar(uid);
              const remainingIds = new Set(
                Array.from(state.users.keys()).filter((id) => !isNpcId(id))
              );
              state.presenceListeners.forEach((fn) => {
                try {
                  fn(remainingIds);
                } catch (err) {
                  // Ignore listener error
                }
              });
            }, 1600);
          }
        }
      });

      state.hasSyncedPresence = true;
      updateLobbyCountBadge();
      const activeIdSet = new Set(
        Array.from(state.users.keys()).filter((id) => !isNpcId(id))
      );
      state.presenceListeners.forEach((fn) => {
        try {
          fn(activeIdSet);
        } catch (err) {
          // Ignore listener error
        }
      });
    });

    channel.on("broadcast", { event: "game" }, ({ payload }) => {
      if (!payload || payload.from === state.selfId) return;
      state.gameListeners.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          // Ignore listener error
        }
      });
    });

    channel.on("broadcast", { event: "watch" }, ({ payload }) => {
      if (!payload || payload.from === state.selfId) return;
      state.watchListeners.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          // Ignore listener error
        }
      });
    });

    channel.on("broadcast", { event: "move" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      const existing = state.users.get(payload.id);
      upsertAvatar(
        payload.id,
        existing ? existing.name : payload.name || "guest",
        existing ? existing.avatar : "preset:bean",
        payload.x,
        payload.y,
        Boolean(existing),
        false,
        typeof payload.status === "string" ? payload.status : "",
        payload.room === "games" ? "games" : payload.room === "lounge" ? "lounge" : undefined
      );
      const updated = state.users.get(payload.id);
      if (updated) updated.lastBroadcastAt = Date.now();
    });

    channel.on("broadcast", { event: "reaction" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      if (state.mutedUsers.has(payload.id)) return;
      if (!REACTION_SOURCES[payload.reaction]) return;
      MacSfx.arrive();
      showReactionFloat(payload.id, payload.reaction);
    });

    channel.on("broadcast", { event: "avatar_flag" }, ({ payload }) => {
      if (!payload || !payload.targetId || !payload.fromId) return;
      const tid = String(payload.targetId);
      const fid = String(payload.fromId);
      if (!state.avatarFlagReports.has(tid)) {
        state.avatarFlagReports.set(tid, new Set());
      }
      const reporters = state.avatarFlagReports.get(tid);
      reporters.add(fid);
      if (reporters.size >= 2) {
        state.hiddenDoodles.add(tid);
        if (tid === state.selfId && state.profile && !PRESET_SOURCES[state.profile.avatar]) {
          state.profile.avatar = "preset:bean";
          state.selfHdSketch = null;
          saveProfile(state.profile);
          upsertAvatar(
            state.selfId,
            state.profile.name,
            state.profile.avatar,
            state.selfPos.x,
            state.selfPos.y,
            false
          );
          trackSelfPresence();
          appendSystemLine("your custom doodle was reverted to default");
        } else {
          const target = state.users.get(tid);
          if (target) {
            if (target.el) target.el.classList.remove("has-custom-doodle");
            if (target.imgEl) target.imgEl.src = resolveAvatarSrc(target);
          }
        }
      }
    });

    channel.on("broadcast", { event: "chat" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      if (!state.mutedUsers.has(payload.id)) {
        MacSfx.receive();
      }
      showSpeechBubble(payload.id, payload.text, true);
    });

    channel.on("broadcast", { event: "invite" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      if (state.mutedUsers.has(payload.id)) return;
      const slug =
        typeof payload.slug === "string" && /^[a-z0-9][a-z0-9_-]{2,64}$/i.test(payload.slug)
          ? payload.slug.toLowerCase()
          : "";
      if (!slug) return;
      const safeTitle = censorText(String(payload.title || "live room")).slice(0, 26) || "live room";
      const safeCat = String(payload.category || "Casual Conversations").slice(0, 24);
      const href = `room.html?r=${encodeURIComponent(slug)}&t=${encodeURIComponent(safeTitle)}&c=${encodeURIComponent(safeCat)}`;
      const sender = state.users.get(payload.id);
      const senderName = (sender && sender.name) || censorText(String(payload.name || "guest")).slice(0, 14) || "guest";
      MacSfx.receive();
      appendInviteCard(payload.id, senderName, safeTitle, href);
      showSpeechBubble(payload.id, `join ${safeTitle}!`, false);
    });

    channel.on("broadcast", { event: "game_invite" }, ({ payload }) => {
      if (!payload || !payload.id || payload.id === state.selfId) return;
      if (state.mutedUsers.has(payload.id)) return;
      const gameKey = GAME_INVITE_LABELS[payload.game] ? payload.game : "";
      if (!gameKey) return;
      const matchId =
        typeof payload.matchId === "string" && /^[a-z0-9_-]{2,24}$/i.test(payload.matchId)
          ? payload.matchId
          : "main";
      const sender = state.users.get(payload.id);
      const senderName =
        (sender && sender.name) ||
        censorText(String(payload.name || "guest")).slice(0, 14) ||
        "guest";
      MacSfx.receive();
      appendGameInviteCard(payload.id, senderName, gameKey, matchId);
      showSpeechBubble(payload.id, `play ${GAME_INVITE_LABELS[gameKey]}?`, false);
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        state.channelReady = true;
        trackSelfPresence();
        consumePendingDeepLinkGame();
        state.channelReadyListeners.forEach((fn) => {
          try {
            fn();
          } catch (err) {
            // Ignore listener error
          }
        });
      } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
        state.channelReady = false;
      }
    });

    state.channel = channel;
  }

  function disconnectLobbyRealtime() {
    state.channelReady = false;
    state.hasSyncedPresence = false;
    if (state.pendingMoveTimer) {
      clearTimeout(state.pendingMoveTimer);
      state.pendingMoveTimer = null;
    }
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

  function scheduleRoomsCacheRefresh() {
    if (state.roomsRefreshTimer) return;
    state.roomsRefreshTimer = setTimeout(async () => {
      state.roomsRefreshTimer = null;
      state.roomsCache.fetchedAt = 0;
      await fetchCachedRooms(true);
      if (state.activeZoneCategory && zonePopover && !zonePopover.hidden) {
        const activeBtn = document.querySelector(".lobby-zone.is-active");
        openZonePopover(state.activeZoneCategory, activeBtn);
      }
    }, 350);
  }

  function connectRoomCountsListener() {
    if (
      state.roomCountsChannel ||
      !window.OpenRoomDB ||
      typeof window.OpenRoomDB.subscribeToRoomCounts !== "function"
    ) {
      return;
    }
    state.roomCountsChannel = window.OpenRoomDB.subscribeToRoomCounts(
      (counts) => {
        state.roomPresenceCounts = counts || {};
        updateFurnitureLiveBadges();
        if (state.activeZoneCategory && zonePopover && !zonePopover.hidden) {
          const activeBtn = document.querySelector(".lobby-zone.is-active");
          openZonePopover(state.activeZoneCategory, activeBtn);
        }
      },
      () => {
        // Real-time INSERT / UPDATE / DELETE on public.rooms from Directory or elsewhere
        scheduleRoomsCacheRefresh();
      }
    );
  }

  function disconnectRoomCountsListener() {
    if (state.roomsRefreshTimer) {
      clearTimeout(state.roomsRefreshTimer);
      state.roomsRefreshTimer = null;
    }
    if (
      state.roomCountsChannel &&
      window.OpenRoomDB &&
      typeof window.OpenRoomDB.unsubscribeFromRooms === "function"
    ) {
      window.OpenRoomDB.unsubscribeFromRooms(state.roomCountsChannel);
    }
    state.roomCountsChannel = null;
  }

  function updateFurnitureLiveBadges() {
    const rooms = state.roomsCache.rooms || [];
    const countsByCategory = {};
    const knownSlugs = new Set();
    let totalLive = 0;

    rooms.forEach((room) => {
      const slug = getEmbeddedRoomSlug(room.meet_url);
      if (!slug) return;
      knownSlugs.add(slug);
      const live = Math.max(0, Number(state.roomPresenceCounts[slug]) || 0);
      if (live > 0) {
        totalLive += live;
        if (room.category) {
          countsByCategory[room.category] = (countsByCategory[room.category] || 0) + live;
        }
      }
    });

    // Fallback safety net: if someone joined a newly created room not yet in our cache, refresh once (15s cooldown per slug)
    const nowTs = Date.now();
    let shouldRefresh = false;
    Object.keys(state.roomPresenceCounts).forEach((slug) => {
      if (Number(state.roomPresenceCounts[slug]) > 0 && !knownSlugs.has(slug)) {
        const lastChecked = state.unknownSlugCheckedAt[slug] || 0;
        if (nowTs - lastChecked > 15000) {
          state.unknownSlugCheckedAt[slug] = nowTs;
          shouldRefresh = true;
        }
      }
    });
    if (shouldRefresh) {
      scheduleRoomsCacheRefresh();
    }

    countsByCategory.all = totalLive;

    document.querySelectorAll("[data-zone-live]").forEach((badge) => {
      const cat = badge.getAttribute("data-zone-live");
      const count = countsByCategory[cat] || 0;
      if (count > 0) {
        badge.innerHTML = `<span class="lobby-zone-live-dot"></span>${count} live`;
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    });
  }

  // =========================================================================
  // 1-Click Video Room Invite Picker (Lobby -> Video Room Bridge)
  // =========================================================================

  function closeInvitePopover() {
    if (invitePopover) invitePopover.hidden = true;
    if (inviteCreateForm) inviteCreateForm.hidden = true;
    if (inviteInstantToggleBtn) inviteInstantToggleBtn.hidden = false;
    if (inviteBtn) inviteBtn.classList.remove("is-active");
  }

  async function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(str)
      );
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return str;
  }

  function sendRoomInvite(slug, title, category) {
    if (!state.profile || !slug) return;
    const now = Date.now();
    if (now - state.lastInviteSentAt < INVITE_COOLDOWN_MS) {
      MacSfx.reject();
      return;
    }
    state.lastInviteSentAt = now;
    const safeTitle = censorText(String(title || "lobby hangout")).slice(0, 26) || "lobby hangout";
    const safeCat = String(category || "Casual Chat");
    const href = `room.html?r=${encodeURIComponent(slug)}&t=${encodeURIComponent(safeTitle)}&c=${encodeURIComponent(safeCat)}`;

    MacSfx.send();
    closeInvitePopover();
    appendInviteCard(state.selfId, state.profile.name, safeTitle, href);
    showSpeechBubble(state.selfId, `join ${safeTitle}!`, false);

    if (state.channel && state.channelReady) {
      state.channel.send({
        type: "broadcast",
        event: "invite",
        payload: {
          id: state.selfId,
          name: state.profile.name,
          slug,
          title: safeTitle,
          category: safeCat,
        },
      });
    }
  }

  function sendGameInvite(gameKey, matchId) {
    if (!state.profile || !GAME_INVITE_LABELS[gameKey]) return false;
    const now = Date.now();
    if (now - state.lastInviteSentAt < INVITE_COOLDOWN_MS) {
      MacSfx.reject();
      return false;
    }
    state.lastInviteSentAt = now;
    const safeMatchId =
      typeof matchId === "string" && /^[a-z0-9_-]{2,24}$/i.test(matchId)
        ? matchId
        : `m-${Math.random().toString(36).slice(2, 7)}`;

    MacSfx.send();
    closeInvitePopover();
    appendGameInviteCard(state.selfId, state.profile.name, gameKey, safeMatchId);
    showSpeechBubble(state.selfId, `play ${GAME_INVITE_LABELS[gameKey]}?`, false);

    if (state.channel && state.channelReady) {
      state.channel.send({
        type: "broadcast",
        event: "game_invite",
        payload: {
          id: state.selfId,
          name: state.profile.name,
          game: gameKey,
          matchId: safeMatchId,
        },
      });
    }
    return true;
  }

  async function openInvitePopover() {
    if (!invitePopover) return;
    if (!state.profile) {
      openAvatarModal();
      return;
    }
    closeZonePopover();

    const isGames = state.currentRoom === "games";
    if (invitePopoverTitle) {
      invitePopoverTitle.textContent = isGames
        ? "invite lobby to game"
        : "invite lobby to video room";
    }
    if (inviteVideoSection) inviteVideoSection.hidden = isGames;
    if (inviteGameSection) inviteGameSection.hidden = !isGames;

    invitePopover.hidden = false;
    if (inviteBtn) inviteBtn.classList.add("is-active");
    if (isGames || !inviteActiveList) return;
    inviteActiveList.innerHTML = `<div class="zone-room-sub">loading...</div>`;

    const allRooms = await fetchCachedRooms();
    const visible = allRooms
      .filter((r) => {
        if (r.is_locked) return false;
        const slug = getEmbeddedRoomSlug(r.meet_url);
        if (!slug) return false;
        const lowerTitle = (r.title || "").trim().toLowerCase();
        const live = Number(state.roomPresenceCounts[slug]) || 0;
        if (!r.description && SECONDARY_EVERGREEN_TITLES.has(lowerTitle) && live === 0) {
          return false;
        }
        return true;
      })
      .slice(0, 5);

    if (!visible.length) {
      inviteActiveList.innerHTML = `<div class="zone-room-sub">no public rooms yet</div>`;
      return;
    }

    inviteActiveList.innerHTML = "";
    visible.forEach((room) => {
      const slug = getEmbeddedRoomSlug(room.meet_url);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "invite-pick-btn";
      const live = Number(state.roomPresenceCounts[slug]) || 0;
      const catShort = live > 0 ? `${live} live` : (room.category || "").toLowerCase();
      btn.innerHTML = `<span class="invite-pick-title">${escapeHTML(room.title || "room")}</span><span class="invite-pick-cat">${escapeHTML(catShort)}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        sendRoomInvite(slug, room.title || "live room", room.category || "Casual Chat");
      });
      inviteActiveList.appendChild(btn);
    });
  }

  function setupInvitePicker() {
    if (inviteBtn) {
      inviteBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        if (invitePopover && !invitePopover.hidden) {
          closeInvitePopover();
        } else {
          openInvitePopover();
        }
      });
    }
    if (invitePopoverClose) {
      invitePopoverClose.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        closeInvitePopover();
      });
    }
    if (inviteGameSection) {
      inviteGameSection.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-invite-game]");
        if (!btn) return;
        e.stopPropagation();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const gameKey = btn.getAttribute("data-invite-game");
        if (!GAME_INVITE_LABELS[gameKey]) return;
        const matchId = `m-${Math.random().toString(36).slice(2, 7)}`;
        if (window.HngtGames && typeof window.HngtGames.openGame === "function") {
          window.HngtGames.openGame(gameKey, matchId, { autoJoin: true, create: true });
        }
        sendGameInvite(gameKey, matchId);
      });
    }
    if (inviteInstantToggleBtn && inviteCreateForm) {
      inviteInstantToggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const willOpen = inviteCreateForm.hidden;
        inviteCreateForm.hidden = !willOpen;
        inviteInstantToggleBtn.hidden = willOpen;
        if (willOpen && inviteRoomTitleInput) {
          if (!inviteRoomTitleInput.value.trim()) {
            inviteRoomTitleInput.placeholder = `${state.profile.name}'s room`.slice(0, 20);
          }
          inviteRoomTitleInput.focus();
        }
      });
    }
    if (inviteCreateForm) {
      let isCreatingLobbyRoom = false;
      inviteCreateForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isCreatingLobbyRoom) return;
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const rawTitle = (inviteRoomTitleInput ? inviteRoomTitleInput.value : "").trim();
        const fallbackTitle = `${state.profile.name}'s room`.slice(0, 20);
        const cleanTitle = (censorText(rawTitle) || fallbackTitle).slice(0, 20);
        if (cleanTitle.length < 3) {
          MacSfx.reject();
          if (inviteRoomTitleInput) inviteRoomTitleInput.focus();
          return;
        }
        const category = normalizeRoomCategory(
          (inviteRoomCatSelect ? inviteRoomCatSelect.value : "") || "Casual Chat"
        );

        isCreatingLobbyRoom = true;
        if (inviteCreateSubmitBtn) {
          inviteCreateSubmitBtn.disabled = true;
          inviteCreateSubmitBtn.textContent = "creating...";
        }

        try {
          const slug = generateInstantSlug();
          const meetUrl = `https://hangouttt.me/room?r=${slug}`;
          // Register in Supabase so this instant room appears in /directory & corner zones immediately
          if (
            window.OpenRoomDB &&
            typeof window.OpenRoomDB.createRoom === "function"
          ) {
            const rawToken =
              window.crypto && typeof window.crypto.randomUUID === "function"
                ? window.crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
            const tokenHash = await sha256Hex(rawToken);
            const identity =
              window.HngtGuard && typeof window.HngtGuard.getIdentity === "function"
                ? await window.HngtGuard.getIdentity()
                : {};
            await window.OpenRoomDB.createRoom({
              title: cleanTitle,
              description: null,
              category,
              meetUrl,
              durationMinutes: 60,
              managementTokenHash: tokenHash,
              creatorIpHash: (identity && identity.ipHash) || null,
              creatorDeviceHash: (identity && identity.deviceHash) || null,
            });
            state.roomsCache.fetchedAt = 0;
            fetchCachedRooms();
          }
          if (inviteRoomTitleInput) inviteRoomTitleInput.value = "";
          // Stay on lobby tab with the invite card posted; clicking "join" opens the meeting in a new tab
          sendRoomInvite(slug, cleanTitle, category);
        } catch (err) {
          MacSfx.reject();
        } finally {
          isCreatingLobbyRoom = false;
          if (inviteCreateSubmitBtn) {
            inviteCreateSubmitBtn.disabled = false;
            inviteCreateSubmitBtn.textContent = "create & invite";
          }
        }
      });
    }
  }

  // =========================================================================
  // Stage Click-to-Walk, WASD / Arrow Keys, & Chat Submission (Anti-Spam)
  // =========================================================================

  const MOVE_KEY_MAP = {
    w: "up",
    arrowup: "up",
    s: "down",
    arrowdown: "down",
    a: "left",
    arrowleft: "left",
    d: "right",
    arrowright: "right",
  };

  function isTypingInField() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
  }

  function stopKeyboardWalk() {
    const wasMoving = state.heldKeys.size > 0;
    state.heldKeys.clear();
    if (state.keyRafId) {
      cancelAnimationFrame(state.keyRafId);
      state.keyRafId = null;
    }
    const selfUser = state.users.get(state.selfId);
    if (selfUser && selfUser.el) {
      selfUser.el.classList.remove("is-walking");
    }
    if (wasMoving) {
      broadcastSelfMove(true);
    }
  }

  function runKeyboardWalkFrame(ts) {
    if (!state.heldKeys.size || !state.profile) {
      stopKeyboardWalk();
      return;
    }
    const dt = state.keyLastTime ? Math.min(0.05, (ts - state.keyLastTime) / 1000) : 0.016;
    state.keyLastTime = ts;

    let vx = 0;
    let vy = 0;
    if (state.heldKeys.has("left")) vx -= 1;
    if (state.heldKeys.has("right")) vx += 1;
    if (state.heldKeys.has("up")) vy -= 1;
    if (state.heldKeys.has("down")) vy += 1;

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      const nextX = clamp(
        state.selfPos.x + vx * KEY_WALK_SPEED * dt,
        FLOOR_BOUNDS.minX,
        FLOOR_BOUNDS.maxX
      );
      const nextY = clamp(
        state.selfPos.y + vy * KEY_WALK_SPEED * 1.35 * dt,
        FLOOR_BOUNDS.minY,
        FLOOR_BOUNDS.maxY
      );
      if (Math.abs(nextX - state.selfPos.x) > 0.01 || Math.abs(nextY - state.selfPos.y) > 0.01) {
        state.selfPos = { x: nextX, y: nextY };
        const seatCheck =
          state.currentRoom === "lounge"
            ? resolveSeatSnap(nextX, nextY, false)
            : { x: nextX, y: nextY, status: state.selfGameStatus || "" };
        state.selfStatus = seatCheck.status;
        const selfUser = state.users.get(state.selfId);
        if (selfUser) {
          if (selfUser.walkTimer) clearTimeout(selfUser.walkTimer);
          if (selfUser.stepInterval) {
            clearInterval(selfUser.stepInterval);
            selfUser.stepInterval = null;
          }
          selfUser.el.classList.add("is-walking");
        }
        upsertAvatar(
          state.selfId,
          state.profile.name,
          state.profile.avatar,
          nextX,
          nextY,
          false,
          false,
          state.selfStatus
        );
        MacSfx.step();
        broadcastSelfMove(false);
      }
    }

    state.keyRafId = requestAnimationFrame(runKeyboardWalkFrame);
  }

  function setupKeyboardWalking() {
    window.addEventListener("keydown", (e) => {
      if (isTypingInField()) return;
      if (
        (setupModal && setupModal.classList.contains("is-open")) ||
        (reportModal && reportModal.classList.contains("is-open")) ||
        (window.HngtGames && typeof window.HngtGames.isOpen === "function" && window.HngtGames.isOpen())
      ) {
        return;
      }
      if (!state.profile) return;

      // 1-4 hotkeys for colored iOS micro reactions
      const reactionKey = REACTION_KEYS[e.key];
      if (reactionKey) {
        e.preventDefault();
        triggerSelfReaction(reactionKey);
        return;
      }

      const dir = MOVE_KEY_MAP[String(e.key || "").toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      closeZonePopover();
      closeInvitePopover();
      state.heldKeys.add(dir);
      if (!state.keyRafId) {
        state.keyLastTime = performance.now();
        state.keyRafId = requestAnimationFrame(runKeyboardWalkFrame);
      }
    });

    window.addEventListener("keyup", (e) => {
      const dir = MOVE_KEY_MAP[String(e.key || "").toLowerCase()];
      if (!dir) return;
      state.heldKeys.delete(dir);
      if (!state.heldKeys.size) {
        stopKeyboardWalk();
      }
    });

    window.addEventListener("blur", () => {
      stopKeyboardWalk();
    });
  }

  function flashChatInputRejected() {
    if (!chatInput) return;
    MacSfx.reject();
    chatInput.classList.add("is-rejected");
    setTimeout(() => chatInput.classList.remove("is-rejected"), 450);
  }

  function setupStageInteraction() {
    if (!stageEl) return;

    stageEl.addEventListener("click", (e) => {
      closeInvitePopover();
      if (e.target.closest(".lobby-zone")) {
        return;
      }
      closeZonePopover();
      if (!state.profile) {
        openAvatarModal();
        return;
      }

      const rect = stageEl.getBoundingClientRect();
      const rawX = clamp(((e.clientX - rect.left) / rect.width) * 100, FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxX);
      const rawY = clamp(((e.clientY - rect.top) / rect.height) * 100, FLOOR_BOUNDS.minY, FLOOR_BOUNDS.maxY);
      const snapped =
        state.currentRoom === "lounge"
          ? resolveSeatSnap(rawX, rawY, true)
          : { x: rawX, y: rawY, status: state.selfGameStatus || "" };

      state.selfPos = { x: snapped.x, y: snapped.y };
      state.selfStatus = snapped.status;
      spawnWalkRipple(snapped.x, snapped.y);
      upsertAvatar(
        state.selfId,
        state.profile.name,
        state.profile.avatar,
        snapped.x,
        snapped.y,
        true,
        true,
        state.selfStatus
      );
      broadcastSelfMove(true);
    });

    // Live repeat-key guard: holding 'a' caps cleanly at "aaa" while typing
    if (chatInput) {
      chatInput.addEventListener("input", () => {
        const next = collapseRepeats(chatInput.value).slice(0, MAX_CHAT_CHARS);
        if (next !== chatInput.value) {
          chatInput.value = next;
        }
      });
    }

    if (chatForm && chatInput) {
      chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const now = Date.now();
        if (now - state.lastChatSentAt < CHAT_COOLDOWN_MS) return;

        const collapsed = collapseRepeats(chatInput.value).trim().slice(0, MAX_CHAT_CHARS);
        if (!collapsed) return;

        // Block random keyboard mash gibberish (e.g. "skfnksdfnksdfsasdlk2322")
        if (isGibberishSpam(collapsed)) {
          flashChatInputRejected();
          return;
        }

        const cleaned = censorText(collapsed).slice(0, MAX_CHAT_CHARS);
        if (!cleaned) return;

        state.lastChatSentAt = now;
        chatInput.value = "";
        MacSfx.send();
        showSpeechBubble(state.selfId, cleaned, true);

        if (state.channel && state.channelReady) {
          state.channel.send({
            type: "broadcast",
            event: "chat",
            payload: { id: state.selfId, text: cleaned },
          });
        }
        state.selfChatListeners.forEach((fn) => {
          try {
            fn(cleaned);
          } catch (err) {
            // Ignore listener error
          }
        });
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
      return `directory.html?room=${encodeURIComponent(room.id)}`;
    }
    const slug = getEmbeddedRoomSlug(room.meet_url);
    if (slug) {
      return `room.html?r=${encodeURIComponent(slug)}&t=${encodeURIComponent(room.title || "")}&c=${encodeURIComponent(room.category || "")}`;
    }
    return room.meet_url || "directory.html";
  }

  async function fetchCachedRooms(force = false) {
    const now = Date.now();
    if (!force && now - state.roomsCache.fetchedAt < ROOMS_CACHE_TTL_MS && state.roomsCache.rooms.length) {
      return state.roomsCache.rooms;
    }
    if (!window.OpenRoomDB || typeof window.OpenRoomDB.fetchActiveRooms !== "function") {
      return [];
    }
    const { data } = await window.OpenRoomDB.fetchActiveRooms("all");
    const rows = (Array.isArray(data) ? data : []).map((r) => {
      const rawTitle = r.title || "";
      const normCategory = normalizeRoomCategory(r.category);
      const displayTitle =
        !r.description && rawTitle.trim().toLowerCase() === "coding sesh"
          ? "music & chill"
          : rawTitle;
      return { ...r, title: displayTitle, category: normCategory };
    });
    state.roomsCache = { fetchedAt: now, rooms: rows };
    updateFurnitureLiveBadges();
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
    closeInvitePopover();

    document.querySelectorAll(".lobby-zone.is-active").forEach((z) => {
      z.classList.remove("is-active");
    });
    if (zoneBtn) zoneBtn.classList.add("is-active");

    state.activeZoneCategory = category;
    zonePopoverTitle.textContent = category === "all" ? "all rooms" : category.toLowerCase();
    zonePopoverList.innerHTML = `<div class="zone-room-sub">loading rooms...</div>`;
    zonePopover.hidden = false;

    const allRooms = await fetchCachedRooms();
    const matching = allRooms
      .filter((r) => {
        if (category !== "all" && r.category !== category) return false;
        const slug = getEmbeddedRoomSlug(r.meet_url);
        const live = slug ? Number(state.roomPresenceCounts[slug]) || 0 : 0;
        const lowerTitle = (r.title || "").trim().toLowerCase();
        if (!r.description && SECONDARY_EVERGREEN_TITLES.has(lowerTitle) && live === 0) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const slugA = getEmbeddedRoomSlug(a.meet_url);
        const slugB = getEmbeddedRoomSlug(b.meet_url);
        const liveA = slugA ? Number(state.roomPresenceCounts[slugA]) || 0 : 0;
        const liveB = slugB ? Number(state.roomPresenceCounts[slugB]) || 0 : 0;
        return liveB - liveA;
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
        const slug = getEmbeddedRoomSlug(room.meet_url);
        const live = slug ? Number(state.roomPresenceCounts[slug]) || 0 : 0;
        const liveBadge = live > 0 ? `<span class="zone-room-live-tag">${live} live</span>` : "";
        const href = escapeHTML(getRoomHref(room));
        const targetAttr = ` target="_blank" rel="noopener noreferrer"`;
        return `
          <div class="zone-room-row">
            <div class="zone-room-info">
              <div class="zone-room-title">${title}${liveBadge}</div>
              <div class="zone-room-sub">${desc}</div>
            </div>
            <a href="${href}"${targetAttr} class="aqua-button aqua-button-blue zone-room-join">join</a>
          </div>
        `;
      })
      .join("");
  }

  function setupZones() {
    if (lobbyRoomSwitch) {
      lobbyRoomSwitch.addEventListener("click", (e) => {
        const tab = e.target.closest(".lobby-room-tab");
        if (!tab) return;
        MacSfx.click();
        switchLobbyRoom(tab.getAttribute("data-room-target") || "lounge");
      });
    }

    document.querySelectorAll(".lobby-zone[data-zone-category]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        const cat = btn.dataset.zoneCategory || "Study Together";
        if (state.activeZoneCategory === cat && zonePopover && !zonePopover.hidden) {
          closeZonePopover();
        } else {
          openZonePopover(cat, btn);
        }
      });
    });

    document.querySelectorAll(".lobby-zone[data-switch-room]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        switchLobbyRoom(btn.getAttribute("data-switch-room") || "lounge");
      });
    });

    document.querySelectorAll(".lobby-zone[data-game-table]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        if (!state.profile) {
          openAvatarModal();
          return;
        }
        const gameKey = btn.getAttribute("data-game-table");
        if (window.HngtGames && typeof window.HngtGames.openGame === "function") {
          window.HngtGames.openGame(gameKey);
        }
      });
    });

    if (zonePopoverClose) {
      zonePopoverClose.addEventListener("click", (e) => {
        e.stopPropagation();
        MacSfx.click();
        closeZonePopover();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeZonePopover();
        closeInvitePopover();
        closeLobbyReportModal();
        if (window.HngtGames && typeof window.HngtGames.close === "function") {
          window.HngtGames.close();
        }
        if (setupModal && setupModal.classList.contains("is-open") && state.hasEnteredLobby) {
          closeAvatarModal(false);
        }
      }
    });
  }

  // =========================================================================
  // Boot
  // =========================================================================

  function consumePendingDeepLinkGame() {
    if (!state.pendingDeepLinkGame || !state.profile) return;
    const { game, matchId } = state.pendingDeepLinkGame;
    state.pendingDeepLinkGame = null;
    if (state.currentRoom !== "games") {
      switchLobbyRoom("games");
    }
    if (window.HngtGames && typeof window.HngtGames.openGame === "function") {
      window.HngtGames.openGame(game, matchId, { autoJoin: true });
    }
    try {
      const cleanPath = window.location.pathname.endsWith(".html")
        ? window.location.pathname
        : "/";
      window.history.replaceState({}, "", cleanPath);
    } catch (e) {
      // Ignore history error
    }
  }

  async function init() {
    // Preserve backwards compatibility for shared directory/manage links at /?room= or /?manage=
    const urlParams = new URLSearchParams(window.location.search);
    if (
      urlParams.has("room") ||
      urlParams.has("manage") ||
      urlParams.has("cat") ||
      window.location.hash === "#createmeetModal"
    ) {
      window.location.replace(
        `directory.html${window.location.search}${window.location.hash}`
      );
      return;
    }

    // Deep-link game invite (/play/chess/m-abc12, /play, or legacy ?game=chess&table=m-abc12)
    const playMatch = window.location.pathname.match(/^\/play(?:\/([^/?#]+))?(?:\/([^/?#]+))?/i);
    const deepGame = String(
      (playMatch && playMatch[1] ? decodeURIComponent(playMatch[1]) : "") ||
        urlParams.get("game") ||
        ""
    ).toLowerCase();
    if (GAME_INVITE_LABELS[deepGame]) {
      const rawTable = String(
        (playMatch && playMatch[2] ? decodeURIComponent(playMatch[2]) : "") ||
          urlParams.get("table") ||
          "main"
      );
      const safeTable = /^[a-z0-9_-]{2,24}$/i.test(rawTable) ? rawTable : "main";
      state.pendingDeepLinkGame = { game: deepGame, matchId: safeTable };
    } else if (playMatch) {
      state.currentRoom = "games";
    }

    const rawPrivRoom = (urlParams.get("lobby") || "").trim().toLowerCase();
    if (/^[a-z0-9][a-z0-9_-]{1,22}$/.test(rawPrivRoom)) {
      state.privateRoomSlug = rawPrivRoom;
    }

    if (window.HngtGuard && typeof window.HngtGuard.checkAccess === "function") {
      const access = await window.HngtGuard.checkAccess();
      if (access && access.banned) return;
    }

    state.selfId = await resolveSelfId();
    state.selfHdSketch = loadSavedHdSketch();
    state.selfPos = randomSpawnPos();

    setupSfxToggle();
    setupPrivateRoomControls();
    setupShareDoodleBtn();
    setupSketchpad();
    setupAvatarModal();
    setupReportModal();
    setupReactions();
    setupInvitePicker();
    syncInviteControlForRoom(state.currentRoom);
    setupStageInteraction();
    setupKeyboardWalking();
    setupZones();

    fetchCachedRooms();

    const saved = loadSavedProfile();
    if (saved) {
      // Auto-upgrade existing custom doodles to opaque sticker backing + <= 2.2 KB Presence size
      if (!PRESET_SOURCES[saved.avatar]) {
        if (!saved.opaqueV2) {
          const upgraded = await upgradeSavedDoodleBacking(state.selfHdSketch || saved.avatar);
          if (upgraded) {
            state.selfHdSketch = upgraded.hd;
            saveHdSketch(upgraded.hd);
            saved.avatar = upgraded.avatar;
          }
          saved.opaqueV2 = true;
          saveProfile(saved);
        } else if (saved.avatar.length > MAX_CUSTOM_AVATAR_BYTES) {
          saved.avatar = await compactAvatarDataUrl(saved.avatar);
          saveProfile(saved);
        }
      }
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
      connectLobbyRealtime();
      connectRoomCountsListener();
      state.enterListeners.forEach((fn) => {
        try {
          fn(state.profile);
        } catch (err) {
          // Ignore listener error
        }
      });
    } else {
      openAvatarModal();
      connectRoomCountsListener();
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopKeyboardWalk();
        LobbyBgm.pause();
        if (!state.hiddenDisconnectTimer) {
          state.hiddenDisconnectTimer = setTimeout(() => {
            state.hiddenDisconnectTimer = null;
            if (document.hidden) {
              disconnectLobbyRealtime();
              disconnectRoomCountsListener();
            }
          }, HIDDEN_DISCONNECT_GRACE_MS);
        }
      } else {
        if (state.hiddenDisconnectTimer) {
          clearTimeout(state.hiddenDisconnectTimer);
          state.hiddenDisconnectTimer = null;
        }
        LobbyBgm.resume();
        connectRoomCountsListener();
        scheduleRoomsCacheRefresh();
        if (state.hasEnteredLobby && state.profile) {
          if (!state.channel) {
            connectLobbyRealtime();
          } else {
            trackSelfPresence();
          }
        }
      }
    });

    window.addEventListener("beforeunload", () => {
      if (state.hiddenDisconnectTimer) {
        clearTimeout(state.hiddenDisconnectTimer);
        state.hiddenDisconnectTimer = null;
      }
      disconnectLobbyRealtime();
      disconnectRoomCountsListener();
    });
  }

  function setupPrivateRoomControls() {
    const createBtn = document.getElementById("privateRoomBtn");
    const pillEl = document.getElementById("privateRoomPill");
    const slugEl = document.getElementById("privateRoomSlugText");
    const copyBtn = document.getElementById("privateRoomCopyBtn");
    const leaveBtn = document.getElementById("privateRoomLeaveBtn");

    async function copyText(url) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        try {
          await navigator.clipboard.writeText(url);
          return true;
        } catch (e) {}
      }
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    }

    function buildRoomUrl(slug) {
      const base = `${window.location.origin}${window.location.pathname}`;
      return `${base}?lobby=${encodeURIComponent(slug)}`;
    }

    if (state.privateRoomSlug) {
      if (pillEl) pillEl.hidden = false;
      if (slugEl) slugEl.textContent = `private: ${state.privateRoomSlug}`;
      if (createBtn) createBtn.hidden = true;
      if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
          MacSfx.click();
          const ok = await copyText(buildRoomUrl(state.privateRoomSlug));
          const orig = copyBtn.textContent;
          copyBtn.textContent = ok ? "copied!" : "link";
          setTimeout(() => { copyBtn.textContent = orig; }, 1600);
        });
      }
      if (leaveBtn) {
        leaveBtn.addEventListener("click", () => {
          MacSfx.click();
          const url = new URL(window.location.href);
          url.searchParams.delete("lobby");
          window.location.href = url.toString();
        });
      }
    } else {
      if (pillEl) pillEl.hidden = true;
      if (createBtn) {
        createBtn.hidden = false;
        createBtn.addEventListener("click", async () => {
          MacSfx.click();
          const words = ["cozy", "chill", "hang", "vibe", "late", "club"];
          const w = words[Math.floor(Math.random() * words.length)];
          const code = Math.random().toString(36).slice(2, 5);
          const slug = `${w}-${code}`;
          const targetUrl = buildRoomUrl(slug);
          await copyText(targetUrl);
          window.location.href = targetUrl;
        });
      }
    }
  }

  // =========================================================================
  // Global Window Bridge (Lobby <-> Mini-Games / Watch / Bots)
  // =========================================================================

    window.HngtLobby = {
      getSelf() {
        return {
          id: state.selfId,
          name: (state.profile && state.profile.name) || "guest",
          room: state.currentRoom,
        };
      },
      isPrivateRoom() {
        return Boolean(state.privateRoomSlug);
      },
      getPrivateRoomSlug() {
        return state.privateRoomSlug || "";
      },
      setBgmSuppressed(suppressed) {
        state.bgmSuppressed = Boolean(suppressed);
        if (state.bgmSuppressed) {
          LobbyBgm.pause();
        } else {
          LobbyBgm.resume();
        }
      },
      sendWatchEvent(payload) {
        if (!state.channel || !state.channelReady || !state.profile) return;
        state.channel.send({
          type: "broadcast",
          event: "watch",
          payload: {
            ...payload,
            from: state.selfId,
            fromName: state.profile.name,
          },
        });
      },
      onWatchEvent(fn) {
        if (typeof fn === "function") state.watchListeners.push(fn);
      },
      getActiveUserIds() {
        return new Set(Array.from(state.users.keys()).filter((id) => !isNpcId(id)));
      },
      isEntered() {
        return Boolean(state.hasEnteredLobby && state.profile);
      },
      getRealUserCount() {
        let count = 0;
        state.users.forEach((_, uid) => {
          if (!isNpcId(uid)) count += 1;
        });
        return Math.max(state.profile ? 1 : 0, count);
      },
      npcUpsert(id, name, avatar, x, y, animateMove, status, room) {
        if (!isNpcId(id)) return;
        upsertAvatar(id, name, avatar, x, y, Boolean(animateMove), false, status, room);
      },
      npcRemove(id) {
        if (!isNpcId(id)) return;
        removeAvatar(id);
      },
      npcSpeak(id, text, addToPanel = true) {
        if (!isNpcId(id) || !text) return;
        showSpeechBubble(id, text, addToPanel);
        if (addToPanel) MacSfx.arrive();
      },
      npcReact(id, reactionKey) {
        if (!isNpcId(id) || !REACTION_SOURCES[reactionKey]) return;
        showReactionFloat(id, reactionKey);
      },
      npcInviteGame(id, botName, gameKey) {
        if (!isNpcId(id)) return;
        appendBotGameInviteCard(id, botName, gameKey);
        showSpeechBubble(id, `play ${GAME_INVITE_LABELS[gameKey] || gameKey}?`, false);
        MacSfx.arrive();
      },
      onSelfChat(fn) {
        if (typeof fn === "function") state.selfChatListeners.push(fn);
      },
      onSelfReaction(fn) {
        if (typeof fn === "function") state.selfReactionListeners.push(fn);
      },
      onRoomChange(fn) {
        if (typeof fn === "function") state.roomChangeListeners.push(fn);
      },
      onEnterLobby(fn) {
        if (typeof fn === "function") {
          state.enterListeners.push(fn);
          if (state.hasEnteredLobby && state.profile) {
            try {
              fn(state.profile);
            } catch (err) {
              // Ignore listener error
            }
          }
        }
      },
      sendGameEvent(payload) {
        if (!state.channel || !state.channelReady || !state.profile) return;
        state.channel.send({
          type: "broadcast",
          event: "game",
          payload: {
            ...payload,
            from: state.selfId,
            fromName: state.profile.name,
          },
        });
      },
      onGameEvent(fn) {
        if (typeof fn === "function") state.gameListeners.push(fn);
      },
      onPresenceUpdate(fn) {
        if (typeof fn === "function") state.presenceListeners.push(fn);
      },
      onChannelReady(fn) {
        if (typeof fn === "function") {
          state.channelReadyListeners.push(fn);
          if (state.channelReady) {
            try {
              fn();
            } catch (err) {
              // Ignore listener error
            }
          }
        }
      },
      playSfx(kind) {
        if (kind === "pongHit") MacSfx.pongHit();
        else if (kind === "pongWall") MacSfx.pongWall();
        else if (kind === "win") MacSfx.win();
        else if (kind === "reject") MacSfx.reject();
        else MacSfx.click();
      },
      postSystemLine(text) {
        appendSystemLine(text);
      },
      sendGameInvite(gameKey, matchId) {
        return sendGameInvite(gameKey, matchId);
      },
      switchRoom(room) {
        switchLobbyRoom(room);
      },
      setActivityStatus(nextStatus) {
        const clean = String(nextStatus || "").trim().slice(0, 20);
        if (state.selfGameStatus === clean && state.selfStatus === clean) return;
        state.selfGameStatus = clean;
        state.selfStatus = clean;
        const selfUser = state.users.get(state.selfId);
        if (selfUser && state.profile) {
          upsertAvatar(
            state.selfId,
            state.profile.name,
            state.profile.avatar,
            state.selfPos.x,
            state.selfPos.y,
            false,
            false,
            clean,
            state.currentRoom
          );
        }
        broadcastSelfMove(true);
      },
    };

    if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
