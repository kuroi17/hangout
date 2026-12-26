/**
 * hngt — Synced YouTube Watch-Together Mini-Player
 * Zero DB, zero server cost, lazy-loads YouTube IFrame API only when opened.
 * Syncs video load, play, pause, and seek across everyone in the current public or private lobby.
 */

(function () {
  "use strict";

  const toggleBtn = document.getElementById("watchTogetherBtn");
  const windowEl = document.getElementById("lobbyWatchWindow");
  const closeDot = document.getElementById("watchCloseDot");
  const formEl = document.getElementById("watchUrlForm");
  const urlInput = document.getElementById("watchUrlInput");
  const statusEl = document.getElementById("watchStatusText");
  const stageEl = document.getElementById("watchPlayerStage");
  const emptyEl = document.getElementById("watchEmptyState");

  if (!windowEl || !stageEl) return;

  const state = {
    isOpen: false,
    apiLoading: false,
    apiReady: false,
    player: null,
    playerReady: false,
    videoId: "",
    playing: false,
    lastTime: 0,
    lastUpdatedAt: 0,
    suppressBroadcastUntil: 0,
    pendingLoad: null,
    dragOffset: { x: 0, y: 0 },
  };

  function lobby() {
    return window.HngtLobby || null;
  }

  function parseYouTubeId(raw) {
    const str = String(raw || "").trim();
    if (!str) return "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    try {
      const u = new URL(str.startsWith("http") ? str : `https://${str}`);
      const host = u.hostname.replace(/^www\./i, "").toLowerCase();
      if (host === "youtu.be") {
        const seg = u.pathname.split("/").filter(Boolean)[0] || "";
        return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : "";
      }
      if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
        const v = u.searchParams.get("v");
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
        const parts = u.pathname.split("/").filter(Boolean);
        if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0])) {
          return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : "";
        }
      }
    } catch (e) {
      // Fallback regex
    }
    const m = str.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : "";
  }

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg || "";
  }

  function syncBgmForPlayback(isPlayingVideo) {
    const api = lobby();
    if (!api || typeof api.setBgmSuppressed !== "function") return;
    api.setBgmSuppressed(Boolean(isPlayingVideo));
  }

  function ensureYouTubeApi(onReady) {
    if (window.YT && typeof window.YT.Player === "function") {
      state.apiReady = true;
      onReady();
      return;
    }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") {
        try { prev(); } catch (e) {}
      }
      state.apiReady = true;
      onReady();
    };
    if (!state.apiLoading) {
      state.apiLoading = true;
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    }
  }

  function broadcastWatch(payload) {
    const api = lobby();
    if (!api || typeof api.sendWatchEvent !== "function") return;
    api.sendWatchEvent(payload);
  }

  function mountOrLoadVideo(videoId, startSec = 0, shouldPlay = true, fromRemote = false) {
    if (!videoId) return;
    state.videoId = videoId;
    state.playing = Boolean(shouldPlay);
    state.lastTime = Number(startSec) || 0;
    state.lastUpdatedAt = Date.now();
    if (emptyEl) emptyEl.hidden = true;

    if (fromRemote) {
      state.suppressBroadcastUntil = Date.now() + 1400;
    }

    ensureYouTubeApi(() => {
      if (!state.player) {
        let holder = document.getElementById("watchYtPlayerMount");
        if (!holder) {
          holder = document.createElement("div");
          holder.id = "watchYtPlayerMount";
          stageEl.appendChild(holder);
        }
        state.player = new window.YT.Player("watchYtPlayerMount", {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: shouldPlay ? 1 : 0,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            start: Math.max(0, Math.floor(startSec)),
          },
          events: {
            onReady: () => {
              state.playerReady = true;
              if (state.pendingLoad) {
                const p = state.pendingLoad;
                state.pendingLoad = null;
                mountOrLoadVideo(p.videoId, p.time, p.playing, true);
                return;
              }
              if (shouldPlay) {
                try { state.player.playVideo(); } catch (e) {}
              } else {
                try { state.player.pauseVideo(); } catch (e) {}
              }
            },
            onStateChange: (ev) => {
              if (!window.YT || !window.YT.PlayerState) return;
              const PS = window.YT.PlayerState;
              const curTime =
                state.player && typeof state.player.getCurrentTime === "function"
                  ? state.player.getCurrentTime()
                  : 0;
              state.lastTime = curTime;
              state.lastUpdatedAt = Date.now();

              if (ev.data === PS.PLAYING) {
                state.playing = true;
                syncBgmForPlayback(true);
                setStatus("synced · playing");
                if (Date.now() > state.suppressBroadcastUntil) {
                  broadcastWatch({ action: "play", videoId: state.videoId, time: curTime });
                }
              } else if (ev.data === PS.PAUSED) {
                state.playing = false;
                syncBgmForPlayback(false);
                setStatus("synced · paused");
                if (Date.now() > state.suppressBroadcastUntil) {
                  broadcastWatch({ action: "pause", videoId: state.videoId, time: curTime });
                }
              } else if (ev.data === PS.ENDED) {
                state.playing = false;
                syncBgmForPlayback(false);
                setStatus("ended");
              }
            },
          },
        });
        return;
      }

      if (!state.playerReady) {
        state.pendingLoad = { videoId, time: startSec, playing: shouldPlay };
        return;
      }

      try {
        const curData = state.player.getVideoData ? state.player.getVideoData() : null;
        const curId = curData && curData.video_id;
        if (curId !== videoId) {
          if (shouldPlay) {
            state.player.loadVideoById({ videoId, startSeconds: Math.max(0, startSec) });
          } else {
            state.player.cueVideoById({ videoId, startSeconds: Math.max(0, startSec) });
          }
        } else {
          const curT = state.player.getCurrentTime ? state.player.getCurrentTime() : 0;
          if (Math.abs(curT - startSec) > 1.8) {
            state.player.seekTo(Math.max(0, startSec), true);
          }
          if (shouldPlay) state.player.playVideo();
          else state.player.pauseVideo();
        }
      } catch (e) {
        // Ignore player transient error
      }
    });
  }

  function openWatchWindow(silent = false) {
    state.isOpen = true;
    windowEl.hidden = false;
    if (toggleBtn) toggleBtn.classList.add("is-active");
    if (!silent) {
      const api = lobby();
      if (api) api.playSfx("click");
    }
    if (!state.videoId) {
      broadcastWatch({ action: "sync_req" });
    }
  }

  function closeWatchWindow() {
    state.isOpen = false;
    windowEl.hidden = true;
    if (toggleBtn) toggleBtn.classList.remove("is-active");
    if (state.player && state.playerReady && typeof state.player.pauseVideo === "function") {
      state.suppressBroadcastUntil = Date.now() + 1200;
      try { state.player.pauseVideo(); } catch (e) {}
    }
    state.playing = false;
    syncBgmForPlayback(false);
  }

  function handleIncomingWatchEvent(payload) {
    if (!payload || !payload.action) return;
    const act = payload.action;

    if (act === "sync_req") {
      if (!state.videoId) return;
      const curTime =
        state.player && state.playerReady && typeof state.player.getCurrentTime === "function"
          ? state.player.getCurrentTime()
          : state.lastTime;
      broadcastWatch({
        action: "sync_res",
        videoId: state.videoId,
        time: curTime,
        playing: state.playing,
      });
      return;
    }

    if (act === "load" || act === "sync_res") {
      const vid = parseYouTubeId(payload.videoId);
      if (!vid) return;
      if (act === "load") {
        openWatchWindow(true);
        const who = payload.fromName || "someone";
        setStatus(`${who} queued a video`);
        const api = lobby();
        if (api) api.postSystemLine(`${who} started watch together`);
      } else if (!state.isOpen) {
        return;
      }
      mountOrLoadVideo(vid, Number(payload.time) || 0, payload.playing !== false, true);
      return;
    }

    if (!state.isOpen || !state.videoId) return;
    if (act === "play") {
      const vid = parseYouTubeId(payload.videoId) || state.videoId;
      setStatus(`${payload.fromName || "peer"} resumed`);
      mountOrLoadVideo(vid, Number(payload.time) || 0, true, true);
    } else if (act === "pause") {
      const vid = parseYouTubeId(payload.videoId) || state.videoId;
      setStatus(`${payload.fromName || "peer"} paused`);
      mountOrLoadVideo(vid, Number(payload.time) || 0, false, true);
    }
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.isOpen) {
        const api = lobby();
        if (api) api.playSfx("click");
        closeWatchWindow();
      } else {
        openWatchWindow(false);
      }
    });
  }

  if (closeDot) {
    closeDot.addEventListener("click", () => {
      const api = lobby();
      if (api) api.playSfx("click");
      closeWatchWindow();
    });
  }

  if (formEl && urlInput) {
    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const vid = parseYouTubeId(urlInput.value);
      const api = lobby();
      if (!vid) {
        if (api) api.playSfx("reject");
        setStatus("paste a valid youtube link");
        return;
      }
      if (api) api.playSfx("click");
      urlInput.value = "";
      setStatus("loading...");
      mountOrLoadVideo(vid, 0, true, false);
      broadcastWatch({ action: "load", videoId: vid, time: 0, playing: true });
    });
  }

  // Desktop draggable mini-player by titlebar
  (function setupWatchDrag() {
    const bar = windowEl.querySelector(".watch-titlebar");
    if (!bar) return;
    let dragging = false;
    let sx = 0;
    let sy = 0;
    let bx = 0;
    let by = 0;
    bar.addEventListener("pointerdown", (e) => {
      if (window.innerWidth <= 760) return;
      if (e.button !== 0 || e.target.closest("button, input")) return;
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      bx = state.dragOffset.x;
      by = state.dragOffset.y;
      if (bar.setPointerCapture) {
        try { bar.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });
    bar.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      state.dragOffset.x = bx + (e.clientX - sx);
      state.dragOffset.y = by + (e.clientY - sy);
      windowEl.style.transform = `translate3d(${Math.round(state.dragOffset.x)}px, ${Math.round(state.dragOffset.y)}px, 0)`;
    });
    const end = () => { dragging = false; };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
  })();

  function wireWatchBridge() {
    const api = lobby();
    if (!api || typeof api.onWatchEvent !== "function") return;
    api.onWatchEvent(handleIncomingWatchEvent);
    if (typeof api.onChannelReady === "function") {
      api.onChannelReady(() => {
        broadcastWatch({ action: "sync_req" });
      });
    }
  }

  if (window.HngtLobby) wireWatchBridge();
  else window.addEventListener("DOMContentLoaded", wireWatchBridge);

  window.HngtWatch = { open: openWatchWindow, close: closeWatchWindow };
})();
