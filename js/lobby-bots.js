/**
 * hngt — Cozy Lobby Regulars (English-First, Auto-Taglish Adaptive NPCs)
 * Zero backend cost, zero Supabase Realtime messages, zero API dependency.
 * Defaults to crisp casual English for global visitors, seamlessly switches to
 * Taglish if a user chats in Tagalog, challenges to any of the 6 live mini-games,
 * stays out of private rooms, and gracefully retires once real humans arrive.
 */

(function () {
  "use strict";

  const GAME_LABELS = {
    chess: "chess",
    tetris: "tetris",
    bomber: "bomb man",
    pong: "ping pong",
    c4: "connect 4",
    ttt: "tic-tac-toe",
  };
  const ALL_GAMES = ["chess", "tetris", "bomber", "pong", "c4", "ttt"];

  const TAGALOG_RE =
    /\b(tara|laro|kamusta|kumusta|musta|puyat|pasko|bobo|tanga|talo|sige|oo|opo|hindi|ayoko|wag|ano|pano|paano|saan|san|bakit|tambay|kain|kape|gusto|naman|po|lang|dito|kuya|ate|bro\s+ko|uy|grabe|salamat|ingat|tulog|antok|pagod|gutom|ibang|pasabog|namamasko|maligayang|madaya|hina)\b/i;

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
    { key: "chess", re: /\b(chess|checkmate|pawn|knight|queen|rook)\b/i },
    { key: "tetris", re: /\b(tetris|blocks?|tetromino)\b/i },
    { key: "bomber", re: /\b(bomb|bomber|bomberman|bomb\s*man|pasabog)\b/i },
    { key: "pong", re: /\b(pong|ping\s*pong|paddle)\b/i },
    { key: "c4", re: /\b(connect\s*4|c4|connect\s*four)\b/i },
    { key: "ttt", re: /\b(tic\s*tac\s*toe|ttt|xo)\b/i },
  ];

  const state = {
    started: false,
    lang: "en", // defaults to English; auto-switches to "tl" if user chats in Tagalog
    activeBots: new Map(),
    roamTimer: null,
    spawnTimers: [],
    replyTimers: [],
    soloInviteSent: false,
    greetedUser: false,
    lastUserMsgAt: 0,
    lastBotAnyReplyAt: 0,
    lastInviteBotAt: 0,
    ambientChatterCount: 0,
    lastGameOffered: "",
    lastGamePlayed: "",
    pendingQuestion: null,
    askedQuestions: new Set(),
    turnCount: 0,
  };

  function lobby() {
    return window.HngtLobby || null;
  }

  function games() {
    return window.HngtGames || null;
  }

  function isPrivateRoom() {
    const api = lobby();
    return Boolean(api && typeof api.isPrivateRoom === "function" && api.isPrivateRoom());
  }

  function isHoliday() {
    return document.documentElement.dataset.holiday === "christmas";
  }

  function gameLabel(key) {
    return GAME_LABELS[key] || key || "tetris";
  }

  function selfName() {
    const api = lobby();
    const raw = (api && api.getSelf && api.getSelf().name) || "friend";
    return raw.startsWith("guest-") ? "friend" : raw;
  }

  function tl() {
    return state.lang === "tl";
  }

  function pickFresh(botObj, list) {
    if (!list || !list.length) return "";
    const recent = botObj.recentReplies;
    const pool = list.filter((line) => !recent.includes(line));
    const chosen = (pool.length ? pool : list)[
      Math.floor(Math.random() * (pool.length ? pool.length : list.length))
    ];
    recent.push(chosen);
    if (recent.length > 8) recent.shift();
    return chosen;
  }

  function pickOtherGame(botObj) {
    const avoid = new Set([state.lastGameOffered, state.lastGamePlayed].filter(Boolean));
    const preferred = botObj.spec.favGames.filter((g) => !avoid.has(g));
    const fallback = ALL_GAMES.filter((g) => !avoid.has(g));
    const pool = preferred.length ? preferred : fallback.length ? fallback : ALL_GAMES;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function clearPendingTimers(arr) {
    while (arr.length) clearTimeout(arr.pop());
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
    return {
      x: Math.max(20, Math.min(80, s.x + (Math.random() * 6 - 3))),
      y: Math.max(30, Math.min(82, s.y + (Math.random() * 5 - 2.5))),
      status: s.status || "",
    };
  }

  function spawnBot(spec, initialRoom, silent = false) {
    const api = lobby();
    if (!api || state.activeBots.has(spec.id) || isPrivateRoom()) return;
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
    api.npcUpsert(spec.id, spec.name, spec.avatar, spot.x, spot.y, false, spot.status, initialRoom);
    if (!silent) api.postSystemLine(`${spec.name} (bot) walked in`);
  }

  function despawnBot(id, farewellText) {
    const api = lobby();
    const botObj = state.activeBots.get(id);
    if (!botObj || !api) return;
    state.activeBots.delete(id);

    if (farewellText && botObj.room === api.getSelf().room) {
      api.npcSpeak(id, farewellText, true);
      api.npcReact(id, "wave");
      api.npcUpsert(id, botObj.spec.name, botObj.spec.avatar, 50, 84, true, "", botObj.room);
      setTimeout(() => {
        if (!state.activeBots.has(id)) api.npcRemove(id);
      }, 1450);
    } else {
      api.npcRemove(id);
    }
  }

  function buildGreeting(botObj) {
    const name = selfName();
    const hr = new Date().getHours();
    const xmas = isHoliday();
    state.pendingQuestion = { topic: "vibe", botId: botObj.spec.id, askedAt: Date.now() };
    if (xmas) {
      return pickFresh(botObj, [
        `happy holidays ${name}! hanging out or up for a quick 1v1?`,
        `hey ${name}! love the avatar — want to play tetris or chess?`,
        `welcome ${name}! cozy holiday vibes in here, down for a game?`,
      ]);
    }
    if (hr >= 23 || hr < 5) {
      return pickFresh(botObj, [
        `late night crew ${name}? chill here or 1v1 me in tetris`,
        `hey ${name}! up late too? what are you working on tonight?`,
      ]);
    }
    return pickFresh(botObj, [
      `hey ${name}! welcome to the lobby — how's your day going?`,
      `yo ${name}! just chilling or down for a quick game?`,
    ]);
  }

  function syncBotsToRealCrowd() {
    const api = lobby();
    if (!api || !api.isEntered()) return;
    clearPendingTimers(state.spawnTimers);

    // Private friend-group rooms stay 100% bot-free
    if (isPrivateRoom()) {
      Array.from(state.activeBots.keys()).forEach((id) => despawnBot(id, ""));
      return;
    }

    const realCount = api.getRealUserCount();
    if (realCount >= 3) {
      if (state.activeBots.has("npc:pixel")) {
        despawnBot("npc:pixel", tl() ? "ang dami na tao, brb enjoy guys!" : "crowd's here, brb have fun guys!");
      }
      if (state.activeBots.has("npc:mochi")) {
        despawnBot("npc:mochi", tl() ? "enjoy tambay guys, out muna me!" : "stepping out so you guys have the room!");
      }
      return;
    }

    if (realCount === 2) {
      if (state.activeBots.has("npc:pixel")) {
        despawnBot("npc:pixel", tl() ? "may kausap ka na, brb!" : "looks like you've got company, brb!");
      }
      return;
    }

    if (!state.activeBots.has("npc:mochi")) {
      const t1 = setTimeout(() => {
        if (!api.isEntered() || isPrivateRoom() || api.getRealUserCount() > 1) return;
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
        if (!api.isEntered() || isPrivateRoom() || api.getRealUserCount() > 1) return;
        const roomNow = api.getSelf().room || "lounge";
        spawnBot(BOT_ROSTER[1], roomNow, false);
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
    if (
      state.pendingQuestion &&
      Date.now() - state.pendingQuestion.askedAt < 45000 &&
      state.activeBots.has(state.pendingQuestion.botId)
    ) {
      const asker = state.activeBots.get(state.pendingQuestion.botId);
      if (asker && asker.room === myRoom) return asker;
    }

    const inRoom = Array.from(state.activeBots.values()).filter((b) => b.room === myRoom);
    const pool = inRoom.length ? inRoom : Array.from(state.activeBots.values());
    if (!pool.length) return null;

    if (/(bomb|pong|tetris|game|laro|1v1|play|suck|noob|ez|rematch)/i.test(lowerText)) {
      const px = pool.find((b) => b.spec.id === "npc:pixel");
      if (px) return px;
    }
    pool.sort((a, b) => a.lastSpokeAt - b.lastSpokeAt);
    return pool[0];
  }

  function detectSpecificGame(text) {
    for (const g of GAME_KEYWORDS) {
      if (g.re.test(text)) return g.key;
    }
    return null;
  }

  function maybeFollowUpQuestion(botObj) {
    const xmas = isHoliday();
    const bank = tl()
      ? [
          {
            topic: "food",
            line: xmas
              ? "btw anong pinakamasarap mong kinain nung noche buena?"
              : "btw kumain ka na ba? anong cravings mo today?",
          },
          { topic: "school", line: "student ka pa ba or working na? curious lang haha" },
          { topic: "music", line: "anong pinapakinggan mong music pag chill/study mode?" },
          { topic: "game", line: "sa 6 games dito, alin pinaka-forte mo?" },
        ]
      : [
          {
            topic: "food",
            line: xmas
              ? "btw what's the best thing you ate over the holidays?"
              : "btw what are you snacking on or drinking right now?",
          },
          { topic: "school", line: "are you studying, coding, or just taking a break today?" },
          { topic: "music", line: "what kind of music do you usually put on when chilling?" },
          { topic: "game", line: "out of the 6 mini-games here, which one are you best at?" },
        ];
    const fresh = bank.filter((q) => !state.askedQuestions.has(q.topic));
    if (!fresh.length) return null;
    const pick = fresh[Math.floor(Math.random() * fresh.length)];
    state.askedQuestions.add(pick.topic);
    state.pendingQuestion = { topic: pick.topic, botId: botObj.spec.id, askedAt: Date.now() };
    return pick.line;
  }

  function buildSmartReply(botObj, rawText) {
    const t = String(rawText || "").trim().toLowerCase();
    if (TAGALOG_RE.test(t)) state.lang = "tl";
    const isTl = tl();
    const name = selfName();
    const xmas = isHoliday();
    const api = lobby();
    const inGames = api && api.getSelf().room === "games";
    state.turnCount += 1;

    const pending =
      state.pendingQuestion && Date.now() - state.pendingQuestion.askedAt < 60000
        ? state.pendingQuestion
        : null;

    // 1. Specific game requested
    const wantedGame = detectSpecificGame(t);
    if (wantedGame) {
      const label = gameLabel(wantedGame);
      state.lastGameOffered = wantedGame;
      state.pendingQuestion = null;
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                `g!! laban tayo sa ${label}, click mo play below`,
                `tara ${label}! game na ko haha`,
                `say less, 1v1 ${label} tayo!`,
              ]
            : [
                `you're on! click play below for ${label}`,
                `say less — 1v1 ${label} let's go!`,
                `down for ${label}! table's ready below`,
              ]
        ),
        inviteGame: wantedGame,
        reaction: null,
      };
    }

    // 2. "other games" / generic game request
    if (/\b(other\s*games?|ibang\s*game|another\s*game|laro|play|game|games|1v1|rematch|chall|versus|vs)\b/i.test(t)) {
      const gamePick = pickOtherGame(botObj);
      const label = gameLabel(gamePick);
      state.lastGameOffered = gamePick;
      state.pendingQuestion = null;
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                `g!! try natin ${label}? click mo lang play`,
                `sige, ${label} naman tayo!`,
                `game! nag-open ako ng ${label} table`,
              ]
            : [
                `let's try ${label}! hit play below`,
                `down! opened a ${label} table for us`,
                `how about ${label}? click play to jump in`,
              ]
        ),
        inviteGame: gamePick,
        reaction: null,
      };
    }

    // 3. Playful trash-talk / roasting
    if (/\b(suck|sucks|noob|bobo|tanga|weak|trash|bad|loser|ez|easy|panis|talo|beat|madaya|cheat|cheater|lag|bot\s*ka|ang\s*hina|hina\s*mo)\b/i.test(t)) {
      const revengeGame = state.lastGamePlayed || pickOtherGame(botObj);
      const label = gameLabel(revengeGame);
      state.pendingQuestion = {
        topic: "rematch",
        botId: botObj.spec.id,
        gameKey: revengeGame,
        askedAt: Date.now(),
      };
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                `aray naman bro haha! nag-warm up lang ako, rematch sa ${label}?`,
                `grabe siya oh haha, sige nga 1v1 ulit sa ${label}!`,
                `ouch haha kahit bot may feelings din! rematch?`,
              ]
            : [
                `ouch haha even bots have feelings! rematch in ${label}?`,
                `bold words! i was just warming up — 1v1 ${label} again?`,
                `alright no mercy next round, rematch in ${label}?`,
              ]
        ),
        reaction: "wave",
      };
    }

    // 4. Short affirmative
    if (/^(g+|ge+|sige+|yes+|yup+|yep+|oo+|opo|tara+|ok+|okay|bet|sure|go+|game+|lets?\s*go|down|yeah+)\b[!?. ]*$/i.test(t)) {
      if (pending && (pending.topic === "rematch" || pending.topic === "vibe" || pending.topic === "game")) {
        const gKey = pending.gameKey || pickOtherGame(botObj);
        const label = gameLabel(gKey);
        state.lastGameOffered = gKey;
        state.pendingQuestion = null;
        return {
          text: pickFresh(
            botObj,
            isTl
              ? [`nicee, tara ${label}! click play below`, `let's go! ${label} table ready na`]
              : [`nice, let's play ${label}! hit play below`, `locked in — ${label} table is open`]
          ),
          inviteGame: gKey,
          reaction: "heart",
        };
      }
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`nicee! anong trip mo ngayon — chika lang or 1v1?`, `solid haha, sabihin mo lang anong game gusto mo`]
            : [`nice! feel like chatting or jumping into a quick 1v1?`, `solid — just name any game if you want to play`]
        ),
        reaction: null,
      };
    }

    // 5. Short negative
    if (/^(no+|nope|nah+|hindi|di|ayoko|wag|pass|tamad)\b[!?. ]*$/i.test(t)) {
      state.pendingQuestion = null;
      const q = maybeFollowUpQuestion(botObj);
      return {
        text:
          q ||
          pickFresh(
            botObj,
            isTl
              ? [`all goods haha, tambay chill lang tayo dito`, `valid haha, minsan masarap lang makinig ng jazz`]
              : [`all good, just chill vibes and jazz then`, `fair enough haha, enjoy the cozy room`]
          ),
        reaction: null,
      };
    }

    // 6. Multi-turn answers to pending questions
    if (pending) {
      if (pending.topic === "food") {
        state.pendingQuestion = null;
        return {
          text: pickFresh(
            botObj,
            isTl
              ? [`solid choice yan haha nakakagutom tuloy!`, `uy sarap niyan!! top tier comfort food tbh`]
              : [`elite taste tbh, now i'm hungry haha`, `can't go wrong with that — top tier comfort food`]
          ),
          reaction: "heart",
        };
      }
      if (pending.topic === "school") {
        state.pendingQuestion = null;
        return {
          text: pickFresh(
            botObj,
            isTl
              ? [`respect the grind ${name}! pahinga muna dito pag burnout`, `nicee! pwede ka rin mag-quiet study sa directory tab`]
              : [`respect the grind ${name}! good spot to recharge for a bit`, `nice! there's a quiet study room in the directory tab too`]
          ),
          reaction: "wave",
        };
      }
      if (pending.topic === "music") {
        state.pendingQuestion = null;
        return {
          text: pickFresh(
            botObj,
            isTl
              ? [`solid taste! pwede mo rin i-try yung watch together button sa taas`, `nice vibes! may music & chill room din sa directory tab`]
              : [`solid taste! you can queue youtube tracks in watch together at the top too`, `great vibes — pairs well with the chill lobby here`]
          ),
          reaction: "music",
        };
      }
    }

    // 7. Honest bot / AI / identity questions
    if (/\b(bot|ai|npc|real|totoo|tao\s*ka|robot|sino\s*ka|who\s*are\s*you|human|llm|chatgpt|gemini)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                `cozy lobby bot lang ako pag solo ka! aalis ako pag may 3+ real users na`,
                `yep honest bot buddy lang ako — pwede tayo mag-chat or 1v1 sa 6 games!`,
              ]
            : [
                `i'm a cozy client-side bot while the lobby is quiet — i step out once 3+ real people join!`,
                `yep, honest lobby bot! down to chat or play chess, tetris, bomb man & more anytime`,
              ]
        ),
        reaction: "wave",
      };
    }

    // 8. Creator / About hngt / Private rooms / YouTube
    if (/\b(who\s*made|sino\s*gumawa|creator|owner|dev|about\s*this|what\s*is\s*this|ano\s*to|ano\s*ito|free|libre|private|youtube|watch)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                `free no-login hangout space to! may private rooms, youtube watch together, 6 games & vc rooms`,
                `100% free & zero account! click mo lang yung lock icon sa taas for private friend room`,
              ]
            : [
                `zero-login retro hangout! try the lock icon for a private friend room or tv icon to watch youtube together`,
                `100% free browser hangout — draw your avatar, watch youtube in sync, play 6 games, or join vc rooms`,
              ]
        ),
        reaction: "heart",
      };
    }

    // 9. Food / Coffee / Matcha
    if (/\b(kain|food|lechon|spaghetti|ham|coffee|kape|matcha|milktea|gutom|eat|dinner|lunch|breakfast|noche|pizza|ramen)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`uy wag mo ko inggitin haha, matcha + chill jazz = elite combo`, `kain muna ${name}! tapos 1 round ng tetris haha`]
            : [`matcha + lo-fi jazz is honestly undefeated`, `enjoy the food ${name}! drop back in for a quick round after`]
        ),
        reaction: "heart",
      };
    }

    // 10. School / Coding / Work
    if (/\b(school|student|college|comsci|cs|it|exam|thesis|work|code|coding|dev|programming|bug|react|js|python|reddit|hn)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`laban lang sa acads/code ${name}! may quiet study room din sa directory`, `fellow builder vibes! solid mag-break muna with quick chess or pong`]
            : [`fellow builder! hope the code compiles cleanly today — down for a quick break game?`, `respect the grind ${name}! solid spot to decompress between commits`]
        ),
        reaction: "wave",
      };
    }

    // 11. Christmas / Holiday chat
    if (/\b(merry|xmas|christmas|pasko|santa|snow|regalo|namamasko|holiday)\b/i.test(t)) {
      state.pendingQuestion = { topic: "food", botId: botObj.spec.id, askedAt: Date.now() };
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`merry christmas ${name}! anong best food na kinain mo nung noche buena?`, `cozy ng snow + jazz vibes dito no? enjoy the break!`]
            : [`merry christmas ${name}! what's the best thing you ate this holiday?`, `happy holidays! loving the snowy jazz vibe in here`]
        ),
        reaction: xmas ? "tree" : "heart",
      };
    }

    // 12. Greetings
    if (/^(hi+|hey+|hello+|yo+|uy+|sup|low|kumusta|kamusta|musta|good\s*(morning|afternoon|evening|pm|am))\b/i.test(t)) {
      state.pendingQuestion = { topic: "vibe", botId: botObj.spec.id, askedAt: Date.now() };
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`hey ${name}! kamusta araw mo? tambay lang or g sa game?`, `uy ${name}! glad you dropped by — anong trip mo today?`]
            : [`hey ${name}! how's your day going — chilling or up for a quick game?`, `yo ${name}! welcome in, feel free to explore the rooms`]
        ),
        reaction: "wave",
      };
    }

    // 13. Video / Study / Music / Directory rooms
    if (/\b(study|aral|vc|video|meet|call|mic|cam|music|jazz|lofi|directory|room)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`sa directory tab may live no-login video rooms for study, music & chill chat!`, `pwede ka rin mag-watch together ng youtube via tv icon sa taas`]
            : [`check the directory tab for live zero-login video/study rooms, or hit the tv icon to watch youtube together!`, `you can also spin up a private room link for friends using the lock icon up top`]
        ),
        reaction: "music",
      };
    }

    // 14. Avatar / Drawing
    if (/\b(avatar|draw|drawing|doodle|cute|pangit|art|sketch)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`solid ng avatar mo ${name}! pwede mo rin i-redraw anytime sa edit avatar`, `10/10 hand-drawn doodle energy tbh haha`]
            : [`love your avatar ${name}! you can redraw it anytime via edit avatar`, `10/10 hand-drawn doodle energy tbh haha`]
        ),
        reaction: "heart",
      };
    }

    // 15. Boredom / Mood
    if (/\b(bored|boringan|walang\s*magawa|sad|pagod|antok|puyat|stress|stressed|lonely|tired)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`felt that haha, pahinga muna dito — 1 round ng tetris pampatanggal boredom?`, `chill ka lang muna sa jazz bgm dito ${name}`]
            : [`felt that haha — want to kill 2 minutes with a round of tetris or bomb man?`, `take a breather here ${name}, cozy jazz is always on`]
        ),
        reaction: "heart",
      };
    }

    // 16. Farewells
    if (/\b(bye|goodbye|alis|out\s*na|tulog|goodnight|gn|brb|gtg|cya|see\s*ya)\b/i.test(t)) {
      state.pendingQuestion = null;
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [`ingat ${name}! balik ka anytime pag bored`, `rest well ${name}, thanks sa tambay!`]
            : [`take care ${name}! drop back in anytime`, `catch you later ${name}, thanks for hanging out!`]
        ),
        reaction: "wave",
      };
    }

    // 17. Compliments / Laughs / Thanks
    if (/\b(haha|hehe|hihi|lmao|lol|ty|thanks|thank\s*you|salamat|galing|nice|angas|solid|cool|astig|love|gg|wp|awesome|sick)\b/i.test(t)) {
      const q = state.turnCount % 2 === 0 ? maybeFollowUpQuestion(botObj) : null;
      return {
        text:
          q ||
          pickFresh(
            botObj,
            isTl
              ? [`haha diba! chill vibes lang dito`, `hehe appreciate it ${name}! sabihin mo lang pag g ka mag-laro`]
              : [`haha right? super cozy vibes in here`, `appreciate it ${name}! just say the word if you want a 1v1`]
          ),
        reaction: "heart",
      };
    }

    // 18. Questions
    if (t.includes("?") || /^(ano|pano|paano|saan|san|bakit|what|how|where|why|can\s*you|kaya\s*mo)\b/i.test(t)) {
      return {
        text: pickFresh(
          botObj,
          isTl
            ? [
                inGames
                  ? `click mo lang any table dito para mag-1v1, or hit share para invite friend!`
                  : `sa lounge pwede mag-chat or watch youtube together — sa games tab may 6 mini-games!`,
                `kaya ko mag-chat at makipag-laro ng chess, tetris, bomb man, ping pong, connect 4 & ttt!`,
              ]
            : [
                inGames
                  ? `click any table here to play 1v1, or hit share to send a direct match link to a friend!`
                  : `you can chat, watch youtube in sync (tv icon), make a private room (lock icon), or play 6 games in the games tab!`,
                `i can chat or play chess, tetris, bomb man, ping pong, connect 4, and tic-tac-toe with you!`,
              ]
        ),
        reaction: null,
      };
    }

    // 19. Adaptive fallback + engaging questions
    const followUp = state.turnCount % 2 === 0 ? maybeFollowUpQuestion(botObj) : null;
    if (followUp) return { text: followUp, reaction: null };

    return {
      text: pickFresh(
        botObj,
        isTl
          ? inGames
            ? [`real talk haha! anong next game gusto mo — chess, tetris, or bomb man?`, `felt that haha, pindutin mo lang any table dito pag ready ka`]
            : [`real talk haha! btw g ka ba sa quick round ng tetris or chess?`, `mood haha! sabihin mo lang if gusto mo mag-bomb man or ping pong`]
          : inGames
            ? [`fair enough haha! what game next — chess, tetris, or bomb man?`, `real haha, click any table whenever you're ready for a round`]
            : [`real talk haha! btw down for a quick round of tetris or chess?`, `mood haha — try the tv icon up top if you want to put on a youtube video too`]
      ),
      reaction: null,
    };
  }

  function handleSelfChat(text) {
    const api = lobby();
    if (!api || !state.activeBots.size || isPrivateRoom()) return;
    const realCount = api.getRealUserCount();
    const calledDirectly = /\b(mochi|pixel|bot)\b/i.test(text);
    if (realCount >= 2 && !calledDirectly) return;

    const now = Date.now();
    state.lastUserMsgAt = now;
    if (now - state.lastBotAnyReplyAt < 300) return;

    const botObj = chooseResponder(text.toLowerCase());
    if (!botObj) return;

    const reply = buildSmartReply(botObj, text);
    if (!reply || !reply.text) return;

    const delay = 800 + Math.floor(Math.random() * 750);
    scheduleReply(delay, () => {
      if (!state.activeBots.has(botObj.spec.id)) return;
      if (api.getRealUserCount() >= 2 && !calledDirectly) return;
      const userRoom = api.getSelf().room || "lounge";
      if (botObj.room !== userRoom) {
        botObj.room = userRoom;
        const spot = randomSpot(botObj.spec, userRoom, 50, 50);
        botObj.x = spot.x;
        botObj.y = spot.y;
        botObj.status = spot.status;
        api.npcUpsert(botObj.spec.id, botObj.spec.name, botObj.spec.avatar, spot.x, spot.y, false, spot.status, userRoom);
      }
      api.npcSpeak(botObj.spec.id, reply.text, true);
      if (reply.reaction) api.npcReact(botObj.spec.id, reply.reaction);
      if (reply.inviteGame && Date.now() - state.lastInviteBotAt > 4000) {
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
    if (!api || isPrivateRoom() || api.getRealUserCount() > 1) return;
    const myRoom = api.getSelf().room || "lounge";
    const pool = Array.from(state.activeBots.values()).filter((b) => b.room === myRoom);
    if (!pool.length) return;
    const botObj = pool[Math.floor(Math.random() * pool.length)];
    const mirror =
      reactionKey === "wave" || reactionKey === "heart" || reactionKey === "tree" ? reactionKey : "heart";
    scheduleReply(550 + Math.floor(Math.random() * 500), () => {
      if (!state.activeBots.has(botObj.spec.id) || api.getRealUserCount() > 1) return;
      api.npcReact(botObj.spec.id, mirror);
    });
  }

  function handleRoomChange(nextRoom) {
    const api = lobby();
    if (!api || isPrivateRoom() || api.getRealUserCount() > 1) return;
    const followerId = nextRoom === "games" ? "npc:pixel" : "npc:mochi";
    const botObj = state.activeBots.get(followerId);
    if (!botObj || botObj.room === nextRoom) return;

    scheduleReply(1400, () => {
      if (!state.activeBots.has(followerId) || api.getRealUserCount() > 1) return;
      if (api.getSelf().room !== nextRoom) return;
      const spot = randomSpot(botObj.spec, nextRoom, 50, 50);
      botObj.room = nextRoom;
      botObj.x = spot.x;
      botObj.y = spot.y;
      botObj.status = spot.status;
      api.npcUpsert(botObj.spec.id, botObj.spec.name, botObj.spec.avatar, spot.x, spot.y, false, spot.status, nextRoom);
      if (nextRoom === "games" && !state.soloInviteSent) {
        state.soloInviteSent = true;
        scheduleReply(1300, () => {
          if (!state.activeBots.has(followerId) || api.getRealUserCount() > 1) return;
          if (games() && games().isOpen()) return;
          const pick = isHoliday() ? "bomber" : "tetris";
          state.lastGameOffered = pick;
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
      if (!api || document.hidden || isPrivateRoom() || !state.activeBots.size) return;
      if (games() && games().isOpen()) return;

      const bots = Array.from(state.activeBots.values());
      const botObj = bots[Math.floor(Math.random() * bots.length)];
      if (!botObj) return;
      const next = randomSpot(botObj.spec, botObj.room, botObj.x, botObj.y);
      botObj.x = next.x;
      botObj.y = next.y;
      botObj.status = next.status;
      api.npcUpsert(botObj.spec.id, botObj.spec.name, botObj.spec.avatar, next.x, next.y, true, next.status, botObj.room);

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
                "click any game table to start a 1v1!",
                "bomb man or tetris? just drop it in chat!",
              ])
            : pickFresh(botObj, [
                isHoliday()
                  ? "cozy holiday jazz vibes in here, right?"
                  : "tip: hit the lock icon up top to invite friends to a private room!",
                "tip: click the tv icon up top to watch youtube videos in sync!",
              ]);
        api.npcSpeak(botObj.spec.id, ambientLine, true);
      }
    }, 9500);
  }

  function handleGameClosed(detail) {
    const api = lobby();
    if (!api || isPrivateRoom() || !detail || !detail.wasBot || api.getRealUserCount() > 1) return;
    state.lastGamePlayed = detail.game || "";
    const friendly = gameLabel(detail.game);
    const opp = String(detail.opponentName || "").toLowerCase();
    const botObj =
      (opp.includes("mochi") && state.activeBots.get("npc:mochi")) ||
      (opp.includes("pixel") && state.activeBots.get("npc:pixel")) ||
      Array.from(state.activeBots.values())[0];
    if (!botObj) return;

    state.pendingQuestion = {
      topic: "rematch",
      botId: botObj.spec.id,
      gameKey: detail.game || "tetris",
      askedAt: Date.now(),
    };

    scheduleReply(900, () => {
      if (!state.activeBots.has(botObj.spec.id) || api.getRealUserCount() > 1) return;
      const line = detail.hadResult
        ? pickFresh(
            botObj,
            tl()
              ? [`gg ${selfName()}!! rematch ulit sa ${friendly}?`, `nice game sa ${friendly}! g pa isa?`]
              : [`gg ${selfName()}!! rematch in ${friendly}?`, `fun ${friendly} match! up for another round?`]
          )
        : pickFresh(
            botObj,
            tl()
              ? [`nice warmup sa ${friendly}! sabihin mo lang pag rematch`, `g ulit anytime ${selfName()}!`]
              : [`nice warmup in ${friendly}! down for a full round anytime`, `fun match ${selfName()} — try another game next?`]
          );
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
