/**
 * OpenRoom — Supabase Database Client & Operations
 * Modular interface for querying rooms, creating rooms, reporting, and deleting via RPC.
 */

(function () {
  'use strict';

  let client = null;

  function getClient() {
    if (client) return client;
    if (window.supabase && window.OPENROOM_CONFIG) {
      client = window.supabase.createClient(
        window.OPENROOM_CONFIG.SUPABASE_URL,
        window.OPENROOM_CONFIG.SUPABASE_ANON_KEY
      );
      return client;
    }
    console.warn('OpenRoomDB: Supabase client library not loaded yet.');
    return null;
  }

  window.OpenRoomDB = {
    /**
     * Fetch all active rooms that have not expired.
     * Uses the public active_rooms view (management token hash excluded).
     */
    async fetchActiveRooms(category) {
      const db = getClient();
      if (!db) return { data: [], error: 'Supabase client not initialized' };

      let query = db
        .from('active_rooms')
        .select('*')
        .order('created_at', { ascending: false });

      if (category && category !== 'all') {
        query = query.eq('category', category);
      }

      const { data, error } = await query;
      return { data: data || [], error };
    },

    /**
     * Publish a new room with computed expiration and hashed management token.
     */
    async createRoom({ title, description, category, meetUrl, durationMinutes, managementTokenHash }) {
      const db = getClient();
      if (!db) return { data: null, error: 'Supabase client not initialized' };

      const now = new Date();
      const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();

      const { data, error } = await db
        .from('rooms')
        .insert([
          {
            title,
            description: description || null,
            category,
            meet_url: meetUrl,
            management_token_hash: managementTokenHash,
            expires_at: expiresAt
          }
        ])
        .select('id, title, category, meet_url, created_at, expires_at')
        .single();

      return { data, error };
    },

    /**
     * Delete a room securely using the private management token hash via RPC.
     */
    async deleteRoomWithToken(roomId, tokenHash) {
      const db = getClient();
      if (!db) return { success: false, error: 'Supabase client not initialized' };

      const { data, error } = await db.rpc('delete_room_with_token', {
        target_room_id: roomId,
        token_hash: tokenHash
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return data;
    },

    /**
     * Submit an abuse or issue report for a room.
     */
    async reportRoom({ roomId, reason, details }) {
      const db = getClient();
      if (!db) return { data: null, error: 'Supabase client not initialized' };

      const { data, error } = await db
        .from('reports')
        .insert([
          {
            room_id: roomId,
            reason,
            details: details || null
          }
        ]);

      return { data, error };
    }
  };
})();
