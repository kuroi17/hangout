/**
 * hngt — Cozy Lobby Regulars (Honest Client-Side NPC Companions)
 * Zero backend cost, zero Supabase Realtime messages, zero API dependency.
 * Spawns 1–2 charming Notion regulars when the user is solo, chats adaptively
 * in natural Taglish/English, challenges to any of the 6 live mini-games
 * (reusing our existing smart game bots), and gracefully steps out once real humans arrive.
 */

(function () {
  "use strict";

  const BOT_ROSTER = [
    {
      id: "npc:mochi",
      name: "mochi",
      avatar: "preset:matcha",
      style: "chill",
      favGames: ["chess", "tetris", "c4"],
      loungeSpots: [
        { x: 35, y: 68, status: "chilling" },
        { x: 30, y: 40, status: "studying" },
        { x: 52, y: 74, status: "" },
        { x: 70, y: 42, status: "vibing" },
        { x: 44, y: 34, status: "" },
      ],
      gamesSpots: [
        { x: 32, y: 43, status: "" },
        { x: 50, y: 46, status: "" },
        { x: 68, y: 54, status: "" },
        { x: 35, y: 72, status: "" },
      ],
    },
    {
      id: "npc:pixel",
      name: "pixel",
      avatar: "preset:headphones",
      style: "arcade",
      favGames: ["bomber", "pong", "tetris", "ttt"],
      loungeSpots: [
        { x: 74, y: 68, status: "gaming" },
        { x: 68, y: 38, status: "vibing" },
        { x: 58, y: 75, status: "" },
        { x: 38, y: 42, status: "" },
      ],
      gamesSpots: [
        { x: 62, y: 48, status: "" },
        { x: 49, y: 54, status: "" },
        { x: 34, y: 50, status: "" },
        { x: 66, y: 70, status: "" },
      ],
    },
  ];

  const GAME_KEYWORDS = [
    { key: "chess", re: /\b(chess|checkmate|pawn|knight)\b/i },
    { key: "tetris", re: /\b(tetris|blocks?)\b/i },
    { key: "bomber", re: /\b(bomb|bomber|bomberman|bomb\s*man|pasabog)\b/i },
    { key: "pong", re: /\b(pong|ping\s*pong|paddle)\b/i },
    { key: "c4", re: /\b(connect\s*4|c4|four)\b/i },
    { key: "ttt", re: /\b(tic\s*tac\s*toe|ttt|xo)\b/i },
  ];

  const state = {
    started: false,
    activeBots: new Map(), // id -> { spec, room, x, y, status, lastSpokeAt, recentReplies }
    roamTimer: null,
    spawnTimers: [],
    replyTimers: [],
    soloInviteSent: false,
    greetedUser: false,
    lastUserMsgAt: 0,
    lastBotAnyReplyAt: 0,
    lastInviteBotAt: 0,
    ambientChatterCount: 0,
  };

  function lobby() {
    return window.HngtLobby || null;
  }

  function games() {
    return window.HngtGames || null;
  }

  function isHoliday() {
    return document.documentElement.dataset.holiday === "christmas";
  }

  function selfName() {
    const api = lobby();
    const raw = (api && api.getSelf && api.getSelf().name) || "friend";
    return raw.startsWith("guest-") ? "friend" : raw;
  }

  function pickFresh(botObj, list) {
    if (!list || !list.length) return "";
    const recent = botObj.recentReplies;
    const pool = list.filter((line) => !recent.includes(line));
    const chosen = (pool.length ? pool : list)[
      Math.floor(Math.random() * (pool.length ? pool.length : list.length))
    ];
    recent.push(chosen);
    if (recent.length > 6) recent.shift();
    return chosen;
  }

  function clearPendingTimers(arr) {
    while (arr.length) {
      clearTimeout(arr.pop());
    }
  }

  function scheduleReply(delayMs, fn) {
    const t = setTimeout(() => {
      const idx = state.replyTimers.indexOf(t);
      if (idx >= 0) state.replyTimers.splice(idx, 1);
      if (document.hidden) return;
      fn();
    }, delayMs);
    state.replyTimers.push(t);
  }

  function randomSpot(spec, room, avoidX, avoidY) {
    const spots = room === "games" ? spec.gamesSpots : spec.loungeSpots;
    const candidates = spots.filter(
      (s) => Math.hypot(s.x - (avoidX || 0), s.y - (avoidY || 0)) > 8
    );
    const pool = candidates.length ? candidates : spots;
    const s = pool[Math.floor(Math.random() * pool.length)];
    // Small natural offset so bots never stand pixel-identically
    return {
      x: Math.max(20, Math.min(80, s.x + (Math.random() * 6 - 3))),
      y: Math.max(30, Math.min(82, s.y + (Math.random() * 5 - 2.5))),
      status: s.status || "",
    };
  }

  function spawnBot(spec, initialRoom, silent = false) {
    const api = lobby();
    if (!api || state.activeBots.has(spec.id)) return;
    const spot = randomSpot(spec, initialRoom, 50, 58);
    const botObj = {
      spec,
      room: initialRoom,
      x: spot.x,
      y: spot.y,
      status: spot.status,
      lastSpokeAt: 0,
      recentReplies: [],
    };
    state.activeBots.set(spec.id, botObj);
    api.npcUpsert(
      spec.id,
      spec.name,
      spec.avatar,
      spot.x,
      spot.y,
      false,
      spot.status,
      initialRoom
    );
    if (!silent) {
      api.postSystemLine(`${spec.name} (bot) walked in`);
    }
  }

  function despawnBot(id, farewellText) {
    const api = lobby();
    const botObj = state.activeBots.get(id);
    if (!botObj || !api) return;
    state.activeBots.delete(id);

    if (farewellText && botObj.room === api.getSelf().room) {
      api.npcSpeak(id, farewellText, true);
      api.npcReact(id, "wave");
      // Walk towards bottom edge before leaving
      api.npcUpsert(id, botObj.spec.name, botObj.spec.avatar, 50, 84, true, "", botObj.room);
      setTimeout(() => {
        if (!state.activeBots.has(id)) {
          api.npcRemove(id);
        }
      }, 1450);
    } else {
      api.npcRemove(id);
    }
  }

  function buildGreeting(botObj) {
    const name = selfName();
    const hr = new Date().getHours();
    const xmas = isHoliday();
    if (xmas) {
      return pickFresh(botObj, [
        `merry christmas ${name}! tambay muna o tara laro?`,
        `maligayang pasko ${name}! cute ng avatar mo haha`,
        `merry xmas ${name}! may tetris & bomb man sa games tab`,
      ]);
    }
    if (hr >= 23 || hr < 5) {
      return pickFresh(botObj, [
        `puyat gang ${name}? chill muna dito`,
        `late night tambay ${name}! g ka ba mag-chess or tetris?`,
      ]);
    }
    return pickFresh(botObj, [
      `hey ${name}! welcome sa lobby, tara laro?`,
      `uy ${name}! tambay muna o 1v1 sa games room?`,
    ]);
  }

  function syncBotsToRealCrowd() {
    const api = lobby();
    if (!api || !api.isEntered()) return;

    const realCount = api.getRealUserCount();
    const currentRoom = api.getSelf().room || "lounge";

    clearPendingTimers(state.spawnTimers);

    // 3+ real humans: gracefully retire all NPCs so humans own the room 100%
    if (realCount >= 3) {
      if (state.activeBots.has("npc:pixel")) {
        despawnBot("npc:pixel", "ang dami na tao, brb enjoy guys!");
      }
      if (state.activeBots.has("npc:mochi")) {
        despawnBot("npc:mochi", "enjoy tambay guys, out muna me!");
      }
      return;
    }

    // 2 real humans: keep only mochi quietly (pixel leaves so lobby isn't cluttered)
    if (realCount === 2) {
      if (state.activeBots.has("npc:pixel")) {
        despawnBot("npc:pixel", "may kausap ka na, brb!");
      }
      return;
    }

    // Solo user (realCount <= 1): ensure cozy 2 regulars are around!
    if (!state.activeBots.has("npc:mochi")) {
      const t1 = setTimeout(() => {
        if (!api.isEntered() || api.getRealUserCount() > 1) return;
        const roomNow = api.getSelf().room || "lounge";
        spawnBot(BOT_ROSTER[0], roomNow, false);
        const mochi = state.activeBots.get("npc:mochi");
        if (mochi && !state.greetedUser) {
          state.greetedUser = true;
          scheduleReply(1300, () => {
            if (!state.activeBots.has("npc:mochi") || api.getRealUserCount() > 1) return;
            api.npcReact("npc:mochi", isHoliday() ? "tree" : "wave");
            api.npcSpeak("npc:mochi", buildGreeting(mochi), true);
            mochi.lastSpokeAt = Date.now();
            state.lastBotAnyReplyAt = Date.now();
          });
        }
      }, 1600);
      state.spawnTimers.push(t1);
    }

    if (!state.activeBots.has("npc:pixel")) {
      const t2 = setTimeout(() => {
        if (!api.isEntered() || api.getRealUserCount() > 1) return;
        const roomNow = api.getSelf().room || "lounge";
        // Put pixel in the same room initially if user is in games, or lounge if user stayed in lounge
        const targetRoom = roomNow === "games" ? "games" : "lounge";
        spawnBot(BOT_ROSTER[1], targetRoom, false);
      }, 5200);
      state.spawnTimers.push(t2);
    }
  }

  function chooseResponder(lowerText) {
    const api = lobby();
    const myRoom = (api && api.getSelf().room) || "lounge";
    if (/\bmochi\b/i.test(lowerText) && state.activeBots.has("npc:mochi")) {
      return state.activeBots.get("npc:mochi");
    }
    if (/\bpixel\b/i.test(lowerText) && state.activeBots.has("npc:pixel")) {
      return state.activeBots.get("npc:pixel");
    }
    // Prefer a bot in the same room, prioritizing pixel for arcade/game talk and mochi for chill talk
    const inRoom = Array.from(state.activeBots.values()).filter((b) => b.room === myRoom);
    const pool = inRoom.length ? inRoom : Array.from(state.activeBots.values());
    if (!pool.length) return null;

    if (/(bomb|pong|tetris|game|laro|1v1|play)/i.test(lowerText)) {
      const px = pool.find((b) => b.spec.id === "npc:pixel");
      if (px) return px;
    }
    // Alternate responders naturally so both bots feel distinct
    pool.sort((a, b) => a.lastSpokeAt - b.lastSpokeAt);
    return pool[0];
  }

  function detectSpecificGame(text) {
    for (const g of GAME_KEYWORDS) {
      if (g.re.test(text)) return g.key;
    }
    return null;
  }

  function buildSmartReply(botObj, rawText) {
    const t = String(rawText || "").trim().toLowerCase();
    const name = selfName();
    const xmas = isHoliday();

    // 1. Specific game mentioned -> accept challenge & send live 1-click game invite card!
    const wantedGame = detectSpecificGame(t);
    if (wantedGame) {
      return {
        text: pickFresh(botObj, [
          `g!! laban tayo sa ${wantedGame}, click mo play below`,
          `tara ${wantedGame}! game na ko haha`,
          `say less, 1v1 ${wantedGame} tayo!`,
        ]),
        inviteGame: wantedGame,
        reaction: null,
      };
    }

    // 2. Generic game / 1v1 invite
    if (/\b(laro|play|game|games|1v1|tara|chall|versus|vs)\b/i.test(t)) {
      const gamePick =
        botObj.spec.favGames[Math.floor(Math.random() * botObj.spec.favGames.length)];
      return {
        text: pickFresh(botObj, [
          `g!! try natin ${gamePick}? click mo lang play`,
          `tara! ${gamePick} muna tayo habang chill`,
          `game! nag-open ako ng ${gamePick} table`,
        ]),
        inviteGame: gamePick,
        reaction: null,
      };
    }

    // 3. Honest bot / AI / identity curiosity
    if (/\b(bot|ai|npc|real|totoo|tao ka|robot|sino ka|who are you|human)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `lobby regular bot lang ako pag solo ka! aalis ako pag may real users na haha`,
          `yep friendly bot lang me para di boring lobby — pwede rin tayo mag-laro ng 6 games!`,
          `bot companion lang ako dito haha, pero g ako sa chess, tetris, or bomb man anytime`,
        ]),
        reaction: "wave",
      };
    }

    // 4. Christmas / holiday chat
    if (/\b(merry|xmas|christmas|pasko|santa|snow|regalo|namamasko|noche)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `merry christmas ${name}! namamasko po kahit 1 round lang ng tetris haha`,
          `maligayang pasko! cozy ng snow + jazz vibe dito no?`,
          `merry xmas! nakapag-noche buena na ba? haha`,
        ]),
        reaction: xmas ? "tree" : "heart",
      };
    }

    // 5. Greetings
    if (/^(hi+|hey+|hello+|yo+|uy+|sup|low|kumusta|kamusta|musta|good\s*(morning|afternoon|evening|pm|am))\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `hey ${name}! kamusta araw mo?`,
          `uy ${name}! tambay lang or g ka sa quick game?`,
          `hello ${name}! feel free to explore the rooms`,
        ]),
        reaction: "wave",
      };
    }

    // 6. Video / Study / Music / Directory rooms
    if (/\b(study|aral|code|coding|vc|video|meet|call|mic|cam|music|jazz|lofi|directory)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `click mo lang yung study/music corners or directory tab para sa live video rooms!`,
          `pwede ka pumasok sa quiet study or music & chill rooms sa directory tab — no login din`,
          `solid mag-study dito, click mo lang yung desk sa taas or directory tab`,
        ]),
        reaction: "music",
      };
    }

    // 7. Avatar / Drawing talk
    if (/\b(avatar|draw|drawing|doodle|cute|pangit|art|sketch)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `solid ng avatar mo ${name}! pwede mo rin i-edit anytime sa top-right`,
          `hand-drawn avatars are the best part dito haha`,
          `10/10 doodle energy tbh haha`,
        ]),
        reaction: "heart",
      };
    }

    // 8. Bored / Tired / Puyat / Mood
    if (/\b(bored|boringan|walang magawa|sad|pagod|antok|puyat|gutom|stress|lonely)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `felt that haha, pampatanggal boredom — 1 round ng bomb man or tetris?`,
          `pahinga muna dito ${name}, chill lang jazz bgm habang tambay`,
          `same energy haha, sabihin mo lang anong game gusto mo g ako`,
        ]),
        reaction: "zzz",
      };
    }

    // 9. Farewells
    if (/\b(bye|goodbye|alis|out na|tulog|goodnight|gn|brb|gtg)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `ingat ${name}! balik ka anytime`,
          `goodnight / rest well ${name}!`,
          `see ya ${name}, thanks sa tambay!`,
        ]),
        reaction: "wave",
      };
    }

    // 10. Compliments / Thanks / Laughs
    if (/\b(haha|hehe|hihi|lmao|lol|ty|thanks|thank you|salamat|galing|nice|angas|solid|cool|astig|love)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `haha diba! chill vibes lang dito`,
          `glad you like it ${name}! try mo rin bomb man sa games tab`,
          `hehe appreciate it! sabihin mo lang kung g ka mag-laro`,
        ]),
        reaction: "heart",
      };
    }

    // 11. Questions
    if (t.includes("?") || /^(ano|pano|paano|saan|san|bakit|what|how|where|why)\b/i.test(t)) {
      return {
        text: pickFresh(botObj, [
          `sa lounge pwede ka mag-chat or click corners for vc rooms — sa games tab may 6 mini-games!`,
          `good question haha — pwede ka mag-invite ng friends using the share button sa loob ng any game`,
          `zero login lahat dito! try mo mag-challenge sa akin ng chess, tetris, or bomb man`,
        ]),
        reaction: null,
      };
    }

    // 12. Natural adaptive fallback (never robotic, never repeats)
    return {
      text: pickFresh(botObj, [
        `real talk haha, btw g ka ba sa quick round ng tetris or chess?`,
        `truee haha, chill lang muna dito habang wala pang ibang nag-join`,
        `nicee — try mo rin pindutin yung games tab sa taas if want mo 1v1!`,
        `mood haha, sabihin mo lang if gusto mo mag-bomb man or ping pong`,
      ]),
      reaction: null,
    };
  }

  function handleSelfChat(text) {
    const api = lobby();
    if (!api || !state.activeBots.size) return;
    // Stay quiet when 2+ real humans are chatting unless a bot was called directly by name
    const realCount = api.getRealUserCount();
    const calledDirectly = /\b(mochi|pixel|bot)\b/i.test(text);
    if (realCount >= 2 && !calledDirectly) return;

    const now = Date.now();
    state.lastUserMsgAt = now;
    if (now - state.lastBotAnyReplyAt < 1100) return;

    const botObj = chooseResponder(text.toLowerCase());
    if (!botObj) return;

    const reply = buildSmartReply(botObj, text);
    if (!reply || !reply.text) return;

    const delay = 850 + Math.floor(Math.random() * 750);
    scheduleReply(delay, () => {
      if (!state.activeBots.has(botObj.spec.id)) return;
      if (api.getRealUserCount() >= 2 && !calledDirectly) return;
      const userRoom = api.getSelf().room || "lounge";
      // If bot is in the other room and was asked to chat, walk into user's room first
      if (botObj.room !== userRoom) {
        botObj.room = userRoom;
        const spot = randomSpot(botObj.spec, userRoom, 50, 50);
        botObj.x = spot.x;
        botObj.y = spot.y;
        botObj.status = spot.status;
        api.npcUpsert(
          botObj.spec.id,
          botObj.spec.name,
          botObj.spec.avatar,
          spot.x,
          spot.y,
          false,
          spot.status,
          userRoom
        );
      }
      api.npcSpeak(botObj.spec.id, reply.text, true);
      if (reply.reaction) {
        api.npcReact(botObj.spec.id, reply.reaction);
      }
      if (reply.inviteGame && Date.now() - state.lastInviteBotAt > 5000) {
        state.lastInviteBotAt = Date.now();
        setTimeout(() => {
          if (state.activeBots.has(botObj.spec.id)) {
            api.npcInviteGame(botObj.spec.id, botObj.spec.name, reply.inviteGame);
          }
        }, 420);
      }
      botObj.lastSpokeAt = Date.now();
      state.lastBotAnyReplyAt = Date.now();
    });
  }

  function handleSelfReaction(reactionKey) {
    const api = lobby();
    if (!api || api.getRealUserCount() > 1) return;
    const myRoom = api.getSelf().room || "lounge";
    const pool = Array.from(state.activeBots.values()).filter((b) => b.room === myRoom);
    if (!pool.length) return;
    const botObj = pool[Math.floor(Math.random() * pool.length)];
    const mirror =
      reactionKey === "wave" || reactionKey === "heart" || reactionKey === "tree"
        ? reactionKey
        : "heart";
    scheduleReply(550 + Math.floor(Math.random() * 500), () => {
      if (!state.activeBots.has(botObj.spec.id) || api.getRealUserCount() > 1) return;
      api.npcReact(botObj.spec.id, mirror);
    });
  }

  function handleRoomChange(nextRoom) {
    const api = lobby();
    if (!api || api.getRealUserCount() > 1) return;
    // Have pixel naturally follow into the Games room and drop 1 non-spammy invite card!
    const followerId = nextRoom === "games" ? "npc:pixel" : "npc:mochi";
    const botObj = state.activeBots.get(followerId);
    if (!botObj || botObj.room === nextRoom) return;

    scheduleReply(1500, () => {
      if (!state.activeBots.has(followerId) || api.getRealUserCount() > 1) return;
      if (api.getSelf().room !== nextRoom) return;
      const spot = randomSpot(botObj.spec, nextRoom, 50, 50);
      botObj.room = nextRoom;
      botObj.x = spot.x;
      botObj.y = spot.y;
      botObj.status = spot.status;
      api.npcUpsert(
        botObj.spec.id,
        botObj.spec.name,
        botObj.spec.avatar,
        spot.x,
        spot.y,
        false,
        spot.status,
        nextRoom
      );
      if (nextRoom === "games" && !state.soloInviteSent) {
        state.soloInviteSent = true;
        scheduleReply(1400, () => {
          if (!state.activeBots.has(followerId) || api.getRealUserCount() > 1) return;
          if (games() && games().isOpen()) return;
          const pick = isHoliday() ? "bomber" : "tetris";
          api.npcInviteGame(botObj.spec.id, botObj.spec.name, pick);
          state.lastInviteBotAt = Date.now();
        });
      }
    });
  }

  function startRoamLoop() {
    if (state.roamTimer) return;
    state.roamTimer = setInterval(() => {
      const api = lobby();
      if (!api || document.hidden || !state.activeBots.size) return;
      if (games() && games().isOpen()) return;

      // Gently stroll 1 bot per tick so the room feels naturally alive
      const bots = Array.from(state.activeBots.values());
      const botObj = bots[Math.floor(Math.random() * bots.length)];
      if (!botObj) return;
      const next = randomSpot(botObj.spec, botObj.room, botObj.x, botObj.y);
      botObj.x = next.x;
      botObj.y = next.y;
      botObj.status = next.status;
      api.npcUpsert(
        botObj.spec.id,
        botObj.spec.name,
        botObj.spec.avatar,
        next.x,
        next.y,
        true,
        next.status,
        botObj.room
      );

      // Occasional subtle ambient line only when solo & quiet (max 2 times so zero spam)
      const now = Date.now();
      const myRoom = api.getSelf().room || "lounge";
      if (
        api.getRealUserCount() <= 1 &&
        botObj.room === myRoom &&
        state.ambientChatterCount < 2 &&
        now - state.lastUserMsgAt > 28000 &&
        now - state.lastBotAnyReplyAt > 32000
      ) {
        state.ambientChatterCount += 1;
        state.lastBotAnyReplyAt = now;
        botObj.lastSpokeAt = now;
        const ambientLine =
          myRoom === "games"
            ? pickFresh(botObj, [
                "click mo lang any game table — g ako 1v1!",
                "bomb man or tetris? sabihin mo lang sa chat!",
              ])
            : pickFresh(botObj, [
                isHoliday()
                  ? "cozy ng christmas jazz vibes dito no?"
                  : "click mo lang games tab kung gusto mo mag-1v1!",
                "fun fact: pwede ka mag-share ng game link sa messenger para 2p agad",
              ]);
        api.npcSpeak(botObj.spec.id, ambientLine, true);
      }
    }, 9500);
  }

  function handleGameClosed(detail) {
    const api = lobby();
    if (!api || !detail || !detail.wasBot || api.getRealUserCount() > 1) return;
    const opp = String(detail.opponentName || "").toLowerCase();
    const botObj =
      (opp.includes("mochi") && state.activeBots.get("npc:mochi")) ||
      (opp.includes("pixel") && state.activeBots.get("npc:pixel")) ||
      Array.from(state.activeBots.values())[0];
    if (!botObj) return;

    scheduleReply(900, () => {
      if (!state.activeBots.has(botObj.spec.id) || api.getRealUserCount() > 1) return;
      const line = detail.hadResult
        ? pickFresh(botObj, [
            `gg ${selfName()}!! rematch ulit anytime`,
            `nice game sa ${detail.game}! g pa isa?`,
            `solid match haha, ibang game naman?`,
          ])
        : pickFresh(botObj, [
            `nice warmup sa ${detail.game}! sabihin mo lang pag rematch`,
            `g ulit anytime ${selfName()}!`,
          ]);
      api.npcSpeak(botObj.spec.id, line, true);
      api.npcReact(botObj.spec.id, "heart");
      botObj.lastSpokeAt = Date.now();
      state.lastBotAnyReplyAt = Date.now();
    });
  }

  function initLobbyBots() {
    const api = lobby();
    if (!api || state.started) return;
    state.started = true;

    api.onEnterLobby(() => {
      syncBotsToRealCrowd();
      startRoamLoop();
    });
    api.onPresenceUpdate(() => {
      syncBotsToRealCrowd();
    });
    api.onSelfChat(handleSelfChat);
    api.onSelfReaction(handleSelfReaction);
    api.onRoomChange(handleRoomChange);

    window.addEventListener("hngt:game-closed", (e) => {
      handleGameClosed(e && e.detail);
    });

    if (api.isEntered()) {
      syncBotsToRealCrowd();
      startRoamLoop();
    }
  }

  if (window.HngtLobby) {
    initLobbyBots();
  } else {
    window.addEventListener("DOMContentLoaded", initLobbyBots);
  }
})();
