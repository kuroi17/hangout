/**
 * OpenRoom — Supabase Database Client & Operations
 * Modular interface for querying rooms, creating rooms, reporting, and deleting via RPC.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  let client = null;
  let activeFeedChannel = null;
  let activeFeedReady = false;
  let pendingVisitorBroadcast = null;
  const visitorListeners = [];

  function getOrCreatePresenceId() {
    try {
      let id = sessionStorage.getItem("hangout_presence_id") || "";
      if (!id) {
        id =
          "u-" +
          Math.random().toString(36).slice(2, 10) +
          Date.now().toString(36);
        sessionStorage.setItem("hangout_presence_id", id);
      }
      return id;
    } catch (e) {
      return "u-" + Math.random().toString(36).slice(2, 10);
    }
  }

  function computeFeedPresence(presenceState) {
    const state = presenceState || {};
    const keys = Object.keys(state);
    const uniqueUsers = new Set();
    const roomCounts = {};

    keys.forEach((k) => {
      uniqueUsers.add(k.split(":")[0]);
      const metas = state[k];
      if (!Array.isArray(metas)) return;
      const seenRoomsForUser = new Set();
      metas.forEach((m) => {
        if (m && m.room_id && !seenRoomsForUser.has(m.room_id)) {
          seenRoomsForUser.add(m.room_id);
          roomCounts[m.room_id] = (roomCounts[m.room_id] || 0) + 1;
        }
      });
    });

    return {
      onlineCount: Math.max(1, uniqueUsers.size),
      roomCounts,
    };
  }

  function notifyVisitorCount(count) {
    const n = Number(count);
    if (!Number.isFinite(n) || n <= 0) return;
    visitorListeners.forEach((fn) => {
      try {
        fn(n);
      } catch (e) {
        // Ignore listener error
      }
    });
  }

  function attachVisitorFeedListeners(channel) {
    channel.on("broadcast", { event: "visitor_count" }, ({ payload }) => {
      if (payload && typeof payload.count === "number") {
        notifyVisitorCount(payload.count);
      }
    });
    channel.on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "site_stats" },
      (payload) => {
        const next = payload && payload.new && payload.new.visitor_count;
        if (typeof next === "number") notifyVisitorCount(next);
      }
    );
  }

  function flushPendingVisitorBroadcast(channel) {
    if (pendingVisitorBroadcast == null || !channel) return;
    const count = pendingVisitorBroadcast;
    pendingVisitorBroadcast = null;
    try {
      channel.send({
        type: "broadcast",
        event: "visitor_count",
        payload: { count },
      });
    } catch (e) {
      // Ignore transient broadcast error
    }
  }

  function getClient() {
    if (client) return client;
    const config = window.OPENROOM_CONFIG || window.HANGOUT_CONFIG;
    if (window.supabase && config && config.SUPABASE_URL && config.SUPABASE_ANON_KEY) {
      client = window.supabase.createClient(
        config.SUPABASE_URL,
        config.SUPABASE_ANON_KEY
      );
      return client;
    }
    console.warn("OpenRoomDB: Supabase client library not loaded yet.");
    return null;
  }

  const DBService = {
    getClient,
    /**
     * Fetch all active rooms that have not expired.
     * Uses the public active_rooms view (management token hash excluded).
     */
    async fetchActiveRooms(category) {
      const db = getClient();
      if (!db) return { data: [], error: "Supabase client not initialized" };

      let query = db
        .from("active_rooms")
        .select("id, title, category, description, meet_url, created_at, expires_at, join_count, is_locked")
        .order("created_at", { ascending: false })
        .limit(50);

      if (category && category !== "all") {
        query = query.eq("category", category);
      }

      const { data, error } = await query;
      return { data: data || [], error };
    },

    /**
     * Publish a new room with computed expiration and hashed management token.
     */
    async createRoom({
      title,
      description,
      category,
      meetUrl,
      durationMinutes,
      managementTokenHash,
      passcodeHash = null,
      creatorIpHash = null,
      creatorDeviceHash = null,
    }) {
      const db = getClient();
      if (!db) return { data: null, error: "Supabase client not initialized" };

      const now = new Date();

      // Duplicate prevention: check if this meet URL is already listed and active
      const { data: existingActive } = await db
        .from("rooms")
        .select("id")
        .eq("meet_url", meetUrl)
        .gt("expires_at", now.toISOString())
        .limit(1);

      if (existingActive && existingActive.length > 0) {
        return {
          data: null,
          error: { message: "This meeting room link is already currently active in the directory." },
        };
      }

      const expiresAt = new Date(
        now.getTime() + durationMinutes * 60 * 1000
      ).toISOString();

      const insertRow = {
        title,
        description: description || null,
        category,
        meet_url: meetUrl,
        management_token_hash: managementTokenHash,
        passcode_hash: passcodeHash || null,
        creator_ip_hash: creatorIpHash || null,
        creator_device_hash: creatorDeviceHash || null,
        expires_at: expiresAt,
      };

      let { data, error } = await db
        .from("rooms")
        .insert([insertRow])
        .select("id, title, category, description, meet_url, created_at, expires_at, join_count")
        .single();

      // Backwards-compat fallback if Postgres still has legacy category CHECK constraint
      if (error && error.code === "23514") {
        const legacyCat =
          category === "Music & Chill"
            ? "Coding Buddies"
            : category === "Casual Chat"
              ? "Casual Conversations"
              : null;
        if (legacyCat) {
          ({ data, error } = await db
            .from("rooms")
            .insert([{ ...insertRow, category: legacyCat }])
            .select("id, title, category, description, meet_url, created_at, expires_at, join_count")
            .single());
        }
      }

      return { data, error };
    },

    /**
     * Verify a private room passcode hash via RPC and return the room URL if valid.
     */
    async verifyRoomPasscode(roomId, passcodeHash) {
      const db = getClient();
      if (!db || !roomId || !passcodeHash) {
        return { success: false, error: "Invalid request." };
      }

      const { data, error } = await db.rpc("verify_room_passcode", {
        target_room_id: roomId,
        candidate_hash: passcodeHash,
      });

      if (error) {
        return { success: false, error: error.message || "Verification failed." };
      }

      return data || { success: false, error: "Incorrect passcode." };
    },

    /**
     * Delete a room securely using the private management token hash via RPC.
     */
    async deleteRoomWithToken(roomId, tokenHash) {
      const db = getClient();
      if (!db)
        return { success: false, error: "Supabase client not initialized" };

      const { data, error } = await db.rpc("delete_room_with_token", {
        target_room_id: roomId,
        token_hash: tokenHash,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return data;
    },

    /**
     * Subscribe to real-time changes on the rooms table (INSERT, UPDATE, DELETE)
     * and track live online presence on the same shared channel.
     */
    subscribeToRooms(callback, onPresenceChange) {
      const db = getClient();
      if (!db) return null;

      try {
        const presenceKey = getOrCreatePresenceId();
        const channel = db.channel("public:rooms:feed", {
          config: {
            presence: { key: presenceKey },
            broadcast: { self: false },
          },
        });

        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "rooms" },
          (payload) => {
            if (typeof callback === "function") {
              callback(payload);
            }
          }
        );

        attachVisitorFeedListeners(channel);

        if (typeof onPresenceChange === "function") {
          channel.on("presence", { event: "sync" }, () => {
            const { onlineCount, roomCounts } = computeFeedPresence(
              channel.presenceState()
            );
            onPresenceChange(onlineCount, roomCounts);
          });
        }

        activeFeedChannel = channel;
        activeFeedReady = false;

        channel.subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            activeFeedReady = true;
            flushPendingVisitorBroadcast(channel);
            if (typeof onPresenceChange === "function") {
              try {
                await channel.track({
                  page: "directory",
                  online_at: new Date().toISOString(),
                });
              } catch (err) {
                // Ignore transient track failure
              }
            }
          } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
            if (activeFeedChannel === channel) activeFeedReady = false;
          }
        });

        return channel;
      } catch (err) {
        console.warn("OpenRoomDB: Realtime subscription failed:", err);
        return null;
      }
    },

    /**
     * Track a participant's live presence inside an embedded /room?r=<slug> page.
     * Shares the exact same public:rooms:feed channel so Lobby & Directory update in real time.
     */
    trackRoomPresence(roomSlug, onRoomCountChange) {
      const db = getClient();
      if (!db || !roomSlug) return null;

      try {
        const presenceKey = getOrCreatePresenceId();
        const channel = db.channel("public:rooms:feed", {
          config: { presence: { key: `${presenceKey}:${roomSlug}` } },
        });

        channel.on("presence", { event: "sync" }, () => {
          const { roomCounts } = computeFeedPresence(channel.presenceState());
          const count = Number(roomCounts[roomSlug]) || 0;
          if (typeof onRoomCountChange === "function") {
            onRoomCountChange(Math.max(1, count));
          }
        });

        channel.subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            try {
              await channel.track({
                room_id: roomSlug,
                page: "room",
                online_at: new Date().toISOString(),
              });
            } catch (err) {
              // Ignore transient track failure
            }
          }
        });

        return channel;
      } catch (err) {
        console.warn("OpenRoomDB: Room presence tracking failed:", err);
        return null;
      }
    },

    /**
     * Fetch a single active room by its embedded room slug (?r=<slug>).
     */
    async fetchRoomBySlug(roomSlug) {
      const db = getClient();
      if (!db || !roomSlug) return { data: null, error: "Invalid slug" };
      const targetUrl = `https://hangouttt.me/room?r=${roomSlug}`;
      const { data, error } = await db
        .from("active_rooms")
        .select("id, title, category, description, meet_url")
        .eq("meet_url", targetUrl)
        .limit(1)
        .maybeSingle();
      return { data: data || null, error };
    },

    /**
     * Shared Lobby listener on public:rooms:feed:
     * - Receives real-time room occupancy counts (presence)
     * - Receives real-time room INSERT/UPDATE/DELETE notifications (postgres_changes)
     * - Tracks Lobby visitor presence so Directory Online count includes Lobby users
     * - Shares live visitor counter broadcasts with zero extra channels
     */
    subscribeToRoomCounts(onRoomCountsChange, onRoomsChange) {
      const db = getClient();
      if (!db || typeof onRoomCountsChange !== "function") return null;
      try {
        const presenceKey = getOrCreatePresenceId();
        const channel = db.channel("public:rooms:feed", {
          config: {
            presence: { key: presenceKey },
            broadcast: { self: false },
          },
        });

        channel.on("presence", { event: "sync" }, () => {
          const { onlineCount, roomCounts } = computeFeedPresence(
            channel.presenceState()
          );
          onRoomCountsChange(roomCounts, onlineCount);
        });

        if (typeof onRoomsChange === "function") {
          channel.on(
            "postgres_changes",
            { event: "*", schema: "public", table: "rooms" },
            (payload) => {
              onRoomsChange(payload);
            }
          );
        }

        attachVisitorFeedListeners(channel);

        activeFeedChannel = channel;
        activeFeedReady = false;

        channel.subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            activeFeedReady = true;
            flushPendingVisitorBroadcast(channel);
            try {
              await channel.track({
                page: "lobby",
                online_at: new Date().toISOString(),
              });
            } catch (err) {
              // Ignore transient track failure
            }
          } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
            if (activeFeedChannel === channel) activeFeedReady = false;
          }
        });
        return channel;
      } catch (err) {
        return null;
      }
    },

    onVisitorCountUpdate(fn) {
      if (typeof fn === "function") visitorListeners.push(fn);
    },

    broadcastVisitorCount(count) {
      const n = Number(count);
      if (!Number.isFinite(n) || n <= 0) return;
      if (activeFeedChannel && activeFeedReady) {
        try {
          activeFeedChannel.send({
            type: "broadcast",
            event: "visitor_count",
            payload: { count: n },
          });
        } catch (e) {
          // Ignore transient broadcast error
        }
      } else {
        pendingVisitorBroadcast = n;
      }
    },

    /**
     * Submit a lightweight lobby abuse report into public.feedback (zero new DB tables).
     */
    async reportLobbyMessage({ targetId, targetName, reason, messageSnippet }) {
      const db = getClient();
      if (!db) return { data: null, error: "Supabase client not initialized" };
      const summary = `[lobby report] user:${targetId} (${targetName || "guest"}) | reason:${reason} | msg:"${(messageSnippet || "").slice(0, 80)}"`;
      const { data, error } = await db.from("feedback").insert([
        {
          name: "lobby moderation",
          message: summary,
          rating: null,
        },
      ]);
      return { data, error };
    },

    /**
     * Unsubscribe from an active Realtime channel to conserve connection slots.
     */
    unsubscribeFromRooms(channel) {
      const db = getClient();
      if (!db || !channel) return;
      if (activeFeedChannel === channel) {
        activeFeedChannel = null;
        activeFeedReady = false;
      }
      try {
        db.removeChannel(channel);
      } catch (err) {
        console.warn("OpenRoomDB: Failed to unsubscribe channel:", err);
      }
    },

    /**
     * Keep an occupied room alive by extending its expiration while participants are inside.
     * Calls the SECURITY DEFINER extend_active_room RPC (fails silently if unavailable).
     */
    async keepRoomAlive(roomId) {
      const db = getClient();
      if (!db || !roomId) return { data: null, error: null };
      try {
        const { data, error } = await db.rpc("extend_active_room", {
          target_room_id: roomId,
        });
        return { data, error };
      } catch (err) {
        return { data: null, error: err };
      }
    },

    /**
     * Atomically increment join_count for an active room via RPC.
     */
    async incrementRoomJoin(roomId) {
      const db = getClient();
      if (!db || !roomId) return { data: null, error: "Invalid request" };

      const { data, error } = await db.rpc("increment_room_join", {
        target_room_id: roomId,
      });

      return { data, error };
    },

    /**
     * Check if a hashed IP or device fingerprint is currently banned via RPC.
     */
    async checkClientBan(ipHash, deviceHash) {
      const db = getClient();
      if (!db) return { banned: false };
      const { data, error } = await db.rpc("check_client_ban", {
        p_ip_hash: ipHash || null,
        p_device_hash: deviceHash || null,
      });
      if (error || !data) return { banned: false };
      return data;
    },

    /**
     * Upload an optional screenshot proof image to the private write-only report-evidence bucket.
     */
    async uploadReportEvidence(file) {
      const db = getClient();
      if (!db || !file) return { path: null, error: null };

      const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        return {
          path: null,
          error: new Error("Only PNG, JPG, or WEBP images are allowed."),
        };
      }
      if (file.size > 3 * 1024 * 1024) {
        return {
          path: null,
          error: new Error("Screenshot must be 3 MB or smaller."),
        };
      }

      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      const randId =
        window.crypto && typeof window.crypto.randomUUID === "function"
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const filePath = `${new Date().toISOString().slice(0, 10)}/${randId}.${ext}`;

      const { error } = await db.storage
        .from("report-evidence")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (error) return { path: null, error };
      return { path: `report-evidence/${filePath}`, error: null };
    },

    /**
     * Submit an abuse or issue report for a room (with optional screenshot evidence path).
     */
    async reportRoom({ roomId, reason, details, evidenceUrl = null }) {
      const db = getClient();
      if (!db) return { data: null, error: "Supabase client not initialized" };

      const { data, error } = await db.from("reports").insert([
        {
          room_id: roomId,
          reason,
          details: details || null,
          evidence_url: evidenceUrl || null,
        },
      ]);

      return { data, error };
    },

    /**
     * Submit optional post-call star rating & comment to public.feedback.
     */
    async submitExperienceFeedback({ roomTitle, rating, comment }) {
      const db = getClient();
      if (!db) return { data: null, error: "Supabase client not initialized" };

      const cleanComment = (comment || "").trim();
      const message = cleanComment
        ? `[room: ${roomTitle || "live room"}] ${cleanComment}`
        : `[room: ${roomTitle || "live room"}] post-call rating`;

      const { data, error } = await db.from("feedback").insert([
        {
          name: "room participant",
          message,
          rating: rating || null,
        },
      ]);

      return { data, error };
    },

    // Backwards compatibility aliases
    fetchActivemeets(category) {
      return this.fetchActiveRooms(category);
    },
    createmeet(params) {
      return this.createRoom(params);
    },
    deletemeetWithToken(id, hash) {
      return this.deleteRoomWithToken(id, hash);
    },
    reportmeet(params) {
      return this.reportRoom({
        roomId: params.roomId || params.meetId,
        reason: params.reason,
        details: params.details,
      });
    },
  };

  window.OpenRoomDB = DBService;
  window.hangoutDB = DBService;
})();
