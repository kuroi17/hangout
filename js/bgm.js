/**
 * hngt — Shared Cozy Café Jazz BGM Player (Lobby + Directory)
 * 5 compressed MP3 tracks, continuous back-to-back loop, synced mute key, seamless page handoff.
 */

(function () {
  "use strict";

  const MUTE_KEY = "hngt_lobby_sfx_muted_v1";
  const IS_CHRISTMAS = document.documentElement.dataset.holiday === "christmas";
  const STATE_KEY = IS_CHRISTMAS ? "hngt_bgm_state_xmas_v1" : "hngt_bgm_state_v1";
  const TARGET_VOLUME = 0.13;
  const TRACKS = IS_CHRISTMAS
    ? [
        "assets/bgm/xmas-1.mp3",
        "assets/bgm/xmas-2.mp3",
        "assets/bgm/xmas-3.mp3",
        "assets/bgm/xmas-4.mp3",
      ]
    : [
        "assets/bgm/jazz-1.mp3",
        "assets/bgm/jazz-2.mp3",
        "assets/bgm/jazz-3.mp3",
        "assets/bgm/jazz-4.mp3",
        "assets/bgm/jazz-5.mp3",
      ];

  // Keep consistent shuffled order within the session, or generate fresh once per session
  let playlist = TRACKS.slice();
  let trackIdx = 0;
  let resumeTime = 0;

  try {
    const savedRaw = sessionStorage.getItem(STATE_KEY);
    if (savedRaw) {
      const saved = JSON.parse(savedRaw);
      if (Array.isArray(saved.playlist) && saved.playlist.length === TRACKS.length) {
        playlist = saved.playlist;
      }
      if (typeof saved.trackIdx === "number" && saved.trackIdx >= 0 && saved.trackIdx < playlist.length) {
        trackIdx = saved.trackIdx;
      }
      if (typeof saved.time === "number" && saved.time > 0 && isFinite(saved.time)) {
        resumeTime = saved.time;
      }
    } else {
      for (let i = playlist.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = playlist[i];
        playlist[i] = playlist[j];
        playlist[j] = tmp;
      }
    }
  } catch (e) {
    // Ignore storage errors
  }

  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
  } catch (e) {
    muted = false;
  }

  let audio = null;
  let unlocked = false;
  let consecutiveErrors = 0;
  const listeners = [];

  function saveSessionState() {
    try {
      sessionStorage.setItem(
        STATE_KEY,
        JSON.stringify({
          playlist,
          trackIdx,
          time: audio && !isNaN(audio.currentTime) ? Math.floor(audio.currentTime) : resumeTime,
        })
      );
    } catch (e) {
      // Ignore storage errors
    }
  }

  function notifyListeners() {
    listeners.forEach((fn) => {
      try {
        fn(muted);
      } catch (e) {
        // Ignore listener error
      }
    });
  }

  function advanceTrack() {
    if (!audio || muted || document.hidden) return;
    trackIdx = (trackIdx + 1) % playlist.length;
    resumeTime = 0;
    audio.src = playlist[trackIdx];
    audio.load();
    audio.volume = TARGET_VOLUME;
    saveSessionState();
    const p = audio.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "none";
    audio.volume = TARGET_VOLUME;
    audio.src = playlist[trackIdx];
    if (resumeTime > 0) {
      const seekOnce = () => {
        try {
          if (audio.duration && resumeTime < audio.duration - 2) {
            audio.currentTime = resumeTime;
          }
        } catch (e) {
          // Ignore seek error
        }
        resumeTime = 0;
      };
      audio.addEventListener("loadedmetadata", seekOnce, { once: true });
    }
    audio.addEventListener("playing", () => {
      consecutiveErrors = 0;
    });
    audio.addEventListener("ended", () => {
      advanceTrack();
    });
    audio.addEventListener("error", () => {
      consecutiveErrors += 1;
      if (consecutiveErrors < playlist.length) {
        advanceTrack();
      }
    });
    return audio;
  }

  function playCurrent() {
    if (muted || document.hidden) return;
    const el = ensureAudio();
    el.volume = TARGET_VOLUME;
    if (el.ended) {
      advanceTrack();
      return;
    }
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        unlocked = true;
      }).catch(() => {});
    }
  }

  function pauseCurrent() {
    saveSessionState();
    if (audio && !audio.paused) {
      audio.pause();
    }
  }

  function setMuted(val, persist = true) {
    muted = Boolean(val);
    if (persist) {
      try {
        localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      } catch (e) {
        // Ignore storage error
      }
    }
    if (muted) {
      pauseCurrent();
    } else {
      unlocked = true;
      playCurrent();
    }
    notifyListeners();
  }

  // Standalone button wiring for Directory (or any page with #dirBgmToggleBtn)
  function wireDirectoryToggle() {
    const btn = document.getElementById("dirBgmToggleBtn");
    if (!btn) return;
    const iconOn = document.getElementById("dirBgmIconOn");
    const iconOff = document.getElementById("dirBgmIconOff");

    const setSvgVisible = (el, visible) => {
      if (!el) return;
      el.toggleAttribute("hidden", !visible);
      el.style.display = visible ? "" : "none";
    };

    const syncUi = (isMuted) => {
      setSvgVisible(iconOn, !isMuted);
      setSvgVisible(iconOff, isMuted);
      btn.setAttribute("aria-pressed", String(!isMuted));
      btn.title = isMuted ? "unmute music" : "mute music";
      btn.setAttribute("aria-label", isMuted ? "Unmute background music" : "Mute background music");
    };

    syncUi(muted);
    listeners.push(syncUi);

    btn.addEventListener("click", () => {
      setMuted(!muted, true);
    });

    // Try immediate autoplay (works after in-site navigation on many browsers) + first-gesture fallback
    if (!muted) {
      playCurrent();
    }
    const unlockOnce = () => {
      unlocked = true;
      if (!muted) playCurrent();
    };
    window.addEventListener("pointerdown", unlockOnce, { once: true });
    window.addEventListener("keydown", unlockOnce, { once: true });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseCurrent();
      else if (!muted && unlocked) playCurrent();
    });
  }

  window.addEventListener("pagehide", saveSessionState);
  window.addEventListener("beforeunload", saveSessionState);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireDirectoryToggle);
  } else {
    wireDirectoryToggle();
  }

  window.HngtBgm = {
    isMuted() {
      return muted;
    },
    unlock() {
      unlocked = true;
      if (!muted) playCurrent();
    },
    pause() {
      pauseCurrent();
    },
    resume() {
      if (!muted && unlocked) playCurrent();
    },
    setMuted(val) {
      setMuted(val, true);
    },
  };
})();
