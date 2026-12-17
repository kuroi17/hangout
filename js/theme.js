/**
 * hngt — Shared Light / Mac Graphite Dark Mode Controller
 * Zero flash (paired with inline <head> init), persisted in localStorage, synced across all pages.
 */

(function () {
  "use strict";

  const THEME_KEY = "hngt_theme_v1";
  const listeners = [];

  function getStoredTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (e) {
      // Ignore storage error
    }
    return "light";
  }

  let currentTheme =
    document.documentElement.dataset.theme === "dark" ? "dark" : getStoredTheme();

  function setSvgVisible(el, visible) {
    if (!el) return;
    el.toggleAttribute("hidden", !visible);
    el.style.display = visible ? "" : "none";
  }

  function syncToggleButtons(theme) {
    const isDark = theme === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      const moonIcon = btn.querySelector("[data-theme-icon='moon']");
      const sunIcon = btn.querySelector("[data-theme-icon='sun']");
      // Show sun when currently dark (click to switch to light), moon when light (click to switch to dark)
      setSvgVisible(moonIcon, !isDark);
      setSvgVisible(sunIcon, isDark);
      btn.setAttribute("aria-pressed", String(isDark));
      btn.title = isDark ? "switch to light mode" : "switch to dark mode";
      btn.setAttribute(
        "aria-label",
        isDark ? "Switch to light mode" : "Switch to dark mode"
      );
    });
  }

  function applyTheme(theme, persist = true) {
    const next = theme === "dark" ? "dark" : "light";
    currentTheme = next;
    if (next === "dark") {
      document.documentElement.dataset.theme = "dark";
    } else {
      delete document.documentElement.dataset.theme;
    }
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (e) {
        // Ignore storage error
      }
    }
    syncToggleButtons(next);
    listeners.forEach((fn) => {
      try {
        fn(next);
      } catch (e) {
        // Ignore listener error
      }
    });
  }

  function wireThemeButtons() {
    syncToggleButtons(currentTheme);
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyTheme(currentTheme === "dark" ? "light" : "dark", true);
        if (window.HngtLobby && typeof window.HngtLobby.playSfx === "function") {
          window.HngtLobby.playSfx("click");
        }
      });
    });
  }

  window.addEventListener("storage", (e) => {
    if (e.key === THEME_KEY && (e.newValue === "dark" || e.newValue === "light")) {
      applyTheme(e.newValue, false);
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireThemeButtons);
  } else {
    wireThemeButtons();
  }

  window.HngtTheme = {
    get() {
      return currentTheme;
    },
    isDark() {
      return currentTheme === "dark";
    },
    set(theme) {
      applyTheme(theme, true);
    },
    toggle() {
      applyTheme(currentTheme === "dark" ? "light" : "dark", true);
    },
    onChange(fn) {
      if (typeof fn === "function") listeners.push(fn);
    },
  };
})();
