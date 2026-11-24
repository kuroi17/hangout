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

  async function submitFeedbackToSupabase(name, message) {
    const config = window.HANGOUT_CONFIG || window.OPENROOM_CONFIG || {};
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
      throw new Error("Feedback service is temporarily unavailable.");
    }

    const res = await fetch(`${config.SUPABASE_URL}/rest/v1/feedback`, {
      method: "POST",
      headers: {
        apikey: config.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${config.SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        name: name || null,
        message,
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

    function openContact() {
      if (!contactModal) return;
      if (contactFormError) contactFormError.style.display = "none";
      if (contactFormSuccess) contactFormSuccess.style.display = "none";
      if (contactForm) contactForm.reset();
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
          await submitFeedbackToSupabase(name, message);
          if (contactFormSuccess) contactFormSuccess.style.display = "flex";
          contactForm.reset();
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
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFooterModals);
  } else {
    initFooterModals();
  }
})();
