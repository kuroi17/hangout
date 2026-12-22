/**
 * hngt — Holiday Edition Controller (Christmas 2026)
 * Single toggle: set HOLIDAY_MODE = "" in January to cleanly disable all holiday styling, snow, lights, & xmas BGM.
 */

(function () {
  "use strict";

  const HOLIDAY_MODE = "christmas"; // Set to "" to restore default non-holiday mode

  if (!HOLIDAY_MODE) {
    delete document.documentElement.dataset.holiday;
    window.HngtHoliday = { mode: "" };
    return;
  }

  document.documentElement.dataset.holiday = HOLIDAY_MODE;
  window.HngtHoliday = { mode: HOLIDAY_MODE };

  function injectFairyLights() {
    const tabBar = document.querySelector(".apple-tab-bar");
    if (!tabBar || !tabBar.parentNode) return;
    if (document.getElementById("hngtHolidayLights")) return;

    const strand = document.createElement("div");
    strand.className = "hngt-holiday-lights";
    strand.id = "hngtHolidayLights";
    strand.setAttribute("aria-hidden", "true");

    const colors = ["is-red", "is-gold", "is-pine", "is-ice"];
    const count = window.innerWidth <= 600 ? 12 : 20;
    for (let i = 0; i < count; i++) {
      const bulb = document.createElement("span");
      bulb.className = `hngt-light-bulb ${colors[i % colors.length]}`;
      strand.appendChild(bulb);
    }

    tabBar.insertAdjacentElement("afterend", strand);
  }

  function startSnowfall() {
    if (document.getElementById("hngtSnowCanvas")) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.id = "hngtSnowCanvas";
    canvas.className = "hngt-snow-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes = [];
    let rafId = null;
    let lastTs = 0;

    function createFlakes() {
      const count = w <= 600 ? 24 : w <= 1024 ? 32 : 42;
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.5 + Math.random() * 2.4,
        vy: 18 + Math.random() * 26,
        driftAmp: 10 + Math.random() * 18,
        driftFreq: 0.45 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.42,
      }));
    }

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!flakes.length) createFlakes();
    }

    function tick(ts) {
      if (document.hidden) {
        rafId = null;
        lastTs = 0;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const tSec = ts / 1000;

      ctx.clearRect(0, 0, w, h);
      const isDark = document.documentElement.dataset.theme === "dark";
      const rgb = isDark ? "234, 243, 255" : "138, 178, 224";

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt;
        const x = f.x + Math.sin(tSec * f.driftFreq + f.phase) * f.driftAmp;
        if (f.y > h + 6) {
          f.y = -6;
          f.x = Math.random() * w;
        }
        ctx.fillStyle = `rgba(${rgb}, ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(tick);
    }

    function resume() {
      if (!rafId && !document.hidden) {
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      }
    }

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) resume();
    });
    resume();
  }

  function initHoliday() {
    injectFairyLights();
    // Skip full-screen snow on embedded video call room so WebRTC call stays 100% distraction-free
    if (!document.getElementById("roomFrameWrap")) {
      startSnowfall();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHoliday);
  } else {
    initHoliday();
  }
})();
