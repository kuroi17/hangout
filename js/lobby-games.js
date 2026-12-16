/**
 * hngt — Notion B&W Lobby Mini-Games (Chess, Ping Pong, Tic-Tac-Toe)
 * Zero-DB, Supabase Broadcast synced, with spectating & instant solo vs-bot mode.
 */

(function () {
  "use strict";

  const modalEl = document.getElementById("lobbyGameModal");
  const windowEl = document.getElementById("lobbyGameWindow");
  const closeDot = document.getElementById("lobbyGameCloseDot");
  const titleEl = document.getElementById("lobbyGameTitle");
  const statusEl = document.getElementById("lobbyGameStatus");
  const bodyEl = document.getElementById("lobbyGameBody");
  const footerEl = document.getElementById("lobbyGameFooter");

  let activeGame = null; // "chess" | "pong" | "ttt" | null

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

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = String(str || "");
    return div.innerHTML;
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
  // Shared Table Live Badge Updater
  // =========================================================================

  function updateTableBadges() {
    const counts = {
      chess: (chessState.seats[0] ? 1 : 0) + (chessState.seats[1] ? 1 : 0),
      pong: (pongState.seats[0] ? 1 : 0) + (pongState.seats[1] ? 1 : 0),
      ttt: (tttState.seats[0] ? 1 : 0) + (tttState.seats[1] ? 1 : 0),
      c4: (c4State.seats[0] ? 1 : 0) + (c4State.seats[1] ? 1 : 0),
    };
    Object.keys(counts).forEach((key) => {
      const el = document.querySelector(`[data-game-live="${key}"]`);
      if (!el) return;
      const n = counts[key];
      if (n > 0) {
        el.innerHTML = `<span class="lobby-zone-live-dot"></span>${n === 2 ? "2 playing" : "1 waiting"}`;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    });
  }

  // =========================================================================
  // GAME 1: NOTION B&W CHESS (2P + Spectate + Local Bot)
  // =========================================================================

  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  const chessState = {
    engine: typeof window.Chess === "function" ? new window.Chess() : null,
    seats: [null, null], // [white, black] -> { id, name, isBot? }
    selectedSq: null,
    lastMove: null, // { from, to }
    resultText: "",
    botTimer: null,
  };

  function chessSelfSide() {
    const me = selfInfo().id;
    if (chessState.seats[0] && chessState.seats[0].id === me) return "w";
    if (chessState.seats[1] && chessState.seats[1].id === me) return "b";
    return null;
  }

  function chessResetBoard(broadcast = false) {
    if (chessState.botTimer) {
      clearTimeout(chessState.botTimer);
      chessState.botTimer = null;
    }
    if (chessState.engine) chessState.engine.reset();
    chessState.selectedSq = null;
    chessState.lastMove = null;
    chessState.resultText = "";
    if (broadcast) {
      send({
        game: "chess",
        action: "state",
        seats: chessState.seats,
        fen: chessState.engine ? chessState.engine.fen() : "",
        lastMove: null,
        resultText: "",
      });
    }
    if (activeGame === "chess") renderChess();
    maybeRunChessBot();
  }

  function chessEvaluateStatus(announceResult = false) {
    const eng = chessState.engine;
    if (!eng) return;
    if (eng.in_checkmate()) {
      const winnerSide = eng.turn() === "w" ? 1 : 0;
      const winner = chessState.seats[winnerSide];
      const wName = (winner && winner.name) || (winnerSide === 0 ? "white" : "black");
      chessState.resultText = `checkmate — ${wName} wins`;
      sfx("win");
      if (announceResult && !chessState.seats.some((s) => s && s.isBot)) {
        announce(`${wName} won at chess!`);
      }
    } else if (eng.in_draw() || eng.in_stalemate() || eng.in_threefold_repetition()) {
      chessState.resultText = "draw";
      sfx("click");
    } else {
      chessState.resultText = "";
    }
  }

  function maybeRunChessBot() {
    const eng = chessState.engine;
    if (!eng || chessState.resultText) return;
    const turnIdx = eng.turn() === "w" ? 0 : 1;
    const activeSeat = chessState.seats[turnIdx];
    if (!activeSeat || !activeSeat.isBot) return;

    if (chessState.botTimer) clearTimeout(chessState.botTimer);
    chessState.botTimer = setTimeout(() => {
      chessState.botTimer = null;
      if (!chessState.engine || chessState.resultText) return;
      const moves = chessState.engine.moves({ verbose: true });
      if (!moves.length) return;

      // Smart-but-fast heuristic: checkmate > capture value > center squares > slight randomness
      let bestScore = -999;
      let bestMoves = [];
      moves.forEach((m) => {
        let score = Math.random() * 0.45;
        if (m.captured) score += (PIECE_VALUES[m.captured] || 1) * 3 - (PIECE_VALUES[m.piece] || 1) * 0.4;
        if (m.promotion) score += 8;
        if (["d4", "d5", "e4", "e5"].includes(m.to)) score += 0.6;
        if (m.san && m.san.includes("#")) score += 100;
        else if (m.san && m.san.includes("+")) score += 0.9;
        if (score > bestScore + 0.01) {
          bestScore = score;
          bestMoves = [m];
        } else if (Math.abs(score - bestScore) <= 0.01) {
          bestMoves.push(m);
        }
      });
      const pick = bestMoves[Math.floor(Math.random() * bestMoves.length)];
      const res = chessState.engine.move({ from: pick.from, to: pick.to, promotion: "q" });
      if (res) {
        chessState.lastMove = { from: res.from, to: res.to };
        sfx("click");
        chessEvaluateStatus(false);
        if (activeGame === "chess") renderChess();
      }
    }, 420);
  }

  function handleChessSquareClick(sq) {
    const eng = chessState.engine;
    if (!eng || chessState.resultText) return;
    const mySide = chessSelfSide();
    if (!mySide || eng.turn() !== mySide) return;

    const piece = eng.get(sq);
    if (chessState.selectedSq) {
      if (chessState.selectedSq === sq) {
        chessState.selectedSq = null;
        renderChess();
        return;
      }
      // Attempt move
      const legal = eng.moves({ square: chessState.selectedSq, verbose: true });
      const chosen = legal.find((m) => m.to === sq);
      if (chosen) {
        const moved = eng.move({ from: chosen.from, to: chosen.to, promotion: "q" });
        if (moved) {
          chessState.selectedSq = null;
          chessState.lastMove = { from: moved.from, to: moved.to };
          sfx("click");
          chessEvaluateStatus(true);
          if (!chessState.seats.some((s) => s && s.isBot)) {
            send({
              game: "chess",
              action: "move",
              from: moved.from,
              to: moved.to,
              fen: eng.fen(),
              resultText: chessState.resultText,
            });
          }
          renderChess();
          maybeRunChessBot();
          return;
        }
      }
    }

    if (piece && piece.color === mySide) {
      chessState.selectedSq = sq;
      sfx("click");
      renderChess();
    } else if (chessState.selectedSq) {
      chessState.selectedSq = null;
      renderChess();
    }
  }

  function renderChess() {
    if (!bodyEl || !footerEl || !chessState.engine) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = "chess";

    const eng = chessState.engine;
    const turn = eng.turn();
    const mySide = chessSelfSide();
    const isBotMatch = chessState.seats.some((s) => s && s.isBot);
    const flipped = mySide === "b";

    const hasPlayers = Boolean(chessState.seats[0] || chessState.seats[1]);
    if (statusEl) {
      if (chessState.resultText) {
        statusEl.textContent = chessState.resultText;
      } else if (!hasPlayers) {
        statusEl.textContent = "";
      } else if (eng.in_check()) {
        statusEl.textContent = `${turn === "w" ? "white" : "black"} in check`;
      } else {
        statusEl.textContent = `${turn === "w" ? "white" : "black"}'s turn`;
      }
    }

    const wLabel = chessState.seats[0] ? chessState.seats[0].name : "";
    const bLabel = chessState.seats[1] ? chessState.seats[1].name : "";

    const legalTargets = new Set();
    if (chessState.selectedSq && mySide && eng.turn() === mySide && !chessState.resultText) {
      eng.moves({ square: chessState.selectedSq, verbose: true }).forEach((m) => legalTargets.add(m.to));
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
        if (chessState.selectedSq === sq) cls.push("is-selected");
        if (chessState.lastMove && (chessState.lastMove.from === sq || chessState.lastMove.to === sq)) {
          cls.push("is-last");
        }
        if (kingCheckSq === sq) cls.push("is-check");
        if (legalTargets.has(sq)) cls.push("is-legal");
        if (piece) cls.push("has-piece");
        squaresHtml += `<button type="button" class="${cls.join(" ")}" data-sq="${sq}" aria-label="${sq}">${piece ? chessPieceSvg(piece.type, piece.color) : ""}</button>`;
      });
    });

    const playersBarHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${wLabel ? `<span class="game-seat-pill${turn === "w" && !chessState.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-white"></span>${escapeHTML(wLabel)}</span>` : `<span></span>`}
          ${bLabel ? `<span class="game-seat-pill${turn === "b" && !chessState.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-black"></span>${escapeHTML(bLabel)}</span>` : `<span></span>`}
        </div>`
      : "";

    bodyEl.innerHTML = `
      ${playersBarHtml}
      <div class="chess-board" id="chessBoard">${squaresHtml}</div>
    `;

    bodyEl.querySelectorAll(".chess-sq").forEach((btn) => {
      btn.addEventListener("click", () => handleChessSquareClick(btn.dataset.sq));
    });

    // Clean minimal footer controls
    const leftBtns = [];
    if (!mySide) {
      if (!chessState.seats[0] || isBotMatch) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="join-w">join white</button>`);
      }
      if (!chessState.seats[1] || isBotMatch) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-chess-act="join-b">join black</button>`);
      }
      if (!chessState.seats[0] && !chessState.seats[1]) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="bot">play vs bot</button>`);
      }
    } else {
      if (!isBotMatch && (!chessState.seats[0] || !chessState.seats[1])) {
        leftBtns.push(`<button type="button" class="aqua-button aqua-button-blue" data-chess-act="bot">play vs bot</button>`);
      }
      if (chessState.resultText) {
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
        if (act === "join-w" || act === "join-b") {
          const idx = act === "join-w" ? 0 : 1;
          if (chessState.seats.some((s) => s && s.isBot)) {
            chessState.seats = [null, null];
            chessResetBoard(false);
          }
          chessState.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          send({
            game: "chess",
            action: "state",
            seats: chessState.seats,
            fen: chessState.engine.fen(),
            lastMove: chessState.lastMove,
            resultText: chessState.resultText,
          });
          renderChess();
        } else if (act === "bot") {
          chessState.seats = [
            { id: me.id, name: me.name },
            { id: "bot:chess", name: "notion bot", isBot: true },
          ];
          updateTableBadges();
          chessResetBoard(false);
        } else if (act === "resign") {
          const opp = chessState.seats[mySide === "w" ? 1 : 0];
          const wName = (opp && opp.name) || (mySide === "w" ? "black" : "white");
          chessState.resultText = `${me.name} resigned`;
          if (!isBotMatch) {
            send({
              game: "chess",
              action: "state",
              seats: chessState.seats,
              fen: chessState.engine.fen(),
              lastMove: chessState.lastMove,
              resultText: chessState.resultText,
            });
            announce(`${wName} won at chess!`);
          }
          renderChess();
        } else if (act === "rematch") {
          chessResetBoard(!isBotMatch);
        } else if (act === "leave") {
          chessReleaseSeat(me.id, !isBotMatch);
          renderChess();
        }
      });
    });
  }

  function chessReleaseSeat(userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (chessState.seats[i] && chessState.seats[i].id === userId) {
        chessState.seats[i] = null;
        changed = true;
      }
    }
    if (chessState.seats.some((s) => s && s.isBot) && (!chessState.seats[0] || !chessState.seats[1])) {
      chessState.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!chessState.seats[0] && !chessState.seats[1]) {
        chessResetBoard(false);
      }
      updateTableBadges();
      if (broadcast) {
        send({
          game: "chess",
          action: "state",
          seats: chessState.seats,
          fen: chessState.engine ? chessState.engine.fen() : "",
          lastMove: chessState.lastMove,
          resultText: chessState.resultText,
        });
      }
    }
  }

  // =========================================================================
  // GAME 2: NOTION B&W PING PONG (60fps Canvas, Host-Authoritative + Bot)
  // =========================================================================

  const PONG_W = 480;
  const PONG_H = 300;
  const PADDLE_W = 9;
  const PADDLE_H = 58;
  const BALL_R = 6;
  const WIN_SCORE = 7;

  const pongState = {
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
    canvas: null,
    ctx: null,
  };

  function pongSelfSlot() {
    const me = selfInfo().id;
    if (pongState.seats[0] && pongState.seats[0].id === me) return 0;
    if (pongState.seats[1] && pongState.seats[1].id === me) return 1;
    return -1;
  }

  function pongIsBot() {
    return pongState.seats.some((s) => s && s.isBot);
  }

  function pongServe(dir = 1) {
    pongState.bx = PONG_W / 2;
    pongState.by = PONG_H / 2;
    const angle = (Math.random() * 0.7 - 0.35);
    const speed = 255;
    pongState.vx = Math.cos(angle) * speed * dir;
    pongState.vy = Math.sin(angle) * speed;
  }

  function pongStartMatch(broadcast = false) {
    pongState.s0 = 0;
    pongState.s1 = 0;
    pongState.ly = PONG_H / 2;
    pongState.ry = PONG_H / 2;
    pongState.winner = "";
    pongState.phase = "playing";
    pongServe(Math.random() < 0.5 ? 1 : -1);
    if (broadcast) pongBroadcastSnapshot(true);
    if (activeGame === "pong") {
      updatePongHeaderAndFooter();
      startPongLoop();
    }
  }

  function pongBroadcastSnapshot(force = false) {
    if (pongIsBot()) return;
    const now = performance.now();
    if (!force && now - pongState.lastSyncAt < 135) return;
    pongState.lastSyncAt = now;
    send({
      game: "pong",
      action: "state",
      seats: pongState.seats,
      bx: Math.round(pongState.bx),
      by: Math.round(pongState.by),
      vx: Math.round(pongState.vx),
      vy: Math.round(pongState.vy),
      ly: Math.round(pongState.ly),
      ry: Math.round(pongState.ry),
      s0: pongState.s0,
      s1: pongState.s1,
      phase: pongState.phase,
      winner: pongState.winner,
    });
  }

  function stopPongLoop() {
    if (pongState.rafId) {
      cancelAnimationFrame(pongState.rafId);
      pongState.rafId = null;
    }
    pongState.lastTs = 0;
  }

  function drawPongCanvas() {
    const ctx = pongState.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, PONG_W, PONG_H);

    // Pure white Notion table surface
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, PONG_W, PONG_H);

    // Hand-inked dashed center net
    ctx.save();
    ctx.strokeStyle = "#c8cbd2";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(PONG_W / 2, 10);
    ctx.lineTo(PONG_W / 2, PONG_H - 10);
    ctx.stroke();
    ctx.restore();

    // Crisp black ink paddles
    ctx.fillStyle = "#111111";
    const r = 4;
    function drawPaddle(x, cy) {
      const y = cy - PADDLE_H / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, PADDLE_W, PADDLE_H, r);
      ctx.fill();
    }
    drawPaddle(18, pongState.ly);
    drawPaddle(PONG_W - 18 - PADDLE_W, pongState.ry);

    // Ball
    if (pongState.phase !== "idle") {
      ctx.beginPath();
      ctx.arc(pongState.bx, pongState.by, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = "#111111";
      ctx.fill();
    }

    // Center prompt when waiting or finished
    if (pongState.phase === "idle" || pongState.phase === "over") {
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
        pongState.phase === "over"
          ? `${pongState.winner} wins! (${pongState.s0}–${pongState.s1})`
          : "join a side or play vs bot";
      ctx.fillText(label, PONG_W / 2, PONG_H / 2);
    }
  }

  function tickPong(ts) {
    if (activeGame !== "pong") {
      stopPongLoop();
      return;
    }
    const dt = pongState.lastTs ? Math.min(0.04, (ts - pongState.lastTs) / 1000) : 0.016;
    pongState.lastTs = ts;

    const slot = pongSelfSlot();
    const paddleSpeed = 290;

    // Keyboard paddle movement
    if (slot >= 0 && pongState.heldDir !== 0) {
      const nextY = Math.max(
        PADDLE_H / 2 + 6,
        Math.min(PONG_H - PADDLE_H / 2 - 6, (slot === 0 ? pongState.ly : pongState.ry) + pongState.heldDir * paddleSpeed * dt)
      );
      if (slot === 0) pongState.ly = nextY;
      else {
        pongState.ry = nextY;
        sendPongGuestPaddle();
      }
    }

    if (pongState.phase === "playing") {
      const isHost = slot === 0 || pongIsBot();

      // Local bot AI for right paddle
      if (pongIsBot()) {
        const targetY = pongState.vx > 0 ? pongState.by : PONG_H / 2;
        const diff = targetY - pongState.ry;
        const botStep = Math.sign(diff) * Math.min(Math.abs(diff), 205 * dt);
        pongState.ry = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, pongState.ry + botStep));
      }

      // Advance ball smoothly on both Host and Guest/Spectator
      pongState.bx += pongState.vx * dt;
      pongState.by += pongState.vy * dt;

      // Top/bottom wall bounce
      if (pongState.by <= BALL_R + 2) {
        pongState.by = BALL_R + 2;
        pongState.vy = Math.abs(pongState.vy);
        sfx("pongWall");
      } else if (pongState.by >= PONG_H - BALL_R - 2) {
        pongState.by = PONG_H - BALL_R - 2;
        pongState.vy = -Math.abs(pongState.vy);
        sfx("pongWall");
      }

      if (isHost) {
        let hitOrScore = false;
        // Left paddle collision
        const leftEdge = 18 + PADDLE_W;
        if (
          pongState.vx < 0 &&
          pongState.bx - BALL_R <= leftEdge &&
          pongState.bx >= 14 &&
          Math.abs(pongState.by - pongState.ly) <= PADDLE_H / 2 + BALL_R
        ) {
          pongState.bx = leftEdge + BALL_R;
          const rel = (pongState.by - pongState.ly) / (PADDLE_H / 2);
          const nextSpeed = Math.min(430, Math.hypot(pongState.vx, pongState.vy) * 1.045);
          const angle = rel * 0.85;
          pongState.vx = Math.cos(angle) * nextSpeed;
          pongState.vy = Math.sin(angle) * nextSpeed;
          sfx("pongHit");
          hitOrScore = true;
        }
        // Right paddle collision
        const rightEdge = PONG_W - 18 - PADDLE_W;
        if (
          pongState.vx > 0 &&
          pongState.bx + BALL_R >= rightEdge &&
          pongState.bx <= PONG_W - 14 &&
          Math.abs(pongState.by - pongState.ry) <= PADDLE_H / 2 + BALL_R
        ) {
          pongState.bx = rightEdge - BALL_R;
          const rel = (pongState.by - pongState.ry) / (PADDLE_H / 2);
          const nextSpeed = Math.min(430, Math.hypot(pongState.vx, pongState.vy) * 1.045);
          const angle = rel * 0.85;
          pongState.vx = -Math.cos(angle) * nextSpeed;
          pongState.vy = Math.sin(angle) * nextSpeed;
          sfx("pongHit");
          hitOrScore = true;
        }

        // Scoring
        if (pongState.bx < -BALL_R) {
          pongState.s1 += 1;
          hitOrScore = true;
          checkPongWin(1);
        } else if (pongState.bx > PONG_W + BALL_R) {
          pongState.s0 += 1;
          hitOrScore = true;
          checkPongWin(0);
        }

        pongBroadcastSnapshot(hitOrScore);
      }
    }

    drawPongCanvas();
    pongState.rafId = requestAnimationFrame(tickPong);
  }

  function checkPongWin(scorerIdx) {
    if (pongState.s0 >= WIN_SCORE || pongState.s1 >= WIN_SCORE) {
      pongState.phase = "over";
      const winnerSeat = pongState.seats[scorerIdx];
      pongState.winner = (winnerSeat && winnerSeat.name) || (scorerIdx === 0 ? "left" : "right");
      sfx("win");
      if (!pongIsBot()) {
        announce(`${pongState.winner} won at ping pong (${pongState.s0}–${pongState.s1})!`);
      }
      updatePongHeaderAndFooter();
    } else {
      sfx("click");
      pongServe(scorerIdx === 0 ? -1 : 1);
      updatePongHeaderAndFooter();
    }
  }

  function sendPongGuestPaddle() {
    if (pongIsBot()) return;
    const now = performance.now();
    if (now - pongState.lastPaddleSentAt < 75) return;
    pongState.lastPaddleSentAt = now;
    send({ game: "pong", action: "paddle", y: Math.round(pongState.ry) });
  }

  function startPongLoop() {
    if (!pongState.rafId) {
      pongState.lastTs = 0;
      pongState.rafId = requestAnimationFrame(tickPong);
    }
  }

  function updatePongHeaderAndFooter() {
    if (activeGame !== "pong") return;
    if (statusEl) {
      statusEl.textContent =
        pongState.phase === "over" ? `${pongState.winner} wins` : "";
    }
    const scoreEl = document.getElementById("pongScoreRow");
    if (scoreEl) scoreEl.textContent = `${pongState.s0} — ${pongState.s1}`;
    const leftPill = document.getElementById("pongLeftPill");
    const rightPill = document.getElementById("pongRightPill");
    if (leftPill) {
      const name = pongState.seats[0] ? pongState.seats[0].name : "";
      leftPill.textContent = name;
      leftPill.style.visibility = name ? "visible" : "hidden";
    }
    if (rightPill) {
      const name = pongState.seats[1] ? pongState.seats[1].name : "";
      rightPill.textContent = name;
      rightPill.style.visibility = name ? "visible" : "hidden";
    }

    const slot = pongSelfSlot();
    const isBot = pongIsBot();
    const btns = [];
    if (slot === -1) {
      if (!pongState.seats[0] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="join-0">join left</button>`);
      }
      if (!pongState.seats[1] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-pong-act="join-1">join right</button>`);
      }
      if (!pongState.seats[0] && !pongState.seats[1]) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="bot">play vs bot</button>`);
      }
    } else {
      if (!isBot && (!pongState.seats[0] || !pongState.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-pong-act="bot">play vs bot</button>`);
      }
      if (pongState.phase === "over") {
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
        if (act === "join-0" || act === "join-1") {
          const idx = act === "join-0" ? 0 : 1;
          if (pongIsBot()) {
            pongState.seats = [null, null];
            pongState.phase = "idle";
          }
          pongState.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          if (pongState.seats[0] && pongState.seats[1]) {
            pongStartMatch(true);
          } else {
            pongBroadcastSnapshot(true);
            updatePongHeaderAndFooter();
          }
        } else if (act === "bot") {
          pongState.seats = [
            { id: me.id, name: me.name },
            { id: "bot:pong", name: "notion bot", isBot: true },
          ];
          updateTableBadges();
          pongStartMatch(false);
        } else if (act === "rematch") {
          pongStartMatch(!isBot);
        } else if (act === "leave") {
          pongReleaseSeat(me.id, !isBot);
          updatePongHeaderAndFooter();
        }
      });
    });
  }

  function renderPong() {
    if (!bodyEl || !footerEl) return;
    if (windowEl) windowEl.classList.add("is-wide");
    if (titleEl) titleEl.textContent = "ping pong";

    bodyEl.innerHTML = `
      <div class="game-players-bar">
        <span class="game-seat-pill" id="pongLeftPill"></span>
        <span class="pong-score-row" id="pongScoreRow">${pongState.s0} — ${pongState.s1}</span>
        <span class="game-seat-pill" id="pongRightPill"></span>
      </div>
      <div class="pong-canvas-wrap">
        <canvas class="pong-canvas" id="pongCanvas" width="${PONG_W}" height="${PONG_H}"></canvas>
      </div>
    `;

    const canvas = document.getElementById("pongCanvas");
    pongState.canvas = canvas;
    pongState.ctx = canvas ? canvas.getContext("2d") : null;

    if (canvas) {
      const moveFromPointer = (e) => {
        const slot = pongSelfSlot();
        if (slot === -1) return;
        const rect = canvas.getBoundingClientRect();
        const normY = ((e.clientY - rect.top) / rect.height) * PONG_H;
        const clamped = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, normY));
        if (slot === 0) pongState.ly = clamped;
        else {
          pongState.ry = clamped;
          sendPongGuestPaddle();
        }
      };
      canvas.addEventListener("pointermove", moveFromPointer);
      canvas.addEventListener("pointerdown", moveFromPointer);
    }

    updatePongHeaderAndFooter();
    drawPongCanvas();
    startPongLoop();
  }

  function pongReleaseSeat(userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (pongState.seats[i] && pongState.seats[i].id === userId) {
        pongState.seats[i] = null;
        changed = true;
      }
    }
    if (pongIsBot() && (!pongState.seats[0] || !pongState.seats[1])) {
      pongState.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!pongState.seats[0] || !pongState.seats[1]) {
        pongState.phase = "idle";
        pongState.s0 = 0;
        pongState.s1 = 0;
        pongState.winner = "";
      }
      updateTableBadges();
      if (broadcast) pongBroadcastSnapshot(true);
    }
  }

  // =========================================================================
  // GAME 3: NOTION B&W TIC-TAC-TOE (2P + Spectate + Smart Bot)
  // =========================================================================

  const TTT_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];

  const TTT_X_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M9 9l22 22M31 9L9 31" stroke="#111111" stroke-width="4" stroke-linecap="round"/></svg>`;
  const TTT_O_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="12" fill="none" stroke="#111111" stroke-width="4"/></svg>`;

  const tttState = {
    seats: [null, null], // [X, O]
    board: Array(9).fill(""),
    turn: "X",
    winLine: null,
    resultText: "",
    botTimer: null,
  };

  function tttSelfMark() {
    const me = selfInfo().id;
    if (tttState.seats[0] && tttState.seats[0].id === me) return "X";
    if (tttState.seats[1] && tttState.seats[1].id === me) return "O";
    return null;
  }

  function tttIsBot() {
    return tttState.seats.some((s) => s && s.isBot);
  }

  function tttCheckBoard(announceResult = false) {
    for (const line of TTT_LINES) {
      const [a, b, c] = line;
      if (tttState.board[a] && tttState.board[a] === tttState.board[b] && tttState.board[a] === tttState.board[c]) {
        tttState.winLine = line;
        const winnerSeat = tttState.seats[tttState.board[a] === "X" ? 0 : 1];
        const wName = (winnerSeat && winnerSeat.name) || tttState.board[a];
        tttState.resultText = `${wName} wins!`;
        sfx("win");
        if (announceResult && !tttIsBot()) {
          announce(`${wName} won at tic-tac-toe!`);
        }
        return true;
      }
    }
    if (tttState.board.every(Boolean)) {
      tttState.resultText = "draw";
      sfx("click");
      return true;
    }
    return false;
  }

  function tttReset(broadcast = false) {
    if (tttState.botTimer) {
      clearTimeout(tttState.botTimer);
      tttState.botTimer = null;
    }
    tttState.board = Array(9).fill("");
    tttState.turn = "X";
    tttState.winLine = null;
    tttState.resultText = "";
    if (broadcast) {
      send({
        game: "ttt",
        action: "state",
        seats: tttState.seats,
        board: tttState.board,
        turn: tttState.turn,
        winLine: null,
        resultText: "",
      });
    }
    if (activeGame === "ttt") renderTtt();
    maybeRunTttBot();
  }

  function maybeRunTttBot() {
    if (tttState.resultText) return;
    const turnIdx = tttState.turn === "X" ? 0 : 1;
    const seat = tttState.seats[turnIdx];
    if (!seat || !seat.isBot) return;

    if (tttState.botTimer) clearTimeout(tttState.botTimer);
    tttState.botTimer = setTimeout(() => {
      tttState.botTimer = null;
      if (tttState.resultText) return;
      const mark = tttState.turn;
      const opp = mark === "X" ? "O" : "X";
      const empty = [];
      for (let i = 0; i < 9; i++) if (!tttState.board[i]) empty.push(i);
      if (!empty.length) return;

      const findFinishing = (m) => {
        for (const [a, b, c] of TTT_LINES) {
          const vals = [tttState.board[a], tttState.board[b], tttState.board[c]];
          if (vals.filter((v) => v === m).length === 2 && vals.includes("")) {
            return [a, b, c][vals.indexOf("")];
          }
        }
        return -1;
      };

      let pick = findFinishing(mark);
      if (pick === -1) pick = findFinishing(opp);
      if (pick === -1 && !tttState.board[4]) pick = 4;
      if (pick === -1) pick = empty[Math.floor(Math.random() * empty.length)];

      tttState.board[pick] = mark;
      sfx("click");
      if (!tttCheckBoard(false)) {
        tttState.turn = opp;
      }
      if (activeGame === "ttt") renderTtt();
    }, 320);
  }

  function renderTtt() {
    if (!bodyEl || !footerEl) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = "tic-tac-toe";

    const myMark = tttSelfMark();
    const isBot = tttIsBot();
    const hasPlayers = Boolean(tttState.seats[0] || tttState.seats[1]);
    if (statusEl) {
      statusEl.textContent = tttState.resultText || (hasPlayers ? `${tttState.turn.toLowerCase()}'s turn` : "");
    }

    const xLabel = tttState.seats[0] ? tttState.seats[0].name : "";
    const oLabel = tttState.seats[1] ? tttState.seats[1].name : "";

    const cellsHtml = tttState.board
      .map((val, idx) => {
        const isWin = tttState.winLine && tttState.winLine.includes(idx);
        const disabled = Boolean(val || tttState.resultText || !myMark || tttState.turn !== myMark);
        return `<button type="button" class="ttt-cell${isWin ? " is-win" : ""}" data-ttt-idx="${idx}" ${disabled ? "disabled" : ""} aria-label="Cell ${idx + 1}">${val === "X" ? TTT_X_SVG : val === "O" ? TTT_O_SVG : ""}</button>`;
      })
      .join("");

    const tttBarHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${xLabel ? `<span class="game-seat-pill${tttState.turn === "X" && !tttState.resultText ? " is-turn" : ""}">X · ${escapeHTML(xLabel)}</span>` : `<span></span>`}
          ${oLabel ? `<span class="game-seat-pill${tttState.turn === "O" && !tttState.resultText ? " is-turn" : ""}">O · ${escapeHTML(oLabel)}</span>` : `<span></span>`}
        </div>`
      : "";

    bodyEl.innerHTML = `
      ${tttBarHtml}
      <div class="ttt-board">${cellsHtml}</div>
    `;

    bodyEl.querySelectorAll(".ttt-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const idx = Number(cell.dataset.tttIdx);
        if (tttState.board[idx] || tttState.resultText || myMark !== tttState.turn) return;
        tttState.board[idx] = myMark;
        sfx("click");
        if (!tttCheckBoard(true)) {
          tttState.turn = myMark === "X" ? "O" : "X";
        }
        if (!isBot) {
          send({
            game: "ttt",
            action: "state",
            seats: tttState.seats,
            board: tttState.board,
            turn: tttState.turn,
            winLine: tttState.winLine,
            resultText: tttState.resultText,
          });
        }
        renderTtt();
        maybeRunTttBot();
      });
    });

    const btns = [];
    if (!myMark) {
      if (!tttState.seats[0] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="join-x">join X</button>`);
      }
      if (!tttState.seats[1] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-ttt-act="join-o">join O</button>`);
      }
      if (!tttState.seats[0] && !tttState.seats[1]) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="bot">play vs bot</button>`);
      }
    } else {
      if (!isBot && (!tttState.seats[0] || !tttState.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-ttt-act="bot">play vs bot</button>`);
      }
      if (tttState.resultText) {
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
        if (act === "join-x" || act === "join-o") {
          const idx = act === "join-x" ? 0 : 1;
          if (tttIsBot()) {
            tttState.seats = [null, null];
            tttReset(false);
          }
          tttState.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          send({
            game: "ttt",
            action: "state",
            seats: tttState.seats,
            board: tttState.board,
            turn: tttState.turn,
            winLine: tttState.winLine,
            resultText: tttState.resultText,
          });
          renderTtt();
        } else if (act === "bot") {
          tttState.seats = [
            { id: me.id, name: me.name },
            { id: "bot:ttt", name: "notion bot", isBot: true },
          ];
          updateTableBadges();
          tttReset(false);
        } else if (act === "rematch") {
          tttReset(!isBot);
        } else if (act === "leave") {
          tttReleaseSeat(me.id, !isBot);
          renderTtt();
        }
      });
    });
  }

  function tttReleaseSeat(userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (tttState.seats[i] && tttState.seats[i].id === userId) {
        tttState.seats[i] = null;
        changed = true;
      }
    }
    if (tttIsBot() && (!tttState.seats[0] || !tttState.seats[1])) {
      tttState.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!tttState.seats[0] && !tttState.seats[1]) tttReset(false);
      updateTableBadges();
      if (broadcast) {
        send({
          game: "ttt",
          action: "state",
          seats: tttState.seats,
          board: tttState.board,
          turn: tttState.turn,
          winLine: tttState.winLine,
          resultText: tttState.resultText,
        });
      }
    }
  }

  // =========================================================================
  // GAME 4: NOTION B&W CONNECT 4 (7x6, 2P + Spectate + Smart Bot)
  // =========================================================================

  const C4_COLS = 7;
  const C4_ROWS = 6;

  const c4State = {
    seats: [null, null], // [1 (black), 2 (white ring)]
    board: Array(C4_COLS * C4_ROWS).fill(0),
    turn: 1,
    winLine: null,
    resultText: "",
    botTimer: null,
  };

  function c4SelfSide() {
    const me = selfInfo().id;
    if (c4State.seats[0] && c4State.seats[0].id === me) return 1;
    if (c4State.seats[1] && c4State.seats[1].id === me) return 2;
    return 0;
  }

  function c4IsBot() {
    return c4State.seats.some((s) => s && s.isBot);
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

  function c4CheckBoard(announceResult = false) {
    const found = c4FindWin(c4State.board);
    if (found) {
      c4State.winLine = found.line;
      const seat = c4State.seats[found.winner - 1];
      const wName = (seat && seat.name) || (found.winner === 1 ? "black" : "white");
      c4State.resultText = `${wName} wins!`;
      sfx("win");
      if (announceResult && !c4IsBot()) {
        announce(`${wName} won at connect 4!`);
      }
      return true;
    }
    if (c4State.board.every((v) => v !== 0)) {
      c4State.resultText = "draw";
      sfx("click");
      return true;
    }
    return false;
  }

  function c4Reset(broadcast = false) {
    if (c4State.botTimer) {
      clearTimeout(c4State.botTimer);
      c4State.botTimer = null;
    }
    c4State.board = Array(C4_COLS * C4_ROWS).fill(0);
    c4State.turn = 1;
    c4State.winLine = null;
    c4State.resultText = "";
    if (broadcast) {
      send({
        game: "c4",
        action: "state",
        seats: c4State.seats,
        board: c4State.board,
        turn: c4State.turn,
        winLine: null,
        resultText: "",
      });
    }
    if (activeGame === "c4") renderC4();
    maybeRunC4Bot();
  }

  function maybeRunC4Bot() {
    if (c4State.resultText) return;
    const seat = c4State.seats[c4State.turn - 1];
    if (!seat || !seat.isBot) return;

    if (c4State.botTimer) clearTimeout(c4State.botTimer);
    c4State.botTimer = setTimeout(() => {
      c4State.botTimer = null;
      if (c4State.resultText) return;
      const me = c4State.turn;
      const opp = me === 1 ? 2 : 1;
      const validCols = [];
      for (let c = 0; c < C4_COLS; c++) {
        if (c4DropRow(c4State.board, c) >= 0) validCols.push(c);
      }
      if (!validCols.length) return;

      const testCol = (col, who) => {
        const r = c4DropRow(c4State.board, col);
        if (r < 0) return false;
        const copy = c4State.board.slice();
        copy[r * C4_COLS + col] = who;
        return Boolean(c4FindWin(copy));
      };

      let pick = validCols.find((c) => testCol(c, me));
      if (pick === undefined) pick = validCols.find((c) => testCol(c, opp));
      if (pick === undefined) {
        const centerPref = [3, 2, 4, 1, 5, 0, 6].filter((c) => validCols.includes(c));
        pick = centerPref[Math.floor(Math.random() * Math.min(3, centerPref.length))];
      }

      const row = c4DropRow(c4State.board, pick);
      c4State.board[row * C4_COLS + pick] = me;
      sfx("click");
      if (!c4CheckBoard(false)) {
        c4State.turn = opp;
      }
      if (activeGame === "c4") renderC4();
    }, 360);
  }

  function renderC4() {
    if (!bodyEl || !footerEl) return;
    if (windowEl) windowEl.classList.remove("is-wide");
    if (titleEl) titleEl.textContent = "connect 4";

    const mySide = c4SelfSide();
    const isBot = c4IsBot();
    const hasPlayers = Boolean(c4State.seats[0] || c4State.seats[1]);
    if (statusEl) {
      statusEl.textContent =
        c4State.resultText ||
        (hasPlayers ? `${c4State.turn === 1 ? "black" : "white"}'s turn` : "");
    }

    const p1Label = c4State.seats[0] ? c4State.seats[0].name : "";
    const p2Label = c4State.seats[1] ? c4State.seats[1].name : "";

    const barHtml = hasPlayers
      ? `<div class="game-players-bar">
          ${p1Label ? `<span class="game-seat-pill${c4State.turn === 1 && !c4State.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-black"></span>${escapeHTML(p1Label)}</span>` : `<span></span>`}
          ${p2Label ? `<span class="game-seat-pill${c4State.turn === 2 && !c4State.resultText ? " is-turn" : ""}"><span class="game-seat-dot is-white"></span>${escapeHTML(p2Label)}</span>` : `<span></span>`}
        </div>`
      : "";

    let cellsHtml = "";
    for (let r = 0; r < C4_ROWS; r++) {
      for (let c = 0; c < C4_COLS; c++) {
        const idx = r * C4_COLS + c;
        const val = c4State.board[idx];
        const cls = ["c4-cell"];
        if (val === 1) cls.push("is-p1");
        else if (val === 2) cls.push("is-p2");
        if (c4State.winLine && c4State.winLine.includes(idx)) cls.push("is-win");
        const canDrop = Boolean(!c4State.resultText && mySide && mySide === c4State.turn && c4DropRow(c4State.board, c) >= 0);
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
        if (c4State.resultText || !mySide || mySide !== c4State.turn) return;
        const row = c4DropRow(c4State.board, col);
        if (row < 0) return;
        c4State.board[row * C4_COLS + col] = mySide;
        sfx("click");
        if (!c4CheckBoard(true)) {
          c4State.turn = mySide === 1 ? 2 : 1;
        }
        if (!isBot) {
          send({
            game: "c4",
            action: "state",
            seats: c4State.seats,
            board: c4State.board,
            turn: c4State.turn,
            winLine: c4State.winLine,
            resultText: c4State.resultText,
          });
        }
        renderC4();
        maybeRunC4Bot();
      });
    });

    const btns = [];
    if (!mySide) {
      if (!c4State.seats[0] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="join-1">join black</button>`);
      }
      if (!c4State.seats[1] || isBot) {
        btns.push(`<button type="button" class="aqua-button aqua-button-platinum" data-c4-act="join-2">join white</button>`);
      }
      if (!c4State.seats[0] && !c4State.seats[1]) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="bot">play vs bot</button>`);
      }
    } else {
      if (!isBot && (!c4State.seats[0] || !c4State.seats[1])) {
        btns.push(`<button type="button" class="aqua-button aqua-button-blue" data-c4-act="bot">play vs bot</button>`);
      }
      if (c4State.resultText) {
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
        if (act === "join-1" || act === "join-2") {
          const idx = act === "join-1" ? 0 : 1;
          if (c4IsBot()) {
            c4State.seats = [null, null];
            c4Reset(false);
          }
          c4State.seats[idx] = { id: me.id, name: me.name };
          updateTableBadges();
          send({
            game: "c4",
            action: "state",
            seats: c4State.seats,
            board: c4State.board,
            turn: c4State.turn,
            winLine: c4State.winLine,
            resultText: c4State.resultText,
          });
          renderC4();
        } else if (act === "bot") {
          c4State.seats = [
            { id: me.id, name: me.name },
            { id: "bot:c4", name: "notion bot", isBot: true },
          ];
          updateTableBadges();
          c4Reset(false);
        } else if (act === "rematch") {
          c4Reset(!isBot);
        } else if (act === "leave") {
          c4ReleaseSeat(me.id, !isBot);
          renderC4();
        }
      });
    });
  }

  function c4ReleaseSeat(userId, broadcast = false) {
    let changed = false;
    for (let i = 0; i < 2; i++) {
      if (c4State.seats[i] && c4State.seats[i].id === userId) {
        c4State.seats[i] = null;
        changed = true;
      }
    }
    if (c4IsBot() && (!c4State.seats[0] || !c4State.seats[1])) {
      c4State.seats = [null, null];
      changed = true;
    }
    if (changed) {
      if (!c4State.seats[0] && !c4State.seats[1]) c4Reset(false);
      updateTableBadges();
      if (broadcast) {
        send({
          game: "c4",
          action: "state",
          seats: c4State.seats,
          board: c4State.board,
          turn: c4State.turn,
          winLine: c4State.winLine,
          resultText: c4State.resultText,
        });
      }
    }
  }

  // =========================================================================
  // Incoming Broadcast Dispatcher & Presence Disconnect Cleanup
  // =========================================================================

  function handleIncomingGameEvent(msg) {
    if (!msg || !msg.game) return;
    if (msg.game === "chess" && chessState.engine) {
      if (msg.action === "sync_req" && chessSelfSide() && !chessState.seats.some((s) => s && s.isBot)) {
        send({
          game: "chess",
          action: "state",
          seats: chessState.seats,
          fen: chessState.engine.fen(),
          lastMove: chessState.lastMove,
          resultText: chessState.resultText,
        });
        return;
      }
      if (msg.action === "state") {
        if (Array.isArray(msg.seats)) chessState.seats = msg.seats;
        if (msg.fen) chessState.engine.load(msg.fen);
        chessState.lastMove = msg.lastMove || null;
        chessState.resultText = msg.resultText || "";
        chessState.selectedSq = null;
        updateTableBadges();
        if (activeGame === "chess") renderChess();
      } else if (msg.action === "move" && msg.from && msg.to) {
        const moved = chessState.engine.move({ from: msg.from, to: msg.to, promotion: "q" });
        if (!moved && msg.fen) chessState.engine.load(msg.fen);
        chessState.lastMove = { from: msg.from, to: msg.to };
        chessState.resultText = msg.resultText || "";
        sfx(chessState.resultText ? "win" : "click");
        if (activeGame === "chess") renderChess();
      }
    } else if (msg.game === "pong") {
      if (msg.action === "sync_req" && pongSelfSlot() === 0 && !pongIsBot()) {
        pongBroadcastSnapshot(true);
        return;
      }
      if (msg.action === "state") {
        if (Array.isArray(msg.seats)) pongState.seats = msg.seats;
        if (pongSelfSlot() !== 0) {
          if (typeof msg.bx === "number") pongState.bx = msg.bx;
          if (typeof msg.by === "number") pongState.by = msg.by;
          if (typeof msg.vx === "number") pongState.vx = msg.vx;
          if (typeof msg.vy === "number") pongState.vy = msg.vy;
          if (typeof msg.ly === "number") pongState.ly = msg.ly;
          if (pongSelfSlot() !== 1 && typeof msg.ry === "number") pongState.ry = msg.ry;
          if (typeof msg.s0 === "number") pongState.s0 = msg.s0;
          if (typeof msg.s1 === "number") pongState.s1 = msg.s1;
          if (msg.phase) pongState.phase = msg.phase;
          pongState.winner = msg.winner || "";
        }
        updateTableBadges();
        if (activeGame === "pong") updatePongHeaderAndFooter();
      } else if (msg.action === "paddle" && pongSelfSlot() === 0 && typeof msg.y === "number") {
        pongState.ry = Math.max(PADDLE_H / 2 + 6, Math.min(PONG_H - PADDLE_H / 2 - 6, msg.y));
      }
    } else if (msg.game === "ttt") {
      if (msg.action === "sync_req" && tttSelfMark() && !tttIsBot()) {
        send({
          game: "ttt",
          action: "state",
          seats: tttState.seats,
          board: tttState.board,
          turn: tttState.turn,
          winLine: tttState.winLine,
          resultText: tttState.resultText,
        });
        return;
      }
      if (msg.action === "state") {
        if (Array.isArray(msg.seats)) tttState.seats = msg.seats;
        if (Array.isArray(msg.board)) tttState.board = msg.board;
        if (msg.turn) tttState.turn = msg.turn;
        tttState.winLine = msg.winLine || null;
        tttState.resultText = msg.resultText || "";
        updateTableBadges();
        if (activeGame === "ttt") renderTtt();
      }
    } else if (msg.game === "c4") {
      if (msg.action === "sync_req" && c4SelfSide() && !c4IsBot()) {
        send({
          game: "c4",
          action: "state",
          seats: c4State.seats,
          board: c4State.board,
          turn: c4State.turn,
          winLine: c4State.winLine,
          resultText: c4State.resultText,
        });
        return;
      }
      if (msg.action === "state") {
        if (Array.isArray(msg.seats)) c4State.seats = msg.seats;
        if (Array.isArray(msg.board)) c4State.board = msg.board;
        if (msg.turn) c4State.turn = msg.turn;
        c4State.winLine = msg.winLine || null;
        c4State.resultText = msg.resultText || "";
        updateTableBadges();
        if (activeGame === "c4") renderC4();
      }
    }
  }

  function handlePresencePrune(activeIds) {
    if (!activeIds || typeof activeIds.has !== "function") return;
    [chessState, pongState, tttState, c4State].forEach((st, idx) => {
      st.seats.forEach((seat) => {
        if (seat && !seat.isBot && !activeIds.has(seat.id)) {
          if (idx === 0) chessReleaseSeat(seat.id, false);
          else if (idx === 1) pongReleaseSeat(seat.id, false);
          else if (idx === 2) tttReleaseSeat(seat.id, false);
          else c4ReleaseSeat(seat.id, false);
        }
      });
    });
    if (activeGame === "chess") renderChess();
    else if (activeGame === "pong") updatePongHeaderAndFooter();
    else if (activeGame === "ttt") renderTtt();
    else if (activeGame === "c4") renderC4();
  }

  // =========================================================================
  // Modal Lifecycle & Ping Pong Keyboard Controls
  // =========================================================================

  function openGame(gameKey) {
    if (!modalEl || !["chess", "pong", "ttt", "c4"].includes(gameKey)) return;
    activeGame = gameKey;
    modalEl.classList.add("is-open");
    send({ game: gameKey, action: "sync_req" });
    if (gameKey === "chess") renderChess();
    else if (gameKey === "pong") renderPong();
    else if (gameKey === "ttt") renderTtt();
    else if (gameKey === "c4") renderC4();
  }

  function closeGame() {
    if (!activeGame) return;
    const closing = activeGame;
    activeGame = null;
    stopPongLoop();
    if (modalEl) modalEl.classList.remove("is-open");

    // Cleanly release local bot seats when closing modal so table isn't stuck
    const me = selfInfo().id;
    if (closing === "chess" && chessState.seats.some((s) => s && s.isBot)) {
      chessReleaseSeat(me, false);
    } else if (closing === "pong" && pongIsBot()) {
      pongReleaseSeat(me, false);
    } else if (closing === "ttt" && tttIsBot()) {
      tttReleaseSeat(me, false);
    } else if (closing === "c4" && c4IsBot()) {
      c4ReleaseSeat(me, false);
    }
  }

  if (closeDot) {
    closeDot.addEventListener("click", () => {
      sfx("click");
      closeGame();
    });
  }

  if (modalEl) {
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) closeGame();
    });
  }

  window.addEventListener("keydown", (e) => {
    if (activeGame !== "pong") return;
    const k = String(e.key || "").toLowerCase();
    if (k === "w" || k === "arrowup") {
      e.preventDefault();
      pongState.heldDir = -1;
    } else if (k === "s" || k === "arrowdown") {
      e.preventDefault();
      pongState.heldDir = 1;
    }
  });

  window.addEventListener("keyup", (e) => {
    if (activeGame !== "pong") return;
    const k = String(e.key || "").toLowerCase();
    if ((k === "w" || k === "arrowup") && pongState.heldDir === -1) {
      pongState.heldDir = 0;
    } else if ((k === "s" || k === "arrowdown") && pongState.heldDir === 1) {
      pongState.heldDir = 0;
    }
  });

  // Wire into HngtLobby once ready
  function wireLobbyBridge() {
    const api = lobby();
    if (!api) return;
    api.onGameEvent(handleIncomingGameEvent);
    api.onPresenceUpdate(handlePresencePrune);
  }

  if (window.HngtLobby) {
    wireLobbyBridge();
  } else {
    window.addEventListener("DOMContentLoaded", wireLobbyBridge);
  }

  window.HngtGames = {
    openGame,
    close: closeGame,
    isOpen() {
      return Boolean(activeGame);
    },
  };
})();
