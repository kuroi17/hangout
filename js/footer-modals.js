/**
 * hangout — Shared Footer Modals Controller (Buy Us a Coffee + Contact/Feedback Form)
 * Works across index.html, hangout.html, about.html, and privacy.html without extra dependencies.
 */

(function () {
  "use strict";

  function clearHash() {
    if (window.location.hash) {
      window.history.replaceState(
        null,
        document.title,
        window.location.pathname + window.location.search
      );
    }
  }

  async function submitFeedbackToSupabase(name, message, rating) {
    const config = window.HANGOUT_CONFIG || window.OPENROOM_CONFIG || {};
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
      throw new Error("Feedback service is temporarily unavailable.");
    }

    const safeMessage =
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.censorProfanity === "function"
        ? window.OpenRoomValidation.censorProfanity(message)
        : message;
    const safeName =
      name &&
      window.OpenRoomValidation &&
      typeof window.OpenRoomValidation.censorProfanity === "function"
        ? window.OpenRoomValidation.censorProfanity(name)
        : name;

    const res = await fetch(`${config.SUPABASE_URL}/rest/v1/feedback`, {
      method: "POST",
      headers: {
        apikey: config.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${config.SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        name: safeName || null,
        message: safeMessage,
        rating: rating || null,
      }),
    });

    if (!res.ok) {
      let errMsg = "Could not send message. Please try again.";
      try {
        const errJson = await res.json();
        if (errJson && errJson.message) errMsg = errJson.message;
      } catch (e) {
        // Use fallback message
      }
      throw new Error(errMsg);
    }
  }

  async function initVisitorCounter() {
    const countEl = document.getElementById("visitorCountValue");
    if (!countEl) return;

    const config = window.HANGOUT_CONFIG || window.OPENROOM_CONFIG || {};
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return;

    let highestShown = 0;
    const renderCount = (val) => {
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0) return;
      if (n > highestShown) {
        highestShown = n;
        countEl.textContent = n.toLocaleString();
      }
    };

    if (
      window.OpenRoomDB &&
      typeof window.OpenRoomDB.onVisitorCountUpdate === "function"
    ) {
      window.OpenRoomDB.onVisitorCountUpdate(renderCount);
    }

    const headers = {
      apikey: config.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${config.SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
    };

    try {
      const countedKey = "hangout_visitor_counted";
      const alreadyCounted = sessionStorage.getItem(countedKey) === "1";
      let count = null;

      if (!alreadyCounted) {
        const res = await fetch(
          `${config.SUPABASE_URL}/rest/v1/rpc/increment_visitor_count`,
          { method: "POST", headers, body: "{}" }
        );
        if (res.ok) {
          count = await res.json();
          sessionStorage.setItem(countedKey, "1");
          if (
            typeof count === "number" &&
            window.OpenRoomDB &&
            typeof window.OpenRoomDB.broadcastVisitorCount === "function"
          ) {
            window.OpenRoomDB.broadcastVisitorCount(count);
          }
        }
      } else {
        const res = await fetch(
          `${config.SUPABASE_URL}/rest/v1/site_stats?id=eq.main&select=visitor_count`,
          { method: "GET", headers }
        );
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows) && rows[0]) {
            count = rows[0].visitor_count;
          }
        }
      }

      if (typeof count === "number") {
        renderCount(count);
      }
    } catch (e) {
      // Keep fallback "--" silently if offline
    }
  }

  function initFooterModals() {
    // 1. Buy Us a Coffee Modal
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

    function openCoffee() {
      if (coffeeModal) coffeeModal.classList.add("is-open");
    }

    function closeCoffee() {
      if (coffeeModal) coffeeModal.classList.remove("is-open");
      clearHash();
    }

    document.querySelectorAll(".header-coffee-trigger").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openCoffee();
      });
    });

    if (coffeeCloseDot) coffeeCloseDot.addEventListener("click", closeCoffee);
    if (coffeeDoneBtn) coffeeDoneBtn.addEventListener("click", closeCoffee);
    if (coffeeModal) {
      coffeeModal.addEventListener("click", (e) => {
        if (e.target === coffeeModal) closeCoffee();
      });
    }

    // 2. Contact / Feedback Modal
    const contactModal = document.getElementById("contactModal");
    const contactCloseDot = document.getElementById("contactCloseDot");
    const contactCancelBtn = document.getElementById("contactCancelBtn");
    const contactForm = document.getElementById("contactFeedbackForm");
    const contactNameInput = document.getElementById("contactNameInput");
    const contactMessageInput = document.getElementById("contactMessageInput");
    const contactFormError = document.getElementById("contactFormError");
    const contactFormSuccess = document.getElementById("contactFormSuccess");
    const contactSubmitBtn = document.getElementById("contactSubmitBtn");
    const starGroup = document.getElementById("contactStarRating");
    const ratingText = document.getElementById("contactRatingText");
    const starButtons = starGroup
      ? Array.from(starGroup.querySelectorAll(".star-rating-btn"))
      : [];
    let selectedRating = 0;

    function renderStars(hoverVal) {
      const activeVal = hoverVal || selectedRating;
      starButtons.forEach((btn) => {
        const val = parseInt(btn.dataset.rating, 10);
        btn.classList.toggle("is-active", val <= selectedRating);
        btn.classList.toggle("is-hover", Boolean(hoverVal && val <= hoverVal));
        btn.setAttribute("aria-checked", String(val === selectedRating));
      });
      if (ratingText) {
        ratingText.textContent = activeVal ? `${activeVal} / 5` : "";
      }
    }

    starButtons.forEach((btn) => {
      btn.addEventListener("mouseenter", () => {
        renderStars(parseInt(btn.dataset.rating, 10));
      });
      btn.addEventListener("click", () => {
        const val = parseInt(btn.dataset.rating, 10);
        selectedRating = selectedRating === val ? 0 : val;
        renderStars(0);
      });
    });

    if (starGroup) {
      starGroup.addEventListener("mouseleave", () => renderStars(0));
    }

    function openContact() {
      if (!contactModal) return;
      if (contactFormError) contactFormError.style.display = "none";
      if (contactFormSuccess) contactFormSuccess.style.display = "none";
      if (contactForm) contactForm.reset();
      selectedRating = 0;
      renderStars(0);
      contactModal.classList.add("is-open");
      if (contactMessageInput) {
        setTimeout(() => contactMessageInput.focus(), 100);
      }
    }

    function closeContact() {
      if (contactModal) contactModal.classList.remove("is-open");
      clearHash();
    }

    document.querySelectorAll(".header-contact-trigger").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        openContact();
      });
    });

    if (contactCloseDot) contactCloseDot.addEventListener("click", closeContact);
    if (contactCancelBtn) contactCancelBtn.addEventListener("click", closeContact);
    if (contactModal) {
      contactModal.addEventListener("click", (e) => {
        if (e.target === contactModal) closeContact();
      });
    }

    if (contactForm) {
      contactForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = (contactNameInput ? contactNameInput.value : "").trim();
        const message = (
          contactMessageInput ? contactMessageInput.value : ""
        ).trim();

        if (contactFormError) contactFormError.style.display = "none";
        if (contactFormSuccess) contactFormSuccess.style.display = "none";

        if (message.length < 3) {
          if (contactFormError) {
            contactFormError.textContent =
              "Please enter a message (at least 3 characters).";
            contactFormError.style.display = "block";
          }
          return;
        }

        if (contactSubmitBtn) {
          contactSubmitBtn.disabled = true;
          contactSubmitBtn.textContent = "Sending...";
        }

        try {
          await submitFeedbackToSupabase(name, message, selectedRating);
          if (contactFormSuccess) contactFormSuccess.style.display = "flex";
          contactForm.reset();
          selectedRating = 0;
          renderStars(0);
          setTimeout(() => {
            closeContact();
            if (contactSubmitBtn) {
              contactSubmitBtn.disabled = false;
              contactSubmitBtn.textContent = "Send Message";
            }
          }, 1200);
        } catch (err) {
          if (contactFormError) {
            contactFormError.textContent =
              err.message || "Failed to send message. Please try again.";
            contactFormError.style.display = "block";
          }
          if (contactSubmitBtn) {
            contactSubmitBtn.disabled = false;
            contactSubmitBtn.textContent = "Send Message";
          }
        }
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeCoffee();
        closeContact();
      }
    });

    initVisitorCounter();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFooterModals);
  } else {
    initFooterModals();
  }
})();
