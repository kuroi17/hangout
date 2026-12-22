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

  function drawCrystalFlake(ctx, x, y, radius, angle, strokeStyle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = radius > 4.2 ? 1.35 : 1.05;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      const dx = Math.cos(a) * radius;
      const dy = Math.sin(a) * radius;
      ctx.beginPath();
      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
      ctx.stroke();
    }
    ctx.restore();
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
      const count = w <= 600 ? 34 : w <= 1024 ? 50 : 68;
      flakes = Array.from({ length: count }, (_, idx) => {
        // 3 depth layers for natural parallax: background dust, mid flurries, foreground crystals
        const depth = idx % 3;
        const isCrystal = depth === 2 || (depth === 1 && idx % 2 === 0);
        const r =
          depth === 0
            ? 1.6 + Math.random() * 1.4
            : depth === 1
              ? 2.8 + Math.random() * 1.8
              : 4.2 + Math.random() * 2.1;
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r,
          isCrystal,
          vy: depth === 0 ? 22 + Math.random() * 14 : depth === 1 ? 34 + Math.random() * 18 : 48 + Math.random() * 22,
          vxWind: 6 + depth * 4,
          driftAmp: 12 + depth * 10 + Math.random() * 12,
          driftFreq: 0.5 + Math.random() * 0.75,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.9),
          alpha: depth === 0 ? 0.36 + Math.random() * 0.2 : depth === 1 ? 0.56 + Math.random() * 0.24 : 0.72 + Math.random() * 0.24,
        };
      });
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
      const crystalRgb = isDark ? "236, 246, 255" : "96, 148, 206";
      const softRgb = isDark ? "226, 240, 255" : "120, 168, 220";

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.vy * dt;
        f.x += f.vxWind * dt;
        f.rot += f.rotSpeed * dt;
        if (f.y > h + 10) {
          f.y = -10;
          f.x = Math.random() * w;
        }
        if (f.x > w + 24) f.x = -24;
        const drawX = f.x + Math.sin(tSec * f.driftFreq + f.phase) * f.driftAmp;

        if (f.isCrystal) {
          drawCrystalFlake(ctx, drawX, f.y, f.r, f.rot, `rgba(${crystalRgb}, ${f.alpha})`);
        } else {
          ctx.fillStyle = `rgba(${softRgb}, ${f.alpha})`;
          ctx.beginPath();
          ctx.arc(drawX, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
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
