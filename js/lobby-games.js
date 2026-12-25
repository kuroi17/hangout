/**
 * hngt — Notion B&W Lobby Mini-Games (Chess, Ping Pong, Tic-Tac-Toe, Connect 4)
 * Zero-DB, Supabase Broadcast synced, multi-table (matchId), spectating & instant solo vs-bot mode.
 */

(function () {
  "use strict";

  const modalEl = document.getElementById("lobbyGameModal");
  const windowEl = document.getElementById("lobbyGameWindow");
  const closeDot = document.getElementById("lobbyGameCloseDot");
  const titleEl = document.getElementById("lobbyGameTitle");
  const statusEl = document.getElementById("lobbyGameStatus");
  const shareBtnEl = document.getElementById("lobbyGameShareBtn");
  const shareTextEl = document.getElementById("lobbyGameShareText");
  const bodyEl = document.getElementById("lobbyGameBody");
  const footerEl = document.getElementById("lobbyGameFooter");
  let shareResetTimer = null;

  const GAME_KEYS = ["chess", "pong", "ttt", "c4", "tetris", "bomber"];
  const WAIT_EXPIRE_MS = 3 * 60 * 1000; // Matches 3-min chat invite vanish so "1 waiting" never lingers
  const GAME_TITLES = {
    chess: "chess",
    pong: "ping pong",
    ttt: "tic-tac-toe",
    c4: "connect 4",
    tetris: "tetris",
    bomber: "bomb man",
  };
  const GAME_SHORT = {
    chess: "chess",
    pong: "pong",
    ttt: "ttt",
    c4: "connect 4",
    tetris: "tetris",
    bomber: "bomb man",
  };

  let activeGame = null; // "chess" | "pong" | "ttt" | "c4" | "tetris" | "bomber" | null
  let activeMatchId = "main";
  let pendingAutoJoin = null; // { game, matchId, timer }
  let dragOffset = { x: 0, y: 0 };

  function isDarkTheme() {
    return document.documentElement.dataset.theme === "dark";
  }

  function isChristmasHoliday() {
    return document.documentElement.dataset.holiday === "christmas";
  }

  function resetWindowDragPosition() {
    dragOffset = { x: 0, y: 0 };
    if (windowEl) {
      windowEl.style.transform = "";
      windowEl.classList.remove("is-dragging");
    }
  }

  function lobby() {
    return window.HngtLobby || null;
  }

  function selfInfo() {
    const api = lobby();
    return api ? api.getSelf() : { id: "local", name: "guest", room: "games" };
  }

  function send(payload) {
    const api = lobby();
    if (api) api.sendGameEvent(payload);
  }

  function sfx(kind) {
    const api = lobby();
    if (api) api.playSfx(kind);
  }

  function announce(text) {
    const api = lobby();
    if (api && text) api.postSystemLine(text);
  }

  function sendChatGameInvite(gameKey, matchId) {
    const api = lobby();
    if (api && typeof api.sendGameInvite === "function") {
      api.sendGameInvite(gameKey, matchId);
    }
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = String(str || "");
    return div.innerHTML;
  }

  function cleanMatchId(id) {
    return typeof id === "string" && /^[a-z0-9_-]{2,24}$/i.test(id) ? id : "main";
  }

  function newMatchId() {
    return `m-${Math.random().toString(36).slice(2, 7)}`;
  }

  function isViewing(gameKey, st) {
    return activeGame === gameKey && st && activeMatchId === st.matchId;
  }

  function formatModalTitle(gameKey, matchId) {
    const base = GAME_TITLES[gameKey] || gameKey;
    return matchId && matchId !== "main" ? `${base} · table` : base;
  }

  // =========================================================================
  // Minimalist Hand-Inked SVG Chess Pieces (Consistent across all OSes)
  // =========================================================================

  function chessPieceSvg(type, color) {
    const fill = color === "w" ? "#ffffff" : "#161618";
    const stroke = "#111111";
    const inner = color === "w" ? "#111111" : "#f4f4f6";
    const common = `viewBox="0 0 45 45" class="chess-piece-svg" aria-hidden="true"`;

    switch (type) {
      case "p":
        return `<svg ${common}><circle cx="22.5" cy="14" r="5" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/><path d="M15 35c0-6 3-11 7.5-11S30 29 30 35H15z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><line x1="12" y1="36.5" x2="33" y2="36.5" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      case "r":
        return `<svg ${common}><path d="M12 11h5v4h3v-4h5v4h3v-4h5v8l-3 3v11H15V22l-3-3v-8z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><line x1="11" y1="36" x2="34" y2="36" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/><line x1="15" y1="22" x2="30" y2="22" stroke="${inner}" stroke-width="1.6"/></svg>`;
      case "n":
        return `<svg ${common}><path d="M14 35h18v-3c0-5-2-9-4-12 2-2 3-5 2-8-2-3-6-4-10-3l-2-2-2 3c-3 2-5 6-5 9 0 2 2 3 4 2l4-2c-3 4-5 8-5 16z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="19" cy="16" r="1.5" fill="${inner}"/><line x1="12" y1="36.5" x2="34" y2="36.5" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      case "b":
        return `<svg ${common}><circle cx="22.5" cy="9.5" r="2.5" fill="${fill}" stroke="${stroke}" stroke-width="2"/><path d="M15 33c1-6 3-10 2-15 0-4 3-7 5.5-7s5.5 3 5.5 7c-1 5 1 9 2 15H15z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><path d="M22.5 16v6M19.5 19h6" stroke="${inner}" stroke-width="1.8" stroke-linecap="round"/><line x1="12" y1="36" x2="33" y2="36" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      case "q":
        return `<svg ${common}><path d="M10 15l6 12 6.5-14 6.5 14 6-12-3 18H13l-3-18z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="10" cy="13" r="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/><circle cx="22.5" cy="11" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/><circle cx="35" cy="13" r="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/><line x1="11" y1="36" x2="34" y2="36" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      case "k":
        return `<svg ${common}><path d="M22.5 7v7M19 10.5h7" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/><path d="M13 33c-2-5-3-12 2-15 3-2 6 0 7.5 3 1.5-3 4.5-5 7.5-3 5 3 4 10 2 15H13z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/><line x1="15" y1="28.5" x2="30" y2="28.5" stroke="${inner}" stroke-width="1.6"/><line x1="11" y1="36" x2="34" y2="36" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/></svg>`;
      default:
        return "";
    }
  }

  // =========================================================================
  // Multi-Table Match Store (matchId -> State, "main" default per game)
  // =========================================================================

  const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // Classic Piece-Square Tables (White's perspective a8..h1; mirrored for Black)
  const CHESS_PST = {
    p: [
       0,  0,  0,  0,  0,  0,  0,  0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 32, 32, 20, 10, 10,
       5,  5, 10, 27, 27, 10,  5,  5,
       0,  0,  4, 24, 24,  4,  0,  0,
       5, -5,-10,  0,  0,-10, -5,  5,
       5, 10, 10,-20,-20, 10, 10,  5,
       0,  0,  0,  0,  0,  0,  0,  0,
    ],
    n: [
     -50,-40,-30,-30,-30,-30,-40,-50,
     -40,-20,  0,  0,  0,  0,-20,-40,
     -30,  0, 10, 15, 15, 10,  0,-30,
     -30,  5, 15, 22, 22, 15,  5,-30,
     -30,  0, 15, 22, 22, 15,  0,-30,
     -30,  5, 12, 15, 15, 12,  5,-30,
     -40,-20,  0,  5,  5,  0,-20,-40,
     -50,-40,-30,-30,-30,-30,-40,-50,
    ],
    b: [
     -20,-10,-10,-10,-10,-10,-10,-20,
     -10,  0,  0,  0,  0,  0,  0,-10,
     -10,  0,  8, 12, 12,  8,  0,-10,
     -10,  6,  8, 12, 12,  8,  6,-10,
     -10,  0, 12, 12, 12, 12,  0,-10,
     -10, 10, 10, 10, 10, 10, 10,-10,
     -10,  6,  0,  0,  0,  0,  6,-10,
     -20,-10,-10,-10,-10,-10,-10,-20,
    ],
    r: [
       0,  0,  0,  0,  0,  0,  0,  0,
       6, 12, 12, 12, 12, 12, 12,  6,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
      -5,  0,  0,  0,  0,  0,  0, -5,
       0,  0,  4,  8,  8,  4,  0,  0,
    ],
    q: [
     -20,-10,-10, -5, -5,-10,-10,-20,
     -10,  0,  0,  0,  0,  0,  0,-10,
     -10,  0,  5,  5,  5,  5,  0,-10,
      -5,  0,  5,  5,  5,  5,  0, -5,
       0,  0,  5,  5,  5,  5,  0, -5,
     -10,  5,  5,  5,  5,  5,  0,-10,
     -10,  0,  5,  0,  0,  0,  0,-10,
     -20,-10,-10, -5, -5,-10,-10,-20,
    ],
    k_mg: [
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -30,-40,-40,-50,-50,-40,-40,-30,
     -20,-30,-30,-40,-40,-30,-30,-20,
     -10,-20,-20,-20,-20,-20,-20,-10,
      20, 20,  0,  0,  0,  0, 20, 20,
      20, 35, 12,  0,  0, 12, 35, 20,
    ],
    k_eg: [
     -50,-40,-30,-20,-20,-30,-40,-50,
     -30,-20,-10,  0,  0,-10,-20,-30,
     -30,-10, 20, 30, 30, 20,-10,-30,
     -30,-10, 30, 42, 42, 30,-10,-30,
     -30,-10, 30, 42, 42, 30,-10,-30,
     -30,-10, 20, 30, 30, 20,-10,-30,
     -30,-30,  0,  0,  0,  0,-30,-30,
     -50,-30,-30,-30,-30,-30,-30,-50,
    ],
  };

  // Compact principled chess opening book (SAN history -> solid replies)
  const CHESS_OPENING_BOOK = {
    "": ["e4", "d4", "Nf3"],
    "e4": ["e5", "c5", "e6", "c6"],
    "d4": ["d5", "Nf6"],
    "c4": ["e5", "Nf6", "c5"],
    "Nf3": ["d5", "Nf6", "c5"],
    "e4 e5 Nf3": ["Nc6", "Nf6"],
    "e4 e5 Bc4": ["Nf6", "Bc5"],
    "e4 e5 Nc3": ["Nf6", "Nc6"],
    "e4 c5 Nf3": ["Nc6", "d6", "e6"],
    "e4 c5 Nc3": ["Nc6", "e6"],
    "e4 e6 d4": ["d5"],
    "e4 c6 d4": ["d5"],
    "d4 d5 c4": ["e6", "c6"],
    "d4 d5 Nf3": ["Nf6", "e6"],
    "d4 Nf6 c4": ["e6", "g6"],
    "e4 e5 Nf3 Nc6 Bb5": ["a6", "Nf6"],
    "e4 e5 Nf3 Nc6 Bc4": ["Bc5", "Nf6"],
    "e4 e5 Nf3 Nc6 d4": ["exd4"],
  };

  const PONG_W = 480;
  const PONG_H = 300;
  const PADDLE_W = 9;
  const PADDLE_H = 58;
  const BALL_R = 6;
  const WIN_SCORE = 7;
  const C4_COLS = 7;
  const C4_ROWS = 6;

  function createChessTable(matchId) {
    return {
      matchId,
      engine: typeof window.Chess === "function" ? new window.Chess() : null,
      seats: [null, null], // [white, black]
      selectedSq: null,
      lastMove: null,
      resultText: "",
      botTimer: null,
      waitTimer: null,
    };
  }

  function createPongTable(matchId) {
    return {
      matchId,
      seats: [null, null], // [left/host, right/guest]
      ly: PONG_H / 2,
      ry: PONG_H / 2,
      bx: PONG_W / 2,
      by: PONG_H / 2,
      vx: 235,
      vy: 135,
      s0: 0,
      s1: 0,
      phase: "idle", // "idle" | "playing" | "over"
      winner: "",
      rafId: null,
      lastTs: 0,
      lastSyncAt: 0,
      lastPaddleSentAt: 0,
      heldDir: 0,
      botAimOffset: 0,
      botLastVxDir: 0,
      waitTimer: null,
      canvas: null,
      ctx: null,
    };
  }

  function createTttTable(matchId) {
    return {
      matchId,
      seats: [null, null], // [X, O]
      board: Array(9).fill(""),
      turn: "X",
      winLine: null,
      resultText: "",
      botTimer: null,
      waitTimer: null,
    };
  }

  function createC4Table(matchId) {
    return {
      matchId,
      seats: [null, null], // [1 black, 2 white ring]
      board: Array(C4_COLS * C4_ROWS).fill(0),
      turn: 1,
      winLine: null,
      resultText: "",
      botTimer: null,
      waitTimer: null,
    };
  }

  function createTetrisTable(matchId) {
    return {
      matchId,
      seats: [null, null], // [p1, p2/bot]
      phase: "idle", // "idle" | "playing" | "over"
      winner: "",
      // Local player's live Tetris state
      grid: Array.from({ length: 20 }, () => Array(10).fill(0)),
      bag: [],
      piece: null,
      nextType: "",
      holdType: "",
      holdUsed: false,
      score: 0,
      lines: 0,
      dropAcc: 0,
      lastTs: 0,
      rafId: null,
      lastSnapAt: 0,
      // Opponent's board & bot state
      oppGrid: Array.from({ length: 20 }, () => Array(10).fill(0)),
      oppScore: 0,
      oppLines: 0,
      botBag: [],
      botTimer: null,
      waitTimer: null,
      canvas: null,
      ctx: null,
      nextCanvas: null,
      nextCtx: null,
      holdCanvas: null,
      holdCtx: null,
      oppCanvas: null,
      oppCtx: null,
    };
  }

  function createBomberTable(matchId) {
    return {
      matchId,
      seats: [null, null], // [p1 host, p2 guest/bot]
      phase: "idle", // "idle" | "playing" | "over"
      winner: "",
      grid: [], // 9x11: 0 empty, 1 wall, 2 crate
      players: [
        { x: 1.5, y: 1.5, tx: 1.5, ty: 1.5, alive: true, maxBombs: 1, range: 2, dirX: 0, dirY: 0 },
        { x: 9.5, y: 7.5, tx: 9.5, ty: 7.5, alive: true, maxBombs: 1, range: 2, dirX: 0, dirY: 0 },
      ],
      bombs: [], // { r, c, owner, timer, range }
      flames: [], // { r, c, timer }
      pickups: [], // { r, c, kind: "bomb"|"range" }
      heldDirs: new Set(),
      guestInput: { dx: 0, dy: 0 },
      lastInputSentAt: 0,
      lastSyncAt: 0,
      lastTs: 0,
      rafId: null,
      botDecisionAt: 0,
      botMove: { dx: 0, dy: 0 },
      waitTimer: null,
      canvas: null,
      ctx: null,
    };
  }

  const tables = {
    chess: new Map([["main", createChessTable("main")]]),
    pong: new Map([["main", createPongTable("main")]]),
    ttt: new Map([["main", createTttTable("main")]]),
    c4: new Map([["main", createC4Table("main")]]),
    tetris: new Map([["main", createTetrisTable("main")]]),
    bomber: new Map([["main", createBomberTable("main")]]),
  };

  function getMatch(gameKey, matchId = "main") {
    const id = cleanMatchId(matchId);
    const map = tables[gameKey];
    if (!map) return null;
    if (!map.has(id)) {
      if (gameKey === "chess") map.set(id, createChessTable(id));
      else if (gameKey === "pong") map.set(id, createPongTable(id));
      else if (gameKey === "ttt") map.set(id, createTttTable(id));
      else if (gameKey === "c4") map.set(id, createC4Table(id));
      else if (gameKey === "tetris") map.set(id, createTetrisTable(id));
      else if (gameKey === "bomber") map.set(id, createBomberTable(id));
    }
    return map.get(id);
  }

  function pruneEmptyTable(gameKey, st) {
    if (!st || st.matchId === "main") return;
    if (!st.seats[0] && !st.seats[1] && !isViewing(gameKey, st)) {
      if (st.botTimer) clearTimeout(st.botTimer);
      if (st.waitTimer) clearTimeout(st.waitTimer);
      if (st.rafId) cancelAnimationFrame(st.rafId);
      tables[gameKey].delete(st.matchId);
    }
  }

  function isSelfSeatedInHumanGame(gameKey, st) {
    if (!gameKey || !st) return false;
    if (st.seats.some((s) => s && s.isBot)) return false;
    const me = selfInfo().id;
    return Boolean(
      (st.seats[0] && st.seats[0].id === me) ||
        (st.seats[1] && st.seats[1].id === me)
    );
  }

  function syncCloseDotState() {
    if (!closeDot) return;
    const st = activeGame ? getMatch(activeGame, activeMatchId) : null;
    const locked = isSelfSeatedInHumanGame(activeGame, st);
    closeDot.classList.toggle("is-locked", locked);
    closeDot.title = locked ? "use leave seat to exit" : "close";
  }

  function nudgeLeaveButton() {
    sfx("reject");
    if (!footerEl) return;
    const leaveBtn = footerEl.querySelector(
      '[data-chess-act="leave"], [data-pong-act="leave"], [data-ttt-act="leave"], [data-c4-act="leave"], [data-tetris-act="leave"], [data-bomber-act="leave"]'
    );
    if (!leaveBtn) return;
    leaveBtn.classList.remove("is-nudge");
    void leaveBtn.offsetWidth;
    leaveBtn.classList.add("is-nudge");
    setTimeout(() => leaveBtn.classList.remove("is-nudge"), 550);
  }

  function syncAllWaitingTimers() {
    const me = selfInfo().id;
    GAME_KEYS.forEach((key) => {
      tables[key].forEach((st) => {
        const isBot = st.seats.some((s) => s && s.isBot);
        const s0 = st.seats[0];
        const s1 = st.seats[1];
        const onlyMeWaiting =
          !isBot &&
          ((s0 && s0.id === me && !s1) || (s1 && s1.id === me && !s0));

        if (!onlyMeWaiting) {
          if (st.waitTimer) {
            clearTimeout(st.waitTimer);
            st.waitTimer = null;
          }
          return;
        }
        if (!st.waitTimer) {
          st.waitTimer = setTimeout(() => {
            st.waitTimer = null;
            const stillAlone =
              !st.seats.some((s) => s && s.isBot) &&
              ((st.seats[0] && st.seats[0].id === me && !st.seats[1]) ||
                (st.seats[1] && st.seats[1].id === me && !st.seats[0]));
            if (!stillAlone) return;
            if (key === "chess") chessReleaseSeat(st, me, true);
            else if (key === "pong") pongReleaseSeat(st, me, true);
            else if (key === "ttt") tttReleaseSeat(st, me, true);
            else if (key === "c4") c4ReleaseSeat(st, me, true);
            else if (key === "tetris") tetrisReleaseSeat(st, me, true);
            else if (key === "bomber") bomberReleaseSeat(st, me, true);
            if (isViewing(key, st)) {
              closeGame(true);
            }
          }, WAIT_EXPIRE_MS);
        }
      });
    });
    syncCloseDotState();
  }

  function syncSelfGameStatus() {
    const api = lobby();
    if (!api || typeof api.setActivityStatus !== "function") return;
    const me = selfInfo().id;
    let nextLabel = "";
    for (const key of GAME_KEYS) {
      for (const st of tables[key].values()) {
        const seated =
          (st.seats[0] && st.seats[0].id === me) ||
          (st.seats[1] && st.seats[1].id === me);
        if (!seated) continue;
        const label = GAME_SHORT[key] || key;
        const isBot = st.seats.some((s) => s && s.isBot);
        if (isBot) {
          nextLabel = `${label} · bot`;
        } else if (st.seats[0] && st.seats[1]) {
          nextLabel = `${label} · 2p`;
        } else {
          nextLabel = `waiting · ${label}`;
        }
        break;
      }
      if (nextLabel) break;
    }
    api.setActivityStatus(nextLabel);
  }

  function updateTableBadges() {
    GAME_KEYS.forEach((key) => {
      const el = document.querySelector(`[data-game-live="${key}"]`);
      if (!el) return;
      let totalHumans = 0;
      tables[key].forEach((st) => {
        if (st.seats.some((seat) => seat && seat.isBot)) return;
        st.seats.forEach((seat) => {
          if (seat) totalHumans += 1;
        });
      });
      if (totalHumans > 0) {
        const label = totalHumans >= 2 ? `${totalHumans} playing` : "1 waiting";
        el.innerHTML = `<span class="lobby-zone-live-dot"></span>${label}`;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    });
    syncAllWaitingTimers();
    syncSelfGameStatus();
  }

  function pickDefaultMatchId(gameKey) {
    const map = tables[gameKey];
    if (!map) return "main";
    const me = selfInfo().id;
    let waitingId = null;
    let fullId = null;
    for (const [id, st] of map.entries()) {
      const isBot = st.seats.some((s) => s && s.isBot);
      if (isBot) continue;
      if ((st.seats[0] && st.seats[0].id === me) || (st.seats[1] && st.seats[1].id === me)) {
        return id;
      }
      const count = (st.seats[0] ? 1 : 0) + (st.seats[1] ? 1 : 0);
      if (count === 1 && !waitingId) waitingId = id;
      else if (count === 2 && !fullId) fullId = id;
    }
    if (waitingId) return waitingId;
    const mainSt = map.get("main");
    if (mainSt && !mainSt.seats.some((s) => s && s.isBot) && (mainSt.seats[0] || mainSt.seats[1])) {
      return "main";
    }
    if (fullId) return fullId;
    return "main";
  }

  function releaseHumanSeatBeforeBot(gameKey, st, meId) {
    const wasBot = st.seats.some((s) => s && s.isBot);
    if (wasBot) return;
    const wasSeated =
      (st.seats[0] && st.seats[0].id === meId) ||
      (st.seats[1] && st.seats[1].id === meId);
    if (!wasSeated) return;
    if (gameKey === "chess") chessReleaseSeat(st, meId, true);
    else if (gameKey === "pong") pongReleaseSeat(st, meId, true);
    else if (gameKey === "ttt") tttReleaseSeat(st, meId, true);
    else if (gameKey === "c4") c4ReleaseSeat(st, meId, true);
    else if (gameKey === "tetris") tetrisReleaseSeat(st, meId, true);
    else if (gameKey === "bomber") bomberReleaseSeat(st, meId, true);
  }

  function clearPendingAutoJoin() {
    if (pendingAutoJoin && pendingAutoJoin.timer) {
      clearTimeout(pendingAutoJoin.timer);
    }
    pendingAutoJoin = null;
  }

  function seatSelfInFirstOpenSlot(gameKey, st) {
    const me = selfInfo();
    const isBot = st.seats.some((s) => s && s.isBot);
    if (isBot) return false;
    if (
      (st.seats[0] && st.seats[0].id === me.id) ||
      (st.seats[1] && st.seats[1].id === me.id)
    ) {
      return true;
    }
    const openIdx = !st.seats[0] ? 0 : !st.seats[1] ? 1 : -1;
    if (openIdx === -1) return false;
    st.seats[openIdx] = { id: me.id, name: me.name };
    st.lastSelfSeatAt = Date.now();
    updateTableBadges();
    if (gameKey === "chess") {
      chessBroadcastState(st);
      if (isViewing("chess", st)) renderChess(st);
    } else if (gameKey === "pong") {
      if (st.seats[0] && st.seats[1] && openIdx === 0) pongStartMatch(st, true);
      else {
        pongBroadcastSnapshot(st, true);
        if (isViewing("pong", st)) updatePongHeaderAndFooter(st);
      }
    } else if (gameKey === "ttt") {
      tttBroadcastState(st);
      if (isViewing("ttt", st)) renderTtt(st);
    } else if (gameKey === "c4") {
      c4BroadcastState(st);
      if (isViewing("c4", st)) renderC4(st);
    } else if (gameKey === "tetris") {
      if (st.seats[0] && st.seats[1]) tetrisStartMatch(st, true);
      else {
        tetrisBroadcastState(st);
        if (isViewing("tetris", st)) updateTetrisFooterAndPills(st);
      }
    } else if (gameKey === "bomber") {
      if (st.seats[0] && st.seats[1] && openIdx === 0) bomberStartMatch(st, true);
      else {
        bomberBroadcastSnapshot(st, true);
        if (isViewing("bomber", st)) updateBomberFooterAndPills(st);
      }
    }
    return true;
  }

  function startNewTable(gameKey) {
    const freshId = newMatchId();
    openGame(gameKey, freshId, { autoJoin: true, create: true });
  }

  // =========================================================================
  // GAME 1: NOTION B&W CHESS (2P + Multi-Table + Spectate + Local Bot)
  // =========================================================================

  function chessSelfSide(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return "w";
    if (st.seats[1] && st.seats[1].id === me) return "b";
    return null;
  }

  function chessBroadcastState(st) {
    send({
      game: "chess",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      fen: st.engine ? st.engine.fen() : "",
      lastMove: st.lastMove,
      resultText: st.resultText,
    });
  }

  function chessResetBoard(st, broadcast = false) {
    if (st.botTimer) {
      clearTimeout(st.botTimer);
      st.botTimer = null;
    }
    if (st.engine) st.engine.reset();
    st.selectedSq = null;
    st.lastMove = null;
    st.resultText = "";
    if (broadcast) chessBroadcastState(st);
    if (isViewing("chess", st)) renderChess(st);
    maybeRunChessBot(st);
  }

  function chessEvaluateStatus(st, announceResult = false) {
    const eng = st.engine;
    if (!eng) return;
    if (eng.in_checkmate()) {
      const winnerSide = eng.turn() === "w" ? 1 : 0;
      const winner = st.seats[winnerSide];
      const wName = (winner && winner.name) || (winnerSide === 0 ? "white" : "black");
      st.resultText = `checkmate — ${wName} wins`;
      sfx("win");
      if (announceResult && !st.seats.some((s) => s && s.isBot)) {
        announce(`${wName} won at chess!`);
      }
    } else if (eng.in_draw() || eng.in_stalemate() || eng.in_threefold_repetition()) {
      st.resultText = "draw";
      sfx("click");
    } else {
      st.resultText = "";
    }
  }

  function evaluateChessBoard(eng, botColor) {
    const board = eng.board();
    let whiteNonPawn = 0;
    let blackNonPawn = 0;
    let queens = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p || p.type === "p" || p.type === "k") continue;
        if (p.type === "q") queens += 1;
        const val = PIECE_VALUES[p.type] || 0;
        if (p.color === "w") whiteNonPawn += val;
        else blackNonPawn += val;
      }
    }

    const isEndgame = queens === 0 || (whiteNonPawn <= 1300 && blackNonPawn <= 1300);
    const ply = eng.history().length;
    const isOpening = ply < 14 && !isEndgame;
    let score = 0;
    let wBishops = 0;
    let bBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const idx = p.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
        const table = p.type === "k" ? (isEndgame ? CHESS_PST.k_eg : CHESS_PST.k_mg) : CHESS_PST[p.type];
        let val = (PIECE_VALUES[p.type] || 0) + (table ? table[idx] : 0);

        // Opening principles: gently discourage premature queen outings before pieces develop
        if (isOpening && p.type === "q") {
          const homeRank = p.color === "w" ? 7 : 0;
          if (r !== homeRank) val -= 24;
        }
        // Endgame: extra push for advanced pawns approaching promotion
        if (isEndgame && p.type === "p") {
          const advance = p.color === "w" ? 6 - r : r - 1;
          if (advance >= 3) val += advance * 10;
        }
        if (p.type === "b") {
          if (p.color === "w") wBishops += 1;
          else bBishops += 1;
        }
        score += p.color === "w" ? val : -val;
      }
    }

    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;

    return botColor === "w" ? score : -score;
  }

  function orderChessMoves(moves) {
    return moves.sort((a, b) => {
      const scoreMove = (m) => {
        let s = 0;
        if (m.captured) {
          s += (PIECE_VALUES[m.captured] || 100) * 10 - (PIECE_VALUES[m.piece] || 100);
        }
        if (m.promotion) s += 850;
        if (m.flags && (m.flags.includes("k") || m.flags.includes("q"))) s += 160;
        if (m.san && m.san.includes("+")) s += 90;
        return s;
      };
      return scoreMove(b) - scoreMove(a);
    });
  }

  function chessQuiesce(eng, alpha, beta, maximizing, botColor, qDepth) {
    const standPat = evaluateChessBoard(eng, botColor);
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const tactical = orderChessMoves(
      eng.moves({ verbose: true }).filter((m) => m.captured || m.promotion)
    );
    if (!tactical.length) return standPat;

    for (let i = 0; i < tactical.length; i++) {
      eng.move(tactical[i]);
      const score = chessQuiesce(eng, alpha, beta, !maximizing, botColor, qDepth - 1);
      eng.undo();
      if (maximizing) {
        if (score > alpha) alpha = score;
        if (alpha >= beta) break;
      } else {
        if (score < beta) beta = score;
        if (beta <= alpha) break;
      }
    }
    return maximizing ? alpha : beta;
  }

  function chessMinimax(eng, depth, alpha, beta, maximizing, botColor) {
    if (eng.in_checkmate()) {
      return maximizing ? -99000 - depth : 99000 + depth;
    }
    if (eng.in_draw() || eng.in_stalemate() || eng.in_threefold_repetition()) {
      return 0;
    }
    if (depth <= 0) {
      return chessQuiesce(eng, alpha, beta, maximizing, botColor, 2);
    }

    const moves = orderChessMoves(eng.moves({ verbose: true }));
    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        eng.move(moves[i]);
        const val = chessMinimax(eng, depth - 1, alpha, beta, false, botColor);
        eng.undo();
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < moves.length; i++) {
        eng.move(moves[i]);
        const val = chessMinimax(eng, depth - 1, alpha, beta, true, botColor);
        eng.undo();
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function pickSmartChessMove(eng) {
    const moves = orderChessMoves(eng.moves({ verbose: true }));
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];

    // Check compact opening book first for principled openings
    const histKey = eng.history().join(" ");
    const bookReplies = CHESS_OPENING_BOOK[histKey];
    if (bookReplies && bookReplies.length) {
      const legalBook = moves.filter((m) => bookReplies.includes(m.san));
      if (legalBook.length) {
        return legalBook[Math.floor(Math.random() * legalBook.length)];
      }
    }

    const botColor = eng.turn();
    // Use deeper search (depth 3) when few pieces remain in endgame; depth 2 + quiescence otherwise
    const searchDepth = moves.length <= 14 ? 3 : 2;
    let bestScore = -Infinity;
    let bestMoves = [];

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      eng.move(m);
      let score;
      if (eng.in_checkmate()) {
        score = 100000;
      } else {
        score = chessMinimax(eng, searchDepth - 1, -Infinity, Infinity, false, botColor);
      }
      eng.undo();

      // Tiny castling nudge in opening/middlegame
      if (m.flags && (m.flags.includes("k") || m.flags.includes("q"))) score += 28;
      // Subtle +/- 6cp variation among near-equal moves so games stay lively
      const jittered = score + (Math.random() * 12 - 6);
      if (jittered > bestScore) {
        bestScore = jittered;
        bestMoves = [m];
      }
    }

    return bestMoves[0] || moves[0];
  }

  function maybeRunChessBot(st) {
    const eng = st.engine;
    if (!eng || st.resultText) return;
    const turnIdx = eng.turn() === "w" ? 0 : 1;
    const activeSeat = st.seats[turnIdx];
    if (!activeSeat || !activeSeat.isBot) return;

    if (st.botTimer) clearTimeout(st.botTimer);
    st.botTimer = setTimeout(() => {
      st.botTimer = null;
      if (!st.engine || st.resultText) return;
      const pick = pickSmartChessMove(st.engine);
      if (!pick) return;
      const res = st.engine.move({ from: pick.from, to: pick.to, promotion: pick.promotion || "q" });
      if (res) {
        st.lastMove = { from: res.from, to: res.to };
        sfx("click");
        chessEvaluateStatus(st, false);
        if (isViewing("chess", st)) renderChess(st);
      }
    }, 360);
  }

  function handleChessSquareClick(st, sq) {
    const eng = st.engine;
    if (!eng || st.resultText) return;
    const mySide = chessSelfSide(st);
    if (!mySide || eng.turn() !== mySide) return;

    const piece = eng.get(sq);
    if (st.selectedSq) {
      if (st.selectedSq === sq) {
        st.selectedSq = null;
        renderChess(st);
        return;
      }
      const legal = eng.moves({ square: st.selectedSq, verbose: true });
      const chosen = legal.find((m) => m.to === sq);
      if (chosen) {
        const moved = eng.move({ from: chosen.from, to: chosen.to, promotion: "q" });
        if (moved) {
          st.selectedSq = null;
          st.lastMove = { from: moved.from, to: moved.to };
          sfx("click");
          chessEvaluateStatus(st, true);
          if (!st.seats.some((s) => s && s.isBot)) {
            send({
              game: "chess",
              matchId: st.matchId,
              action: "move",
              from: moved.from,
              to: moved.to,
              fen: eng.fen(),
              resultText: st.resultText,
            });
          }
          renderChess(st);
          maybeRunChessBot(st);
          return;
        }
      }
    }

    if (piece && piece.color === mySide) {
      st.selectedSq = sq;
      sfx("click");
      renderChess(st);
    } else if (st.selectedSq) {
      st.selectedSq = null;
      renderChess(st);
    }
  }

  function renderChess(st) {
    if (!bodyEl || !footerEl || !st || !st.engine) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("chess", st.matchId);

    const eng = st.engine;
    const turn = eng.turn();
    const mySide = chessSelfSide(st);
    const isBotMatch = st.seats.some((s) => s && s.isBot);
    const flipped = mySide === "b";
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBotMatch);

    const hasPlayers = Boolean(st.seats[0] || st.seats[1]);
    if (statusEl) {
      if (st.resultText) statusEl.textContent = st.resultText;
      else if (!hasPlayers) statusEl.textContent = "";
      else if (eng.in_check()) statusEl.textContent = `${turn === "w" ? "white" : "black"} in check`;
      else statusEl.textContent = `${turn === "w" ? "white" : "black"}'s turn`;
    }

    const wLabel = st.seats[0] ? st.seats[0].name : "";
    const bLabel = st.seats[1] ? st.seats[1].name : "";

    const legalTargets = new Set();
    if (st.selectedSq && mySide && eng.turn() === mySide && !st.resultText) {
      eng.moves({ square: st.selectedSq, verbose: true }).forEach((m) => legalTargets.add(m.to));
    }

    const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const colOrder = flipped ? files.slice().reverse() : files;

    const boardMatrix = eng.board();
    let kingCheckSq = null;
    if (eng.in_check()) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = boardMatrix[r][c];
          if (p && p.type === "k" && p.color === turn) {
            kingCheckSq = `${files[c]}${8 - r}`;
          }
        }
      }
    }

    let squaresHtml = "";
    ranks.forEach((rank) => {
      colOrder.forEach((file) => {
        const sq = `${file}${rank}`;
        const fIdx = files.indexOf(file);
        const isDark = (fIdx + rank) % 2 === 1;
        const piece = eng.get(sq);
        const cls = ["chess-sq"];
        if (isDark) cls.push("is-dark");
        if (st.selectedSq === sq) cls.push("is-selected");
        if (st.lastMove && (st.lastMove.from === sq || st.lastMove.to === sq)) cls.push("is-last");
        if (kingCheckSq === sq) cls.push("is-check");
        if (legalTargets.has(sq)) cls.push("is-legal");
        if (piece) cls.push("has-piece");
        squaresHtml += `<button type="button" class="${cls.join(" ")}" data-sq="${sq}" aria-label="${sq}">${piece ? chessPieceSvg(piece.type, piece.color) : ""}</button>`;
      });
    });

    const playersBarHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${wLabel ? `<span class="game-seat-pill${turn === "w" && !st.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-white"></span>${escapeHTML(wLabel)}</span>` : `<span></span>`}
          ${bLabel ? `<span class="game-seat-pill${turn === "b" && !st.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-black"></span>${escapeHTML(bLabel)}</span>` : `<span></span>`}
        </div>`
      : "";

    bodyEl.innerHTML = `
      ${playersBarHtml}
      <div class="chess-board" id="chessBoard">${squaresHtml}</div>
    `;

    bodyEl.querySelectorAll(".chess-sq").forEach((btn) => {
      btn.addEventListener("click", () => handleChessSquareClick(st, btn.dataset.sq));
    });

    const leftBtns = [];
    if (!mySide) {
      if (isFullHuman) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBotMatch) {
          leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="join-w">join white</button>`);
        }
        if (!st.seats[1] || isBotMatch) {
          leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="join-b">join black</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBotMatch && (!st.seats[0] || !st.seats[1])) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="invite">invite</button>`);
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="bot">play vs bot</button>`);
      }
      if (isBotMatch) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="swap-side">swap side</button>`);
      }
      if (st.resultText) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="rematch">rematch</button>`);
      } else {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="resign">resign</button>`);
      }
      leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="leave">leave seat</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${leftBtns.join("")}</div>`;
    footerEl.querySelectorAll("[data-chess-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx("click");
        const act = btn.dataset.chessAct;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("chess");
        } else if (act === "invite") {
          sendChatGameInvite("chess", st.matchId);
        } else if (act === "join-w" || act === "join-b") {
          const idx = act === "join-w" ? 0 : 1;
          if (st.seats.some((s) => s && s.isBot)) {
            st.seats = [null, null];
            chessResetBoard(st, false);
          }
          st.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          chessBroadcastState(st);
          renderChess(st);
        } else if (act === "bot") {
          const humanSlot = st.seats[1] && st.seats[1].id === me.id ? 1 : 0;
          releaseHumanSeatBeforeBot("chess", st, me.id);
          const humanSeat = { id: me.id, name: me.name };
          const botSeat = { id: "bot:chess", name: "notion bot", isBot: true };
          st.seats = humanSlot === 1 ? [botSeat, humanSeat] : [humanSeat, botSeat];
          updateTableBadges();
          chessResetBoard(st, false);
        } else if (act === "swap-side") {
          st.seats = [st.seats[1], st.seats[0]];
          updateTableBadges();
          chessResetBoard(st, false);
        } else if (act === "resign") {
          const opp = st.seats[mySide === "w" ? 1 : 0];
          const wName = (opp && opp.name) || (mySide === "w" ? "black" : "white");
          st.resultText = `${me.name} resigned`;
          if (!isBotMatch) {
            chessBroadcastState(st);
            announce(`${wName} won at chess!`);
          }
          renderChess(st);
        } else if (act === "rematch") {
          chessResetBoard(st, !isBotMatch);
        } else if (act === "leave") {
          chessReleaseSeat(st, me.id, !isBotMatch);
          closeGame(true);
        }
      });
    });
  }

  function chessReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (st.seats.some((s) => s && s.isBot) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!st.seats[0] && !st.seats[1]) chessResetBoard(st, false);
      updateTableBadges();
      if (broadcast) chessBroadcastState(st);
      pruneEmptyTable("chess", st);
    }
  }

  // =========================================================================
  // GAME 2: NOTION B&W PING PONG (60fps Canvas, Multi-Table + Bot)
  // =========================================================================

  function pongSelfSlot(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return 0;
    if (st.seats[1] && st.seats[1].id === me) return 1;
    return -1;
  }

  function pongIsBot(st) {
    return st.seats.some((s) => s && s.isBot);
  }

  function pongServe(st, dir = 1) {
    st.bx = PONG_W / 2;
    st.by = PONG_H / 2;
    const angle = Math.random() * 0.7 - 0.35;
    const speed = 255;
    st.vx = Math.cos(angle) * speed * dir;
    st.vy = Math.sin(angle) * speed;
  }

  function pongStartMatch(st, broadcast = false) {
    st.s0 = 0;
    st.s1 = 0;
    st.ly = PONG_H / 2;
    st.ry = PONG_H / 2;
    st.winner = "";
    st.phase = "playing";
    pongServe(st, Math.random() < 0.5 ? 1 : -1);
    if (broadcast) pongBroadcastSnapshot(st, true);
    if (isViewing("pong", st)) {
      updatePongHeaderAndFooter(st);
      startPongLoop(st);
    }
  }

  function pongBroadcastSnapshot(st, force = false) {
    if (pongIsBot(st)) return;
    const now = performance.now();
    if (!force && now - st.lastSyncAt < 135) return;
    st.lastSyncAt = now;
    send({
      game: "pong",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      bx: Math.round(st.bx),
      by: Math.round(st.by),
      vx: Math.round(st.vx),
      vy: Math.round(st.vy),
      ly: Math.round(st.ly),
      ry: Math.round(st.ry),
      s0: st.s0,
      s1: st.s1,
      phase: st.phase,
      winner: st.winner,
    });
  }

  function stopPongLoop(st) {
    if (st && st.rafId) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
    if (st) st.lastTs = 0;
  }

  function stopAllPongLoops() {
    tables.pong.forEach((st) => stopPongLoop(st));
  }

  function drawPongCanvas(st) {
    const ctx = st.ctx;
    if (!ctx) return;
    const dark = isDarkTheme();
    const xmas = isChristmasHoliday();
    const bg = xmas
      ? dark
        ? "#131b24"
        : "#f9fcff"
      : dark
        ? "#17181c"
        : "#ffffff";
    const ink = dark ? "#eceef2" : "#111111";
    const net = xmas
      ? dark
        ? "#365445"
        : "#b7d4c2"
      : dark
        ? "#3f4452"
        : "#c8cbd2";
    const leftPaddleFill = xmas ? (dark ? "#e24d4f" : "#d63638") : ink;
    const rightPaddleFill = xmas ? (dark ? "#35a866" : "#23864c") : ink;
    const ballFill = xmas ? "#f0b429" : ink;
    const boxBg = xmas
      ? dark
        ? "rgba(19, 27, 36, 0.92)"
        : "rgba(255, 255, 255, 0.92)"
      : dark
        ? "rgba(23, 24, 28, 0.9)"
        : "rgba(255, 255, 255, 0.86)";
    const boxStroke = xmas ? (dark ? "#e24d4f" : "#c82d30") : ink;

    ctx.clearRect(0, 0, PONG_W, PONG_H);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, PONG_W, PONG_H);

    ctx.save();
    ctx.strokeStyle = net;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(PONG_W / 2, 10);
    ctx.lineTo(PONG_W / 2, PONG_H - 10);
    ctx.stroke();
    ctx.restore();

    function drawPaddle(x, cy, fill) {
      const y = cy - PADDLE_H / 2;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, PADDLE_W, PADDLE_H, 4);
      ctx.fill();
    }
    drawPaddle(18, st.ly, leftPaddleFill);
    drawPaddle(PONG_W - 18 - PADDLE_W, st.ry, rightPaddleFill);

    if (st.phase !== "idle") {
      ctx.beginPath();
      ctx.arc(st.bx, st.by, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = ballFill;
      ctx.fill();
      if (xmas) {
        ctx.strokeStyle = dark ? "#ffe08a" : "#9c6b08";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    if (st.phase === "idle" || st.phase === "over") {
      ctx.fillStyle = boxBg;
      ctx.fillRect(PONG_W / 2 - 120, PONG_H / 2 - 22, 240, 44);
      ctx.strokeStyle = boxStroke;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(PONG_W / 2 - 120, PONG_H / 2 - 22, 240, 44);
      ctx.fillStyle = ink;
      ctx.font = "700 13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label =
        st.phase === "over"
          ? `${st.winner} wins! (${st.s0}–${st.s1})`
          : pongSelfSlot(st) >= 0
            ? "waiting for opponent..."
            : "join a side or play vs bot";
      ctx.fillText(label, PONG_W / 2, PONG_H / 2);
    }

    const padEl = document.getElementById("pongTouchPad");
    const thumbEl = document.getElementById("pongPadThumb");
    if (padEl && thumbEl) {
      const slot = pongSelfSlot(st);
      padEl.classList.toggle("is-right", slot === 1);
      const py = slot === 1 ? st.ry : st.ly;
      const minY = PADDLE_H / 2 + 6;
      const maxY = PONG_H - PADDLE_H / 2 - 6;
      const pct = Math.max(0, Math.min(1, (py - minY) / (maxY - minY)));
      thumbEl.style.top = `${Math.round(12 + pct * 76)}%`;
    }
  }

  function tickPong(st, ts) {
    if (!isViewing("pong", st)) {
      stopPongLoop(st);
      return;
    }
    if (st.phase !== "playing") {
      st.rafId = null;
      st.lastTs = 0;
      drawPongCanvas(st);
      return;
    }
    const dt = st.lastTs ? Math.min(0.04, (ts - st.lastTs) / 1000) : 0.016;
    st.lastTs = ts;

    const slot = pongSelfSlot(st);
    const paddleSpeed = 290;

    if (slot >= 0 && st.heldDir !== 0) {
      const nextY = Math.max(
        PADDLE_H / 2 + 6,
        Math.min(
          PONG_H - PADDLE_H / 2 - 6,
          (slot === 0 ? st.ly : st.ry) + st.heldDir * paddleSpeed * dt
        )
      );
      if (slot === 0) st.ly = nextY;
      else {
        st.ry = nextY;
        sendPongGuestPaddle(st);
      }
    }

    if (st.phase === "playing") {
      const isHost = slot === 0 || pongIsBot(st);

      if (pongIsBot(st)) {
        const botSlot = st.seats[0] && st.seats[0].isBot ? 0 : 1;
        const headingToBot = botSlot === 1 ? st.vx > 0 : st.vx < 0;
        const vxDir = st.vx > 0 ? 1 : -1;
        if (headingToBot && st.botLastVxDir !== vxDir) {
          // Pick a fresh subtle aim offset per rally so bot returns angled shots naturally
          st.botAimOffset = (Math.random() - 0.5) * (PADDLE_H * 0.56);
        }
        st.botLastVxDir = vxDir;

        let targetY = PONG_H / 2;
        if (headingToBot) {
          const paddleX =
            botSlot === 1 ? PONG_W - 18 - PADDLE_W - BALL_R : 18 + PADDLE_W + BALL_R;
          const distX = botSlot === 1 ? paddleX - st.bx : st.bx - paddleX;
          if (distX > 0) {
            const minY = BALL_R + 2;
            const maxY = PONG_H - BALL_R - 2;
            const span = maxY - minY;
            const period = span * 2;
            let raw = (st.by - minY) + st.vy * (distX / Math.abs(st.vx));
            raw = ((raw % period) + period) % period;
            targetY = minY + (raw <= span ? raw : period - raw) + st.botAimOffset;
          } else {
            targetY = st.by;
          }
        }
        const curY = botSlot === 1 ? st.ry : st.ly;
        const diff = targetY - curY;
        const ballSpd = Math.hypot(st.vx, st.vy);
        const speed = headingToBot
          ? Math.min(350, 255 + Math.max(0, ballSpd - 260) * 0.34)
          : 155;
        const botStep = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
        const nextBotY = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, curY + botStep));
        if (botSlot === 1) st.ry = nextBotY;
        else st.ly = nextBotY;
      }

      st.bx += st.vx * dt;
      st.by += st.vy * dt;

      if (st.by <= BALL_R + 2) {
        st.by = BALL_R + 2;
        st.vy = Math.abs(st.vy);
        sfx("pongWall");
      } else if (st.by >= PONG_H - BALL_R - 2) {
        st.by = PONG_H - BALL_R - 2;
        st.vy = -Math.abs(st.vy);
        sfx("pongWall");
      }

      if (isHost) {
        let hitOrScore = false;
        const leftEdge = 18 + PADDLE_W;
        if (
          st.vx < 0 &&
          st.bx - BALL_R <= leftEdge &&
          st.bx >= 14 &&
          Math.abs(st.by - st.ly) <= PADDLE_H / 2 + BALL_R
        ) {
          st.bx = leftEdge + BALL_R;
          const rel = (st.by - st.ly) / (PADDLE_H / 2);
          const nextSpeed = Math.min(540, Math.hypot(st.vx, st.vy) * 1.08 + 8);
          const angle = rel * 0.85;
          st.vx = Math.cos(angle) * nextSpeed;
          st.vy = Math.sin(angle) * nextSpeed;
          sfx("pongHit");
          hitOrScore = true;
        }
        const rightEdge = PONG_W - 18 - PADDLE_W;
        if (
          st.vx > 0 &&
          st.bx + BALL_R >= rightEdge &&
          st.bx <= PONG_W - 14 &&
          Math.abs(st.by - st.ry) <= PADDLE_H / 2 + BALL_R
        ) {
          st.bx = rightEdge - BALL_R;
          const rel = (st.by - st.ry) / (PADDLE_H / 2);
          const nextSpeed = Math.min(540, Math.hypot(st.vx, st.vy) * 1.08 + 8);
          const angle = rel * 0.85;
          st.vx = -Math.cos(angle) * nextSpeed;
          st.vy = Math.sin(angle) * nextSpeed;
          sfx("pongHit");
          hitOrScore = true;
        }

        if (st.bx < -BALL_R) {
          st.s1 += 1;
          hitOrScore = true;
          checkPongWin(st, 1);
        } else if (st.bx > PONG_W + BALL_R) {
          st.s0 += 1;
          hitOrScore = true;
          checkPongWin(st, 0);
        }

        pongBroadcastSnapshot(st, hitOrScore);
      }
    }

    drawPongCanvas(st);
    if (st.phase === "playing") {
      st.rafId = requestAnimationFrame((nextTs) => tickPong(st, nextTs));
    } else {
      st.rafId = null;
      st.lastTs = 0;
    }
  }

  function checkPongWin(st, scorerIdx) {
    if (st.s0 >= WIN_SCORE || st.s1 >= WIN_SCORE) {
      st.phase = "over";
      const winnerSeat = st.seats[scorerIdx];
      st.winner = (winnerSeat && winnerSeat.name) || (scorerIdx === 0 ? "left" : "right");
      sfx("win");
      if (!pongIsBot(st)) {
        announce(`${st.winner} won at ping pong (${st.s0}–${st.s1})!`);
      }
      updatePongHeaderAndFooter(st);
    } else {
      sfx("click");
      pongServe(st, scorerIdx === 0 ? -1 : 1);
      updatePongHeaderAndFooter(st);
    }
  }

  function sendPongGuestPaddle(st) {
    if (pongIsBot(st)) return;
    const now = performance.now();
    if (now - st.lastPaddleSentAt < 75) return;
    st.lastPaddleSentAt = now;
    send({ game: "pong", matchId: st.matchId, action: "paddle", y: Math.round(st.ry) });
  }

  function startPongLoop(st) {
    if (!isViewing("pong", st)) return;
    if (st.phase !== "playing") {
      drawPongCanvas(st);
      return;
    }
    if (!st.rafId) {
      st.lastTs = 0;
      st.rafId = requestAnimationFrame((ts) => tickPong(st, ts));
    }
  }

  function updatePongHeaderAndFooter(st) {
    if (!isViewing("pong", st)) return;
    if (statusEl) {
      statusEl.textContent = st.phase === "over" ? `${st.winner} wins` : "";
    }
    const scoreEl = document.getElementById("pongScoreRow");
    if (scoreEl) scoreEl.textContent = `${st.s0} — ${st.s1}`;
    const leftPill = document.getElementById("pongLeftPill");
    const rightPill = document.getElementById("pongRightPill");
    if (leftPill) {
      const name = st.seats[0] ? st.seats[0].name : "";
      leftPill.textContent = name;
      leftPill.style.visibility = name ? "visible" : "hidden";
    }
    if (rightPill) {
      const name = st.seats[1] ? st.seats[1].name : "";
      rightPill.textContent = name;
      rightPill.style.visibility = name ? "visible" : "hidden";
    }

    const slot = pongSelfSlot(st);
    const isBot = pongIsBot(st);
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBot);
    const btns = [];
    if (slot === -1) {
      if (isFullHuman) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="join-0">join left</button>`);
        }
        if (!st.seats[1] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="join-1">join right</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBot && (!st.seats[0] || !st.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="invite">invite</button>`);
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="bot">play vs bot</button>`);
      }
      if (isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="swap-side">swap side</button>`);
      }
      if (st.phase === "over") {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="rematch">rematch</button>`);
      }
      btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="leave">leave table</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${btns.join("")}</div>`;
    footerEl.querySelectorAll("[data-pong-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.blur) btn.blur();
        sfx("click");
        const act = btn.dataset.pongAct;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("pong");
        } else if (act === "invite") {
          sendChatGameInvite("pong", st.matchId);
        } else if (act === "join-0" || act === "join-1") {
          const idx = act === "join-0" ? 0 : 1;
          if (pongIsBot(st)) {
            st.seats = [null, null];
            st.phase = "idle";
          }
          st.seats[idx] = { id: me.id, name: me.name };
          st.lastSelfSeatAt = Date.now();
          updateTableBadges();
          if (st.seats[0] && st.seats[1] && idx === 0) {
            pongStartMatch(st, true);
          } else {
            pongBroadcastSnapshot(st, true);
            updatePongHeaderAndFooter(st);
            drawPongCanvas(st);
          }
        } else if (act === "bot") {
          const humanSlot = st.seats[1] && st.seats[1].id === me.id ? 1 : 0;
          releaseHumanSeatBeforeBot("pong", st, me.id);
          const humanSeat = { id: me.id, name: me.name };
          const botSeat = { id: "bot:pong", name: "notion bot", isBot: true };
          st.seats = humanSlot === 1 ? [botSeat, humanSeat] : [humanSeat, botSeat];
          updateTableBadges();
          pongStartMatch(st, false);
        } else if (act === "swap-side") {
          st.seats = [st.seats[1], st.seats[0]];
          updateTableBadges();
          pongStartMatch(st, false);
        } else if (act === "rematch") {
          if (isBot || pongSelfSlot(st) === 0) {
            pongStartMatch(st, !isBot);
          } else {
            send({ game: "pong", matchId: st.matchId, action: "rematch" });
          }
        } else if (act === "leave") {
          pongReleaseSeat(st, me.id, !isBot);
          closeGame(true);
        }
      });
    });
  }

  function renderPong(st) {
    if (!bodyEl || !footerEl || !st) return;
    stopAllPongLoops();
    if (windowEl) windowEl.classList.add("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("pong", st.matchId);

    bodyEl.innerHTML = `
      <div class="game-players-bar">
        <span class="game-seat-pill" id="pongLeftPill"></span>
        <span class="pong-score-row" id="pongScoreRow">${st.s0} — ${st.s1}</span>
        <span class="game-seat-pill" id="pongRightPill"></span>
      </div>
      <div class="pong-canvas-wrap">
        <canvas class="pong-canvas" id="pongCanvas" width="${PONG_W}" height="${PONG_H}"></canvas>
      </div>
      <div class="pong-touch-pad" id="pongTouchPad" aria-label="Slide up or down to move paddle">
        <div class="pong-pad-rail"><span class="pong-pad-thumb" id="pongPadThumb"></span></div>
        <span class="pong-pad-label">slide up / down to move paddle</span>
      </div>
    `;

    const canvas = document.getElementById("pongCanvas");
    const touchPad = document.getElementById("pongTouchPad");
    st.canvas = canvas;
    st.ctx = canvas ? canvas.getContext("2d") : null;

    const setPongPaddleY = (nextY) => {
      const slot = pongSelfSlot(st);
      if (slot === -1) return;
      const clamped = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, nextY));
      if (slot === 0) st.ly = clamped;
      else {
        st.ry = clamped;
        sendPongGuestPaddle(st);
      }
      if (st.phase !== "playing") drawPongCanvas(st);
    };

    if (canvas) {
      let canvasDragId = null;
      const moveFromPointer = (e) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.height) return;
        const normY = ((e.clientY - rect.top) / rect.height) * PONG_H;
        setPongPaddleY(normY);
      };
      canvas.addEventListener("pointerdown", (e) => {
        if (pongSelfSlot(st) === -1) return;
        e.preventDefault();
        canvasDragId = e.pointerId;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        }
        moveFromPointer(e);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse" || canvasDragId === e.pointerId) {
          moveFromPointer(e);
        }
      });
      const stopCanvasDrag = (e) => {
        if (canvasDragId === e.pointerId) canvasDragId = null;
      };
      canvas.addEventListener("pointerup", stopCanvasDrag);
      canvas.addEventListener("pointercancel", stopCanvasDrag);
    }

    if (touchPad) {
      let padPointerId = null;
      let startClientY = 0;
      let startPaddleY = PONG_H / 2;
      touchPad.addEventListener("pointerdown", (e) => {
        const slot = pongSelfSlot(st);
        if (slot === -1) return;
        e.preventDefault();
        padPointerId = e.pointerId;
        startClientY = e.clientY;
        startPaddleY = slot === 0 ? st.ly : st.ry;
        touchPad.classList.add("is-active");
        if (touchPad.setPointerCapture) {
          try { touchPad.setPointerCapture(e.pointerId); } catch (err) {}
        }
      });
      touchPad.addEventListener("pointermove", (e) => {
        if (padPointerId !== e.pointerId) return;
        e.preventDefault();
        const padH = Math.max(56, touchPad.clientHeight || 82);
        const dy = e.clientY - startClientY;
        // Relative vertical glide: ~80px thumb slide spans full 300px court with zero finger obstruction
        const deltaCourt = (dy / padH) * (PONG_H * 1.18);
        setPongPaddleY(startPaddleY + deltaCourt);
      });
      const stopPad = (e) => {
        if (padPointerId !== e.pointerId) return;
        padPointerId = null;
        touchPad.classList.remove("is-active");
      };
      touchPad.addEventListener("pointerup", stopPad);
      touchPad.addEventListener("pointercancel", stopPad);
    }

    updatePongHeaderAndFooter(st);
    drawPongCanvas(st);
    startPongLoop(st);
  }

  function pongReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (pongIsBot(st) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!st.seats[0] || !st.seats[1]) {
        st.phase = "idle";
        st.s0 = 0;
        st.s1 = 0;
        st.winner = "";
      }
      updateTableBadges();
      if (broadcast) pongBroadcastSnapshot(st, true);
      pruneEmptyTable("pong", st);
    }
  }

  // =========================================================================
  // GAME 3: NOTION B&W TIC-TAC-TOE (2P + Multi-Table + Spectate + Bot)
  // =========================================================================

  const TTT_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];

  const TTT_X_SVG = `<svg class="ttt-svg-x" viewBox="0 0 40 40" aria-hidden="true"><path d="M9 9l22 22M31 9L9 31" stroke="#111111" stroke-width="4" stroke-linecap="round"/></svg>`;
  const TTT_O_SVG = `<svg class="ttt-svg-o" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="12" fill="none" stroke="#111111" stroke-width="4"/></svg>`;

  function tttSelfMark(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return "X";
    if (st.seats[1] && st.seats[1].id === me) return "O";
    return null;
  }

  function tttIsBot(st) {
    return st.seats.some((s) => s && s.isBot);
  }

  function tttBroadcastState(st) {
    send({
      game: "ttt",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      board: st.board,
      turn: st.turn,
      winLine: st.winLine,
      resultText: st.resultText,
    });
  }

  function tttCheckBoard(st, announceResult = false) {
    for (const line of TTT_LINES) {
      const [a, b, c] = line;
      if (st.board[a] && st.board[a] === st.board[b] && st.board[a] === st.board[c]) {
        st.winLine = line;
        const winnerSeat = st.seats[st.board[a] === "X" ? 0 : 1];
        const wName = (winnerSeat && winnerSeat.name) || st.board[a];
        st.resultText = `${wName} wins!`;
        sfx("win");
        if (announceResult && !tttIsBot(st)) {
          announce(`${wName} won at tic-tac-toe!`);
        }
        return true;
      }
    }
    if (st.board.every(Boolean)) {
      st.resultText = "draw";
      sfx("click");
      return true;
    }
    return false;
  }

  function tttReset(st, broadcast = false) {
    if (st.botTimer) {
      clearTimeout(st.botTimer);
      st.botTimer = null;
    }
    st.board = Array(9).fill("");
    st.turn = "X";
    st.winLine = null;
    st.resultText = "";
    if (broadcast) tttBroadcastState(st);
    if (isViewing("ttt", st)) renderTtt(st);
    maybeRunTttBot(st);
  }

  function tttEvalWinner(board) {
    for (const [a, b, c] of TTT_LINES) {
      if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
    }
    return null;
  }

  function tttMinimax(board, depth, isMax, botMark, oppMark, alpha, beta) {
    const win = tttEvalWinner(board);
    if (win === botMark) return 10 - depth;
    if (win === oppMark) return depth - 10;
    if (board.every(Boolean)) return 0;

    if (isMax) {
      let best = -Infinity;
      for (let i = 0; i < 9; i++) {
        if (board[i]) continue;
        board[i] = botMark;
        const score = tttMinimax(board, depth + 1, false, botMark, oppMark, alpha, beta);
        board[i] = "";
        if (score > best) best = score;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < 9; i++) {
        if (board[i]) continue;
        board[i] = oppMark;
        const score = tttMinimax(board, depth + 1, true, botMark, oppMark, alpha, beta);
        board[i] = "";
        if (score < best) best = score;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function maybeRunTttBot(st) {
    if (st.resultText) return;
    const turnIdx = st.turn === "X" ? 0 : 1;
    const seat = st.seats[turnIdx];
    if (!seat || !seat.isBot) return;

    if (st.botTimer) clearTimeout(st.botTimer);
    st.botTimer = setTimeout(() => {
      st.botTimer = null;
      if (st.resultText) return;
      const mark = st.turn;
      const opp = mark === "X" ? "O" : "X";
      const copy = st.board.slice();
      let bestScore = -Infinity;
      let bestMoves = [];

      for (let i = 0; i < 9; i++) {
        if (copy[i]) continue;
        copy[i] = mark;
        const score = tttMinimax(copy, 0, false, mark, opp, -Infinity, Infinity);
        copy[i] = "";
        if (score > bestScore) {
          bestScore = score;
          bestMoves = [i];
        } else if (score === bestScore) {
          bestMoves.push(i);
        }
      }
      if (!bestMoves.length) return;
      const pick = bestMoves[Math.floor(Math.random() * bestMoves.length)];

      st.board[pick] = mark;
      sfx("click");
      if (!tttCheckBoard(st, false)) {
        st.turn = opp;
      }
      if (isViewing("ttt", st)) renderTtt(st);
    }, 300);
  }

  function renderTtt(st) {
    if (!bodyEl || !footerEl || !st) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("ttt", st.matchId);

    const myMark = tttSelfMark(st);
    const isBot = tttIsBot(st);
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBot);
    const hasPlayers = Boolean(st.seats[0] || st.seats[1]);
    if (statusEl) {
      statusEl.textContent = st.resultText || (hasPlayers ? `${st.turn.toLowerCase()}'s turn` : "");
    }

    const xLabel = st.seats[0] ? st.seats[0].name : "";
    const oLabel = st.seats[1] ? st.seats[1].name : "";

    const cellsHtml = st.board
      .map((val, idx) => {
        const isWin = st.winLine && st.winLine.includes(idx);
        const disabled = Boolean(val || st.resultText || !myMark || st.turn !== myMark);
        return `<button type="button" class="ttt-cell${isWin ? " is-win" : ""}" data-ttt-idx="${idx}" ${disabled ? "disabled" : ""} aria-label="Cell ${idx + 1}">${val === "X" ? TTT_X_SVG : val === "O" ? TTT_O_SVG : ""}</button>`;
      })
      .join("");

    const tttBarHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${xLabel ? `<span class="game-seat-pill${st.turn === "X" && !st.resultText ? " is-turn" : ""}">X · ${escapeHTML(xLabel)}</span>` : `<span></span>`}
          ${oLabel ? `<span class="game-seat-pill${st.turn === "O" && !st.resultText ? " is-turn" : ""}">O · ${escapeHTML(oLabel)}</span>` : `<span></span>`}
        </div>`
      : "";

    bodyEl.innerHTML = `
      ${tttBarHtml}
      <div class="ttt-board">${cellsHtml}</div>
    `;

    bodyEl.querySelectorAll(".ttt-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const idx = Number(cell.dataset.tttIdx);
        if (st.board[idx] || st.resultText || myMark !== st.turn) return;
        st.board[idx] = myMark;
        sfx("click");
        if (!tttCheckBoard(st, true)) {
          st.turn = myMark === "X" ? "O" : "X";
        }
        if (!isBot) tttBroadcastState(st);
        renderTtt(st);
        maybeRunTttBot(st);
      });
    });

    const btns = [];
    if (!myMark) {
      if (isFullHuman) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="join-x">join X</button>`);
        }
        if (!st.seats[1] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="join-o">join O</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBot && (!st.seats[0] || !st.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="invite">invite</button>`);
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="bot">play vs bot</button>`);
      }
      if (isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="swap-side">swap side</button>`);
      }
      if (st.resultText) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="rematch">rematch</button>`);
      }
      btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="leave">leave seat</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${btns.join("")}</div>`;
    footerEl.querySelectorAll("[data-ttt-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx("click");
        const act = btn.dataset.tttAct;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("ttt");
        } else if (act === "invite") {
          sendChatGameInvite("ttt", st.matchId);
        } else if (act === "join-x" || act === "join-o") {
          const idx = act === "join-x" ? 0 : 1;
          if (tttIsBot(st)) {
            st.seats = [null, null];
            tttReset(st, false);
          }
          st.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          tttBroadcastState(st);
          renderTtt(st);
        } else if (act === "bot") {
          const humanSlot = st.seats[1] && st.seats[1].id === me.id ? 1 : 0;
          releaseHumanSeatBeforeBot("ttt", st, me.id);
          const humanSeat = { id: me.id, name: me.name };
          const botSeat = { id: "bot:ttt", name: "notion bot", isBot: true };
          st.seats = humanSlot === 1 ? [botSeat, humanSeat] : [humanSeat, botSeat];
          updateTableBadges();
          tttReset(st, false);
        } else if (act === "swap-side") {
          st.seats = [st.seats[1], st.seats[0]];
          updateTableBadges();
          tttReset(st, false);
        } else if (act === "rematch") {
          tttReset(st, !isBot);
        } else if (act === "leave") {
          tttReleaseSeat(st, me.id, !isBot);
          closeGame(true);
        }
      });
    });
  }

  function tttReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (tttIsBot(st) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!st.seats[0] && !st.seats[1]) tttReset(st, false);
      updateTableBadges();
      if (broadcast) tttBroadcastState(st);
      pruneEmptyTable("ttt", st);
    }
  }

  // =========================================================================
  // GAME 4: NOTION B&W CONNECT 4 (7x6, 2P + Multi-Table + Spectate + Bot)
  // =========================================================================

  function c4SelfSide(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return 1;
    if (st.seats[1] && st.seats[1].id === me) return 2;
    return 0;
  }

  function c4IsBot(st) {
    return st.seats.some((s) => s && s.isBot);
  }

  function c4BroadcastState(st) {
    send({
      game: "c4",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      board: st.board,
      turn: st.turn,
      winLine: st.winLine,
      resultText: st.resultText,
    });
  }

  function c4DropRow(board, col) {
    for (let r = C4_ROWS - 1; r >= 0; r--) {
      if (board[r * C4_COLS + col] === 0) return r;
    }
    return -1;
  }

  function c4FindWin(board) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < C4_ROWS; r++) {
      for (let c = 0; c < C4_COLS; c++) {
        const val = board[r * C4_COLS + c];
        if (!val) continue;
        for (const [dr, dc] of dirs) {
          const line = [r * C4_COLS + c];
          for (let k = 1; k < 4; k++) {
            const nr = r + dr * k;
            const nc = c + dc * k;
            if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS) break;
            if (board[nr * C4_COLS + nc] !== val) break;
            line.push(nr * C4_COLS + nc);
          }
          if (line.length === 4) return { winner: val, line };
        }
      }
    }
    return null;
  }

  function c4CheckBoard(st, announceResult = false) {
    const found = c4FindWin(st.board);
    if (found) {
      st.winLine = found.line;
      const seat = st.seats[found.winner - 1];
      const wName = (seat && seat.name) || (found.winner === 1 ? "black" : "white");
      st.resultText = `${wName} wins!`;
      sfx("win");
      if (announceResult && !c4IsBot(st)) {
        announce(`${wName} won at connect 4!`);
      }
      return true;
    }
    if (st.board.every((v) => v !== 0)) {
      st.resultText = "draw";
      sfx("click");
      return true;
    }
    return false;
  }

  function c4Reset(st, broadcast = false) {
    if (st.botTimer) {
      clearTimeout(st.botTimer);
      st.botTimer = null;
    }
    st.board = Array(C4_COLS * C4_ROWS).fill(0);
    st.turn = 1;
    st.winLine = null;
    st.resultText = "";
    if (broadcast) c4BroadcastState(st);
    if (isViewing("c4", st)) renderC4(st);
    maybeRunC4Bot(st);
  }

  const C4_COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

  function c4ScoreWindow(w, botSide, oppSide) {
    let botCount = 0;
    let oppCount = 0;
    let emptyCount = 0;
    for (let i = 0; i < 4; i++) {
      if (w[i] === botSide) botCount += 1;
      else if (w[i] === oppSide) oppCount += 1;
      else emptyCount += 1;
    }
    if (botCount === 4) return 10000;
    if (oppCount === 4) return -10000;
    if (botCount === 3 && emptyCount === 1) return 18;
    if (botCount === 2 && emptyCount === 2) return 4;
    if (oppCount === 3 && emptyCount === 1) return -22;
    if (oppCount === 2 && emptyCount === 2) return -4;
    return 0;
  }

  function c4Evaluate(board, botSide, oppSide) {
    let score = 0;
    // Center column preference
    for (let r = 0; r < C4_ROWS; r++) {
      if (board[r * C4_COLS + 3] === botSide) score += 4;
      else if (board[r * C4_COLS + 3] === oppSide) score -= 4;
      if (board[r * C4_COLS + 2] === botSide || board[r * C4_COLS + 4] === botSide) score += 1;
    }
    // Horizontal windows
    for (let r = 0; r < C4_ROWS; r++) {
      for (let c = 0; c <= C4_COLS - 4; c++) {
        score += c4ScoreWindow(
          [board[r * C4_COLS + c], board[r * C4_COLS + c + 1], board[r * C4_COLS + c + 2], board[r * C4_COLS + c + 3]],
          botSide,
          oppSide
        );
      }
    }
    // Vertical windows
    for (let c = 0; c < C4_COLS; c++) {
      for (let r = 0; r <= C4_ROWS - 4; r++) {
        score += c4ScoreWindow(
          [board[r * C4_COLS + c], board[(r + 1) * C4_COLS + c], board[(r + 2) * C4_COLS + c], board[(r + 3) * C4_COLS + c]],
          botSide,
          oppSide
        );
      }
    }
    // Diagonals
    for (let r = 0; r <= C4_ROWS - 4; r++) {
      for (let c = 0; c <= C4_COLS - 4; c++) {
        score += c4ScoreWindow(
          [board[r * C4_COLS + c], board[(r + 1) * C4_COLS + c + 1], board[(r + 2) * C4_COLS + c + 2], board[(r + 3) * C4_COLS + c + 3]],
          botSide,
          oppSide
        );
        score += c4ScoreWindow(
          [board[(r + 3) * C4_COLS + c], board[(r + 2) * C4_COLS + c + 1], board[(r + 1) * C4_COLS + c + 2], board[r * C4_COLS + c + 3]],
          botSide,
          oppSide
        );
      }
    }
    return score;
  }

  function c4Minimax(board, depth, alpha, beta, maximizing, botSide, oppSide) {
    const win = c4FindWin(board);
    if (win) {
      return win.winner === botSide ? 100000 + depth : -100000 - depth;
    }
    const validCols = C4_COL_ORDER.filter((c) => c4DropRow(board, c) >= 0);
    if (!validCols.length) return 0;
    if (depth === 0) return c4Evaluate(board, botSide, oppSide);

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < validCols.length; i++) {
        const col = validCols[i];
        const row = c4DropRow(board, col);
        board[row * C4_COLS + col] = botSide;
        const val = c4Minimax(board, depth - 1, alpha, beta, false, botSide, oppSide);
        board[row * C4_COLS + col] = 0;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < validCols.length; i++) {
        const col = validCols[i];
        const row = c4DropRow(board, col);
        board[row * C4_COLS + col] = oppSide;
        const val = c4Minimax(board, depth - 1, alpha, beta, true, botSide, oppSide);
        board[row * C4_COLS + col] = 0;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  function maybeRunC4Bot(st) {
    if (st.resultText) return;
    const seat = st.seats[st.turn - 1];
    if (!seat || !seat.isBot) return;

    if (st.botTimer) clearTimeout(st.botTimer);
    st.botTimer = setTimeout(() => {
      st.botTimer = null;
      if (st.resultText) return;
      const me = st.turn;
      const opp = me === 1 ? 2 : 1;
      const validCols = C4_COL_ORDER.filter((c) => c4DropRow(st.board, c) >= 0);
      if (!validCols.length) return;

      const copy = st.board.slice();
      let bestScore = -Infinity;
      let bestCols = [];
      for (let i = 0; i < validCols.length; i++) {
        const col = validCols[i];
        const row = c4DropRow(copy, col);
        copy[row * C4_COLS + col] = me;
        const score = c4Minimax(copy, 3, -Infinity, Infinity, false, me, opp);
        copy[row * C4_COLS + col] = 0;
        if (score > bestScore) {
          bestScore = score;
          bestCols = [col];
        } else if (score === bestScore) {
          bestCols.push(col);
        }
      }

      const pick = bestCols[Math.floor(Math.random() * bestCols.length)];
      const row = c4DropRow(st.board, pick);
      st.board[row * C4_COLS + pick] = me;
      sfx("click");
      if (!c4CheckBoard(st, false)) {
        st.turn = opp;
      }
      if (isViewing("c4", st)) renderC4(st);
    }, 340);
  }

  function renderC4(st) {
    if (!bodyEl || !footerEl || !st) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("c4", st.matchId);

    const mySide = c4SelfSide(st);
    const isBot = c4IsBot(st);
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBot);
    const hasPlayers = Boolean(st.seats[0] || st.seats[1]);
    if (statusEl) {
      statusEl.textContent =
        st.resultText || (hasPlayers ? `${st.turn === 1 ? "black" : "white"}'s turn` : "");
    }

    const p1Label = st.seats[0] ? st.seats[0].name : "";
    const p2Label = st.seats[1] ? st.seats[1].name : "";

    const barHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${p1Label ? `<span class="game-seat-pill${st.turn === 1 && !st.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-black"></span>${escapeHTML(p1Label)}</span>` : `<span></span>`}
          ${p2Label ? `<span class="game-seat-pill${st.turn === 2 && !st.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-white"></span>${escapeHTML(p2Label)}</span>` : `<span></span>`}
        </div>`
      : "";

    let cellsHtml = "";
    for (let r = 0; r < C4_ROWS; r++) {
      for (let c = 0; c < C4_COLS; c++) {
        const idx = r * C4_COLS + c;
        const val = st.board[idx];
        const cls = ["c4-cell"];
        if (val === 1) cls.push("is-p1");
        else if (val === 2) cls.push("is-p2");
        if (st.winLine && st.winLine.includes(idx)) cls.push("is-win");
        const canDrop = Boolean(!st.resultText && mySide && mySide === st.turn && c4DropRow(st.board, c) >= 0);
        cellsHtml += `<button type="button" class="${cls.join(" ")}" data-c4-col="${c}" ${canDrop ? "" : "disabled"} aria-label="Column ${c + 1}"></button>`;
      }
    }

    bodyEl.innerHTML = `
      ${barHtml}
      <div class="c4-board">${cellsHtml}</div>
    `;

    bodyEl.querySelectorAll(".c4-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const col = Number(cell.dataset.c4Col);
        if (st.resultText || !mySide || mySide !== st.turn) return;
        const row = c4DropRow(st.board, col);
        if (row < 0) return;
        st.board[row * C4_COLS + col] = mySide;
        sfx("click");
        if (!c4CheckBoard(st, true)) {
          st.turn = mySide === 1 ? 2 : 1;
        }
        if (!isBot) c4BroadcastState(st);
        renderC4(st);
        maybeRunC4Bot(st);
      });
    });

    const btns = [];
    if (!mySide) {
      if (isFullHuman) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="join-1">join black</button>`);
        }
        if (!st.seats[1] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="join-2">join white</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBot && (!st.seats[0] || !st.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="invite">invite</button>`);
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="bot">play vs bot</button>`);
      }
      if (isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="swap-side">swap side</button>`);
      }
      if (st.resultText) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="rematch">rematch</button>`);
      }
      btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="leave">leave seat</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${btns.join("")}</div>`;
    footerEl.querySelectorAll("[data-c4-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx("click");
        const act = btn.dataset.c4Act;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("c4");
        } else if (act === "invite") {
          sendChatGameInvite("c4", st.matchId);
        } else if (act === "join-1" || act === "join-2") {
          const idx = act === "join-1" ? 0 : 1;
          if (c4IsBot(st)) {
            st.seats = [null, null];
            c4Reset(st, false);
          }
          st.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          c4BroadcastState(st);
          renderC4(st);
        } else if (act === "bot") {
          const humanSlot = st.seats[1] && st.seats[1].id === me.id ? 1 : 0;
          releaseHumanSeatBeforeBot("c4", st, me.id);
          const humanSeat = { id: me.id, name: me.name };
          const botSeat = { id: "bot:c4", name: "notion bot", isBot: true };
          st.seats = humanSlot === 1 ? [botSeat, humanSeat] : [humanSeat, botSeat];
          updateTableBadges();
          c4Reset(st, false);
        } else if (act === "swap-side") {
          st.seats = [st.seats[1], st.seats[0]];
          updateTableBadges();
          c4Reset(st, false);
        } else if (act === "rematch") {
          c4Reset(st, !isBot);
        } else if (act === "leave") {
          c4ReleaseSeat(st, me.id, !isBot);
          closeGame(true);
        }
      });
    });
  }

  function c4ReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (c4IsBot(st) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!st.seats[0] && !st.seats[1]) c4Reset(st, false);
      updateTableBadges();
      if (broadcast) c4BroadcastState(st);
      pruneEmptyTable("c4", st);
    }
  }

  // =========================================================================
  // GAME 5: NOTION B&W TETRIS (10x20, 2P Battle w/ Garbage + Smart Bot)
  // =========================================================================

  const TETRIS_W = 10;
  const TETRIS_H = 20;
  const TETRIS_SHAPES = {
    I: [[1, 1, 1, 1]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1]],
    S: [[0, 1, 1], [1, 1, 0]],
    Z: [[1, 1, 0], [0, 1, 1]],
    J: [[1, 0, 0], [1, 1, 1]],
    L: [[0, 0, 1], [1, 1, 1]],
  };
  const TETRIS_TYPES = ["I", "O", "T", "S", "Z", "J", "L"];
  const TETRIS_XMAS_COLORS = {
    I: "#3a8be0", // Frost Ice
    O: "#e8ad20", // Ornament Gold
    T: "#d63638", // Holiday Ruby
    S: "#269253", // Pine Green
    Z: "#b92b36", // Cranberry
    J: "#2c64b0", // Winter Blue
    L: "#d97724", // Gingerbread
  };

  function tetrisEmptyGrid() {
    return Array.from({ length: TETRIS_H }, () => Array(TETRIS_W).fill(0));
  }

  function tetrisRotateMatrix(m) {
    const rows = m.length;
    const cols = m[0].length;
    const out = Array.from({ length: cols }, () => Array(rows).fill(0));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        out[c][rows - 1 - r] = m[r][c];
      }
    }
    return out;
  }

  function tetrisNextFromBag(bag) {
    if (!bag.length) {
      const fresh = TETRIS_TYPES.slice();
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = fresh[i];
        fresh[i] = fresh[j];
        fresh[j] = t;
      }
      bag.push(...fresh);
    }
    return bag.pop();
  }

  function tetrisSelfSlot(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return 0;
    if (st.seats[1] && st.seats[1].id === me) return 1;
    return -1;
  }

  function tetrisIsBot(st) {
    return st.seats.some((s) => s && s.isBot);
  }

  function tetrisCollides(grid, shape, x, y) {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const nx = x + c;
        const ny = y + r;
        if (nx < 0 || nx >= TETRIS_W || ny >= TETRIS_H) return true;
        if (ny >= 0 && grid[ny][nx]) return true;
      }
    }
    return false;
  }

  function tetrisEncodeGrid(grid, piece) {
    const copy = grid.map((row) => row.slice());
    if (piece && piece.shape) {
      for (let r = 0; r < piece.shape.length; r++) {
        for (let c = 0; c < piece.shape[r].length; c++) {
          if (!piece.shape[r][c]) continue;
          const ny = piece.y + r;
          const nx = piece.x + c;
          if (ny >= 0 && ny < TETRIS_H && nx >= 0 && nx < TETRIS_W) {
            copy[ny][nx] = 1;
          }
        }
      }
    }
    return copy.map((row) => row.map((v) => (v === 2 ? "2" : v ? "1" : "0")).join("")).join("");
  }

  function tetrisDecodeGrid(str) {
    const g = tetrisEmptyGrid();
    if (typeof str !== "string" || str.length < TETRIS_W * TETRIS_H) return g;
    for (let r = 0; r < TETRIS_H; r++) {
      for (let c = 0; c < TETRIS_W; c++) {
        const ch = str[r * TETRIS_W + c];
        g[r][c] = ch === "2" ? 2 : ch === "1" ? 1 : 0;
      }
    }
    return g;
  }

  function tetrisTriggerLocalTopout(st) {
    if (st.phase === "over") return;
    const slot = tetrisSelfSlot(st);
    const oppSeat = st.seats[slot === 0 ? 1 : 0];
    const wName = (oppSeat && oppSeat.name) || "opponent";
    st.phase = "over";
    st.winner = wName;
    stopTetrisLoops(st);
    sfx("reject");
    if (!tetrisIsBot(st)) {
      send({
        game: "tetris",
        matchId: st.matchId,
        action: "topout",
        winner: wName,
        seats: st.seats,
      });
      announce(`${wName} won at tetris!`);
    }
    if (isViewing("tetris", st)) {
      updateTetrisFooterAndPills(st);
      drawTetrisAll(st);
    }
  }

  function tetrisSpawnPiece(st) {
    const type = st.nextType || tetrisNextFromBag(st.bag);
    st.nextType = tetrisNextFromBag(st.bag);
    const shape = TETRIS_SHAPES[type].map((row) => row.slice());
    const x = Math.floor((TETRIS_W - shape[0].length) / 2);
    const y = 0;
    st.piece = { type, shape, x, y };
    if (tetrisCollides(st.grid, shape, x, y)) {
      tetrisTriggerLocalTopout(st);
    }
  }

  function tetrisAddGarbage(grid, count) {
    if (!count || count <= 0) return;
    const hole = Math.floor(Math.random() * TETRIS_W);
    for (let i = 0; i < count; i++) {
      grid.shift();
      const row = Array(TETRIS_W).fill(2);
      row[hole] = 0;
      grid.push(row);
    }
  }

  function tetrisApplyGarbageToSelf(st, count) {
    if (!count || count <= 0 || st.phase !== "playing") return;
    tetrisAddGarbage(st.grid, count);
    if (st.piece && st.piece.shape) {
      st.piece.y = Math.max(0, st.piece.y - count);
      while (st.piece.y > 0 && tetrisCollides(st.grid, st.piece.shape, st.piece.x, st.piece.y)) {
        st.piece.y -= 1;
      }
      if (tetrisCollides(st.grid, st.piece.shape, st.piece.x, st.piece.y)) {
        tetrisTriggerLocalTopout(st);
        return;
      }
    }
    sfx("reject");
    if (isViewing("tetris", st)) drawTetrisAll(st);
  }

  function tetrisLockPiece(st) {
    if (!st.piece) return;
    const { shape, x, y, type } = st.piece;
    const cellVal = Math.max(3, TETRIS_TYPES.indexOf(type) + 3);
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const ny = y + r;
        const nx = x + c;
        if (ny >= 0 && ny < TETRIS_H && nx >= 0 && nx < TETRIS_W) {
          st.grid[ny][nx] = cellVal;
        }
      }
    }
    let cleared = 0;
    for (let r = TETRIS_H - 1; r >= 0; r--) {
      if (st.grid[r].every((v) => v !== 0)) {
        st.grid.splice(r, 1);
        st.grid.unshift(Array(TETRIS_W).fill(0));
        cleared += 1;
        r += 1;
      }
    }
    if (cleared > 0) {
      const pts = [0, 100, 300, 500, 800][cleared] || 800;
      st.score += pts;
      st.lines += cleared;
      sfx(cleared >= 2 ? "win" : "click");
      const garbage = cleared >= 4 ? 3 : cleared >= 2 ? cleared - 1 : 0;
      if (garbage > 0) {
        if (tetrisIsBot(st)) {
          tetrisAddGarbage(st.oppGrid, garbage);
        } else {
          send({ game: "tetris", matchId: st.matchId, action: "garbage", lines: garbage });
        }
      }
    } else {
      sfx("pongWall");
    }
    st.holdUsed = false;
    tetrisSpawnPiece(st);
    tetrisSendBoardSnap(st, true);
    if (isViewing("tetris", st)) {
      updateTetrisStatsDom(st);
      drawTetrisAll(st);
    }
  }

  function tetrisHoldSwap(st) {
    if (st.phase !== "playing" || !st.piece || st.holdUsed || tetrisSelfSlot(st) < 0) {
      if (st.holdUsed) sfx("reject");
      return;
    }
    const curType = st.piece.type;
    const prevHold = st.holdType;
    st.holdType = curType;
    st.holdUsed = true;
    st.dropAcc = 0;

    const nextType = prevHold || st.nextType || tetrisNextFromBag(st.bag);
    if (!prevHold) {
      st.nextType = tetrisNextFromBag(st.bag);
    }
    const shape = TETRIS_SHAPES[nextType].map((row) => row.slice());
    const x = Math.floor((TETRIS_W - shape[0].length) / 2);
    const y = 0;
    st.piece = { type: nextType, shape, x, y };
    if (tetrisCollides(st.grid, shape, x, y)) {
      tetrisTriggerLocalTopout(st);
      return;
    }
    sfx("click");
    tetrisSendBoardSnap(st, true);
    if (isViewing("tetris", st)) {
      drawTetrisAll(st);
    }
  }

  function tetrisMove(st, dx, dy) {
    if (st.phase !== "playing" || !st.piece) return false;
    if (!tetrisCollides(st.grid, st.piece.shape, st.piece.x + dx, st.piece.y + dy)) {
      st.piece.x += dx;
      st.piece.y += dy;
      return true;
    }
    return false;
  }

  function tetrisRotate(st) {
    if (st.phase !== "playing" || !st.piece) return;
    const rot = tetrisRotateMatrix(st.piece.shape);
    const kicks = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]];
    for (const [kx, ky] of kicks) {
      if (!tetrisCollides(st.grid, rot, st.piece.x + kx, st.piece.y + ky)) {
        st.piece.shape = rot;
        st.piece.x += kx;
        st.piece.y += ky;
        sfx("click");
        drawTetrisAll(st);
        return;
      }
    }
  }

  function tetrisHardDrop(st) {
    if (st.phase !== "playing" || !st.piece) return;
    let dropped = 0;
    while (tetrisMove(st, 0, 1)) dropped += 1;
    st.score += dropped * 2;
    tetrisLockPiece(st);
  }

  function tetrisStepBot(st) {
    if (st.phase !== "playing" || !tetrisIsBot(st)) return;
    const type = tetrisNextFromBag(st.botBag);
    let shape = TETRIS_SHAPES[type].map((r) => r.slice());
    let bestScore = -Infinity;
    let bestGrid = null;
    let bestCleared = 0;

    for (let rotIdx = 0; rotIdx < 4; rotIdx++) {
      const w = shape[0].length;
      for (let col = 0; col <= TETRIS_W - w; col++) {
        let y = 0;
        if (tetrisCollides(st.oppGrid, shape, col, y)) continue;
        while (!tetrisCollides(st.oppGrid, shape, col, y + 1)) y += 1;
        const g = st.oppGrid.map((row) => row.slice());
        for (let r = 0; r < shape.length; r++) {
          for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] && y + r >= 0 && y + r < TETRIS_H) {
              g[y + r][col + c] = 1;
            }
          }
        }
        let cleared = 0;
        for (let r = TETRIS_H - 1; r >= 0; r--) {
          if (g[r].every((v) => v !== 0)) {
            g.splice(r, 1);
            g.unshift(Array(TETRIS_W).fill(0));
            cleared += 1;
            r += 1;
          }
        }
        // Classic Dellacherie-inspired lightweight heuristic: heights + holes + bumpiness + clears
        const heights = Array(TETRIS_W).fill(0);
        let holes = 0;
        for (let c = 0; c < TETRIS_W; c++) {
          let seen = false;
          for (let r = 0; r < TETRIS_H; r++) {
            if (g[r][c]) {
              if (!seen) {
                heights[c] = TETRIS_H - r;
                seen = true;
              }
            } else if (seen) {
              holes += 1;
            }
          }
        }
        const aggH = heights.reduce((a, b) => a + b, 0);
        let bump = 0;
        for (let c = 0; c < TETRIS_W - 1; c++) bump += Math.abs(heights[c] - heights[c + 1]);
        const evalScore = cleared * 3.0 - aggH * 0.52 - holes * 3.4 - bump * 0.24 + (Math.random() * 0.85);
        if (evalScore > bestScore) {
          bestScore = evalScore;
          bestGrid = g;
          bestCleared = cleared;
        }
      }
      shape = tetrisRotateMatrix(shape);
    }

    if (!bestGrid) {
      // Bot topped out -> Human wins!
      const me = selfInfo().name;
      st.phase = "over";
      st.winner = me;
      stopTetrisLoops(st);
      sfx("win");
      if (isViewing("tetris", st)) {
        updateTetrisFooterAndPills(st);
        drawTetrisAll(st);
      }
      return;
    }

    st.oppGrid = bestGrid;
    if (bestCleared > 0) {
      st.oppLines += bestCleared;
      st.oppScore += [0, 100, 300, 500, 800][bestCleared] || 800;
      const garbage = bestCleared >= 4 ? 3 : bestCleared >= 2 ? bestCleared - 1 : 0;
      if (garbage > 0 && st.phase === "playing") {
        tetrisApplyGarbageToSelf(st, garbage);
      }
    }
    if (isViewing("tetris", st)) {
      updateTetrisStatsDom(st);
      drawTetrisAll(st);
    }
  }

  function tetrisBroadcastState(st) {
    if (tetrisIsBot(st)) return;
    send({
      game: "tetris",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      phase: st.phase,
      winner: st.winner,
    });
  }

  function tetrisSendBoardSnap(st, force = false) {
    const slot = tetrisSelfSlot(st);
    if (tetrisIsBot(st) || slot < 0) return;
    const now = performance.now();
    if (!force && now - st.lastSnapAt < 350) return;
    st.lastSnapAt = now;
    send({
      game: "tetris",
      matchId: st.matchId,
      action: "snap",
      slot,
      board: tetrisEncodeGrid(st.grid, st.piece),
      score: st.score,
      lines: st.lines,
    });
  }

  function clearTetrisTouchRepeat(st) {
    if (!st) return;
    if (st.dasTimeout) {
      clearTimeout(st.dasTimeout);
      st.dasTimeout = null;
    }
    if (st.dasInterval) {
      clearInterval(st.dasInterval);
      st.dasInterval = null;
    }
  }

  function stopTetrisLoops(st) {
    if (!st) return;
    clearTetrisTouchRepeat(st);
    if (st.rafId) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
    if (st.botTimer) {
      clearInterval(st.botTimer);
      st.botTimer = null;
    }
    st.lastTs = 0;
  }

  function stopAllTetrisLoops() {
    tables.tetris.forEach((st) => stopTetrisLoops(st));
  }

  function tetrisStartMatch(st, broadcast = false) {
    stopTetrisLoops(st);
    st.grid = tetrisEmptyGrid();
    st.oppGrid = tetrisEmptyGrid();
    st.bag = [];
    st.botBag = [];
    st.nextType = "";
    st.holdType = "";
    st.holdUsed = false;
    st.score = 0;
    st.lines = 0;
    st.oppScore = 0;
    st.oppLines = 0;
    st.dropAcc = 0;
    st.winner = "";
    st.phase = "playing";
    tetrisSpawnPiece(st);
    if (broadcast) tetrisBroadcastState(st);
    if (tetrisIsBot(st)) {
      st.botTimer = setInterval(() => tetrisStepBot(st), 1300);
    }
    if (isViewing("tetris", st)) {
      updateTetrisFooterAndPills(st);
      updateTetrisStatsDom(st);
      startTetrisLoop(st);
    }
  }

  function drawTetrisBoard(ctx, grid, piece, cellSize, showGhost) {
    if (!ctx) return;
    const dark = isDarkTheme();
    const xmas = isChristmasHoliday();
    const bg = xmas
      ? dark
        ? "#131b24"
        : "#f9fcff"
      : dark
        ? "#17181c"
        : "#ffffff";
    const gridLine = xmas
      ? dark
        ? "#212e3d"
        : "#e3edf7"
      : dark
        ? "#252831"
        : "#eceef2";
    const ink = dark ? "#eceef2" : "#141416";
    const garbageFill = xmas
      ? dark
        ? "#4b6178"
        : "#93abc2"
      : dark
        ? "#5b6172"
        : "#9ca0aa";
    const ghostStroke = xmas
      ? dark
        ? "#6b88a6"
        : "#8aa7c4"
      : dark
        ? "#687085"
        : "#9aa0ac";
    const w = TETRIS_W * cellSize;
    const h = TETRIS_H * cellSize;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle crisp grid lines
    ctx.strokeStyle = gridLine;
    ctx.lineWidth = 1;
    for (let c = 1; c < TETRIS_W; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cellSize + 0.5, 0);
      ctx.lineTo(c * cellSize + 0.5, h);
      ctx.stroke();
    }
    for (let r = 1; r < TETRIS_H; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * cellSize + 0.5);
      ctx.lineTo(w, r * cellSize + 0.5);
      ctx.stroke();
    }

    const resolveBlockColor = (val, typeHint) => {
      if (val === 2) return garbageFill;
      if (!xmas) return ink;
      if (typeHint && TETRIS_XMAS_COLORS[typeHint]) return TETRIS_XMAS_COLORS[typeHint];
      if (val >= 3 && val < 3 + TETRIS_TYPES.length) {
        return TETRIS_XMAS_COLORS[TETRIS_TYPES[val - 3]] || "#d63638";
      }
      return "#269253";
    };

    const drawBlock = (c, r, fill, isGift) => {
      const pad = cellSize >= 14 ? 1.5 : 1;
      const bx = c * cellSize + pad;
      const by = r * cellSize + pad;
      const bs = cellSize - pad * 2;
      ctx.fillStyle = fill;
      ctx.fillRect(bx, by, bs, bs);
      if (cellSize >= 14) {
        ctx.strokeStyle = isGift ? "rgba(255, 255, 255, 0.34)" : bg;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 1.5, by + 1.5, bs - 3, bs - 3);
        if (isGift) {
          // Subtle warm gold/snow highlight gleam on gift-wrapped blocks
          ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
          ctx.fillRect(bx + 2, by + 2, bs - 4, 2.5);
        }
      }
    };

    for (let r = 0; r < TETRIS_H; r++) {
      for (let c = 0; c < TETRIS_W; c++) {
        const val = grid[r][c];
        if (val) drawBlock(c, r, resolveBlockColor(val, null), xmas && val !== 2);
      }
    }

    if (piece && piece.shape) {
      const pColor = resolveBlockColor(1, piece.type);
      if (showGhost) {
        let gy = piece.y;
        while (!tetrisCollides(grid, piece.shape, piece.x, gy + 1)) gy += 1;
        ctx.strokeStyle = xmas ? pColor : ghostStroke;
        ctx.globalAlpha = xmas ? 0.42 : 1;
        ctx.lineWidth = 1.5;
        for (let r = 0; r < piece.shape.length; r++) {
          for (let c = 0; c < piece.shape[r].length; c++) {
            if (!piece.shape[r][c]) continue;
            ctx.strokeRect(
              (piece.x + c) * cellSize + 2,
              (gy + r) * cellSize + 2,
              cellSize - 4,
              cellSize - 4
            );
          }
        }
        ctx.globalAlpha = 1;
      }
      for (let r = 0; r < piece.shape.length; r++) {
        for (let c = 0; c < piece.shape[r].length; c++) {
          if (piece.shape[r][c]) drawBlock(piece.x + c, piece.y + r, pColor, xmas);
        }
      }
    }
  }

  function drawTetrisAll(st) {
    const dark = isDarkTheme();
    const xmas = isChristmasHoliday();
    const ink = dark ? "#eceef2" : "#111111";
    const boxBg = xmas
      ? dark
        ? "rgba(19, 27, 36, 0.94)"
        : "rgba(255, 255, 255, 0.94)"
      : dark
        ? "rgba(23, 24, 28, 0.92)"
        : "rgba(255, 255, 255, 0.9)";
    const boxStroke = xmas ? (dark ? "#e24d4f" : "#c82d30") : ink;

    if (st.ctx) {
      drawTetrisBoard(st.ctx, st.grid, st.phase === "playing" ? st.piece : null, 20, true);
      if (st.phase === "idle" || st.phase === "over") {
        st.ctx.fillStyle = boxBg;
        st.ctx.fillRect(14, 174, 172, 48);
        st.ctx.strokeStyle = boxStroke;
        st.ctx.lineWidth = 1.5;
        st.ctx.strokeRect(14, 174, 172, 48);
        st.ctx.fillStyle = ink;
        st.ctx.font = "700 12px -apple-system, BlinkMacSystemFont, sans-serif";
        st.ctx.textAlign = "center";
        st.ctx.textBaseline = "middle";
        const msg =
          st.phase === "over"
            ? `${st.winner} wins!`
            : tetrisSelfSlot(st) >= 0
              ? "waiting for opponent..."
              : "join or play vs bot";
        st.ctx.fillText(msg, 100, 198);
      }
    }
    if (st.nextCtx) {
      st.nextCtx.clearRect(0, 0, 68, 48);
      const shape = TETRIS_SHAPES[st.nextType];
      if (shape) {
        const cs = 13;
        const ox = Math.floor((68 - shape[0].length * cs) / 2);
        const oy = Math.floor((48 - shape.length * cs) / 2);
        st.nextCtx.fillStyle = xmas ? TETRIS_XMAS_COLORS[st.nextType] || "#d63638" : ink;
        for (let r = 0; r < shape.length; r++) {
          for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c]) st.nextCtx.fillRect(ox + c * cs + 1, oy + r * cs + 1, cs - 2, cs - 2);
          }
        }
      }
    }
    if (st.holdCtx) {
      st.holdCtx.clearRect(0, 0, 68, 42);
      const hShape = TETRIS_SHAPES[st.holdType];
      if (hShape) {
        const cs = 12;
        const ox = Math.floor((68 - hShape[0].length * cs) / 2);
        const oy = Math.floor((42 - hShape.length * cs) / 2);
        st.holdCtx.save();
        st.holdCtx.globalAlpha = st.holdUsed ? 0.42 : 1;
        st.holdCtx.fillStyle = xmas ? TETRIS_XMAS_COLORS[st.holdType] || "#d63638" : ink;
        for (let r = 0; r < hShape.length; r++) {
          for (let c = 0; c < hShape[r].length; c++) {
            if (hShape[r][c]) st.holdCtx.fillRect(ox + c * cs + 1, oy + r * cs + 1, cs - 2, cs - 2);
          }
        }
        st.holdCtx.restore();
      }
      const holdBtn = document.getElementById("tetrisHoldBtn");
      if (holdBtn) {
        holdBtn.disabled = st.phase !== "playing" || st.holdUsed || tetrisSelfSlot(st) < 0;
      }
    }
    if (st.oppCtx) {
      drawTetrisBoard(st.oppCtx, st.oppGrid, null, 8, false);
    }
  }

  function updateTetrisStatsDom(st) {
    const sc = document.getElementById("tetrisScoreVal");
    const ln = document.getElementById("tetrisLinesVal");
    if (sc) sc.textContent = String(st.score);
    if (ln) ln.textContent = String(st.lines);
  }

  function tickTetris(st, ts) {
    if (!isViewing("tetris", st)) {
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      return;
    }
    if (st.phase !== "playing") {
      st.rafId = null;
      st.lastTs = 0;
      drawTetrisAll(st);
      return;
    }
    const dt = st.lastTs ? Math.min(0.1, (ts - st.lastTs) / 1000) : 0.016;
    st.lastTs = ts;

    if (tetrisSelfSlot(st) >= 0) {
      const interval = Math.max(0.14, 0.72 - Math.floor(st.lines / 6) * 0.07);
      st.dropAcc += dt;
      if (st.dropAcc >= interval) {
        st.dropAcc = 0;
        if (!tetrisMove(st, 0, 1)) {
          tetrisLockPiece(st);
        }
      }
      tetrisSendBoardSnap(st, false);
    }

    drawTetrisAll(st);
    if (st.phase === "playing") {
      st.rafId = requestAnimationFrame((nextTs) => tickTetris(st, nextTs));
    } else {
      st.rafId = null;
      st.lastTs = 0;
    }
  }

  function startTetrisLoop(st) {
    if (!isViewing("tetris", st)) return;
    if (st.phase !== "playing") {
      drawTetrisAll(st);
      return;
    }
    if (!st.rafId) {
      st.lastTs = 0;
      st.rafId = requestAnimationFrame((ts) => tickTetris(st, ts));
    }
  }

  function updateTetrisFooterAndPills(st) {
    if (!isViewing("tetris", st)) return;
    if (statusEl) {
      statusEl.textContent = st.phase === "over" ? `${st.winner} wins` : st.phase === "playing" ? "live battle" : "";
    }
    const p1El = document.getElementById("tetrisP1Pill");
    const p2El = document.getElementById("tetrisP2Pill");
    if (p1El) {
      const name = st.seats[0] ? st.seats[0].name : "";
      p1El.textContent = name;
      p1El.style.visibility = name ? "visible" : "hidden";
    }
    if (p2El) {
      const name = st.seats[1] ? st.seats[1].name : "";
      p2El.textContent = name;
      p2El.style.visibility = name ? "visible" : "hidden";
    }

    const slot = tetrisSelfSlot(st);
    const isBot = tetrisIsBot(st);
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBot);
    const btns = [];
    if (slot === -1) {
      if (isFullHuman) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-tetris-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-tetris-act="join-0">join p1</button>`);
        }
        if (!st.seats[1] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-tetris-act="join-1">join p2</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-tetris-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBot && (!st.seats[0] || !st.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-tetris-act="invite">invite</button>`);
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-tetris-act="bot">play vs bot</button>`);
      }
      if (st.phase === "over") {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-tetris-act="rematch">rematch</button>`);
      }
      btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-tetris-act="leave">leave table</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${btns.join("")}</div>`;
    footerEl.querySelectorAll("[data-tetris-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.blur) btn.blur();
        sfx("click");
        const act = btn.dataset.tetrisAct;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("tetris");
        } else if (act === "invite") {
          sendChatGameInvite("tetris", st.matchId);
        } else if (act === "join-0" || act === "join-1") {
          const idx = act === "join-0" ? 0 : 1;
          if (tetrisIsBot(st)) {
            stopTetrisLoops(st);
            st.seats = [null, null];
            st.phase = "idle";
          }
          st.seats[idx] = { id: me.id, name: me.name };
          st.lastSelfSeatAt = Date.now();
          updateTableBadges();
          if (st.seats[0] && st.seats[1]) {
            tetrisStartMatch(st, true);
          } else {
            tetrisBroadcastState(st);
            updateTetrisFooterAndPills(st);
            drawTetrisAll(st);
          }
        } else if (act === "bot") {
          releaseHumanSeatBeforeBot("tetris", st, me.id);
          st.seats = [
            { id: me.id, name: me.name },
            { id: "bot:tetris", name: "notion bot", isBot: true },
          ];
          updateTableBadges();
          tetrisStartMatch(st, false);
        } else if (act === "rematch") {
          tetrisStartMatch(st, !isBot);
        } else if (act === "leave") {
          tetrisReleaseSeat(st, me.id, !isBot);
          closeGame(true);
        }
      });
    });
  }

  function renderTetris(st) {
    if (!bodyEl || !footerEl || !st) return;
    stopAllTetrisLoops();
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("tetris", st.matchId);

    bodyEl.innerHTML = `
      <div class="game-players-bar">
        <span class="game-seat-pill" id="tetrisP1Pill"></span>
        <span class="game-seat-pill" id="tetrisP2Pill"></span>
      </div>
      <div class="tetris-layout">
        <div class="tetris-canvas-wrap">
          <canvas class="tetris-canvas" id="tetrisCanvas" width="200" height="400"></canvas>
        </div>
        <div class="tetris-sidebar">
          <div class="tetris-side-card tetris-hold-card">
            <div class="tetris-hold-head">
              <span class="tetris-side-label">hold</span>
              <button type="button" class="aqua-button aqua-button-platinum tetris-swap-btn" id="tetrisHoldBtn" title="swap block (C)">swap</button>
            </div>
            <canvas class="tetris-hold-canvas" id="tetrisHoldCanvas" width="68" height="42"></canvas>
          </div>
          <div class="tetris-side-card">
            <span class="tetris-side-label">next</span>
            <canvas class="tetris-next-canvas" id="tetrisNextCanvas" width="68" height="48"></canvas>
          </div>
          <div class="tetris-side-card">
            <span class="tetris-side-label">score · lines</span>
            <span class="tetris-stat-val"><span id="tetrisScoreVal">${st.score}</span> · <span id="tetrisLinesVal">${st.lines}</span></span>
          </div>
          <div class="tetris-side-card">
            <span class="tetris-side-label">opponent</span>
            <canvas class="tetris-opp-canvas" id="tetrisOppCanvas" width="80" height="160"></canvas>
          </div>
        </div>
      </div>
      <div class="game-mini-hint">←/→ move · ↑ rotate · c swap · space drop</div>
      <div class="game-pad-deck" aria-label="Handheld game controls">
        <div class="vba-dpad" id="tetrisDpad" role="group" aria-label="Directional pad">
          <div class="vba-dpad-arm is-up" data-arm="up"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg></div>
          <div class="vba-dpad-arm is-left" data-arm="left"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></div>
          <div class="vba-dpad-center"></div>
          <div class="vba-dpad-arm is-right" data-arm="right"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></div>
          <div class="vba-dpad-arm is-down" data-arm="down"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></div>
        </div>
        <div class="vba-actions is-dual">
          <button type="button" class="vba-action-btn" data-tkey="swap" aria-label="Swap held block">swap</button>
          <button type="button" class="vba-action-btn" data-tkey="rot" aria-label="Rotate">rot</button>
          <button type="button" class="vba-action-btn is-raised" data-tkey="drop" aria-label="Hard drop">drop</button>
        </div>
      </div>
    `;

    st.canvas = document.getElementById("tetrisCanvas");
    st.ctx = st.canvas ? st.canvas.getContext("2d") : null;
    st.nextCanvas = document.getElementById("tetrisNextCanvas");
    st.nextCtx = st.nextCanvas ? st.nextCanvas.getContext("2d") : null;
    st.holdCanvas = document.getElementById("tetrisHoldCanvas");
    st.holdCtx = st.holdCanvas ? st.holdCanvas.getContext("2d") : null;
    st.oppCanvas = document.getElementById("tetrisOppCanvas");
    st.oppCtx = st.oppCanvas ? st.oppCanvas.getContext("2d") : null;

    const holdBtn = document.getElementById("tetrisHoldBtn");
    if (holdBtn) {
      holdBtn.addEventListener("click", () => {
        if (holdBtn.blur) holdBtn.blur();
        tetrisHoldSwap(st);
      });
    }

    const triggerTetrisDir = (dir) => {
      if (st.phase !== "playing" || tetrisSelfSlot(st) < 0) return;
      if (dir === "left") tetrisMove(st, -1, 0);
      else if (dir === "right") tetrisMove(st, 1, 0);
      else if (dir === "down") {
        if (tetrisMove(st, 0, 1)) {
          st.score += 1;
          st.dropAcc = 0;
          updateTetrisStatsDom(st);
        }
      } else if (dir === "up") {
        tetrisRotate(st);
      }
      drawTetrisAll(st);
    };

    const dpadEl = document.getElementById("tetrisDpad");
    if (dpadEl) {
      let dpadPid = null;
      let activeDir = null;
      const setArmVisual = (dir) => {
        dpadEl.querySelectorAll("[data-arm]").forEach((arm) => {
          arm.classList.toggle("is-pressed", arm.dataset.arm === dir);
        });
      };
      const resolveDir = (e) => {
        const rect = dpadEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        if (Math.hypot(dx, dy) < 9) return null;
        return Math.abs(dx) >= Math.abs(dy)
          ? dx < 0 ? "left" : "right"
          : dy < 0 ? "up" : "down";
      };
      const applyDir = (nextDir) => {
        if (nextDir === activeDir) return;
        clearTetrisTouchRepeat(st);
        activeDir = nextDir;
        setArmVisual(nextDir);
        if (!nextDir) return;
        triggerTetrisDir(nextDir);
        if (nextDir === "left" || nextDir === "right" || nextDir === "down") {
          st.dasTimeout = setTimeout(() => {
            st.dasInterval = setInterval(() => triggerTetrisDir(nextDir), 55);
          }, 145);
        }
      };
      dpadEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        dpadPid = e.pointerId;
        if (dpadEl.setPointerCapture) {
          try { dpadEl.setPointerCapture(e.pointerId); } catch (err) {}
        }
        applyDir(resolveDir(e));
      });
      dpadEl.addEventListener("pointermove", (e) => {
        if (dpadPid !== e.pointerId) return;
        e.preventDefault();
        applyDir(resolveDir(e));
      });
      const releaseDpad = (e) => {
        if (dpadPid !== e.pointerId) return;
        dpadPid = null;
        applyDir(null);
      };
      dpadEl.addEventListener("pointerup", releaseDpad);
      dpadEl.addEventListener("pointercancel", releaseDpad);
    }

    bodyEl.querySelectorAll("[data-tkey]").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        btn.classList.add("is-pressed");
        if (st.phase !== "playing" || tetrisSelfSlot(st) < 0) return;
        const k = btn.dataset.tkey;
        if (k === "rot") tetrisRotate(st);
        else if (k === "drop") tetrisHardDrop(st);
        else if (k === "swap") tetrisHoldSwap(st);
        drawTetrisAll(st);
      });
      const unpress = () => btn.classList.remove("is-pressed");
      btn.addEventListener("pointerup", unpress);
      btn.addEventListener("pointercancel", unpress);
      btn.addEventListener("pointerleave", unpress);
    });

    updateTetrisFooterAndPills(st);
    drawTetrisAll(st);
    startTetrisLoop(st);
  }

  function tetrisReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (tetrisIsBot(st) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      stopTetrisLoops(st);
      if (!st.seats[0] || !st.seats[1]) {
        st.phase = "idle";
        st.winner = "";
      }
      updateTableBadges();
      if (broadcast) tetrisBroadcastState(st);
      pruneEmptyTable("tetris", st);
    }
  }

  // =========================================================================
  // GAME 6: NOTION B&W BOMB MAN (11x9 Cross-Blast Arena, 2P + Smart Bot)
  // =========================================================================

  const BM_COLS = 11;
  const BM_ROWS = 9;
  const BM_TILE = 40;
  const BM_W = BM_COLS * BM_TILE;
  const BM_H = BM_ROWS * BM_TILE;

  function bomberBuildGrid() {
    const g = Array.from({ length: BM_ROWS }, () => Array(BM_COLS).fill(0));
    const safeSpawn = new Set(["1,1", "1,2", "2,1", "7,9", "7,8", "6,9"]);
    for (let r = 0; r < BM_ROWS; r++) {
      for (let c = 0; c < BM_COLS; c++) {
        if (r === 0 || r === BM_ROWS - 1 || c === 0 || c === BM_COLS - 1) {
          g[r][c] = 1; // Solid outer wall
        } else if (r % 2 === 0 && c % 2 === 0) {
          g[r][c] = 1; // Classic checkerboard stone pillars
        } else if (!safeSpawn.has(`${r},${c}`) && Math.random() < 0.62) {
          g[r][c] = 2; // Destructible crate
        }
      }
    }
    return g;
  }

  function bomberSelfSlot(st) {
    const me = selfInfo().id;
    if (st.seats[0] && st.seats[0].id === me) return 0;
    if (st.seats[1] && st.seats[1].id === me) return 1;
    return -1;
  }

  function bomberIsBot(st) {
    return st.seats.some((s) => s && s.isBot);
  }

  function bomberStartMatch(st, broadcast = false) {
    st.grid = bomberBuildGrid();
    st.players = [
      { x: 1.5, y: 1.5, tx: 1.5, ty: 1.5, alive: true, maxBombs: 1, range: 2, dirX: 0, dirY: 0 },
      { x: BM_COLS - 1.5, y: BM_ROWS - 1.5, tx: BM_COLS - 1.5, ty: BM_ROWS - 1.5, alive: true, maxBombs: 1, range: 2, dirX: 0, dirY: 0 },
    ];
    st.bombs = [];
    st.flames = [];
    st.pickups = [];
    st.guestInput = { dx: 0, dy: 0 };
    st.botMove = { dx: 0, dy: 0 };
    st.botDecisionAt = 0;
    st.winner = "";
    st.phase = "playing";
    if (broadcast) bomberBroadcastSnapshot(st, true);
    if (isViewing("bomber", st)) {
      updateBomberFooterAndPills(st);
      startBomberLoop(st);
    }
  }

  function bomberBroadcastSnapshot(st, force = false) {
    if (bomberIsBot(st)) return;
    const now = performance.now();
    if (!force && now - st.lastSyncAt < 55) return;
    st.lastSyncAt = now;
    const gridStr = st.grid.length
      ? st.grid.map((row) => row.join("")).join("")
      : "";
    send({
      game: "bomber",
      matchId: st.matchId,
      action: "state",
      seats: st.seats,
      phase: st.phase,
      winner: st.winner,
      g: gridStr,
      p: st.players.map((p) => [
        Math.round(p.x * 20) / 20,
        Math.round(p.y * 20) / 20,
        p.alive ? 1 : 0,
      ]),
      b: st.bombs.map((b) => [b.r, b.c, Math.round(b.timer * 10) / 10]),
      f: st.flames.map((f) => [f.r, f.c]),
      u: st.pickups.map((u) => [u.r, u.c, u.kind === "range" ? 1 : 0]),
    });
  }

  function stopBomberLoop(st) {
    if (st && st.rafId) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
    if (st) {
      st.lastTs = 0;
      if (st.heldDirs) st.heldDirs.clear();
    }
  }

  function stopAllBomberLoops() {
    tables.bomber.forEach((st) => stopBomberLoop(st));
  }

  function bomberIsTileBlocked(st, r, c, ignoredBombs) {
    if (r < 0 || r >= BM_ROWS || c < 0 || c >= BM_COLS) return true;
    if (st.grid[r] && st.grid[r][c] !== 0) return true;
    for (const b of st.bombs) {
      if (b.r === r && b.c === c) {
        if (
          ignoredBombs &&
          ignoredBombs.some((ib) => ib.r === r && ib.c === c)
        ) {
          continue;
        }
        return true;
      }
    }
    return false;
  }

  function bomberMovePlayer(st, p, dx, dy, dt) {
    if (!p.alive || (dx === 0 && dy === 0)) return;
    const speed = 3.85;
    const rad = 0.32;

    // Any bomb the player's hitbox currently overlaps stays passable until fully cleared (prevents self-bomb trap!)
    const ignoredBombs = st.bombs.filter(
      (b) => p.x + rad > b.c && p.x - rad < b.c + 1 && p.y + rad > b.r && p.y - rad < b.r + 1
    );

    const canStand = (nx, ny) => {
      const checks = [
        [Math.floor(ny - rad), Math.floor(nx - rad)],
        [Math.floor(ny - rad), Math.floor(nx + rad)],
        [Math.floor(ny + rad), Math.floor(nx - rad)],
        [Math.floor(ny + rad), Math.floor(nx + rad)],
      ];
      return checks.every(([r, c]) => !bomberIsTileBlocked(st, r, c, ignoredBombs));
    };

    const len = Math.hypot(dx, dy);
    const vx = (dx / len) * speed * dt;
    const vy = (dy / len) * speed * dt;

    if (vx !== 0) {
      if (canStand(p.x + vx, p.y)) {
        p.x += vx;
      } else {
        // Arcade corner-sliding into open horizontal lane
        const stepC = Math.floor(p.x) + Math.sign(vx);
        const curR = Math.floor(p.y);
        let targetY = null;
        if (!bomberIsTileBlocked(st, curR, stepC, ignoredBombs)) {
          targetY = curR + 0.5;
        } else if (p.y - curR < 0.45 && !bomberIsTileBlocked(st, curR - 1, stepC, ignoredBombs)) {
          targetY = curR - 0.5;
        } else if (curR + 1 - p.y < 0.45 && !bomberIsTileBlocked(st, curR + 1, stepC, ignoredBombs)) {
          targetY = curR + 1.5;
        }
        if (targetY !== null) {
          const nudge = Math.sign(targetY - p.y) * Math.min(Math.abs(targetY - p.y), speed * dt);
          if (canStand(p.x, p.y + nudge)) p.y += nudge;
        }
      }
    }
    if (vy !== 0) {
      if (canStand(p.x, p.y + vy)) {
        p.y += vy;
      } else {
        // Arcade corner-sliding into open vertical lane
        const stepR = Math.floor(p.y) + Math.sign(vy);
        const curC = Math.floor(p.x);
        let targetX = null;
        if (!bomberIsTileBlocked(st, stepR, curC, ignoredBombs)) {
          targetX = curC + 0.5;
        } else if (p.x - curC < 0.45 && !bomberIsTileBlocked(st, stepR, curC - 1, ignoredBombs)) {
          targetX = curC - 0.5;
        } else if (curC + 1 - p.x < 0.45 && !bomberIsTileBlocked(st, stepR, curC + 1, ignoredBombs)) {
          targetX = curC + 1.5;
        }
        if (targetX !== null) {
          const nudge = Math.sign(targetX - p.x) * Math.min(Math.abs(targetX - p.x), speed * dt);
          if (canStand(p.x + nudge, p.y)) p.x += nudge;
        }
      }
    }

    // Check powerup pickup
    const pr = Math.floor(p.y);
    const pc = Math.floor(p.x);
    for (let i = st.pickups.length - 1; i >= 0; i--) {
      if (st.pickups[i].r === pr && st.pickups[i].c === pc) {
        if (st.pickups[i].kind === "range") p.range = Math.min(5, p.range + 1);
        else p.maxBombs = Math.min(4, p.maxBombs + 1);
        st.pickups.splice(i, 1);
        sfx("arrive");
      }
    }
  }

  function bomberPlaceBomb(st, ownerIdx) {
    if (st.phase !== "playing") return;
    const p = st.players[ownerIdx];
    if (!p || !p.alive) return;
    const r = Math.floor(p.y);
    const c = Math.floor(p.x);
    if (st.bombs.some((b) => b.r === r && b.c === c)) return;
    const activeOwned = st.bombs.filter((b) => b.owner === ownerIdx).length;
    if (activeOwned >= p.maxBombs) return;
    st.bombs.push({ r, c, owner: ownerIdx, timer: 2.1, range: p.range });
    sfx("click");
  }

  function bomberDetonate(st, bomb) {
    sfx("pongHit");
    const addFlame = (r, c) => {
      const existing = st.flames.find((f) => f.r === r && f.c === c);
      if (existing) existing.timer = 0.42;
      else st.flames.push({ r, c, timer: 0.42 });
    };
    addFlame(bomb.r, bomb.c);

    // Classic 4-way cross blast (vertical + horizontal)
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    dirs.forEach(([dr, dc]) => {
      for (let step = 1; step <= bomb.range; step++) {
        const nr = bomb.r + dr * step;
        const nc = bomb.c + dc * step;
        if (nr < 0 || nr >= BM_ROWS || nc < 0 || nc >= BM_COLS) break;
        if (st.grid[nr][nc] === 1) break; // Solid pillar stops blast
        addFlame(nr, nc);
        // Chain-detonate any other bomb caught in the cross blast!
        const chain = st.bombs.find((b) => b.r === nr && b.c === nc && b.timer > 0.05);
        if (chain) chain.timer = 0.05;
        if (st.grid[nr][nc] === 2) {
          st.grid[nr][nc] = 0; // Destroy crate & stop ray
          if (Math.random() < 0.34) {
            st.pickups.push({
              r: nr,
              c: nc,
              kind: Math.random() < 0.5 ? "range" : "bomb",
            });
          }
          break;
        }
      }
    });
  }

  function bomberDangerSet(st, extraBomb = null) {
    const danger = new Set();
    st.flames.forEach((f) => danger.add(`${f.r},${f.c}`));
    const list = extraBomb ? st.bombs.concat([extraBomb]) : st.bombs;
    list.forEach((b) => {
      danger.add(`${b.r},${b.c}`);
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dr, dc]) => {
        for (let k = 1; k <= b.range; k++) {
          const nr = b.r + dr * k;
          const nc = b.c + dc * k;
          if (nr < 0 || nr >= BM_ROWS || nc < 0 || nc >= BM_COLS || st.grid[nr][nc] === 1) break;
          danger.add(`${nr},${nc}`);
          if (st.grid[nr][nc] === 2) break;
        }
      });
    });
    return danger;
  }

  function bomberFindEscapeStep(st, startR, startC, dangerSet, maxDist = 5) {
    const visited = new Set([`${startR},${startC}`]);
    const queue = [{ r: startR, c: startC, first: null, dist: 0 }];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    while (queue.length) {
      const cur = queue.shift();
      if (cur.dist > 0 && !dangerSet.has(`${cur.r},${cur.c}`)) {
        return cur.first;
      }
      if (cur.dist >= maxDist) continue;
      for (const [dr, dc] of dirs) {
        const nr = cur.r + dr;
        const nc = cur.c + dc;
        const key = `${nr},${nc}`;
        if (visited.has(key)) continue;
        if (bomberIsTileBlocked(st, nr, nc, null)) continue;
        if (st.flames.some((f) => f.r === nr && f.c === nc)) continue;
        visited.add(key);
        queue.push({
          r: nr,
          c: nc,
          first: cur.first || { dx: dc, dy: dr },
          dist: cur.dist + 1,
        });
      }
    }
    return null;
  }

  function bomberUpdateBot(st, nowMs, dt) {
    const botIdx = st.seats[0] && st.seats[0].isBot ? 0 : 1;
    const bot = st.players[botIdx];
    const opp = st.players[botIdx === 0 ? 1 : 0];
    if (!bot || !bot.alive) return;

    if (nowMs - st.botDecisionAt > 140) {
      st.botDecisionAt = nowMs;
      const danger = bomberDangerSet(st);
      const br = Math.floor(bot.y);
      const bc = Math.floor(bot.x);
      const inDanger = danger.has(`${br},${bc}`);

      if (inDanger) {
        // BFS straight to the nearest guaranteed-safe tile!
        const esc = bomberFindEscapeStep(st, br, bc, danger, 6);
        st.botMove = esc || { dx: 0, dy: 0 };
      } else {
        // Safe: check whether planting a bomb right here has a real BFS escape route
        let planted = false;
        if (st.bombs.filter((b) => b.owner === botIdx).length < bot.maxBombs) {
          const adjCrate = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(
            ([dr, dc]) => st.grid[br + dr] && st.grid[br + dr][bc + dc] === 2
          );
          const nearOpp = opp && Math.hypot(bot.x - opp.x, bot.y - opp.y) <= 2.3;
          if (adjCrate || nearOpp) {
            const simDanger = bomberDangerSet(st, { r: br, c: bc, range: bot.range });
            const escapeStep = bomberFindEscapeStep(st, br, bc, simDanger, 4);
            if (escapeStep) {
              bomberPlaceBomb(st, botIdx);
              st.botMove = escapeStep;
              planted = true;
            }
          }
        }

        if (!planted) {
          const dirs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
          let bestMove = { dx: 0, dy: 0 };
          let bestScore = -999;
          dirs.forEach(([dr, dc]) => {
            const nr = br + dr;
            const nc = bc + dc;
            if ((dr !== 0 || dc !== 0) && bomberIsTileBlocked(st, nr, nc, null)) return;
            if (danger.has(`${nr},${nc}`)) return;
            let score = Math.random() * 0.6;
            const distOpp = opp ? Math.hypot(nr + 0.5 - opp.y, nc + 0.5 - opp.x) : 6;
            score -= distOpp * 0.9;
            if (st.pickups.some((u) => u.r === nr && u.c === nc)) score += 16;
            if (score > bestScore) {
              bestScore = score;
              bestMove = { dx: dc, dy: dr };
            }
          });
          st.botMove = bestMove;
        }
      }
    }

    // Gently center-align perpendicular axis so bot cleanly clears pillar corners
    let mdx = st.botMove.dx;
    let mdy = st.botMove.dy;
    if (mdx !== 0 && mdy === 0) {
      const cy = Math.floor(bot.y) + 0.5;
      if (Math.abs(cy - bot.y) > 0.08) mdy = Math.sign(cy - bot.y) * 0.5;
    } else if (mdy !== 0 && mdx === 0) {
      const cx = Math.floor(bot.x) + 0.5;
      if (Math.abs(cx - bot.x) > 0.08) mdx = Math.sign(cx - bot.x) * 0.5;
    }
    bomberMovePlayer(st, bot, mdx, mdy, dt);
  }

  function bomberLocalDir(st) {
    let dx = 0;
    let dy = 0;
    if (st.heldDirs.has("left")) dx -= 1;
    if (st.heldDirs.has("right")) dx += 1;
    if (st.heldDirs.has("up")) dy -= 1;
    if (st.heldDirs.has("down")) dy += 1;
    return { dx, dy };
  }

  function bomberSendGuestInput(st, force = false) {
    if (bomberIsBot(st) || bomberSelfSlot(st) !== 1) return;
    const now = performance.now();
    if (!force && now - st.lastInputSentAt < 65) return;
    st.lastInputSentAt = now;
    const { dx, dy } = bomberLocalDir(st);
    send({ game: "bomber", matchId: st.matchId, action: "input", dx, dy });
  }

  function drawBomberCanvas(st) {
    const ctx = st.ctx;
    if (!ctx) return;
    const dark = isDarkTheme();
    const xmas = isChristmasHoliday();
    const floorBg = xmas
      ? dark
        ? "#131b24"
        : "#f8fbff"
      : dark
        ? "#17181c"
        : "#ffffff";
    const wallFill = xmas
      ? dark
        ? "#214734"
        : "#1e5638"
      : dark
        ? "#3b404e"
        : "#18181b";
    const crateFill = dark ? "#272b34" : "#eceef2";
    const ink = dark ? "#eceef2" : "#111111";
    const boxBg = xmas
      ? dark
        ? "rgba(19, 27, 36, 0.94)"
        : "rgba(255, 255, 255, 0.92)"
      : dark
        ? "rgba(23, 24, 28, 0.92)"
        : "rgba(255, 255, 255, 0.88)";
    const boxStroke = xmas ? (dark ? "#e24d4f" : "#c82d30") : ink;

    ctx.fillStyle = floorBg;
    ctx.fillRect(0, 0, BM_W, BM_H);

    // Draw arena walls & destructible crates (or wrapped Christmas gifts in holiday mode!)
    if (st.grid.length) {
      for (let r = 0; r < BM_ROWS; r++) {
        for (let c = 0; c < BM_COLS; c++) {
          const x = c * BM_TILE;
          const y = r * BM_TILE;
          if (st.grid[r][c] === 1) {
            ctx.fillStyle = wallFill;
            ctx.fillRect(x + 1, y + 1, BM_TILE - 2, BM_TILE - 2);
            if (xmas) {
              // Crisp snow cap highlight along top of evergreen walls
              ctx.fillStyle = dark ? "rgba(220, 238, 255, 0.25)" : "rgba(255, 255, 255, 0.72)";
              ctx.fillRect(x + 2, y + 2, BM_TILE - 4, 4);
            }
          } else if (st.grid[r][c] === 2) {
            if (xmas) {
              // Wrapped Christmas present crate (alternating Ruby Red & Pine Green with Gold ribbon!)
              const isRedGift = (r + c) % 2 === 0;
              ctx.fillStyle = isRedGift
                ? dark
                  ? "#a82a2d"
                  : "#d63638"
                : dark
                  ? "#236b43"
                  : "#289254";
              ctx.fillRect(x + 3, y + 3, BM_TILE - 6, BM_TILE - 6);
              // Vertical & horizontal gold ribbon
              ctx.fillStyle = "#f2c144";
              ctx.fillRect(x + BM_TILE / 2 - 2.5, y + 3, 5, BM_TILE - 6);
              ctx.fillRect(x + 3, y + BM_TILE / 2 - 2.5, BM_TILE - 6, 5);
              ctx.strokeStyle = dark ? "#10161d" : "#18181b";
              ctx.lineWidth = 1.5;
              ctx.strokeRect(x + 3, y + 3, BM_TILE - 6, BM_TILE - 6);
            } else {
              ctx.fillStyle = crateFill;
              ctx.fillRect(x + 3, y + 3, BM_TILE - 6, BM_TILE - 6);
              ctx.strokeStyle = ink;
              ctx.lineWidth = 1.6;
              ctx.strokeRect(x + 3, y + 3, BM_TILE - 6, BM_TILE - 6);
              // Hand-drawn X hatch on destructible crate
              ctx.beginPath();
              ctx.moveTo(x + 8, y + 8);
              ctx.lineTo(x + BM_TILE - 8, y + BM_TILE - 8);
              ctx.moveTo(x + BM_TILE - 8, y + 8);
              ctx.lineTo(x + 8, y + BM_TILE - 8);
              ctx.stroke();
            }
          }
        }
      }
    }

    // Powerups (+bomb / +flame)
    st.pickups.forEach((u) => {
      const cx = (u.c + 0.5) * BM_TILE;
      const cy = (u.r + 0.5) * BM_TILE;
      const accent = xmas ? "#d63638" : "#2c76df";
      ctx.fillStyle = xmas ? (dark ? "#2b2518" : "#fff8e1") : floorBg;
      ctx.strokeStyle = xmas ? "#e6a817" : accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(u.kind === "range" ? "+F" : "+B", cx, cy + 0.5);
    });

    // Bombs (classic round ink bomb or festive ornament bomb + pulsing warning ring)
    st.bombs.forEach((b) => {
      const cx = (b.c + 0.5) * BM_TILE;
      const cy = (b.r + 0.5) * BM_TILE;
      const pulse = 1 + Math.sin(b.timer * 14) * 0.1;
      ctx.strokeStyle = b.timer < 0.7 ? "#ff5f56" : xmas ? "rgba(240, 180, 41, 0.7)" : "rgba(224, 68, 62, 0.55)";
      ctx.lineWidth = b.timer < 0.7 ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 15.5 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = xmas ? "#b82024" : ink;
      ctx.beginPath();
      ctx.arc(cx, cy + 2, 11 * pulse, 0, Math.PI * 2);
      ctx.fill();
      if (xmas) {
        // Gold ornament cap & glossy highlight
        ctx.strokeStyle = "#18181b";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = "#f2c144";
        ctx.fillRect(cx - 3.5, cy - 11.5, 7, 3.5);
      }
      // Tall visible fuse spark
      ctx.strokeStyle = xmas ? "#f6b926" : "#e0443e";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy - 10);
      ctx.lineTo(cx + 10, cy - 17);
      ctx.stroke();
    });

    // Cross Blast Flames
    st.flames.forEach((f) => {
      const x = f.c * BM_TILE;
      const y = f.r * BM_TILE;
      ctx.fillStyle = xmas
        ? "rgba(242, 180, 38, 0.88)"
        : dark
          ? "rgba(255, 189, 46, 0.85)"
          : "rgba(255, 95, 86, 0.84)";
      ctx.fillRect(x + 3, y + 3, BM_TILE - 6, BM_TILE - 6);
      ctx.fillStyle = xmas ? "#fff8dc" : "#ffffff";
      ctx.fillRect(x + 11, y + 11, BM_TILE - 22, BM_TILE - 22);
    });

    // Players (P1 solid ink/Santa bean, P2 outlined white/Elf bean)
    st.players.forEach((p, idx) => {
      if (!p.alive) return;
      const cx = p.x * BM_TILE;
      const cy = p.y * BM_TILE;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fillStyle = xmas ? (idx === 0 ? "#d63638" : "#ffffff") : idx === 0 ? ink : floorBg;
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = xmas ? (idx === 0 ? "#ffffff" : "#23864c") : idx === 0 ? "#2c76df" : ink;
      ctx.stroke();
      // Tiny cute Notion eyes
      ctx.fillStyle = xmas ? (idx === 0 ? "#ffffff" : "#18181b") : idx === 0 ? floorBg : ink;
      ctx.beginPath();
      ctx.arc(cx - 4, cy - 1.5, 1.8, 0, Math.PI * 2);
      ctx.arc(cx + 4, cy - 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (xmas) {
        // Tiny festive Santa/Elf hat triangle perched on top of bean
        ctx.fillStyle = idx === 0 ? "#d63638" : "#23864c";
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy - 9);
        ctx.lineTo(cx + 1, cy - 19);
        ctx.lineTo(cx + 8, cy - 9);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#18181b";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cx + 1, cy - 19, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    if (st.phase === "idle" || st.phase === "over") {
      ctx.fillStyle = boxBg;
      ctx.fillRect(BM_W / 2 - 126, BM_H / 2 - 22, 252, 44);
      ctx.strokeStyle = boxStroke;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(BM_W / 2 - 126, BM_H / 2 - 22, 252, 44);
      ctx.fillStyle = ink;
      ctx.font = "700 13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label =
        st.phase === "over"
          ? st.winner === "draw"
            ? "double ko — draw!"
            : `${st.winner} wins!`
          : bomberSelfSlot(st) >= 0
            ? "waiting for opponent..."
            : "join a side or play vs bot";
      ctx.fillText(label, BM_W / 2, BM_H / 2);
    }
  }

  function tickBomber(st, ts) {
    if (!isViewing("bomber", st)) {
      stopBomberLoop(st);
      return;
    }
    if (st.phase !== "playing") {
      st.rafId = null;
      st.lastTs = 0;
      drawBomberCanvas(st);
      return;
    }
    const dt = st.lastTs ? Math.min(0.05, (ts - st.lastTs) / 1000) : 0.016;
    st.lastTs = ts;

    if (st.phase === "playing") {
      const slot = bomberSelfSlot(st);
      const isHost = slot === 0 || bomberIsBot(st);

      if (isHost) {
        const localDir = bomberLocalDir(st);
        const humanIdx = bomberIsBot(st) ? (st.seats[0] && st.seats[0].isBot ? 1 : 0) : 0;
        bomberMovePlayer(st, st.players[humanIdx], localDir.dx, localDir.dy, dt);

        if (bomberIsBot(st)) {
          bomberUpdateBot(st, ts, dt);
        } else {
          bomberMovePlayer(st, st.players[1], st.guestInput.dx, st.guestInput.dy, dt);
        }

        // Tick bombs
        for (let i = st.bombs.length - 1; i >= 0; i--) {
          st.bombs[i].timer -= dt;
          if (st.bombs[i].timer <= 0) {
            const b = st.bombs.splice(i, 1)[0];
            bomberDetonate(st, b);
          }
        }

        // Tick flames + check player hits
        for (let i = st.flames.length - 1; i >= 0; i--) {
          st.flames[i].timer -= dt;
          if (st.flames[i].timer <= 0) st.flames.splice(i, 1);
        }

        if (st.flames.length) {
          st.players.forEach((p) => {
            if (!p.alive) return;
            const pr = Math.floor(p.y);
            const pc = Math.floor(p.x);
            if (st.flames.some((f) => f.r === pr && f.c === pc)) {
              p.alive = false;
            }
          });
          if (!st.players[0].alive || !st.players[1].alive) {
            st.phase = "over";
            if (!st.players[0].alive && !st.players[1].alive) {
              st.winner = "draw";
            } else {
              const winIdx = st.players[0].alive ? 0 : 1;
              const winSeat = st.seats[winIdx];
              st.winner = (winSeat && winSeat.name) || `p${winIdx + 1}`;
              if (!bomberIsBot(st)) announce(`${st.winner} won at bomb man!`);
            }
            sfx("win");
            updateBomberFooterAndPills(st);
            bomberBroadcastSnapshot(st, true);
          }
        }

        bomberBroadcastSnapshot(st, false);
      } else {
        // Smooth 60fps interpolation on guest & spectator clients between host snapshots
        const alpha = Math.min(1, dt * 18);
        st.players.forEach((p) => {
          if (typeof p.tx === "number") p.x += (p.tx - p.x) * alpha;
          if (typeof p.ty === "number") p.y += (p.ty - p.y) * alpha;
        });
        st.bombs.forEach((b) => {
          b.timer = Math.max(0.05, b.timer - dt);
        });
        if (slot === 1) {
          bomberSendGuestInput(st, false);
        }
      }
    }

    drawBomberCanvas(st);
    if (st.phase === "playing") {
      st.rafId = requestAnimationFrame((nextTs) => tickBomber(st, nextTs));
    } else {
      st.rafId = null;
      st.lastTs = 0;
    }
  }

  function startBomberLoop(st) {
    if (!isViewing("bomber", st)) return;
    if (st.phase !== "playing") {
      drawBomberCanvas(st);
      return;
    }
    if (!st.rafId) {
      st.lastTs = 0;
      st.rafId = requestAnimationFrame((ts) => tickBomber(st, ts));
    }
  }

  function updateBomberFooterAndPills(st) {
    if (!isViewing("bomber", st)) return;
    if (statusEl) {
      statusEl.textContent = st.phase === "over" ? (st.winner === "draw" ? "draw" : `${st.winner} wins`) : "";
    }
    const p1El = document.getElementById("bomberP1Pill");
    const p2El = document.getElementById("bomberP2Pill");
    if (p1El) {
      const name = st.seats[0] ? st.seats[0].name : "";
      p1El.innerHTML = name ? `<span class="game-seat-dot is-black" style="border-color:#2c76df"></span>${escapeHTML(name)}` : "";
      p1El.style.visibility = name ? "visible" : "hidden";
    }
    if (p2El) {
      const name = st.seats[1] ? st.seats[1].name : "";
      p2El.innerHTML = name ? `<span class="game-seat-dot is-white"></span>${escapeHTML(name)}` : "";
      p2El.style.visibility = name ? "visible" : "hidden";
    }

    const slot = bomberSelfSlot(st);
    const isBot = bomberIsBot(st);
    const isFullHuman = Boolean(st.seats[0] && st.seats[1] && !isBot);
    const btns = [];
    if (slot === -1) {
      if (isFullHuman) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-bomber-act="new-table">new table</button>`);
      } else {
        if (!st.seats[0] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-bomber-act="join-0">join p1</button>`);
        }
        if (!st.seats[1] || isBot) {
          btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-bomber-act="join-1">join p2</button>`);
        }
        if (!st.seats[0] && !st.seats[1]) {
          btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-bomber-act="bot">play vs bot</button>`);
        }
      }
    } else {
      if (!isBot && (!st.seats[0] || !st.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-bomber-act="invite">invite</button>`);
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-bomber-act="bot">play vs bot</button>`);
      }
      if (isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-bomber-act="swap-side">swap side</button>`);
      }
      if (st.phase === "over") {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-bomber-act="rematch">rematch</button>`);
      }
      btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-bomber-act="leave">leave table</button>`);
    }

    footerEl.innerHTML = `<div class="game-btn-group">${btns.join("")}</div>`;
    footerEl.querySelectorAll("[data-bomber-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.blur) btn.blur();
        sfx("click");
        const act = btn.dataset.bomberAct;
        const me = selfInfo();
        if (act === "new-table") {
          startNewTable("bomber");
        } else if (act === "invite") {
          sendChatGameInvite("bomber", st.matchId);
        } else if (act === "join-0" || act === "join-1") {
          const idx = act === "join-0" ? 0 : 1;
          if (bomberIsBot(st)) {
            st.seats = [null, null];
            st.phase = "idle";
          }
          st.seats[idx] = { id: me.id, name: me.name };
          st.lastSelfSeatAt = Date.now();
          updateTableBadges();
          if (st.seats[0] && st.seats[1] && idx === 0) {
            bomberStartMatch(st, true);
          } else {
            bomberBroadcastSnapshot(st, true);
            updateBomberFooterAndPills(st);
            drawBomberCanvas(st);
          }
        } else if (act === "bot") {
          const humanSlot = st.seats[1] && st.seats[1].id === me.id ? 1 : 0;
          releaseHumanSeatBeforeBot("bomber", st, me.id);
          const humanSeat = { id: me.id, name: me.name };
          const botSeat = { id: "bot:bomber", name: "notion bot", isBot: true };
          st.seats = humanSlot === 1 ? [botSeat, humanSeat] : [humanSeat, botSeat];
          updateTableBadges();
          bomberStartMatch(st, false);
        } else if (act === "swap-side") {
          st.seats = [st.seats[1], st.seats[0]];
          updateTableBadges();
          bomberStartMatch(st, false);
        } else if (act === "rematch") {
          if (isBot || bomberSelfSlot(st) === 0) {
            bomberStartMatch(st, !isBot);
          } else {
            send({ game: "bomber", matchId: st.matchId, action: "rematch" });
          }
        } else if (act === "leave") {
          bomberReleaseSeat(st, me.id, !isBot);
          closeGame(true);
        }
      });
    });
  }

  function renderBomber(st) {
    if (!bodyEl || !footerEl || !st) return;
    stopAllBomberLoops();
    if (windowEl) windowEl.classList.add("is-wide");
    if (titleEl) titleEl.textContent = formatModalTitle("bomber", st.matchId);
    if (!st.grid.length) st.grid = bomberBuildGrid();

    bodyEl.innerHTML = `
      <div class="game-players-bar">
        <span class="game-seat-pill" id="bomberP1Pill"></span>
        <span class="game-mini-hint">wasd / arrows · space bomb</span>
        <span class="game-seat-pill" id="bomberP2Pill"></span>
      </div>
      <div class="bomber-canvas-wrap">
        <canvas class="bomber-canvas" id="bomberCanvas" width="${BM_W}" height="${BM_H}"></canvas>
      </div>
      <div class="game-pad-deck" aria-label="Handheld game controls">
        <div class="vba-dpad" id="bomberDpad" role="group" aria-label="Directional pad">
          <div class="vba-dpad-arm is-up" data-arm="up"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg></div>
          <div class="vba-dpad-arm is-left" data-arm="left"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></div>
          <div class="vba-dpad-center"></div>
          <div class="vba-dpad-arm is-right" data-arm="right"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></div>
          <div class="vba-dpad-arm is-down" data-arm="down"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></div>
        </div>
        <div class="vba-actions">
          <button type="button" class="vba-action-btn is-primary" id="bomberActionBtn" data-bbomb="1" aria-label="Plant bomb">bomb</button>
        </div>
      </div>
    `;

    st.canvas = document.getElementById("bomberCanvas");
    st.ctx = st.canvas ? st.canvas.getContext("2d") : null;

    const dpadEl = document.getElementById("bomberDpad");
    if (dpadEl) {
      let dpadPid = null;
      const syncDpadDirs = (nextDirs) => {
        st.heldDirs.clear();
        nextDirs.forEach((d) => st.heldDirs.add(d));
        dpadEl.querySelectorAll("[data-arm]").forEach((arm) => {
          arm.classList.toggle("is-pressed", st.heldDirs.has(arm.dataset.arm));
        });
        bomberSendGuestInput(st, true);
      };
      const resolveDirs = (e) => {
        const rect = dpadEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < 8) return [];
        const dirs = [];
        // Allow smooth cardinal + subtle diagonal cornering
        const nx = dx / dist;
        const ny = dy / dist;
        if (nx <= -0.45) dirs.push("left");
        else if (nx >= 0.45) dirs.push("right");
        if (ny <= -0.45) dirs.push("up");
        else if (ny >= 0.45) dirs.push("down");
        return dirs;
      };
      dpadEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        dpadPid = e.pointerId;
        if (dpadEl.setPointerCapture) {
          try { dpadEl.setPointerCapture(e.pointerId); } catch (err) {}
        }
        syncDpadDirs(resolveDirs(e));
      });
      dpadEl.addEventListener("pointermove", (e) => {
        if (dpadPid !== e.pointerId) return;
        e.preventDefault();
        syncDpadDirs(resolveDirs(e));
      });
      const releaseDpad = (e) => {
        if (dpadPid !== e.pointerId) return;
        dpadPid = null;
        syncDpadDirs([]);
      };
      dpadEl.addEventListener("pointerup", releaseDpad);
      dpadEl.addEventListener("pointercancel", releaseDpad);
    }

    const bombBtn = document.getElementById("bomberActionBtn");
    if (bombBtn) {
      bombBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        bombBtn.classList.add("is-pressed");
        triggerLocalBomberPlant(st);
      });
      const unpress = () => bombBtn.classList.remove("is-pressed");
      bombBtn.addEventListener("pointerup", unpress);
      bombBtn.addEventListener("pointercancel", unpress);
      bombBtn.addEventListener("pointerleave", unpress);
    }

    updateBomberFooterAndPills(st);
    drawBomberCanvas(st);
    startBomberLoop(st);
  }

  function triggerLocalBomberPlant(st) {
    if (!st || st.phase !== "playing") return;
    const slot = bomberSelfSlot(st);
    if (slot < 0) return;
    if (slot === 0 || bomberIsBot(st)) {
      bomberPlaceBomb(st, slot);
    } else {
      send({ game: "bomber", matchId: st.matchId, action: "bomb" });
    }
  }

  function bomberReleaseSeat(st, userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (st.seats[i] && st.seats[i].id === userId) {
        st.seats[i] = null;
        changed = true;
      }
    }
    if (bomberIsBot(st) && (!st.seats[0] || !st.seats[1])) {
      st.seats = [null, null];
      changed = true;
    }
    if (changed) {
      st.guestInput = { dx: 0, dy: 0 };
      if (!st.seats[0] || !st.seats[1]) {
        st.phase = "idle";
        st.winner = "";
        st.bombs = [];
        st.flames = [];
        st.pickups = [];
      }
      updateTableBadges();
      if (broadcast) bomberBroadcastSnapshot(st, true);
      pruneEmptyTable("bomber", st);
    }
  }

  // =========================================================================
  // Incoming Broadcast Dispatcher & Presence Disconnect Cleanup
  // =========================================================================

  function maybeCompletePendingAutoJoin(gameKey, st) {
    if (
      pendingAutoJoin &&
      pendingAutoJoin.game === gameKey &&
      pendingAutoJoin.matchId === st.matchId
    ) {
      clearPendingAutoJoin();
      seatSelfInFirstOpenSlot(gameKey, st);
    }
  }

  function applyIncomingSeats(st, incomingSeats) {
    if (!Array.isArray(incomingSeats)) return;
    const next = [incomingSeats[0] || null, incomingSeats[1] || null];
    const me = selfInfo().id;
    if (st.lastSelfSeatAt && Date.now() - st.lastSelfSeatAt < 1800) {
      for (let i = 0; i < 2; i++) {
        if (st.seats[i] && st.seats[i].id === me && !next[i]) {
          next[i] = st.seats[i];
        }
      }
    }
    st.seats = next;
  }

  function broadcastAllMyHumanTables() {
    const me = selfInfo().id;
    GAME_KEYS.forEach((key) => {
      tables[key].forEach((st) => {
        if (st.seats.some((s) => s && s.isBot)) return;
        const isSeat0 = st.seats[0] && st.seats[0].id === me;
        const isOnlySeat1 = !st.seats[0] && st.seats[1] && st.seats[1].id === me;
        if (!isSeat0 && !isOnlySeat1) return;
        const jitter = 25 + Math.floor(Math.random() * 95);
        setTimeout(() => {
          if (st.seats.some((s) => s && s.isBot)) return;
          if (!st.seats[0] && !st.seats[1]) return;
          if (key === "chess") chessBroadcastState(st);
          else if (key === "pong") pongBroadcastSnapshot(st, true);
          else if (key === "ttt") tttBroadcastState(st);
          else if (key === "c4") c4BroadcastState(st);
          else if (key === "tetris") tetrisBroadcastState(st);
          else if (key === "bomber") bomberBroadcastSnapshot(st, true);
        }, jitter);
      });
    });
  }

  function handleIncomingGameEvent(msg) {
    if (!msg) return;
    if (msg.action === "sync_all") {
      broadcastAllMyHumanTables();
      return;
    }
    if (!GAME_KEYS.includes(msg.game)) return;
    const matchId = cleanMatchId(msg.matchId);
    const st = getMatch(msg.game, matchId);
    if (!st) return;

    if (msg.game === "chess" && st.engine) {
      if (msg.action === "sync_req" && chessSelfSide(st) && !st.seats.some((s) => s && s.isBot)) {
        chessBroadcastState(st);
        return;
      }
      if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        if (msg.fen) st.engine.load(msg.fen);
        st.lastMove = msg.lastMove || null;
        st.resultText = msg.resultText || "";
        st.selectedSq = null;
        updateTableBadges();
        pruneEmptyTable("chess", st);
        maybeCompletePendingAutoJoin("chess", st);
        if (isViewing("chess", st)) renderChess(st);
      } else if (msg.action === "move" && msg.from && msg.to) {
        const moved = st.engine.move({ from: msg.from, to: msg.to, promotion: "q" });
        if (!moved && msg.fen) st.engine.load(msg.fen);
        st.lastMove = { from: msg.from, to: msg.to };
        st.resultText = msg.resultText || "";
        sfx(st.resultText ? "win" : "click");
        if (isViewing("chess", st)) renderChess(st);
      }
    } else if (msg.game === "pong") {
      if (msg.action === "sync_req" && pongSelfSlot(st) >= 0 && !pongIsBot(st)) {
        if (pongSelfSlot(st) === 0 || !st.seats[0]) {
          pongBroadcastSnapshot(st, true);
        }
        return;
      }
      if (msg.action === "rematch" && pongSelfSlot(st) === 0 && !pongIsBot(st) && st.seats[0] && st.seats[1]) {
        pongStartMatch(st, true);
        return;
      }
      if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        const mySlot = pongSelfSlot(st);
        if (mySlot === 0 && !pongIsBot(st)) {
          // Host is authoritative: start match automatically once guest joins Seat 1, or reset if guest left
          if (st.seats[0] && st.seats[1] && st.phase === "idle") {
            pongStartMatch(st, true);
          } else if (!st.seats[1] && st.phase !== "idle") {
            st.phase = "idle";
            st.s0 = 0;
            st.s1 = 0;
            st.winner = "";
            pongBroadcastSnapshot(st, true);
          }
        } else if (mySlot !== 0) {
          if (typeof msg.bx === "number") st.bx = msg.bx;
          if (typeof msg.by === "number") st.by = msg.by;
          if (typeof msg.vx === "number") st.vx = msg.vx;
          if (typeof msg.vy === "number") st.vy = msg.vy;
          if (typeof msg.ly === "number") st.ly = msg.ly;
          if (mySlot !== 1 && typeof msg.ry === "number") st.ry = msg.ry;
          if (typeof msg.s0 === "number") st.s0 = msg.s0;
          if (typeof msg.s1 === "number") st.s1 = msg.s1;
          if (msg.phase) st.phase = msg.phase;
          st.winner = msg.winner || "";
        }
        updateTableBadges();
        pruneEmptyTable("pong", st);
        maybeCompletePendingAutoJoin("pong", st);
        if (isViewing("pong", st)) {
          updatePongHeaderAndFooter(st);
          startPongLoop(st);
        }
      } else if (msg.action === "paddle" && pongSelfSlot(st) === 0 && typeof msg.y === "number") {
        st.ry = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, msg.y));
      }
    } else if (msg.game === "ttt") {
      if (msg.action === "sync_req" && tttSelfMark(st) && !tttIsBot(st)) {
        tttBroadcastState(st);
        return;
      }
      if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        if (Array.isArray(msg.board)) st.board = msg.board;
        if (msg.turn) st.turn = msg.turn;
        st.winLine = msg.winLine || null;
        st.resultText = msg.resultText || "";
        updateTableBadges();
        pruneEmptyTable("ttt", st);
        maybeCompletePendingAutoJoin("ttt", st);
        if (isViewing("ttt", st)) renderTtt(st);
      }
    } else if (msg.game === "c4") {
      if (msg.action === "sync_req" && c4SelfSide(st) && !c4IsBot(st)) {
        c4BroadcastState(st);
        return;
      }
      if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        if (Array.isArray(msg.board)) st.board = msg.board;
        if (msg.turn) st.turn = msg.turn;
        st.winLine = msg.winLine || null;
        st.resultText = msg.resultText || "";
        updateTableBadges();
        pruneEmptyTable("c4", st);
        maybeCompletePendingAutoJoin("c4", st);
        if (isViewing("c4", st)) renderC4(st);
      }
    } else if (msg.game === "tetris") {
      if (msg.action === "sync_req" && tetrisSelfSlot(st) >= 0 && !tetrisIsBot(st)) {
        tetrisBroadcastState(st);
        return;
      }
      if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        const bothSeated = Boolean(st.seats[0] && st.seats[1]);
        if (msg.phase === "playing" && st.phase !== "playing" && bothSeated) {
          tetrisStartMatch(st, false);
        } else if (!bothSeated) {
          st.phase = "idle";
          st.winner = "";
          stopTetrisLoops(st);
          st.piece = null;
          st.grid = tetrisEmptyGrid();
          st.oppGrid = tetrisEmptyGrid();
        } else if (msg.phase && !(msg.phase === "idle" && st.phase === "playing")) {
          st.phase = msg.phase;
          st.winner = msg.winner || "";
        }
        updateTableBadges();
        pruneEmptyTable("tetris", st);
        maybeCompletePendingAutoJoin("tetris", st);
        if (isViewing("tetris", st)) {
          updateTetrisFooterAndPills(st);
          drawTetrisAll(st);
        }
      } else if (msg.action === "snap" && typeof msg.board === "string") {
        const mySlot = tetrisSelfSlot(st);
        const decoded = tetrisDecodeGrid(msg.board);
        if (mySlot === -1 && msg.slot === 0) {
          st.grid = decoded;
          if (typeof msg.score === "number") st.score = msg.score;
          if (typeof msg.lines === "number") st.lines = msg.lines;
          if (isViewing("tetris", st)) updateTetrisStatsDom(st);
        } else {
          st.oppGrid = decoded;
          if (typeof msg.score === "number") st.oppScore = msg.score;
          if (typeof msg.lines === "number") st.oppLines = msg.lines;
        }
        if (isViewing("tetris", st)) drawTetrisAll(st);
      } else if (msg.action === "garbage" && st.phase === "playing" && tetrisSelfSlot(st) >= 0) {
        const cnt = Math.min(4, Math.max(1, Number(msg.lines) || 1));
        tetrisApplyGarbageToSelf(st, cnt);
      } else if (msg.action === "topout") {
        st.phase = "over";
        st.winner = msg.winner || selfInfo().name;
        stopTetrisLoops(st);
        sfx("win");
        if (isViewing("tetris", st)) {
          updateTetrisFooterAndPills(st);
          drawTetrisAll(st);
        }
      }
    } else if (msg.game === "bomber") {
      if (msg.action === "sync_req" && bomberSelfSlot(st) >= 0 && !bomberIsBot(st)) {
        if (bomberSelfSlot(st) === 0 || !st.seats[0]) {
          bomberBroadcastSnapshot(st, true);
        }
        return;
      }
      if (msg.action === "rematch" && bomberSelfSlot(st) === 0 && !bomberIsBot(st) && st.seats[0] && st.seats[1]) {
        bomberStartMatch(st, true);
        return;
      }
      if (msg.action === "input" && bomberSelfSlot(st) === 0 && !bomberIsBot(st)) {
        st.guestInput = {
          dx: Math.max(-1, Math.min(1, Number(msg.dx) || 0)),
          dy: Math.max(-1, Math.min(1, Number(msg.dy) || 0)),
        };
      } else if (msg.action === "bomb" && bomberSelfSlot(st) === 0 && !bomberIsBot(st)) {
        bomberPlaceBomb(st, 1);
      } else if (msg.action === "state") {
        applyIncomingSeats(st, msg.seats);
        const mySlot = bomberSelfSlot(st);
        if (mySlot === 0 && !bomberIsBot(st)) {
          if (st.seats[0] && st.seats[1] && st.phase === "idle") {
            bomberStartMatch(st, true);
          } else if (!st.seats[1] && st.phase !== "idle") {
            st.phase = "idle";
            st.winner = "";
            st.bombs = [];
            st.flames = [];
            st.pickups = [];
            st.guestInput = { dx: 0, dy: 0 };
            bomberBroadcastSnapshot(st, true);
          }
        } else if (mySlot !== 0) {
          const prevPhase = st.phase;
          const bothSeated = Boolean(st.seats[0] && st.seats[1]);
          if (msg.phase === "idle" && bothSeated && st.phase === "playing") {
            // Ignore stale pre-start sync_req reply while 2P match is already live
          } else if (msg.phase) {
            st.phase = msg.phase;
          }
          st.winner = msg.winner || "";
          if (typeof msg.g === "string" && msg.g.length === BM_ROWS * BM_COLS) {
            const g = Array.from({ length: BM_ROWS }, () => Array(BM_COLS).fill(0));
            for (let r = 0; r < BM_ROWS; r++) {
              for (let c = 0; c < BM_COLS; c++) {
                g[r][c] = Number(msg.g[r * BM_COLS + c]) || 0;
              }
            }
            st.grid = g;
          }
          if (Array.isArray(msg.p) && msg.p.length === 2) {
            msg.p.forEach((arr, idx) => {
              if (!Array.isArray(arr)) return;
              const nx = Number(arr[0]);
              const ny = Number(arr[1]);
              if (Number.isFinite(nx) && Number.isFinite(ny)) {
                const snapJump =
                  prevPhase !== st.phase || Math.hypot(nx - st.players[idx].x, ny - st.players[idx].y) > 2.2;
                st.players[idx].tx = nx;
                st.players[idx].ty = ny;
                if (snapJump) {
                  st.players[idx].x = nx;
                  st.players[idx].y = ny;
                }
              }
              st.players[idx].alive = Boolean(arr[2]);
            });
          }
          if (Array.isArray(msg.b)) {
            st.bombs = msg.b.map(([r, c, timer]) => ({ r, c, timer, owner: 0, range: 2 }));
          }
          if (Array.isArray(msg.f)) {
            st.flames = msg.f.map(([r, c]) => ({ r, c, timer: 0.3 }));
          }
          if (Array.isArray(msg.u)) {
            st.pickups = msg.u.map(([r, c, kind]) => ({ r, c, kind: kind ? "range" : "bomb" }));
          }
        }
        updateTableBadges();
        pruneEmptyTable("bomber", st);
        maybeCompletePendingAutoJoin("bomber", st);
        if (isViewing("bomber", st)) {
          updateBomberFooterAndPills(st);
          startBomberLoop(st);
        }
      }
    }
  }

  function handlePresencePrune(activeIds) {
    if (!activeIds || typeof activeIds.has !== "function") return;
    GAME_KEYS.forEach((key) => {
      Array.from(tables[key].values()).forEach((st) => {
        st.seats.forEach((seat) => {
          if (seat && !seat.isBot && !activeIds.has(seat.id)) {
            if (key === "chess") chessReleaseSeat(st, seat.id, false);
            else if (key === "pong") pongReleaseSeat(st, seat.id, false);
            else if (key === "ttt") tttReleaseSeat(st, seat.id, false);
            else if (key === "c4") c4ReleaseSeat(st, seat.id, false);
            else if (key === "tetris") tetrisReleaseSeat(st, seat.id, false);
            else if (key === "bomber") bomberReleaseSeat(st, seat.id, false);
          }
        });
      });
    });
    if (activeGame) {
      const cur = getMatch(activeGame, activeMatchId);
      if (activeGame === "chess") renderChess(cur);
      else if (activeGame === "pong") updatePongHeaderAndFooter(cur);
      else if (activeGame === "ttt") renderTtt(cur);
      else if (activeGame === "c4") renderC4(cur);
      else if (activeGame === "tetris") updateTetrisFooterAndPills(cur);
      else if (activeGame === "bomber") updateBomberFooterAndPills(cur);
    }
  }

  // =========================================================================
  // Modal Lifecycle & Ping Pong Keyboard Controls
  // =========================================================================

  function openGame(gameKey, matchId, opts = {}) {
    if (!modalEl || !GAME_KEYS.includes(gameKey)) return;
    stopAllPongLoops();
    stopAllTetrisLoops();
    stopAllBomberLoops();
    clearPendingAutoJoin();
    resetWindowDragPosition();

    const safeId = matchId ? cleanMatchId(matchId) : pickDefaultMatchId(gameKey);
    const st = getMatch(gameKey, safeId);
    activeGame = gameKey;
    activeMatchId = safeId;
    modalEl.classList.add("is-open");

    const immediateAutoJoin = Boolean(
      opts && opts.autoJoin && (opts.create || st.seats[0] || st.seats[1] || safeId === "main")
    );
    if (!immediateAutoJoin) {
      send({ game: gameKey, matchId: safeId, action: "sync_req" });
    }

    if (opts && opts.autoJoin) {
      if (immediateAutoJoin) {
        seatSelfInFirstOpenSlot(gameKey, st);
      } else {
        // Brief 450ms grace window so host's sync_req response arrives cleanly (even on mobile deep-links)
        pendingAutoJoin = {
          game: gameKey,
          matchId: safeId,
          timer: setTimeout(() => {
            if (
              pendingAutoJoin &&
              pendingAutoJoin.game === gameKey &&
              pendingAutoJoin.matchId === safeId
            ) {
              pendingAutoJoin = null;
              seatSelfInFirstOpenSlot(gameKey, st);
            }
          }, 450),
        };
      }
    }

    if (gameKey === "chess") renderChess(st);
    else if (gameKey === "pong") renderPong(st);
    else if (gameKey === "ttt") renderTtt(st);
    else if (gameKey === "c4") renderC4(st);
    else if (gameKey === "tetris") renderTetris(st);
    else if (gameKey === "bomber") renderBomber(st);
    syncCloseDotState();
  }

  function closeGame(force = false) {
    if (!activeGame) return true;
    const closing = activeGame;
    const st = getMatch(closing, activeMatchId);

    // Require explicit "leave seat / leave table" click when seated in a human game so no ghost "1 waiting" stays behind
    if (!force && isSelfSeatedInHumanGame(closing, st)) {
      nudgeLeaveButton();
      return false;
    }

    clearPendingAutoJoin();
    activeGame = null;
    stopAllPongLoops();
    stopAllTetrisLoops();
    stopAllBomberLoops();
    resetWindowDragPosition();
    if (modalEl) modalEl.classList.remove("is-open");

    const me = selfInfo().id;
    let wasBotMatch = false;
    let botOpponentName = "";
    let hadMatchResult = false;
    if (st) {
      const botSeatObj = st.seats.find((s) => s && s.isBot);
      if (botSeatObj) {
        wasBotMatch = true;
        botOpponentName = botSeatObj.name || "notion bot";
        hadMatchResult = Boolean(st.resultText || st.phase === "over");
      }
      if (closing === "chess" && st.seats.some((s) => s && s.isBot)) {
        chessReleaseSeat(st, me, false);
      } else if (closing === "pong") {
        // Real-time Pong stops its rAF loop on close, so always release seat to avoid freezing opponent
        pongReleaseSeat(st, me, !pongIsBot(st));
      } else if (closing === "ttt" && tttIsBot(st)) {
        tttReleaseSeat(st, me, false);
      } else if (closing === "c4" && c4IsBot(st)) {
        c4ReleaseSeat(st, me, false);
      } else if (closing === "tetris") {
        tetrisReleaseSeat(st, me, !tetrisIsBot(st));
      } else if (closing === "bomber") {
        bomberReleaseSeat(st, me, !bomberIsBot(st));
      }
      pruneEmptyTable(closing, st);
    }
    syncCloseDotState();
    try {
      window.dispatchEvent(
        new CustomEvent("hngt:game-closed", {
          detail: {
            game: closing,
            wasBot: wasBotMatch,
            opponentName: botOpponentName,
            hadResult: hadMatchResult,
          },
        })
      );
    } catch (err) {
      // Ignore event dispatch error
    }
    return true;
  }

  function openGameVsBot(gameKey, botName) {
    if (!modalEl || !GAME_KEYS.includes(gameKey)) return;
    openGame(gameKey, "main");
    const st = getMatch(gameKey, activeMatchId);
    if (!st) return;
    const me = selfInfo();
    const humanSeat = { id: me.id, name: me.name };
    const botSeat = {
      id: `bot:${gameKey}`,
      name: String(botName || "notion bot").slice(0, 18),
      isBot: true,
    };
    releaseHumanSeatBeforeBot(gameKey, st, me.id);
    st.seats = [humanSeat, botSeat];
    updateTableBadges();
    if (gameKey === "chess") chessResetBoard(st, false);
    else if (gameKey === "pong") pongStartMatch(st, false);
    else if (gameKey === "ttt") tttReset(st, false);
    else if (gameKey === "c4") c4Reset(st, false);
    else if (gameKey === "tetris") tetrisStartMatch(st, false);
    else if (gameKey === "bomber") bomberStartMatch(st, false);
    syncCloseDotState();
  }

  function releaseAllMySeats() {
    closeGame(true);
    const me = selfInfo().id;
    GAME_KEYS.forEach((key) => {
      Array.from(tables[key].values()).forEach((st) => {
        const isBot = st.seats.some((s) => s && s.isBot);
        const seated =
          (st.seats[0] && st.seats[0].id === me) ||
          (st.seats[1] && st.seats[1].id === me);
        if (!seated) return;
        if (key === "chess") chessReleaseSeat(st, me, !isBot);
        else if (key === "pong") pongReleaseSeat(st, me, !isBot);
        else if (key === "ttt") tttReleaseSeat(st, me, !isBot);
        else if (key === "c4") c4ReleaseSeat(st, me, !isBot);
        else if (key === "tetris") tetrisReleaseSeat(st, me, !isBot);
        else if (key === "bomber") bomberReleaseSeat(st, me, !isBot);
      });
    });
  }

  async function copyShareLink() {
    if (!activeGame) return;
    let st = getMatch(activeGame, activeMatchId);
    if (!st) return;

    const isBot = st.seats.some((s) => s && s.isBot);
    const isEmptyMain = st.matchId === "main" && !st.seats[0] && !st.seats[1];
    if (isBot || isEmptyMain) {
      if (isBot) {
        const meId = selfInfo().id;
        if (activeGame === "chess") chessReleaseSeat(st, meId, false);
        else if (activeGame === "pong") pongReleaseSeat(st, meId, false);
        else if (activeGame === "ttt") tttReleaseSeat(st, meId, false);
        else if (activeGame === "c4") c4ReleaseSeat(st, meId, false);
        else if (activeGame === "tetris") tetrisReleaseSeat(st, meId, false);
        else if (activeGame === "bomber") bomberReleaseSeat(st, meId, false);
      }
      // Spin up a private table seated at Seat 0 so your friend lands straight into your match
      startNewTable(activeGame);
      st = getMatch(activeGame, activeMatchId);
    } else if (!st.seats[0] && !st.seats[1]) {
      seatSelfInFirstOpenSlot(activeGame, st);
    }

    const isLocalHtml = window.location.pathname.endsWith(".html");
    const shareUrl = isLocalHtml
      ? `${window.location.origin}${window.location.pathname}?game=${encodeURIComponent(activeGame)}&table=${encodeURIComponent(st.matchId)}`
      : `${window.location.origin}/play/${encodeURIComponent(activeGame)}/${encodeURIComponent(st.matchId)}`;

    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      } catch (e) {
        copied = false;
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (e) {
        copied = false;
      }
    }

    sfx("click");
    if (shareTextEl) {
      shareTextEl.textContent = copied ? "copied!" : "link ready";
      if (shareResetTimer) clearTimeout(shareResetTimer);
      shareResetTimer = setTimeout(() => {
        shareResetTimer = null;
        if (shareTextEl) shareTextEl.textContent = "share";
      }, 1800);
    }
  }

  if (shareBtnEl) {
    shareBtnEl.addEventListener("click", (e) => {
      e.stopPropagation();
      copyShareLink();
    });
  }

  if (closeDot) {
    closeDot.addEventListener("click", () => {
      if (closeGame(false)) sfx("click");
    });
  }

  if (modalEl) {
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) closeGame(false);
    });
  }

  // Desktop-only Mac OS draggable game window by titlebar
  (function setupDraggableGameWindow() {
    if (!windowEl) return;
    const bar = windowEl.querySelector(".modal-titlebar");
    if (!bar) return;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseX = 0;
    let baseY = 0;

    bar.addEventListener("pointerdown", (e) => {
      if (window.innerWidth <= 760) return;
      if (window.matchMedia && !window.matchMedia("(pointer: fine)").matches) return;
      if (e.button !== 0 || e.target.closest("button, a, input")) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      baseX = dragOffset.x;
      baseY = dragOffset.y;
      windowEl.classList.add("is-dragging");
      if (bar.setPointerCapture) {
        try {
          bar.setPointerCapture(e.pointerId);
        } catch (err) {
          // Ignore capture error
        }
      }
    });

    bar.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const maxX = Math.max(80, (window.innerWidth - windowEl.offsetWidth) / 2 + 120);
      const maxY = Math.max(60, (window.innerHeight - windowEl.offsetHeight) / 2 + 80);
      dragOffset.x = Math.max(-maxX, Math.min(maxX, baseX + (e.clientX - startX)));
      dragOffset.y = Math.max(-maxY, Math.min(maxY, baseY + (e.clientY - startY)));
      windowEl.style.transform = `translate3d(${Math.round(dragOffset.x)}px, ${Math.round(dragOffset.y)}px, 0)`;
    });

    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      windowEl.classList.remove("is-dragging");
    };
    bar.addEventListener("pointerup", stopDrag);
    bar.addEventListener("pointercancel", stopDrag);
  })();

  window.addEventListener("keydown", (e) => {
    if (!activeGame) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    const k = String(e.key || "").toLowerCase();

    if (activeGame === "pong") {
      const st = getMatch("pong", activeMatchId);
      if (!st) return;
      if (k === "w" || k === "arrowup") {
        e.preventDefault();
        st.heldDir = -1;
      } else if (k === "s" || k === "arrowdown") {
        e.preventDefault();
        st.heldDir = 1;
      }
    } else if (activeGame === "tetris") {
      const st = getMatch("tetris", activeMatchId);
      if (!st || st.phase !== "playing" || tetrisSelfSlot(st) < 0) return;
      if (k === "arrowleft" || k === "a") {
        e.preventDefault();
        tetrisMove(st, -1, 0);
        drawTetrisAll(st);
      } else if (k === "arrowright" || k === "d") {
        e.preventDefault();
        tetrisMove(st, 1, 0);
        drawTetrisAll(st);
      } else if (k === "arrowdown" || k === "s") {
        e.preventDefault();
        if (tetrisMove(st, 0, 1)) {
          st.score += 1;
          st.dropAcc = 0;
        }
        updateTetrisStatsDom(st);
        drawTetrisAll(st);
      } else if (k === "arrowup" || k === "w" || k === "x") {
        e.preventDefault();
        if (!e.repeat) tetrisRotate(st);
      } else if (k === "c" || k === "shift") {
        e.preventDefault();
        if (!e.repeat) tetrisHoldSwap(st);
      } else if (k === " ") {
        e.preventDefault();
        if (!e.repeat) tetrisHardDrop(st);
      }
    } else if (activeGame === "bomber") {
      const st = getMatch("bomber", activeMatchId);
      if (!st || st.phase !== "playing" || bomberSelfSlot(st) < 0) return;
      const dirMap = {
        w: "up", arrowup: "up",
        s: "down", arrowdown: "down",
        a: "left", arrowleft: "left",
        d: "right", arrowright: "right",
      };
      if (dirMap[k]) {
        e.preventDefault();
        st.heldDirs.add(dirMap[k]);
        bomberSendGuestInput(st, true);
      } else if (k === " ") {
        e.preventDefault();
        if (!e.repeat) triggerLocalBomberPlant(st);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    const k = String(e.key || "").toLowerCase();
    if (activeGame === "pong") {
      const st = getMatch("pong", activeMatchId);
      if (!st) return;
      if ((k === "w" || k === "arrowup") && st.heldDir === -1) st.heldDir = 0;
      else if ((k === "s" || k === "arrowdown") && st.heldDir === 1) st.heldDir = 0;
    } else if (activeGame === "tetris" && k === " ") {
      e.preventDefault();
    } else if (activeGame === "bomber") {
      const st = getMatch("bomber", activeMatchId);
      if (!st) return;
      if (k === " ") {
        e.preventDefault();
        return;
      }
      const dirMap = {
        w: "up", arrowup: "up",
        s: "down", arrowdown: "down",
        a: "left", arrowleft: "left",
        d: "right", arrowright: "right",
      };
      if (dirMap[k]) {
        st.heldDirs.delete(dirMap[k]);
        bomberSendGuestInput(st, true);
      }
    }
  });

  window.addEventListener("blur", () => {
    tables.pong.forEach((st) => {
      st.heldDir = 0;
    });
    tables.bomber.forEach((st) => {
      if (st.heldDirs && st.heldDirs.size) {
        st.heldDirs.clear();
        bomberSendGuestInput(st, true);
      }
    });
  });

  if (window.HngtTheme && typeof window.HngtTheme.onChange === "function") {
    window.HngtTheme.onChange(() => {
      if (!activeGame) return;
      const st = getMatch(activeGame, activeMatchId);
      if (!st) return;
      if (activeGame === "pong") drawPongCanvas(st);
      else if (activeGame === "tetris") drawTetrisAll(st);
      else if (activeGame === "bomber") drawBomberCanvas(st);
    });
  }

  function wireLobbyBridge() {
    const api = lobby();
    if (!api) return;
    api.onGameEvent(handleIncomingGameEvent);
    api.onPresenceUpdate(handlePresencePrune);
    if (typeof api.onChannelReady === "function") {
      api.onChannelReady(() => {
        send({ game: "all", action: "sync_all" });
      });
    }
  }

  if (window.HngtLobby) {
    wireLobbyBridge();
  } else {
    window.addEventListener("DOMContentLoaded", wireLobbyBridge);
  }

  window.HngtGames = {
    openGame,
    openGameVsBot,
    close: closeGame,
    onLeaveGamesRoom: releaseAllMySeats,
    isOpen() {
      return Boolean(activeGame);
    },
  };
})();
