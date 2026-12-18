/**
 * OpenRoom — Application Controller
 * Handles client-side directory interactions, Supabase active room queries,
 * automated Google Meet creation, category filtering, search, and deletion controls.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  // Application State
  const state = {
    rooms: [],
    roomPresence: {},
    selectedCategory: "all",
    searchQuery: "",
    sortBy: "newest",
    isLoading: true,
  };

  // Consolidate empty duplicate evergreen rooms (10 -> 4, one per category) to concentrate live traffic
  const SECONDARY_EVERGREEN_TITLES = new Set([
    "late night cram",
    "ship & chill",
    "say hi",
    "random talk",
    "co-op lobby",
    "coffee & chat",
  ]);

  // Concise 1-line vibe prompts for the 4 primary evergreen rooms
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

  // Category-aware 1-click prompt suggestions (all <= 30 chars)
  const CATEGORY_PROMPTS = {
    "Study Together": [
      "mic off, cam optional, lock in",
      "pomodoro 50/10 — silent study",
      "cramming deadlines together",
    ],
    "Music & Chill": [
      "sharing playlists & chill",
      "lo-fi / opm listening party",
      "drop a song & vibe with us",
    ],
    Gaming: [
      "looking for a duo right now",
      "casual co-op, chill comms",
      "quick match — anyone down?",
    ],
    "Casual Chat": [
      "drop in, say hi, no pressure",
      "study break — come yap",
      "late night thoughts & chill",
    ],
  };

  // DOM Elements
  const meetGrid = document.getElementById("meetGrid");
  const meetCountBadge = document.getElementById("meetCountBadge");
  const categoryFilterBar = document.getElementById("categoryFilterBar");
  const meetSearchInput = document.getElementById("meetSearchInput");
  const searchActionBtn = document.getElementById("searchActionBtn");
  const createmeetModal = document.getElementById("createmeetModal");
  const createmeetForm = document.getElementById("createmeetForm");
  const modalCloseDot = document.getElementById("modalCloseDot");
  const modalCancelBtn = document.getElementById("modalCancelBtn");
  const navCreatemeetLink = document.getElementById("navCreatemeetLink");
  const heroCreatemeetBtn = document.getElementById("heroCreatemeetBtn");
  const directoryCreateBtn = document.getElementById("directoryCreateBtn");

  const publishSuccessModal = document.getElementById("publishSuccessModal");
  const successCloseDot = document.getElementById("successCloseDot");
  const successDoneBtn = document.getElementById("successDoneBtn");
  const copyManagementKeyBtn = document.getElementById("copyManagementKeyBtn");
  const successManagementUrlInput = document.getElementById(
    "successManagementUrlInput",
  );
  const copyFeedbackText = document.getElementById("copyFeedbackText");
  const publishFormErrors = document.getElementById("publishFormErrors");
  const modalPublishBtn = document.getElementById("modalPublishBtn");

  const meetPlatformSelect = document.getElementById("meetPlatformSelect");
  const platformPanelTalky = document.getElementById("platformPanelTalky");
  const platformPanelGoogle = document.getElementById("platformPanelGoogle");
  const platformPanelManual = document.getElementById("platformPanelManual");

  // =========================================================================
  // Data Loading & Normalization
  // =========================================================================

  function calculateFreshness(createdAtIso, expiresAtIso) {
    const now = Date.now();
    const createdTime = new Date(createdAtIso).getTime();
    const expiresTime = new Date(expiresAtIso).getTime();

    const postedMinutesAgo = Math.max(
      1,
      Math.round((now - createdTime) / 60000),
    );
    const expiresInMinutes = Math.max(
      0,
      Math.round((expiresTime - now) / 60000),
    );

    let freshness = "active";
    if (postedMinutesAgo <= 10) {
      freshness = "new";
    } else if (expiresInMinutes <= 15) {
      freshness = "expiring";
    }

    return { postedMinutesAgo, expiresInMinutes, freshness };
  }

  async function loadActiveRooms() {
    state.isLoading = true;
    try {
      if (
        window.OpenRoomDB &&
        typeof window.OpenRoomDB.fetchActiveRooms === "function"
      ) {
        const { data, error } = await window.OpenRoomDB.fetchActiveRooms();
        if (!error && Array.isArray(data)) {
          const now = Date.now();
          state.rooms = data
            .filter((r) => new Date(r.expires_at).getTime() > now)
            .map((r) => {
              const meta = calculateFreshness(r.created_at, r.expires_at);
              const rawTitle = r.title || "";
              const normCategory = normalizeRoomCategory(r.category);
              const displayTitle =
                !r.description &&
                rawTitle.trim().toLowerCase() === "coding sesh"
                  ? "music & chill"
                  : rawTitle;
              return {
                id: r.id,
                title: displayTitle,
                category: normCategory,
                description: (r.description || "").trim(),
                meetUrl: r.is_locked ? null : r.meet_url,
                isLocked: Boolean(r.is_locked),
                createdAt: r.created_at,
                expiresAt: r.expires_at,
                joinCount: Number(r.join_count) || 0,
                postedMinutesAgo: meta.postedMinutesAgo,
                expiresInMinutes: meta.expiresInMinutes,
                freshness: meta.freshness,
              };
            });
        } else {
          state.rooms = [];
        }
      } else {
        state.rooms = [];
      }
    } catch (err) {
      console.warn("Could not load rooms from Supabase:", err);
      state.rooms = [];
    } finally {
      state.isLoading = false;
      renderRooms();
    }
  }

  // =========================================================================
  // Rendering Helpers (Direction 2: Apple Bevel Micro-Tabs & Stamps)
  // =========================================================================

  function getFreshnessLabel(freshness) {
    switch (freshness) {
      case "new":
        return '<span class="freshness-stamp freshness-new">JUST STARTED</span>';
      case "expiring":
        return '<span class="freshness-stamp freshness-expiring">EXPIRING SOON</span>';
      case "active":
      default:
        return '<span class="freshness-stamp freshness-active">ACTIVE</span>';
    }
  }

  function escapeHTML(str) {
    if (!str) return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  const CARD_ICONS = {
    clock:
      '<svg class="meta-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
    timer:
      '<svg class="meta-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22h14"></path><path d="M5 2h14"></path><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"></path><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg>',
    share:
      '<svg class="card-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>',
    flag: '<svg class="card-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>',
    lock: '<svg class="private-lock-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>',
  };

  function getEmbeddedRoomSlug(url) {
    if (typeof url !== "string") return null;
    const hngtMatch = url.match(/\/room\?r=([a-z0-9][a-z0-9_-]{2,64})/i);
    if (hngtMatch) return hngtMatch[1].toLowerCase();
    const miroMatch = url.match(
      /^https:\/\/(hngt-meet\.onrender\.com|p2p\.mirotalk\.com)\/join\/([a-z0-9][a-z0-9_-]{1,64})/i,
    );
    if (miroMatch) return miroMatch[2].toLowerCase();
    return null;
  }

  function getRoomCapacity(room) {
    if (room.isLocked) {
      return {
        isEmbedded: false,
        isLocked: true,
        slug: null,
        count: 0,
        max: 8,
        isFull: false,
      };
    }
    const slug = getEmbeddedRoomSlug(room.meetUrl);
    if (slug) {
      const live = Math.max(0, Number(state.roomPresence[slug]) || 0);
      return {
        isEmbedded: true,
        isLocked: false,
        slug,
        count: Math.min(live, 8),
        max: 8,
        isFull: live >= 8,
      };
    }
    const isTalky =
      typeof room.meetUrl === "string" && room.meetUrl.includes("talky.io");
    const max = isTalky ? 6 : 100;
    const count = Math.max(0, Number(room.joinCount) || 0);
    return {
      isEmbedded: false,
      isLocked: false,
      slug: null,
      count,
      max,
      isFull: false,
    };
  }

  function getRoomLaunchHref(room) {
    if (room && room.isLocked) return "#";
    const slug = getEmbeddedRoomSlug(room ? room.meetUrl : null);
    if (slug) {
      return `room.html?r=${encodeURIComponent(slug)}&t=${encodeURIComponent(room.title || "")}&c=${encodeURIComponent(room.category || "")}`;
    }
    return (room && room.meetUrl) || "#";
  }

  function downloadStoryCard(room) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 1. Classic 2001 Mac OS X Pinstripe Background
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#e8e8e8";
    for (let y = 0; y < canvas.height; y += 6) {
      ctx.fillRect(0, y, canvas.width, 2);
    }

    // Helper: Rounded Rectangle
    function roundRect(x, y, w, h, r) {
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

    // 2. Centered Mac OS X Window
    const wx = 100;
    const wy = 560;
    const ww = 880;
    const wh = 760;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 20;
    roundRect(wx, wy, ww, wh, 18);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    roundRect(wx, wy, ww, wh, 18);
    ctx.strokeStyle = "#8f8f8f";
    ctx.lineWidth = 3;
    ctx.stroke();

    // 3. Titlebar
    ctx.save();
    roundRect(wx, wy, ww, wh, 18);
    ctx.clip();
    const tbGrad = ctx.createLinearGradient(0, wy, 0, wy + 76);
    tbGrad.addColorStop(0, "#f2f2f2");
    tbGrad.addColorStop(1, "#d4d4d4");
    ctx.fillStyle = tbGrad;
    ctx.fillRect(wx, wy, ww, 76);
    ctx.fillStyle = "#a8a8a8";
    ctx.fillRect(wx, wy + 76, ww, 2);

    // Aqua Traffic Lights
    const dots = [
      { x: wx + 42, color: "#ff5f57", stroke: "#d9433b" },
      { x: wx + 82, color: "#ffbd2e", stroke: "#d99b1a" },
      { x: wx + 122, color: "#28c940", stroke: "#1ea632" },
    ];
    dots.forEach((d) => {
      ctx.beginPath();
      ctx.arc(d.x, wy + 38, 12, 0, Math.PI * 2);
      ctx.fillStyle = d.color;
      ctx.fill();
      ctx.strokeStyle = d.stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    ctx.fillStyle = "#2d2d2d";
    ctx.font = "700 28px 'Lucida Grande', -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("hngt", wx + ww / 2, wy + 39);
    ctx.restore();

    // 4. Category Micro-Tab Badge
    const catText = (room.category || "MEET").toUpperCase();
    ctx.font = "700 24px 'Lucida Grande', -apple-system, sans-serif";
    const catW = ctx.measureText(catText).width + 52;
    const catX = wx + (ww - catW) / 2;
    const catY = wy + 170;
    roundRect(catX, catY, catW, 52, 8);
    ctx.fillStyle = "#f2f2f2";
    ctx.fill();
    ctx.strokeStyle = "#bdbdbd";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#333333";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(catText, wx + ww / 2, catY + 27);

    // 5. Room Title (Auto-fit)
    const titleText = room.title || "hangout room";
    let fontSize = 74;
    ctx.font = `800 ${fontSize}px 'Lucida Grande', -apple-system, sans-serif`;
    while (ctx.measureText(titleText).width > ww - 110 && fontSize > 42) {
      fontSize -= 4;
      ctx.font = `800 ${fontSize}px 'Lucida Grande', -apple-system, sans-serif`;
    }
    ctx.fillStyle = "#111111";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(titleText, wx + ww / 2, wy + 335);

    // 6. Status Pill (Live + Capacity)
    const cap = getRoomCapacity(room);
    const statusText =
      cap.count > 0 ? `LIVE NOW  •  ${cap.count}/${cap.max}` : "LIVE NOW";
    ctx.font = "700 24px 'Lucida Grande', -apple-system, sans-serif";
    const stW = ctx.measureText(statusText).width + 56;
    const stX = wx + (ww - stW) / 2;
    const stY = wy + 420;
    roundRect(stX, stY, stW, 50, 8);
    ctx.fillStyle = "#eef9ee";
    ctx.fill();
    ctx.strokeStyle = "#95d59c";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#1f7a32";
    ctx.fillText(statusText, wx + ww / 2, stY + 26);

    // 7. Glossy Blue Aqua Button
    const btnW = 360;
    const btnH = 84;
    const btnX = wx + (ww - btnW) / 2;
    const btnY = wy + 555;
    const btnGrad = ctx.createLinearGradient(0, btnY, 0, btnY + btnH);
    btnGrad.addColorStop(0, "#6fb4ff");
    btnGrad.addColorStop(0.5, "#2b7de9");
    btnGrad.addColorStop(0.52, "#1c6bd8");
    btnGrad.addColorStop(1, "#4d98f5");
    roundRect(btnX, btnY, btnW, btnH, 42);
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.strokeStyle = "#184ea0";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 32px 'Lucida Grande', -apple-system, sans-serif";
    ctx.fillText("Join Meeting", wx + ww / 2, btnY + btnH / 2 + 1);

    // 8. Footer Domain URL
    ctx.fillStyle = "#555555";
    ctx.font = "600 30px 'Lucida Grande', -apple-system, sans-serif";
    ctx.fillText("hangouttt.me", canvas.width / 2, wy + wh + 95);

    const slug =
      (room.title || "room")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "room";
    const link = document.createElement("a");
    link.download = `hngt-${slug}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  function renderRooms() {
    if (!meetGrid) return;

    // Filter by Category & hide empty duplicate evergreen rooms to concentrate traffic
    let filtered = state.rooms.filter((room) => {
      if (
        state.selectedCategory !== "all" &&
        room.category !== state.selectedCategory
      ) {
        return false;
      }
      const lowerTitle = (room.title || "").trim().toLowerCase();
      if (
        !room.description &&
        SECONDARY_EVERGREEN_TITLES.has(lowerTitle) &&
        getRoomCapacity(room).count === 0
      ) {
        return false;
      }
      return true;
    });

    // Filter by Search Query
    if (state.searchQuery.trim().length > 0) {
      const q = state.searchQuery.toLowerCase();
      filtered = filtered.filter((room) => {
        const lowerTitle = (room.title || "").trim().toLowerCase();
        const displayDesc =
          room.description || EVERGREEN_VIBE_PROMPTS[lowerTitle] || "";
        const titleMatch = room.title.toLowerCase().includes(q);
        const descMatch = displayDesc.toLowerCase().includes(q);
        const categoryMatch = room.category.toLowerCase().includes(q);
        return titleMatch || descMatch || categoryMatch;
      });
    }

    // Sort Filtered Rooms (float live-occupied rooms to the top by default)
    filtered = filtered.slice().sort((a, b) => {
      const capA = getRoomCapacity(a);
      const capB = getRoomCapacity(b);
      const liveA = capA.isEmbedded ? capA.count : 0;
      const liveB = capB.isEmbedded ? capB.count : 0;
      switch (state.sortBy) {
        case "most_joined":
          return (
            capB.count - capA.count ||
            (b.joinCount || 0) - (a.joinCount || 0) ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        case "ending_soon":
          return (
            new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime()
          );
        case "longest_left":
          return (
            new Date(b.expiresAt).getTime() - new Date(a.expiresAt).getTime()
          );
        case "newest":
        default:
          return (
            liveB - liveA ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
      }
    });

    // Update Room Counter
    if (meetCountBadge) {
      const count = filtered.length;
      meetCountBadge.textContent = `${count} ${count === 1 ? "room" : "rooms"} Available`;
    }

    // Empty State Handling
    if (filtered.length === 0) {
      meetGrid.innerHTML = `
        <div class="empty-state-card">
          <div class="window-dots">
            <span class="window-dot window-dot-yellow"></span>
          </div>
          <h3 class="empty-state-title">No Rooms Found</h3>
          <p class="empty-state-desc">
            There are currently no active Google Meet rooms matching your selection. 
          </p>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="aqua-button aqua-button-platinum" id="emptyResetFilterBtn">
              Reset Filters
            </button>
            <button type="button" class="aqua-button aqua-button-blue" id="emptyCreateBtn">
              Create a Room
            </button>
          </div>
        </div>
      `;

      const emptyReset = document.getElementById("emptyResetFilterBtn");
      const emptyCreate = document.getElementById("emptyCreateBtn");

      if (emptyReset) {
        emptyReset.addEventListener("click", () => {
          state.selectedCategory = "all";
          state.searchQuery = "";
          if (meetSearchInput) meetSearchInput.value = "";
          updateActiveCategoryTabs("all");
          renderRooms();
        });
      }

      if (emptyCreate) {
        emptyCreate.addEventListener("click", openModal);
      }

      return;
    }

    // Render Cards (Grounded Early-Web Directory Item with Micro-Tabs)
    const cardsHTML = filtered
      .map((room) => {
        const safeTitle = escapeHTML(room.title);
        const lowerTitle = (room.title || "").trim().toLowerCase();
        const displayDesc =
          room.description || EVERGREEN_VIBE_PROMPTS[lowerTitle] || "";
        const safeDesc = escapeHTML(displayDesc);
        const safeCat = escapeHTML(room.category);
        const safeUrl = escapeHTML(getRoomLaunchHref(room));
        const freshnessTag = getFreshnessLabel(room.freshness);
        const cap = getRoomCapacity(room);
        const isLiveRoom = cap.isEmbedded && cap.count > 0;
        let joinedBadge = "";
        if (room.isLocked) {
          joinedBadge = `<span class="joined-count-stamp is-private" title="Passcode required">${CARD_ICONS.lock}PRIVATE</span>`;
        } else if (isLiveRoom) {
          joinedBadge = `<span class="joined-count-stamp is-live${cap.isFull ? " is-full" : ""}" title="${cap.count} live inside right now"><span class="live-stamp-dot"></span>${cap.count}/${cap.max} LIVE</span>`;
        } else if (!cap.isEmbedded && cap.count > 0) {
          joinedBadge = `<span class="joined-count-stamp is-visits" title="Total join clicks">${cap.count} ${cap.count === 1 ? "VISIT" : "VISITS"}</span>`;
        }

        const joinButtonHtml = room.isLocked
          ? `<button
                type="button"
                class="aqua-button aqua-button-blue join-meeting-link"
                data-room-id="${room.id}"
                data-locked="true"
                aria-label="Unlock private meeting: ${safeTitle}"
              >
                Join Meeting
              </button>`
          : `<a
                href="${safeUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="aqua-button aqua-button-blue join-meeting-link"
                data-room-id="${room.id}"
                aria-label="Join meeting: ${safeTitle}"
              >
                Join Meeting
              </a>`;

        return `
        <article class="meet-card${isLiveRoom ? " is-live-room" : ""}" data-meet-id="${room.id}">
          <div class="meet-card-header">
            <span class="micro-tab-badge">${safeCat}</span>
            <div class="meet-card-badges">
              ${joinedBadge}
              ${freshnessTag}
            </div>
          </div>
          <h3 class="meet-card-title">${safeTitle}</h3>
          ${safeDesc ? `<p class="meet-card-desc">${safeDesc}</p>` : ""}
          <div class="meet-card-footer">
            <div class="meet-meta-group">
              <span class="meet-time-stamp" title="Posted ${room.postedMinutesAgo}m ago">${CARD_ICONS.clock}<span>${room.postedMinutesAgo}m ago</span></span>
              ${
                isLiveRoom
                  ? `<span class="meet-expiry-stamp is-live-active" title="Timer paused while people are inside">${CARD_ICONS.timer}<span>active</span></span>`
                  : `<span class="meet-expiry-stamp" title="Ends in ${room.expiresInMinutes}m">${CARD_ICONS.timer}<span>${room.expiresInMinutes}m left</span></span>`
              }
            </div>
            <div class="meet-action-group">
              <button
                type="button"
                class="card-icon-btn share-room-trigger"
                data-room-id="${room.id}"
                title="Share"
                aria-label="Share ${safeTitle}"
              >
                ${CARD_ICONS.share}
              </button>
              <button
                type="button"
                class="card-icon-btn report-room-trigger"
                data-room-id="${room.id}"
                data-room-title="${safeTitle}"
                title="Report"
                aria-label="Report ${safeTitle}"
              >
                ${CARD_ICONS.flag}
              </button>
              ${joinButtonHtml}
            </div>
          </div>
        </article>
      `;
      })
      .join("");

    meetGrid.innerHTML = cardsHTML;
  }

  // =========================================================================
  // Category Tab Handling
  // =========================================================================

  function updateActiveCategoryTabs(category) {
    const categoryButtons = document.querySelectorAll(".category-tab");
    categoryButtons.forEach((btn) => {
      if (btn.getAttribute("data-category") === category) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
  }

  function setupCategoryFiltering() {
    if (categoryFilterBar) {
      categoryFilterBar.addEventListener("click", (e) => {
        const btn = e.target.closest(".category-tab");
        if (!btn) return;
        const category = btn.getAttribute("data-category");
        state.selectedCategory = category;
        updateActiveCategoryTabs(category);
        renderRooms();
      });
    }
  }

  // =========================================================================
  // Search Handling
  // =========================================================================

  function setupSearch() {
    if (meetSearchInput) {
      meetSearchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderRooms();
      });

      meetSearchInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          meetSearchInput.value = "";
          state.searchQuery = "";
          renderRooms();
        }
      });
    }

    if (searchActionBtn) {
      searchActionBtn.addEventListener("click", () => {
        if (meetSearchInput) {
          state.searchQuery = meetSearchInput.value;
          renderRooms();
        }
      });
    }

    // Sort By Dropdown Controller
    const sortWrap = document.getElementById("sortDropdownWrap");
    const sortBtn = document.getElementById("sortDropdownBtn");
    const sortLabel = document.getElementById("sortDropdownLabel");
    const sortMenu = document.getElementById("sortDropdownMenu");

    const SORT_LABELS = {
      newest: "Sort: Newest",
      most_joined: "Sort: Most Joined",
      ending_soon: "Sort: Ending Soon",
      longest_left: "Sort: Most Time Left",
    };

    function closeSortDropdown() {
      if (!sortWrap) return;
      sortWrap.classList.remove("is-open");
      if (sortBtn) sortBtn.setAttribute("aria-expanded", "false");
    }

    if (sortBtn && sortWrap) {
      sortBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !sortWrap.classList.contains("is-open");
        sortWrap.classList.toggle("is-open", willOpen);
        sortBtn.setAttribute("aria-expanded", String(willOpen));
      });
    }

    if (sortMenu) {
      sortMenu.addEventListener("click", (e) => {
        const item = e.target.closest(".aqua-dropdown-item[data-sort]");
        if (!item) return;
        const sortVal = item.getAttribute("data-sort") || "newest";
        state.sortBy = sortVal;
        if (sortLabel) {
          sortLabel.textContent = SORT_LABELS[sortVal] || "Sort: Newest";
        }
        sortMenu
          .querySelectorAll(".aqua-dropdown-item[data-sort]")
          .forEach((opt) => {
            const selected = opt.getAttribute("data-sort") === sortVal;
            opt.classList.toggle("is-selected", selected);
            opt.setAttribute("aria-selected", String(selected));
          });
        closeSortDropdown();
        renderRooms();
      });
    }

    // Hero Split Button Dropdown Controller
    const heroSplitWrap = document.getElementById("heroSplitWrap");
    const heroSplitToggleBtn = document.getElementById("heroSplitToggleBtn");
    const heroSplitMenu = document.getElementById("heroSplitMenu");

    function closeHeroSplit() {
      if (!heroSplitWrap) return;
      heroSplitWrap.classList.remove("is-open");
      if (heroSplitToggleBtn) {
        heroSplitToggleBtn.setAttribute("aria-expanded", "false");
      }
    }

    if (heroSplitToggleBtn && heroSplitWrap) {
      heroSplitToggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !heroSplitWrap.classList.contains("is-open");
        closeSortDropdown();
        heroSplitWrap.classList.toggle("is-open", willOpen);
        heroSplitToggleBtn.setAttribute("aria-expanded", String(willOpen));
      });
    }

    if (heroSplitMenu) {
      heroSplitMenu.addEventListener("click", () => {
        closeHeroSplit();
      });
    }

    document.addEventListener("click", (e) => {
      if (sortWrap && !sortWrap.contains(e.target)) closeSortDropdown();
      if (heroSplitWrap && !heroSplitWrap.contains(e.target)) closeHeroSplit();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeSortDropdown();
        closeHeroSplit();
      }
    });
  }

  // =========================================================================
  // Modal & Form Controller
  // =========================================================================

  function clearModalHash() {
    if (window.location.hash) {
      window.history.replaceState(
        null,
        document.title,
        window.location.pathname + window.location.search,
      );
    }
  }

  function syncPlatformPanels() {
    const mode = meetPlatformSelect ? meetPlatformSelect.value : "embedded";
    if (platformPanelTalky) {
      platformPanelTalky.style.display =
        mode === "embedded" || mode === "talky" ? "flex" : "none";
    }
    if (platformPanelGoogle) {
      platformPanelGoogle.style.display =
        mode === "google_auto" ? "flex" : "none";
    }
    if (platformPanelManual) {
      platformPanelManual.style.display = mode === "manual" ? "flex" : "none";
    }
    if (modalPublishBtn && !modalPublishBtn.disabled) {
      if (mode === "manual") {
        modalPublishBtn.textContent = "Publish Room";
      } else if (mode === "google_auto") {
        modalPublishBtn.textContent = "Publish & Launch Meet";
      } else {
        modalPublishBtn.textContent = "Publish & Launch Room";
      }
    }
  }

  function syncPrivateToggle() {
    const toggle = document.getElementById("meetPrivateToggle");
    const group = document.getElementById("meetPasscodeGroup");
    const input = document.getElementById("meetPasscodeInput");
    const isPrivate = Boolean(toggle && toggle.checked);
    if (group) group.style.display = isPrivate ? "flex" : "none";
    if (input) {
      input.required = isPrivate;
      if (!isPrivate) input.value = "";
    }
  }

  function openModal() {
    if (!createmeetModal) return;
    if (publishFormErrors) publishFormErrors.style.display = "none";
    syncPlatformPanels();
    syncPrivateToggle();
    createmeetModal.classList.add("is-open");
    const firstInput = document.getElementById("meetTitleInput");
    if (firstInput) {
      setTimeout(() => firstInput.focus(), 100);
    }
  }

  function closeModal() {
    if (!createmeetModal) return;
    createmeetModal.classList.remove("is-open");
    if (publishFormErrors) publishFormErrors.style.display = "none";
    clearModalHash();
  }

  function openSuccessModal(
    roomData,
    managementUrl,
    durationMinutes,
    meetUrl,
    popupBlocked = false,
    passcode = null,
  ) {
    if (!publishSuccessModal) return;

    const summaryTitle = document.getElementById("successSummaryTitle");
    const summaryMeta = document.getElementById("successSummaryMeta");
    const successLaunchMeetBtn = document.getElementById(
      "successLaunchMeetBtn",
    );
    const successMeetDirectLink = document.getElementById(
      "successMeetDirectLink",
    );
    const successMeetLinkLabel = document.getElementById(
      "successMeetLinkLabel",
    );
    const successPasscodeRow = document.getElementById("successPasscodeRow");
    const successPasscodeValue = document.getElementById(
      "successPasscodeValue",
    );
    const popupBlockedNotice = document.getElementById("popupBlockedNotice");

    const isEmbedded = Boolean(getEmbeddedRoomSlug(meetUrl));
    const isTalky = typeof meetUrl === "string" && meetUrl.includes("talky.io");
    const launchHref = isEmbedded
      ? getRoomLaunchHref({
          meetUrl,
          title: roomData.title,
          category: roomData.category,
        })
      : meetUrl;

    if (summaryTitle) summaryTitle.textContent = roomData.title;
    const durationLabel =
      durationMinutes >= 60 && durationMinutes % 60 === 0
        ? `${durationMinutes / 60}h`
        : `${durationMinutes}m`;
    if (summaryMeta) {
      summaryMeta.textContent = `${roomData.category} • ${durationLabel} duration${passcode ? " • Private" : ""}`;
    }
    if (successPasscodeRow && successPasscodeValue) {
      if (passcode) {
        successPasscodeValue.textContent = passcode;
        successPasscodeRow.style.display = "flex";
      } else {
        successPasscodeValue.textContent = "";
        successPasscodeRow.style.display = "none";
      }
    }
    if (popupBlockedNotice) {
      popupBlockedNotice.style.display = popupBlocked ? "block" : "none";
    }
    if (successManagementUrlInput) {
      successManagementUrlInput.value = managementUrl;
    }
    if (copyFeedbackText) {
      copyFeedbackText.style.display = "none";
    }

    if (successMeetLinkLabel) {
      successMeetLinkLabel.textContent = isEmbedded
        ? "hngt Live Room:"
        : isTalky
          ? "Talky.io Room:"
          : "Google Meet Link:";
    }
    if (successLaunchMeetBtn && meetUrl) {
      successLaunchMeetBtn.href = launchHref;
      successLaunchMeetBtn.textContent = isEmbedded
        ? "Enter Live Room"
        : isTalky
          ? "Launch Talky Room"
          : "Launch Google Meet";
      // Prevent accidental duplicate tab when the room already auto-opened in a new tab
      successLaunchMeetBtn.style.display = popupBlocked ? "inline-flex" : "none";
    }
    if (successMeetDirectLink && meetUrl) {
      successMeetDirectLink.href = launchHref;
      successMeetDirectLink.textContent = meetUrl;
    }

    publishSuccessModal.classList.add("is-open");
  }

  function closeSuccessModal() {
    if (!publishSuccessModal) return;
    publishSuccessModal.classList.remove("is-open");
    clearModalHash();
  }

  function setupModal() {
    [navCreatemeetLink, heroCreatemeetBtn, directoryCreateBtn].forEach(
      (btn) => {
        if (btn)
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            openModal();
          });
      },
    );

    if (modalCloseDot) modalCloseDot.addEventListener("click", closeModal);
    if (modalCancelBtn) modalCancelBtn.addEventListener("click", closeModal);
    if (successCloseDot)
      successCloseDot.addEventListener("click", closeSuccessModal);
    if (successDoneBtn)
      successDoneBtn.addEventListener("click", closeSuccessModal);

    // Platform Dropdown Switcher (Embedded hngt default, Google Meet Auto, Manual Paste)
    if (meetPlatformSelect) {
      meetPlatformSelect.addEventListener("change", syncPlatformPanels);
      syncPlatformPanels();
    }

    // Optional Private Room Toggle
    const meetPrivateToggle = document.getElementById("meetPrivateToggle");
    if (meetPrivateToggle) {
      meetPrivateToggle.addEventListener("change", () => {
        syncPrivateToggle();
        if (meetPrivateToggle.checked) {
          const passInput = document.getElementById("meetPasscodeInput");
          if (passInput) setTimeout(() => passInput.focus(), 50);
        }
      });
      syncPrivateToggle();
    }

    // Copy Management Link
    if (copyManagementKeyBtn && successManagementUrlInput) {
      copyManagementKeyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(successManagementUrlInput.value);
          if (copyFeedbackText) copyFeedbackText.style.display = "block";
        } catch (err) {
          successManagementUrlInput.select();
          document.execCommand("copy");
          if (copyFeedbackText) copyFeedbackText.style.display = "block";
        }
      });
    }

    // Report Modal Elements
    const reportModal = document.getElementById("reportModal");
    const reportCloseDot = document.getElementById("reportCloseDot");
    const reportCancelBtn = document.getElementById("reportCancelBtn");
    const reportRoomForm = document.getElementById("reportRoomForm");
    const reportRoomTitleText = document.getElementById("reportRoomTitleText");
    const reportReasonSelect = document.getElementById("reportReasonSelect");
    const reportDetailsInput = document.getElementById("reportDetailsInput");
    const reportSuccessAlert = document.getElementById("reportSuccessAlert");
    const reportSubmitBtn = document.getElementById("reportSubmitBtn");
    const reportEvidenceInput = document.getElementById("reportEvidenceInput");
    const reportEvidenceName = document.getElementById("reportEvidenceName");
    const reportEvidenceClearBtn = document.getElementById(
      "reportEvidenceClearBtn",
    );
    let currentReportRoomId = null;

    function resetReportEvidenceUI() {
      if (reportEvidenceInput) reportEvidenceInput.value = "";
      if (reportEvidenceName)
        reportEvidenceName.textContent = "no file chosen (max 3mb)";
      if (reportEvidenceClearBtn) reportEvidenceClearBtn.style.display = "none";
    }

    if (reportEvidenceInput) {
      reportEvidenceInput.addEventListener("change", () => {
        const file = reportEvidenceInput.files && reportEvidenceInput.files[0];
        if (!file) {
          resetReportEvidenceUI();
          return;
        }
        if (file.size > 3 * 1024 * 1024) {
          alert("Screenshot must be 3 MB or smaller.");
          resetReportEvidenceUI();
          return;
        }
        if (reportEvidenceName) reportEvidenceName.textContent = file.name;
        if (reportEvidenceClearBtn)
          reportEvidenceClearBtn.style.display = "inline-block";
      });
    }

    if (reportEvidenceClearBtn) {
      reportEvidenceClearBtn.addEventListener("click", resetReportEvidenceUI);
    }

    function closeReportModal() {
      if (!reportModal) return;
      reportModal.classList.remove("is-open");
      currentReportRoomId = null;
      resetReportEvidenceUI();
    }

    if (reportCloseDot)
      reportCloseDot.addEventListener("click", closeReportModal);
    if (reportCancelBtn)
      reportCancelBtn.addEventListener("click", closeReportModal);

    // Unlock Private Room Passcode Modal
    const unlockRoomModal = document.getElementById("unlockRoomModal");
    const unlockRoomCloseDot = document.getElementById("unlockRoomCloseDot");
    const unlockRoomCancelBtn = document.getElementById("unlockRoomCancelBtn");
    const unlockRoomForm = document.getElementById("unlockRoomForm");
    const unlockRoomTitleText = document.getElementById("unlockRoomTitleText");
    const unlockPasscodeInput = document.getElementById("unlockPasscodeInput");
    const unlockPasscodeError = document.getElementById("unlockPasscodeError");
    const unlockRoomSubmitBtn = document.getElementById("unlockRoomSubmitBtn");
    const unlockFallbackWrap = document.getElementById("unlockFallbackWrap");
    const unlockFallbackLink = document.getElementById("unlockFallbackLink");
    let currentUnlockRoom = null;

    function openUnlockModal(room) {
      if (!unlockRoomModal || !room) return;
      currentUnlockRoom = room;
      if (unlockRoomTitleText) unlockRoomTitleText.textContent = room.title;
      if (unlockPasscodeError) unlockPasscodeError.style.display = "none";
      if (unlockFallbackWrap) unlockFallbackWrap.style.display = "none";
      if (unlockRoomForm) unlockRoomForm.reset();
      if (unlockRoomSubmitBtn) {
        unlockRoomSubmitBtn.disabled = false;
        unlockRoomSubmitBtn.textContent = "Unlock & Join";
      }
      unlockRoomModal.classList.add("is-open");
      if (unlockPasscodeInput) {
        setTimeout(() => unlockPasscodeInput.focus(), 100);
      }
    }

    function closeUnlockModal() {
      if (unlockRoomModal) unlockRoomModal.classList.remove("is-open");
      currentUnlockRoom = null;
      if (unlockPasscodeError) unlockPasscodeError.style.display = "none";
      if (unlockFallbackWrap) unlockFallbackWrap.style.display = "none";
      clearModalHash();
    }

    if (unlockRoomCloseDot)
      unlockRoomCloseDot.addEventListener("click", closeUnlockModal);
    if (unlockRoomCancelBtn)
      unlockRoomCancelBtn.addEventListener("click", closeUnlockModal);

    if (unlockRoomForm) {
      unlockRoomForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!currentUnlockRoom) return;
        const rawCode = (
          unlockPasscodeInput ? unlockPasscodeInput.value : ""
        ).trim();

        if (!rawCode) {
          if (unlockPasscodeError) {
            unlockPasscodeError.textContent = "Please enter the room passcode.";
            unlockPasscodeError.style.display = "block";
          }
          return;
        }

        if (unlockPasscodeError) unlockPasscodeError.style.display = "none";
        if (unlockRoomSubmitBtn) {
          unlockRoomSubmitBtn.disabled = true;
          unlockRoomSubmitBtn.textContent = "Verifying...";
        }

        try {
          const codeHash = await window.OpenRoomManager.hashToken(rawCode);
          const res = await window.OpenRoomDB.verifyRoomPasscode(
            currentUnlockRoom.id,
            codeHash,
          );

          if (!res || !res.success || !res.meet_url) {
            if (unlockPasscodeError) {
              unlockPasscodeError.textContent =
                (res && res.error) || "Incorrect passcode. Please try again.";
              unlockPasscodeError.style.display = "block";
            }
            return;
          }

          const targetHref = getRoomLaunchHref({
            meetUrl: res.meet_url,
            title: res.title || currentUnlockRoom.title,
            category: res.category || currentUnlockRoom.category,
          });

          const opened = window.open(
            targetHref,
            "_blank",
            "noopener,noreferrer",
          );
          if (opened) {
            closeUnlockModal();
          } else if (unlockFallbackWrap && unlockFallbackLink) {
            unlockFallbackLink.href = targetHref;
            unlockFallbackWrap.style.display = "block";
          }
        } catch (err) {
          if (unlockPasscodeError) {
            unlockPasscodeError.textContent =
              "Could not verify passcode. Please try again.";
            unlockPasscodeError.style.display = "block";
          }
        } finally {
          if (unlockRoomSubmitBtn) {
            unlockRoomSubmitBtn.disabled = false;
            unlockRoomSubmitBtn.textContent = "Unlock & Join";
          }
        }
      });
    }

    // Event delegation for Join Meeting (locked rooms open passcode modal; public rooms track click)
    document.addEventListener("click", (e) => {
      const joinLink = e.target.closest(".join-meeting-link");
      if (!joinLink) return;
      const roomId = joinLink.getAttribute("data-room-id");
      if (!roomId || roomId.startsWith("mock-")) return;

      const room = state.rooms.find((r) => r.id === roomId);
      if (
        joinLink.getAttribute("data-locked") === "true" ||
        (room && room.isLocked)
      ) {
        e.preventDefault();
        if (room) openUnlockModal(room);
        return;
      }

      const JOINED_KEY = "hangout_joined_rooms";
      let joinedIds = [];
      try {
        joinedIds = JSON.parse(
          window.sessionStorage.getItem(JOINED_KEY) || "[]",
        );
      } catch (err) {
        joinedIds = [];
      }

      if (joinedIds.includes(roomId)) return;

      joinedIds.push(roomId);
      try {
        window.sessionStorage.setItem(JOINED_KEY, JSON.stringify(joinedIds));
      } catch (err) {
        // Ignore storage errors
      }

      // Optimistic UI increment
      if (room) {
        room.joinCount = (room.joinCount || 0) + 1;
        renderRooms();
      }

      if (
        window.OpenRoomDB &&
        typeof window.OpenRoomDB.incrementRoomJoin === "function"
      ) {
        window.OpenRoomDB.incrementRoomJoin(roomId).catch(() => {});
      }
    });

    // Event delegation for opening Report Modal from any card
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest(".report-room-trigger");
      if (trigger) {
        e.preventDefault();
        currentReportRoomId = trigger.getAttribute("data-room-id");
        const title =
          trigger.getAttribute("data-room-title") || "Meeting Listing";
        if (reportRoomTitleText) reportRoomTitleText.textContent = title;
        if (reportSuccessAlert) reportSuccessAlert.style.display = "none";
        if (reportRoomForm) reportRoomForm.reset();
        if (reportModal) {
          resetReportEvidenceUI();
          reportModal.classList.add("is-open");
        }
      }
    });

    // Report Form Submission
    if (reportRoomForm) {
      reportRoomForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!currentReportRoomId) return;

        // Graceful handling for mock/demo cards without invalid UUID errors
        if (
          typeof currentReportRoomId === "string" &&
          currentReportRoomId.startsWith("mock-")
        ) {
          if (reportSuccessAlert) {
            reportSuccessAlert.style.display = "flex";
          }
          setTimeout(() => {
            closeReportModal();
            if (reportSubmitBtn) {
              reportSubmitBtn.disabled = false;
              reportSubmitBtn.textContent = "Submit Report";
            }
          }, 1200);
          return;
        }

        const reason = reportReasonSelect ? reportReasonSelect.value : "";
        const details = reportDetailsInput
          ? reportDetailsInput.value.trim()
          : "";

        if (!reason) {
          alert("Please select a reason for reporting.");
          return;
        }

        if (reportSubmitBtn) {
          reportSubmitBtn.disabled = true;
          reportSubmitBtn.textContent = "Submitting...";
        }

        try {
          let evidenceUrl = null;
          const evidenceFile =
            reportEvidenceInput &&
            reportEvidenceInput.files &&
            reportEvidenceInput.files[0];

          if (
            evidenceFile &&
            window.OpenRoomDB &&
            typeof window.OpenRoomDB.uploadReportEvidence === "function"
          ) {
            if (reportSubmitBtn) reportSubmitBtn.textContent = "Uploading...";
            const uploadRes =
              await window.OpenRoomDB.uploadReportEvidence(evidenceFile);
            if (uploadRes && uploadRes.error) {
              throw new Error(
                uploadRes.error.message || "Failed to upload screenshot.",
              );
            }
            evidenceUrl = uploadRes.path || null;
          }

          if (reportSubmitBtn) reportSubmitBtn.textContent = "Submitting...";
          const safeDetails =
            details &&
            window.OpenRoomValidation &&
            typeof window.OpenRoomValidation.censorProfanity === "function"
              ? window.OpenRoomValidation.censorProfanity(details)
              : details;

          const reportRes = await window.OpenRoomDB.reportRoom({
            roomId: currentReportRoomId,
            reason,
            details: safeDetails,
            evidenceUrl,
          });

          if (reportRes && reportRes.error) {
            throw new Error(
              reportRes.error.message || "Failed to submit report.",
            );
          }

          if (reportSuccessAlert) {
            reportSuccessAlert.style.display = "flex";
          }

          setTimeout(() => {
            closeReportModal();
            if (reportSubmitBtn) {
              reportSubmitBtn.disabled = false;
              reportSubmitBtn.textContent = "Submit Report";
            }
          }, 1200);
        } catch (err) {
          alert("Failed to submit report. Please try again.");
          if (reportSubmitBtn) {
            reportSubmitBtn.disabled = false;
            reportSubmitBtn.textContent = "Submit Report";
          }
        }
      });
    }

    // Share Room Modal Elements
    const shareRoomModal = document.getElementById("shareRoomModal");
    const shareCloseDot = document.getElementById("shareCloseDot");
    const shareRoomCategoryText = document.getElementById(
      "shareRoomCategoryText",
    );
    const shareRoomTitleText = document.getElementById("shareRoomTitleText");
    const shareCopyLinkBtn = document.getElementById("shareCopyLinkBtn");
    const shareSaveCardBtn = document.getElementById("shareSaveCardBtn");
    let currentShareRoom = null;

    function openShareModal(room) {
      if (!shareRoomModal || !room) return;
      currentShareRoom = room;
      if (shareRoomCategoryText)
        shareRoomCategoryText.textContent = room.category;
      if (shareRoomTitleText) shareRoomTitleText.textContent = room.title;
      if (shareCopyLinkBtn) shareCopyLinkBtn.textContent = "Copy Invite Link";
      shareRoomModal.classList.add("is-open");
    }

    function closeShareModal() {
      if (shareRoomModal) shareRoomModal.classList.remove("is-open");
      currentShareRoom = null;
      clearModalHash();
    }

    if (shareCloseDot) shareCloseDot.addEventListener("click", closeShareModal);

    if (shareCopyLinkBtn) {
      shareCopyLinkBtn.addEventListener("click", async () => {
        if (!currentShareRoom) return;
        const embeddedSlug = getEmbeddedRoomSlug(currentShareRoom.meetUrl);
        let shareUrl;
        if (embeddedSlug) {
          const q = [];
          if (currentShareRoom.title) q.push(`t=${encodeURIComponent(currentShareRoom.title)}`);
          if (currentShareRoom.category) q.push(`c=${encodeURIComponent(currentShareRoom.category)}`);
          shareUrl = `${window.location.origin}/meet/${encodeURIComponent(embeddedSlug)}${q.length ? `?${q.join("&")}` : ""}`;
        } else {
          shareUrl = `${window.location.origin}/directory?room=${encodeURIComponent(currentShareRoom.id)}`;
        }
        const inviteText = `Join "${currentShareRoom.title}" on hngt: ${shareUrl}`;
        try {
          await navigator.clipboard.writeText(inviteText);
        } catch (err) {
          const ta = document.createElement("textarea");
          ta.value = inviteText;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        shareCopyLinkBtn.textContent = "Copied!";
        setTimeout(() => {
          if (shareCopyLinkBtn)
            shareCopyLinkBtn.textContent = "Copy Invite Link";
        }, 1500);
      });
    }

    if (shareSaveCardBtn) {
      shareSaveCardBtn.addEventListener("click", () => {
        if (!currentShareRoom) return;
        downloadStoryCard(currentShareRoom);
      });
    }

    document.addEventListener("click", (e) => {
      const shareTrigger = e.target.closest(".share-room-trigger");
      if (!shareTrigger) return;
      const roomId = shareTrigger.getAttribute("data-room-id");
      const room = state.rooms.find((r) => r.id === roomId);
      if (room) openShareModal(room);
    });

    // Random Meet Button
    const heroRandomMeetBtn = document.getElementById("heroRandomMeetBtn");
    if (heroRandomMeetBtn) {
      heroRandomMeetBtn.addEventListener("click", () => {
        const publicRooms = state.rooms.filter((r) => !r.isLocked && r.meetUrl);
        const pool = publicRooms.filter((r) => {
          if (
            state.selectedCategory !== "all" &&
            r.category !== state.selectedCategory
          ) {
            return false;
          }
          return true;
        });
        const activePool = pool.length > 0 ? pool : publicRooms;
        if (activePool.length === 0) {
          openModal();
          return;
        }
        const openRooms = activePool.filter((r) => !getRoomCapacity(r).isFull);
        const candidates = openRooms.length > 0 ? openRooms : activePool;
        const picked =
          candidates[Math.floor(Math.random() * candidates.length)];
        if (!picked || !picked.meetUrl) return;

        // Track join count (same session dedup)
        const joinKey = `hangout_joined_${picked.id}`;
        if (
          !picked.id.startsWith("mock-") &&
          !sessionStorage.getItem(joinKey) &&
          window.OpenRoomDB &&
          typeof window.OpenRoomDB.incrementRoomJoin === "function"
        ) {
          sessionStorage.setItem(joinKey, "1");
          picked.joinCount = (picked.joinCount || 0) + 1;
          renderRooms();
          window.OpenRoomDB.incrementRoomJoin(picked.id).catch(() => {});
        }

        window.open(getRoomLaunchHref(picked), "_blank", "noopener,noreferrer");
      });
    }

    // Join Private Meet Modal Elements
    const heroJoinPrivateBtn = document.getElementById("heroJoinPrivateBtn");
    const joinPrivateModal = document.getElementById("joinPrivateModal");
    const joinPrivateCloseDot = document.getElementById("joinPrivateCloseDot");
    const joinPrivateCancelBtn = document.getElementById(
      "joinPrivateCancelBtn",
    );
    const joinPrivateForm = document.getElementById("joinPrivateForm");
    const privateMeetCodeInput = document.getElementById(
      "privateMeetCodeInput",
    );
    const privateJoinError = document.getElementById("privateJoinError");

    function openPrivateJoinModal() {
      if (!joinPrivateModal) return;
      if (privateJoinError) privateJoinError.style.display = "none";
      if (joinPrivateForm) joinPrivateForm.reset();
      joinPrivateModal.classList.add("is-open");
      if (privateMeetCodeInput) {
        setTimeout(() => privateMeetCodeInput.focus(), 100);
      }
    }

    function closePrivateJoinModal() {
      if (joinPrivateModal) joinPrivateModal.classList.remove("is-open");
      if (privateJoinError) privateJoinError.style.display = "none";
      clearModalHash();
    }

    if (heroJoinPrivateBtn)
      heroJoinPrivateBtn.addEventListener("click", openPrivateJoinModal);
    if (joinPrivateCloseDot)
      joinPrivateCloseDot.addEventListener("click", closePrivateJoinModal);
    if (joinPrivateCancelBtn)
      joinPrivateCancelBtn.addEventListener("click", closePrivateJoinModal);

    if (joinPrivateForm) {
      joinPrivateForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const raw = (
          privateMeetCodeInput ? privateMeetCodeInput.value : ""
        ).trim();
        const candidateUrl =
          /^(hangouttt\.me|hngt-meet\.onrender\.com|p2p\.mirotalk\.com|meet\.google\.com|talky\.io)\//i.test(
            raw,
          )
            ? `https://${raw}`
            : raw;
        let targetUrl = "";

        if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(raw)) {
          targetUrl = `https://meet.google.com/${raw.toLowerCase()}`;
        } else if (/^hngt-[a-z0-9_-]{2,45}$/i.test(raw)) {
          targetUrl = `room.html?r=${encodeURIComponent(raw.toLowerCase())}`;
        } else {
          const embeddedSlug = getEmbeddedRoomSlug(candidateUrl);
          if (embeddedSlug) {
            targetUrl = `room.html?r=${encodeURIComponent(embeddedSlug)}`;
          } else if (
            window.OpenRoomValidation &&
            window.OpenRoomValidation.isValidRoomUrl(candidateUrl)
          ) {
            targetUrl =
              window.OpenRoomValidation.normalizeRoomUrl(candidateUrl);
          }
        }

        if (!targetUrl) {
          if (privateJoinError) {
            privateJoinError.textContent =
              "Enter a valid hngt room link/code, MiroTalk link, or Google Meet code (abc-defg-hij).";
            privateJoinError.style.display = "block";
          }
          return;
        }

        window.open(targetUrl, "_blank", "noopener,noreferrer");
        closePrivateJoinModal();
      });
    }

    // Backdrop click close
    [
      createmeetModal,
      publishSuccessModal,
      reportModal,
      shareRoomModal,
      joinPrivateModal,
      unlockRoomModal,
    ].forEach((modal) => {
      if (modal) {
        modal.addEventListener("click", (e) => {
          if (e.target === modal) {
            modal.classList.remove("is-open");
            clearModalHash();
            if (modal === reportModal) {
              currentReportRoomId = null;
            }
            if (modal === shareRoomModal) {
              currentShareRoom = null;
            }
            if (modal === unlockRoomModal) {
              currentUnlockRoom = null;
            }
          }
        });
      }
    });

    // Keyboard Escape close
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeSuccessModal();
        closeReportModal();
        closeShareModal();
        closePrivateJoinModal();
        closeUnlockModal();
      }
    });

    // Form Submission: Embedded, Google Meet Auto, or Manual Link Publishing
    const suggestPromptBtn = document.getElementById("suggestPromptBtn");
    if (suggestPromptBtn) {
      let promptCycleIdx = 0;
      suggestPromptBtn.addEventListener("click", () => {
        const catEl = document.getElementById("meetCategorySelect");
        const descEl = document.getElementById("meetDescInput");
        if (!descEl) return;
        const cat = catEl ? catEl.value : "";
        const pool =
          CATEGORY_PROMPTS[cat] || Object.values(CATEGORY_PROMPTS).flat();
        const nextPrompt = pool[promptCycleIdx % pool.length];
        promptCycleIdx += 1;
        descEl.value = nextPrompt;
        descEl.focus();
      });
    }

    if (createmeetForm) {
      let isPublishingRoom = false;

      createmeetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (isPublishingRoom) return;
        isPublishingRoom = true;
        if (modalPublishBtn) {
          modalPublishBtn.disabled = true;
        }

        try {
        const titleInput = document.getElementById("meetTitleInput");
        const categorySelect = document.getElementById("meetCategorySelect");
        const descInput = document.getElementById("meetDescInput");
        const meetUrlInput = document.getElementById("meetMeetUrlInput");
        const durationSelect = document.getElementById("meetDurationSelect");
        const honeypotInput = document.getElementById("meetHoneypot");
        const privateToggleEl = document.getElementById("meetPrivateToggle");
        const passcodeInputEl = document.getElementById("meetPasscodeInput");

        const title = titleInput.value.trim();
        const category = categorySelect.value;
        const description = descInput.value.trim();
        const durationMinutes = parseInt(durationSelect.value, 10) || 60;
        const honeypot = honeypotInput ? honeypotInput.value : "";
        const isPrivate = Boolean(privateToggleEl && privateToggleEl.checked);
        const passcode = isPrivate
          ? (passcodeInputEl ? passcodeInputEl.value : "").trim()
          : "";

        // Read selected platform mode: "embedded" (default), "google_auto", or "manual"
        const platformMode = meetPlatformSelect
          ? meetPlatformSelect.value
          : "embedded";
        const manualMeetUrl =
          platformMode === "manual" ? (meetUrlInput?.value || "").trim() : "";

        // Reset previous errors
        if (publishFormErrors) {
          publishFormErrors.style.display = "none";
          publishFormErrors.innerHTML = "";
        }

        // Enforce server/device ban check before creating a room
        if (
          window.HngtGuard &&
          typeof window.HngtGuard.checkAccess === "function"
        ) {
          const access = await window.HngtGuard.checkAccess();
          if (access && access.banned) {
            return;
          }
        }

        // Anti-spam publish cooldown (30 seconds between creations per browser)
        const PUBLISH_COOLDOWN_MS = 30000;
        const COOLDOWN_KEY = "hangout_last_publish_ts";
        try {
          const lastPublish = parseInt(
            window.localStorage.getItem(COOLDOWN_KEY) || "0",
            10,
          );
          const remainingMs = PUBLISH_COOLDOWN_MS - (Date.now() - lastPublish);
          if (remainingMs > 0) {
            const waitSec = Math.ceil(remainingMs / 1000);
            if (publishFormErrors) {
              publishFormErrors.innerHTML = `<strong>Please wait:</strong><ul><li>You can publish another room in ${waitSec} seconds.</li></ul>`;
              publishFormErrors.style.display = "block";
            }
            return;
          }
        } catch (err) {
          // Ignore storage access errors
        }

        // For Embedded hngt room / Talky.io: validate synchronously first, then open room tab immediately inside user gesture
        let pregeneratedInstantUrl = null;
        let launchedSynchronously = false;
        let syncWinRef = null;
        let popupBlocked = false;

        if (platformMode === "embedded" || platformMode === "talky") {
          const preCheck = window.OpenRoomValidation.validateRoomInput({
            title,
            category,
            description,
            durationMinutes,
            honeypot,
            isAutoMeet: true,
            isPrivate,
            passcode,
          });
          if (!preCheck.isValid) {
            if (publishFormErrors) {
              const listHTML = preCheck.errors
                .map((err) => `<li>${escapeHTML(err)}</li>`)
                .join("");
              publishFormErrors.innerHTML = `<strong>Please review:</strong><ul>${listHTML}</ul>`;
              publishFormErrors.style.display = "block";
            }
            return;
          }

          pregeneratedInstantUrl =
            platformMode === "embedded"
              ? window.OpenRoomManager.generateEmbeddedRoomUrl(title)
              : window.OpenRoomManager.generateTalkyUrl(title);
          const launchHref =
            platformMode === "embedded"
              ? getRoomLaunchHref({
                  meetUrl: pregeneratedInstantUrl,
                  title,
                  category,
                })
              : pregeneratedInstantUrl;
          try {
            syncWinRef = window.open(launchHref, "_blank");
            launchedSynchronously = true;
            if (!syncWinRef) popupBlocked = true;
          } catch (popupErr) {
            launchedSynchronously = true;
            popupBlocked = true;
          }
        }

        // Set Loading Label
        if (modalPublishBtn) {
          modalPublishBtn.textContent =
            platformMode === "google_auto"
              ? "Authorizing Google..."
              : "Publishing Room...";
        }

          let result;

          if (platformMode === "embedded") {
            result = await window.OpenRoomManager.publishRoomEmbedded({
              title,
              category,
              description,
              durationMinutes,
              honeypot,
              pregeneratedUrl: pregeneratedInstantUrl,
              isPrivate,
              passcode,
            });
          } else if (platformMode === "talky") {
            result = await window.OpenRoomManager.publishRoomWithTalky({
              title,
              category,
              description,
              durationMinutes,
              honeypot,
              pregeneratedUrl: pregeneratedInstantUrl,
            });
          } else if (platformMode === "manual") {
            result = await window.OpenRoomManager.publishRoomManual({
              title,
              category,
              description,
              meetUrl: manualMeetUrl,
              durationMinutes,
              honeypot,
              isPrivate,
              passcode,
            });
          } else {
            result = await window.OpenRoomManager.publishRoomWithGoogleMeet({
              title,
              category,
              description,
              durationMinutes,
              honeypot,
              isPrivate,
              passcode,
            });
          }

          if (!result.success) {
            // Close orphaned tab if saving to Supabase failed
            if (syncWinRef && !syncWinRef.closed) {
              try {
                syncWinRef.close();
              } catch (closeErr) {
                // Ignore cross-origin close errors
              }
            }
            if (publishFormErrors) {
              const listHTML = (result.errors || ["Publication failed."])
                .map((err) => `<li>${escapeHTML(err)}</li>`)
                .join("");
              publishFormErrors.innerHTML = `<strong>Please review:</strong><ul>${listHTML}</ul>`;
              publishFormErrors.style.display = "block";
            } else {
              alert(result.errors.join("\n"));
            }
            return;
          }

          // Record successful publish timestamp for anti-spam cooldown
          try {
            window.localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
          } catch (err) {
            // Ignore storage errors
          }

          // 1. Launch room in new tab if not already opened synchronously (Google Auto / Manual)
          if (!launchedSynchronously && result.meetUrl) {
            const launchHref = getRoomLaunchHref({
              meetUrl: result.meetUrl,
              title,
              category,
            });
            try {
              const launchedWin = window.open(launchHref, "_blank");
              if (!launchedWin) {
                popupBlocked = true;
              }
            } catch (popupErr) {
              popupBlocked = true;
              console.warn("Browser blocked auto-popup:", popupErr);
            }
          }

          // 2. Reset form and close modal
          createmeetForm.reset();
          syncPlatformPanels();
          syncPrivateToggle();
          closeModal();

          // 3. Open Success Dialog with direct room launcher (and passcode if private)
          openSuccessModal(
            result.room,
            result.managementUrl,
            durationMinutes,
            result.meetUrl,
            popupBlocked,
            result.passcode || null,
          );

          // 4. Synchronize active room list from Supabase
          await loadActiveRooms();

          const directorySec = document.getElementById("directorySection");
          if (directorySec) {
            directorySec.scrollIntoView({ behavior: "smooth" });
          }
        } catch (err) {
          console.error("Publication error:", err);
          if (publishFormErrors) {
            publishFormErrors.innerHTML = `<strong>Error:</strong> ${escapeHTML(err.message || "Failed to publish room.")}`;
            publishFormErrors.style.display = "block";
          }
        } finally {
          isPublishingRoom = false;
          if (modalPublishBtn) {
            modalPublishBtn.disabled = false;
            syncPlatformPanels();
          }
        }
      });
    }
  }

  // =========================================================================
  // Room Management / Deletion URL Handler (?manage=<token>&id=<id>)
  // =========================================================================

  async function checkManagementParam() {
    const params = new URLSearchParams(window.location.search);
    const manageToken = params.get("manage");
    const roomId = params.get("id");

    if (!manageToken || !roomId) return;

    // Show management banner at top of directory
    const directorySection = document.getElementById("directorySection");
    if (!directorySection) return;

    const banner = document.createElement("div");
    banner.className = "management-banner";
    banner.style.cssText =
      "background: #fffbe6; border: 1px solid #ffd591; padding: 12px 16px; border-radius: 4px; margin-bottom: 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;";

    banner.innerHTML = `
      <div>
        <div style="font-weight: 600; font-size: 13px; color: #873800;">Host Management Mode</div>
        <div style="font-size: 11px; color: #ad4e00;">You hold the private deletion key for this room listing. You can end and remove it early.</div>
      </div>
      <button type="button" class="aqua-button aqua-button-platinum" id="btnDeleteRoomImmediate" style="color: #cf1322; font-weight: 600;">
        End &amp; Delete Room
      </button>
    `;

    directorySection.prepend(banner);

    const deleteBtn = banner.querySelector("#btnDeleteRoomImmediate");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", async () => {
        if (
          !confirm(
            "Are you sure you want to delete and end this room listing from the directory?",
          )
        ) {
          return;
        }

        deleteBtn.disabled = true;
        deleteBtn.textContent = "Deleting...";

        try {
          const tokenHash = await window.OpenRoomManager.hashToken(manageToken);
          const result = await window.OpenRoomDB.deleteRoomWithToken(
            roomId,
            tokenHash,
          );

          if (result && result.success) {
            alert(
              "Room listing has been ended and removed from the directory.",
            );
            banner.remove();
            // Clear URL params without full page reload
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
            await loadActiveRooms();
          } else {
            alert(
              "Failed to delete room: " +
                (result?.error || "Invalid management token."),
            );
            deleteBtn.disabled = false;
            deleteBtn.textContent = "End & Delete Room";
          }
        } catch (err) {
          alert("Error deleting room: " + err.message);
          deleteBtn.disabled = false;
          deleteBtn.textContent = "End & Delete Room";
        }
      });
    }
  }

  // =========================================================================
  // Initialize Application
  // =========================================================================

  let realtimeChannel = null;

  function setupRealtimeSubscription() {
    if (
      realtimeChannel ||
      !window.OpenRoomDB ||
      typeof window.OpenRoomDB.subscribeToRooms !== "function"
    ) {
      return;
    }

    realtimeChannel = window.OpenRoomDB.subscribeToRooms(
      (payload) => {
        const { eventType, new: newRecord, old: oldRecord } = payload;

        if (eventType === "INSERT" && newRecord) {
          const now = Date.now();
          if (new Date(newRecord.expires_at).getTime() > now) {
            // If current state contains sample fallback listings, clear them upon receiving real room
            if (
              state.rooms.some(
                (r) => typeof r.id === "string" && r.id.startsWith("mock-"),
              )
            ) {
              state.rooms = [];
            }

            const existingIdx = state.rooms.findIndex(
              (r) => r.id === newRecord.id,
            );
            const meta = calculateFreshness(
              newRecord.created_at,
              newRecord.expires_at,
            );
            const isLocked = Boolean(newRecord.passcode_hash);
            const rawTitle = newRecord.title || "";
            const normCategory = normalizeRoomCategory(newRecord.category);
            const displayTitle =
              !newRecord.description &&
              rawTitle.trim().toLowerCase() === "coding sesh"
                ? "music & chill"
                : rawTitle;
            const roomObj = {
              id: newRecord.id,
              title: displayTitle,
              category: normCategory,
              description: (newRecord.description || "").trim(),
              meetUrl: isLocked ? null : newRecord.meet_url,
              isLocked,
              createdAt: newRecord.created_at,
              expiresAt: newRecord.expires_at,
              joinCount: Number(newRecord.join_count) || 0,
              postedMinutesAgo: meta.postedMinutesAgo,
              expiresInMinutes: meta.expiresInMinutes,
              freshness: meta.freshness,
            };

            if (existingIdx === -1) {
              state.rooms.unshift(roomObj);
              if (state.rooms.length > 50) {
                state.rooms.length = 50;
              }
              renderRooms();
            } else {
              state.rooms[existingIdx] = roomObj;
              renderRooms();
            }
          }
        } else if (eventType === "DELETE" && oldRecord) {
          state.rooms = state.rooms.filter((r) => r.id !== oldRecord.id);
          renderRooms();
        } else if (eventType === "UPDATE" && newRecord) {
          const now = Date.now();
          if (
            new Date(newRecord.expires_at).getTime() <= now ||
            newRecord.is_reported
          ) {
            state.rooms = state.rooms.filter((r) => r.id !== newRecord.id);
          } else {
            const meta = calculateFreshness(
              newRecord.created_at,
              newRecord.expires_at,
            );
            const idx = state.rooms.findIndex((r) => r.id === newRecord.id);
            const isLocked = Boolean(newRecord.passcode_hash);
            const rawTitle = newRecord.title || "";
            const normCategory = normalizeRoomCategory(newRecord.category);
            const displayTitle =
              !newRecord.description &&
              rawTitle.trim().toLowerCase() === "coding sesh"
                ? "music & chill"
                : rawTitle;
            if (idx !== -1) {
              state.rooms[idx] = {
                ...state.rooms[idx],
                title: displayTitle,
                category: normCategory,
                description: (newRecord.description || "").trim(),
                meetUrl: isLocked ? null : newRecord.meet_url,
                isLocked,
                expiresAt: newRecord.expires_at,
                joinCount: Number(newRecord.join_count) || 0,
                postedMinutesAgo: meta.postedMinutesAgo,
                expiresInMinutes: meta.expiresInMinutes,
                freshness: meta.freshness,
              };
            } else {
              state.rooms.unshift({
                id: newRecord.id,
                title: displayTitle,
                category: normCategory,
                description: (newRecord.description || "").trim(),
                meetUrl: isLocked ? null : newRecord.meet_url,
                isLocked,
                createdAt: newRecord.created_at,
                expiresAt: newRecord.expires_at,
                joinCount: Number(newRecord.join_count) || 0,
                postedMinutesAgo: meta.postedMinutesAgo,
                expiresInMinutes: meta.expiresInMinutes,
                freshness: meta.freshness,
              });
            }
          }
          renderRooms();
        }
      },
      (onlineCount, roomCounts) => {
        const onlineWrap = document.getElementById("onlineCountWrap");
        const onlineVal = document.getElementById("onlineCountValue");
        if (onlineVal)
          onlineVal.textContent = Number(onlineCount).toLocaleString();
        if (onlineWrap) onlineWrap.style.display = "inline-flex";
        state.roomPresence = roomCounts || {};
        renderRooms();
      },
    );
  }

  function teardownRealtimeSubscription() {
    if (
      realtimeChannel &&
      window.OpenRoomDB &&
      typeof window.OpenRoomDB.unsubscribeFromRooms === "function"
    ) {
      window.OpenRoomDB.unsubscribeFromRooms(realtimeChannel);
    }
    realtimeChannel = null;
  }

  function updateFreshnessAndPrune() {
    const now = Date.now();
    let changed = false;

    // Filter out expired rooms (never prune an embedded room that still has live participants)
    const beforeCount = state.rooms.length;
    state.rooms = state.rooms.filter((room) => {
      const cap = getRoomCapacity(room);
      if (cap.isEmbedded && cap.count > 0) {
        return true;
      }
      if (room.expiresAt) {
        return new Date(room.expiresAt).getTime() > now;
      }
      return true;
    });

    if (state.rooms.length !== beforeCount) {
      changed = true;
    }

    // Recalculate dynamic timestamps
    state.rooms.forEach((room) => {
      if (room.createdAt && room.expiresAt) {
        const meta = calculateFreshness(room.createdAt, room.expiresAt);
        if (
          room.postedMinutesAgo !== meta.postedMinutesAgo ||
          room.expiresInMinutes !== meta.expiresInMinutes ||
          room.freshness !== meta.freshness
        ) {
          room.postedMinutesAgo = meta.postedMinutesAgo;
          room.expiresInMinutes = meta.expiresInMinutes;
          room.freshness = meta.freshness;
          changed = true;
        }
      }
    });

    if (changed) {
      renderRooms();
    }
  }

  function highlightSharedRoomParam() {
    const params = new URLSearchParams(window.location.search);
    const sharedRoomId = params.get("room");
    if (!sharedRoomId) return;

    const card = document.querySelector(
      `.meet-card[data-meet-id="${CSS.escape(sharedRoomId)}"]`,
    );
    if (card) {
      card.classList.add("is-highlighted");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => card.classList.remove("is-highlighted"), 4000);
    }
  }

  function applyInitialCategoryParam() {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("cat");
    if (!cat) return;
    const validTab = document.querySelector(
      `.category-tab[data-category="${CSS.escape(cat)}"]`,
    );
    if (validTab) {
      state.selectedCategory = cat;
      updateActiveCategoryTabs(cat);
    }
  }

  function setupWelcomeRulesModal() {
    const modal = document.getElementById("welcomeRulesModal");
    const acceptBtn = document.getElementById("welcomeRulesAcceptBtn");
    if (!modal || !acceptBtn) return;

    const WELCOME_KEY = "hngt_welcome_accepted";
    let alreadyAccepted = false;
    try {
      alreadyAccepted = window.localStorage.getItem(WELCOME_KEY) === "1";
    } catch (err) {
      alreadyAccepted = false;
    }

    if (!alreadyAccepted) {
      modal.classList.add("is-open");
    }

    acceptBtn.addEventListener("click", () => {
      try {
        window.localStorage.setItem(WELCOME_KEY, "1");
      } catch (err) {
        // Ignore storage errors
      }
      modal.classList.remove("is-open");
    });
  }

  function setupModalFocusTrap() {
    const FOCUSABLE =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const openModals = document.querySelectorAll(".modal-backdrop.is-open");
      if (!openModals.length) return;

      const activeModal = openModals[openModals.length - 1];
      const focusables = Array.from(
        activeModal.querySelectorAll(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (
          document.activeElement === first ||
          !activeModal.contains(document.activeElement)
        ) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (
          document.activeElement === last ||
          !activeModal.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  function init() {
    if (
      window.HngtGuard &&
      typeof window.HngtGuard.checkAccess === "function"
    ) {
      window.HngtGuard.checkAccess();
    }
    setupCategoryFiltering();
    applyInitialCategoryParam();
    setupSearch();
    setupModal();
    setupModalFocusTrap();
    setupWelcomeRulesModal();
    loadActiveRooms().then(highlightSharedRoomParam);
    checkManagementParam();

    if (window.location.hash === "#createmeetModal") {
      openModal();
      clearModalHash();
    }
    if (!document.hidden) {
      setupRealtimeSubscription();
    }

    // Pause Realtime when tab is hidden to conserve free-tier connection slots
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        teardownRealtimeSubscription();
      } else {
        loadActiveRooms();
        setupRealtimeSubscription();
      }
    });

    // Auto-prune and refresh dynamic freshness every 15 seconds (visible tabs only)
    setInterval(() => {
      if (!document.hidden) {
        updateFreshnessAndPrune();
      }
    }, 15000);

    // Light baseline database re-sync every 90 seconds (visible tabs only)
    setInterval(() => {
      if (!document.hidden) {
        loadActiveRooms();
      }
    }, 90000);
  }

  // Run on DOM Ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
