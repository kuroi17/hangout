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
    selectedCategory: "all",
    searchQuery: "",
    isLoading: true,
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
              return {
                id: r.id,
                title: r.title,
                category: r.category,
                description: r.description || "No description provided.",
                meetUrl: r.meet_url,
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

  function renderRooms() {
    if (!meetGrid) return;

    // Filter by Category
    let filtered = state.rooms.filter((room) => {
      if (
        state.selectedCategory !== "all" &&
        room.category !== state.selectedCategory
      ) {
        return false;
      }
      return true;
    });

    // Filter by Search Query
    if (state.searchQuery.trim().length > 0) {
      const q = state.searchQuery.toLowerCase();
      filtered = filtered.filter((room) => {
        const titleMatch = room.title.toLowerCase().includes(q);
        const descMatch = (room.description || "").toLowerCase().includes(q);
        const categoryMatch = room.category.toLowerCase().includes(q);
        return titleMatch || descMatch || categoryMatch;
      });
    }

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
            There are currently no active Google Meet rooms matching your selection. Be the first to start a conversation in this category.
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
        const safeDesc = escapeHTML(room.description);
        const safeCat = escapeHTML(room.category);
        const safeUrl = escapeHTML(room.meetUrl);
        const freshnessTag = getFreshnessLabel(room.freshness);
        const joinedBadge =
          room.joinCount > 0
            ? `<span class="joined-count-stamp">${room.joinCount} JOINED</span>`
            : "";

        return `
        <article class="meet-card" data-meet-id="${room.id}">
          <div class="meet-card-header">
            <span class="micro-tab-badge">${safeCat}</span>
            <div class="meet-card-badges">
              ${joinedBadge}
              ${freshnessTag}
            </div>
          </div>
          <h3 class="meet-card-title">${safeTitle}</h3>
          <p class="meet-card-desc">${safeDesc}</p>
          <div class="meet-card-footer">
            <div class="meet-meta-group">
              <span class="meet-time-stamp">Posted ${room.postedMinutesAgo}m ago</span>
              <span class="meet-expiry-stamp">Ends in ${room.expiresInMinutes}m</span>
            </div>
            <div class="meet-action-group">
              <button 
                type="button" 
                class="report-room-trigger" 
                data-room-id="${room.id}" 
                data-room-title="${safeTitle}"
                title="Report listing for review"
              >
                Report
              </button>
              <a 
                href="${safeUrl}" 
                target="_blank" 
                rel="noopener noreferrer" 
                class="aqua-button aqua-button-blue join-meeting-link"
                data-room-id="${room.id}"
                aria-label="Join meeting: ${safeTitle}"
              >
                Join Meeting
              </a>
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
    const mode = meetPlatformSelect ? meetPlatformSelect.value : "talky";
    if (platformPanelTalky) {
      platformPanelTalky.style.display = mode === "talky" ? "flex" : "none";
    }
    if (platformPanelGoogle) {
      platformPanelGoogle.style.display = mode === "google_auto" ? "flex" : "none";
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

  function openModal() {
    if (!createmeetModal) return;
    if (publishFormErrors) publishFormErrors.style.display = "none";
    syncPlatformPanels();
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
    const popupBlockedNotice = document.getElementById("popupBlockedNotice");

    const isTalky = typeof meetUrl === "string" && meetUrl.includes("talky.io");

    if (summaryTitle) summaryTitle.textContent = roomData.title;
    if (summaryMeta) {
      summaryMeta.textContent = `${roomData.category} • ${durationMinutes}m duration`;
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
      successMeetLinkLabel.textContent = isTalky
        ? "Talky.io Room:"
        : "Google Meet Link:";
    }
    if (successLaunchMeetBtn && meetUrl) {
      successLaunchMeetBtn.href = meetUrl;
      successLaunchMeetBtn.textContent = isTalky
        ? "Launch Talky Room"
        : "Launch Google Meet";
    }
    if (successMeetDirectLink && meetUrl) {
      successMeetDirectLink.href = meetUrl;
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

    // Platform Dropdown Switcher (Talky.io default, Google Meet Auto, Manual Paste)
    if (meetPlatformSelect) {
      meetPlatformSelect.addEventListener("change", syncPlatformPanels);
      syncPlatformPanels();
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
    let currentReportRoomId = null;

    function closeReportModal() {
      if (!reportModal) return;
      reportModal.classList.remove("is-open");
      currentReportRoomId = null;
    }

    if (reportCloseDot)
      reportCloseDot.addEventListener("click", closeReportModal);
    if (reportCancelBtn)
      reportCancelBtn.addEventListener("click", closeReportModal);

    // Event delegation for Join Meeting click counter (deduped per session)
    document.addEventListener("click", (e) => {
      const joinLink = e.target.closest(".join-meeting-link");
      if (!joinLink) return;
      const roomId = joinLink.getAttribute("data-room-id");
      if (!roomId || roomId.startsWith("mock-")) return;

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
      const room = state.rooms.find((r) => r.id === roomId);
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
        if (reportModal) reportModal.classList.add("is-open");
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
          const reportRes = await window.OpenRoomDB.reportRoom({
            roomId: currentReportRoomId,
            reason,
            details,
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

    // Privacy Policy Modal Elements
    const privacyPolicyModal = document.getElementById("privacyPolicyModal");
    const privacyCloseDot = document.getElementById("privacyCloseDot");
    const privacyDoneBtn = document.getElementById("privacyDoneBtn");

    function openPrivacyModal() {
      if (privacyPolicyModal) privacyPolicyModal.classList.add("is-open");
    }

    function closePrivacyModal() {
      if (privacyPolicyModal) privacyPolicyModal.classList.remove("is-open");
      clearModalHash();
    }

    if (privacyCloseDot)
      privacyCloseDot.addEventListener("click", closePrivacyModal);
    if (privacyDoneBtn)
      privacyDoneBtn.addEventListener("click", closePrivacyModal);

    document.querySelectorAll(".header-privacy-trigger").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openPrivacyModal();
      });
    });

    // Buy Us a Coffee Modal Elements
    const coffeeModal = document.getElementById("coffeeModal");
    const coffeeCloseDot = document.getElementById("coffeeCloseDot");
    const coffeeDoneBtn = document.getElementById("coffeeDoneBtn");
    const coffeeSupportLink = document.getElementById("coffeeSupportLink");

    if (
      coffeeSupportLink &&
      window.HANGOUT_CONFIG &&
      window.HANGOUT_CONFIG.SUPPORT_URL
    ) {
      coffeeSupportLink.href = window.HANGOUT_CONFIG.SUPPORT_URL;
    }

    function openCoffeeModal() {
      if (coffeeModal) coffeeModal.classList.add("is-open");
    }

    function closeCoffeeModal() {
      if (coffeeModal) coffeeModal.classList.remove("is-open");
      clearModalHash();
    }

    if (coffeeCloseDot)
      coffeeCloseDot.addEventListener("click", closeCoffeeModal);
    if (coffeeDoneBtn)
      coffeeDoneBtn.addEventListener("click", closeCoffeeModal);

    document.querySelectorAll(".header-coffee-trigger").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openCoffeeModal();
      });
    });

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
        const candidateUrl = /^(meet\.google\.com|talky\.io)\//i.test(raw)
          ? `https://${raw}`
          : raw;
        let targetUrl = "";

        if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(raw)) {
          targetUrl = `https://meet.google.com/${raw.toLowerCase()}`;
        } else if (
          window.OpenRoomValidation &&
          window.OpenRoomValidation.isValidRoomUrl(candidateUrl)
        ) {
          targetUrl = window.OpenRoomValidation.normalizeRoomUrl(candidateUrl);
        }

        if (!targetUrl) {
          if (privateJoinError) {
            privateJoinError.textContent =
              "Enter a valid Google Meet code (e.g. abc-defg-hij), Google Meet URL, or Talky.io room link.";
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
      privacyPolicyModal,
      coffeeModal,
      joinPrivateModal,
    ].forEach((modal) => {
      if (modal) {
        modal.addEventListener("click", (e) => {
          if (e.target === modal) {
            modal.classList.remove("is-open");
            clearModalHash();
            if (modal === reportModal) {
              currentReportRoomId = null;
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
        closePrivacyModal();
        closeCoffeeModal();
        closePrivateJoinModal();
      }
    });

    // Form Submission: Automated or Manual Google Meet Publishing
    if (createmeetForm) {
      createmeetForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const titleInput = document.getElementById("meetTitleInput");
        const categorySelect = document.getElementById("meetCategorySelect");
        const descInput = document.getElementById("meetDescInput");
        const meetUrlInput = document.getElementById("meetMeetUrlInput");
        const durationSelect = document.getElementById("meetDurationSelect");
        const honeypotInput = document.getElementById("meetHoneypot");

        const title = titleInput.value.trim();
        const category = categorySelect.value;
        const description = descInput.value.trim();
        const durationMinutes = parseInt(durationSelect.value, 10) || 60;
        const honeypot = honeypotInput ? honeypotInput.value : "";

        // Read selected platform mode: "talky" (default), "google_auto", or "manual"
        const platformMode = meetPlatformSelect
          ? meetPlatformSelect.value
          : "talky";
        const manualMeetUrl =
          platformMode === "manual" ? (meetUrlInput?.value || "").trim() : "";

        // Reset previous errors
        if (publishFormErrors) {
          publishFormErrors.style.display = "none";
          publishFormErrors.innerHTML = "";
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

        // For Talky.io: validate synchronously first, then open room tab immediately inside user gesture
        let pregeneratedTalkyUrl = null;
        let launchedSynchronously = false;
        let syncWinRef = null;
        let popupBlocked = false;

        if (platformMode === "talky") {
          const preCheck = window.OpenRoomValidation.validateRoomInput({
            title,
            category,
            description,
            durationMinutes,
            honeypot,
            isAutoMeet: true,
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

          pregeneratedTalkyUrl = window.OpenRoomManager.generateTalkyUrl(title);
          try {
            syncWinRef = window.open(pregeneratedTalkyUrl, "_blank");
            launchedSynchronously = true;
            if (!syncWinRef) popupBlocked = true;
          } catch (popupErr) {
            launchedSynchronously = true;
            popupBlocked = true;
          }
        }

        // Set Loading State
        if (modalPublishBtn) {
          modalPublishBtn.disabled = true;
          modalPublishBtn.textContent =
            platformMode === "google_auto"
              ? "Authorizing Google..."
              : "Publishing Room...";
        }

        try {
          let result;

          if (platformMode === "talky") {
            result = await window.OpenRoomManager.publishRoomWithTalky({
              title,
              category,
              description,
              durationMinutes,
              honeypot,
              pregeneratedUrl: pregeneratedTalkyUrl,
            });
          } else if (platformMode === "manual") {
            result = await window.OpenRoomManager.publishRoomManual({
              title,
              category,
              description,
              meetUrl: manualMeetUrl,
              durationMinutes,
              honeypot,
            });
          } else {
            result = await window.OpenRoomManager.publishRoomWithGoogleMeet({
              title,
              category,
              description,
              durationMinutes,
              honeypot,
            });
          }

          if (!result.success) {
            // Close orphaned Talky tab if saving to Supabase failed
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
            try {
              const launchedWin = window.open(result.meetUrl, "_blank");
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
          closeModal();

          // 3. Open Success Dialog with private management link and direct room launcher
          openSuccessModal(
            result.room,
            result.managementUrl,
            durationMinutes,
            result.meetUrl,
            popupBlocked,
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

    realtimeChannel = window.OpenRoomDB.subscribeToRooms((payload) => {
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
          const roomObj = {
            id: newRecord.id,
            title: newRecord.title,
            category: newRecord.category,
            description: newRecord.description || "No description provided.",
            meetUrl: newRecord.meet_url,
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
          if (idx !== -1) {
            state.rooms[idx] = {
              ...state.rooms[idx],
              title: newRecord.title,
              category: newRecord.category,
              description: newRecord.description || "No description provided.",
              meetUrl: newRecord.meet_url,
              joinCount: Number(newRecord.join_count) || 0,
              postedMinutesAgo: meta.postedMinutesAgo,
              expiresInMinutes: meta.expiresInMinutes,
              freshness: meta.freshness,
            };
          }
        }
        renderRooms();
      }
    });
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

    // Filter out expired rooms (auto-prune dead listings)
    const beforeCount = state.rooms.length;
    state.rooms = state.rooms.filter((room) => {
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

  function init() {
    setupCategoryFiltering();
    setupSearch();
    setupModal();
    loadActiveRooms();
    checkManagementParam();

    if (window.location.hash === "#createmeetModal") {
      openModal();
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
