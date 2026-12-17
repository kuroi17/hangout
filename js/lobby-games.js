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

  const GAME_KEYS = ["chess", "pong", "ttt", "c4"];
  const WAIT_EXPIRE_MS = 3 * 60 * 1000; // Matches 3-min chat invite vanish so "1 waiting" never lingers
  const GAME_TITLES = {
    chess: "chess",
    pong: "ping pong",
    ttt: "tic-tac-toe",
    c4: "connect 4",
  };

  let activeGame = null; // "chess" | "pong" | "ttt" | "c4" | null
  let activeMatchId = "main";
  let pendingAutoJoin = null; // { game, matchId, timer }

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

  const tables = {
    chess: new Map([["main", createChessTable("main")]]),
    pong: new Map([["main", createPongTable("main")]]),
    ttt: new Map([["main", createTttTable("main")]]),
    c4: new Map([["main", createC4Table("main")]]),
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
      '[data-chess-act="leave"], [data-pong-act="leave"], [data-ttt-act="leave"], [data-c4-act="leave"]'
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
            if (isViewing(key, st)) {
              closeGame(true);
            }
          }, WAIT_EXPIRE_MS);
        }
      });
    });
    syncCloseDotState();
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
    ctx.clearRect(0, 0, PONG_W, PONG_H);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, PONG_W, PONG_H);

    ctx.save();
    ctx.strokeStyle = "#c8cbd2";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(PONG_W / 2, 10);
    ctx.lineTo(PONG_W / 2, PONG_H - 10);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#111111";
    function drawPaddle(x, cy) {
      const y = cy - PADDLE_H / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, PADDLE_W, PADDLE_H, 4);
      ctx.fill();
    }
    drawPaddle(18, st.ly);
    drawPaddle(PONG_W - 18 - PADDLE_W, st.ry);

    if (st.phase !== "idle") {
      ctx.beginPath();
      ctx.arc(st.bx, st.by, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = "#111111";
      ctx.fill();
    }

    if (st.phase === "idle" || st.phase === "over") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
      ctx.fillRect(PONG_W / 2 - 120, PONG_H / 2 - 22, 240, 44);
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(PONG_W / 2 - 120, PONG_H / 2 - 22, 240, 44);
      ctx.fillStyle = "#111111";
      ctx.font = "700 13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label =
        st.phase === "over"
          ? `${st.winner} wins! (${st.s0}–${st.s1})`
          : "join a side or play vs bot";
      ctx.fillText(label, PONG_W / 2, PONG_H / 2);
    }
  }

  function tickPong(st, ts) {
    if (!isViewing("pong", st)) {
      stopPongLoop(st);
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
    st.rafId = requestAnimationFrame((nextTs) => tickPong(st, nextTs));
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
    `;

    const canvas = document.getElementById("pongCanvas");
    st.canvas = canvas;
    st.ctx = canvas ? canvas.getContext("2d") : null;

    if (canvas) {
      const moveFromPointer = (e) => {
        const slot = pongSelfSlot(st);
        if (slot === -1) return;
        const rect = canvas.getBoundingClientRect();
        const normY = ((e.clientY - rect.top) / rect.height) * PONG_H;
        const clamped = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, normY));
        if (slot === 0) st.ly = clamped;
        else {
          st.ry = clamped;
          sendPongGuestPaddle(st);
        }
      };
      canvas.addEventListener("pointermove", moveFromPointer);
      canvas.addEventListener("pointerdown", moveFromPointer);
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

  const TTT_X_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 9l22 22M31 9L9 31" stroke="#111111" stroke-width="4" stroke-linecap="round"/></svg>`;
  const TTT_O_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="12" fill="none" stroke="#111111" stroke-width="4"/></svg>`;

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
            else c4ReleaseSeat(st, seat.id, false);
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
    }
  }

  // =========================================================================
  // Modal Lifecycle & Ping Pong Keyboard Controls
  // =========================================================================

  function openGame(gameKey, matchId, opts = {}) {
    if (!modalEl || !GAME_KEYS.includes(gameKey)) return;
    stopAllPongLoops();
    clearPendingAutoJoin();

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
    if (modalEl) modalEl.classList.remove("is-open");

    const me = selfInfo().id;
    if (st) {
      if (closing === "chess" && st.seats.some((s) => s && s.isBot)) {
        chessReleaseSeat(st, me, false);
      } else if (closing === "pong") {
        // Real-time Pong stops its rAF loop on close, so always release seat to avoid freezing opponent
        pongReleaseSeat(st, me, !pongIsBot(st));
      } else if (closing === "ttt" && tttIsBot(st)) {
        tttReleaseSeat(st, me, false);
      } else if (closing === "c4" && c4IsBot(st)) {
        c4ReleaseSeat(st, me, false);
      }
      pruneEmptyTable(closing, st);
    }
    syncCloseDotState();
    return true;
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
      }
      // Spin up a private table seated at Seat 0 so your friend lands straight into your match
      startNewTable(activeGame);
      st = getMatch(activeGame, activeMatchId);
    } else if (!st.seats[0] && !st.seats[1]) {
      seatSelfInFirstOpenSlot(activeGame, st);
    }

    const base =
      window.location.origin +
      (window.location.pathname.endsWith(".html") ? window.location.pathname : "/");
    const shareUrl = `${base}?game=${encodeURIComponent(activeGame)}&table=${encodeURIComponent(st.matchId)}`;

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

  window.addEventListener("keydown", (e) => {
    if (activeGame !== "pong") return;
    const st = getMatch("pong", activeMatchId);
    if (!st) return;
    const k = String(e.key || "").toLowerCase();
    if (k === "w" || k === "arrowup") {
      e.preventDefault();
      st.heldDir = -1;
    } else if (k === "s" || k === "arrowdown") {
      e.preventDefault();
      st.heldDir = 1;
    }
  });

  window.addEventListener("keyup", (e) => {
    if (activeGame !== "pong") return;
    const st = getMatch("pong", activeMatchId);
    if (!st) return;
    const k = String(e.key || "").toLowerCase();
    if ((k === "w" || k === "arrowup") && st.heldDir === -1) {
      st.heldDir = 0;
    } else if ((k === "s" || k === "arrowdown") && st.heldDir === 1) {
      st.heldDir = 0;
    }
  });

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
    close: closeGame,
    onLeaveGamesRoom: releaseAllMySeats,
    isOpen() {
      return Boolean(activeGame);
    },
  };
})();
