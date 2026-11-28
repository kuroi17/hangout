/**
 * OpenRoom — Phase 3 Room Publishing, Google Meet Automation & Token Manager
 * Generates secure management keys, computes SHA-256 hashes via Web Crypto API,
 * coordinates Google Meet creation, and publishes rooms to Supabase.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  /**
   * Convert an ArrayBuffer to a 64-character lowercase hex string.
   */
  function bufferToHex(buffer) {
    const byteArray = new Uint8Array(buffer);
    return Array.from(byteArray)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  /**
   * Compute SHA-256 hash in browser using the native Web Crypto API.
   */
  async function computeSHA256(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return bufferToHex(hashBuffer);
  }

  const RoomManagerService = {
    /**
     * Generate a cryptographic private management token and its SHA-256 hash.
     */
    async generateTokenPair() {
      const rawToken = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
      const tokenHash = await computeSHA256(rawToken);
      return { rawToken, tokenHash };
    },

    /**
     * Compute SHA-256 hash for an existing token string.
     */
    async hashToken(rawToken) {
      return computeSHA256(rawToken);
    },

    /**
     * Build the private one-time management link.
     */
    buildManagementUrl(roomId, rawToken) {
      const config = window.HANGOUT_CONFIG || window.OPENROOM_CONFIG || {};
      const isLocal = window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
      const origin = config.APP_URL || (isLocal ? "https://hangout-indol-xi.vercel.app" : window.location.origin);
      return `${origin}/?manage=${encodeURIComponent(rawToken)}&id=${encodeURIComponent(roomId)}`;
    },

    /**
     * Generate an unguessable 24-char cryptographic embedded hngt live room URL
     * (96-bit entropy — prevents room ID guessing/hijacking and never leaks titles).
     */
    generateEmbeddedRoomUrl() {
      const randBytes = new Uint8Array(12);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(randBytes);
      } else {
        for (let i = 0; i < 12; i++) randBytes[i] = Math.floor(Math.random() * 256);
      }
      const randHex = Array.from(randBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `https://hangouttt.me/room?r=hngt-${randHex}`;
    },

    /**
     * Zero-account instant embedded hngt room publishing flow.
     */
    async publishRoomEmbedded({
      title,
      category,
      description,
      durationMinutes,
      honeypot,
      pregeneratedUrl,
      isPrivate = false,
      passcode = "",
    }) {
      const validation = window.OpenRoomValidation.validateRoomInput({
        title,
        category,
        description,
        durationMinutes,
        honeypot,
        isAutoMeet: true,
        isPrivate,
        passcode,
      });

      if (!validation.isValid) {
        return { success: false, errors: validation.errors };
      }

      const { sanitizedData } = validation;
      const meetUrl =
        pregeneratedUrl &&
        window.OpenRoomValidation.EMBEDDED_ROOM_URL_REGEX.test(pregeneratedUrl)
          ? pregeneratedUrl
          : this.generateEmbeddedRoomUrl(sanitizedData.title);

      const { rawToken, tokenHash } = await this.generateTokenPair();
      const passcodeHash = sanitizedData.isPrivate
        ? await computeSHA256(sanitizedData.passcode)
        : null;
      const identity =
        window.HngtGuard && typeof window.HngtGuard.getIdentity === "function"
          ? window.HngtGuard.getIdentity()
          : {};

      const { data, error } = await window.OpenRoomDB.createRoom({
        title: sanitizedData.title,
        description: sanitizedData.description,
        category: sanitizedData.category,
        meetUrl,
        durationMinutes: sanitizedData.durationMinutes,
        managementTokenHash: tokenHash,
        passcodeHash,
        creatorIpHash: identity.ipHash || null,
        creatorDeviceHash: identity.deviceHash || null,
      });

      if (error) {
        return {
          success: false,
          errors: [
            error.message || "Failed to save room to database. Please try again.",
          ],
        };
      }

      const managementUrl = this.buildManagementUrl(data.id, rawToken);

      return {
        success: true,
        room: data,
        rawToken,
        managementUrl,
        meetUrl,
        isPrivate: sanitizedData.isPrivate,
        passcode: sanitizedData.passcode,
      };
    },

    /**
     * Generate a clean, unique Talky.io instant room URL (zero login, no API required).
     */
    generateTalkyUrl(title) {
      const slug = (title || "room")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 18) || "room";
      const randBytes = new Uint8Array(4);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(randBytes);
      } else {
        for (let i = 0; i < 4; i++) randBytes[i] = Math.floor(Math.random() * 256);
      }
      const randHex = Array.from(randBytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `https://talky.io/hangout-${slug}-${randHex}`;
    },

    /**
     * Zero-account instant Talky.io room publishing flow.
     */
    async publishRoomWithTalky({
      title,
      category,
      description,
      durationMinutes,
      honeypot,
      pregeneratedUrl,
    }) {
      const validation = window.OpenRoomValidation.validateRoomInput({
        title,
        category,
        description,
        durationMinutes,
        honeypot,
        isAutoMeet: true,
      });

      if (!validation.isValid) {
        return { success: false, errors: validation.errors };
      }

      const { sanitizedData } = validation;
      const meetUrl =
        pregeneratedUrl && window.OpenRoomValidation.TALKY_URL_REGEX.test(pregeneratedUrl)
          ? pregeneratedUrl
          : this.generateTalkyUrl(sanitizedData.title);

      const { rawToken, tokenHash } = await this.generateTokenPair();

      const { data, error } = await window.OpenRoomDB.createRoom({
        title: sanitizedData.title,
        description: sanitizedData.description,
        category: sanitizedData.category,
        meetUrl,
        durationMinutes: sanitizedData.durationMinutes,
        managementTokenHash: tokenHash,
      });

      if (error) {
        return {
          success: false,
          errors: [
            error.message || "Failed to save room to database. Please try again.",
          ],
        };
      }

      const managementUrl = this.buildManagementUrl(data.id, rawToken);

      return {
        success: true,
        room: data,
        rawToken,
        managementUrl,
        meetUrl,
      };
    },

    /**
     * Automated flow:
     * 1. Validates form data
     * 2. Authorizes via Google Identity Services (GIS)
     * 3. Creates Google Meet conference via Google Calendar API
     * 4. Generates management key & SHA-256 hash
     * 5. Saves room to Supabase
     * 6. Returns meeting link & private management link
     */
    async publishRoomWithGoogleMeet({
      title,
      category,
      description,
      durationMinutes,
      honeypot,
      isPrivate = false,
      passcode = "",
    }) {
      // 1. Validation (without requiring meetUrl upfront)
      const validation = window.OpenRoomValidation.validateRoomInput({
        title,
        category,
        description,
        durationMinutes,
        honeypot,
        isAutoMeet: true,
        isPrivate,
        passcode,
      });

      if (!validation.isValid) {
        return { success: false, errors: validation.errors };
      }

      const { sanitizedData } = validation;

      // 2. Request Google Access Token via GIS
      let accessToken;
      try {
        accessToken = await window.GoogleMeetService.requestAccessToken();
      } catch (err) {
        return {
          success: false,
          errors: [err.message || "Google authorization was cancelled or failed."],
        };
      }

      // 3. Create Google Meet Space via Calendar API
      let meetResult;
      try {
        meetResult = await window.GoogleMeetService.createMeetSpace(accessToken, {
          title: sanitizedData.title,
          description: sanitizedData.description,
          durationMinutes: sanitizedData.durationMinutes,
        });
      } catch (err) {
        return {
          success: false,
          errors: [err.message || "Failed to create Google Meet space."],
        };
      }

      const meetUrl = meetResult.meetUrl;

      // 4. Token Generation & Web Crypto Hashing
      const { rawToken, tokenHash } = await this.generateTokenPair();
      const passcodeHash = sanitizedData.isPrivate
        ? await computeSHA256(sanitizedData.passcode)
        : null;
      const identity =
        window.HngtGuard && typeof window.HngtGuard.getIdentity === "function"
          ? window.HngtGuard.getIdentity()
          : {};

      // 5. Database Insertion via OpenRoomDB
      const { data, error } = await window.OpenRoomDB.createRoom({
        title: sanitizedData.title,
        description: sanitizedData.description,
        category: sanitizedData.category,
        meetUrl,
        durationMinutes: sanitizedData.durationMinutes,
        managementTokenHash: tokenHash,
        passcodeHash,
        creatorIpHash: identity.ipHash || null,
        creatorDeviceHash: identity.deviceHash || null,
      });

      if (error) {
        return {
          success: false,
          errors: [
            error.message || "Failed to save room to database. Please try again.",
          ],
        };
      }

      // 6. Build Private Deletion Link
      const managementUrl = this.buildManagementUrl(data.id, rawToken);

      return {
        success: true,
        room: data,
        rawToken,
        managementUrl,
        meetUrl,
        isPrivate: sanitizedData.isPrivate,
        passcode: sanitizedData.passcode,
      };
    },

    /**
     * Manual link flow: validates an existing pasted room URL.
     */
    async publishRoomManual({
      title,
      category,
      description,
      meetUrl,
      durationMinutes,
      honeypot,
      isPrivate = false,
      passcode = "",
    }) {
      const validation = window.OpenRoomValidation.validateRoomInput({
        title,
        category,
        description,
        meetUrl,
        durationMinutes,
        honeypot,
        isAutoMeet: false,
        isPrivate,
        passcode,
      });

      if (!validation.isValid) {
        return { success: false, errors: validation.errors };
      }

      const { sanitizedData } = validation;
      const { rawToken, tokenHash } = await this.generateTokenPair();
      const passcodeHash = sanitizedData.isPrivate
        ? await computeSHA256(sanitizedData.passcode)
        : null;
      const identity =
        window.HngtGuard && typeof window.HngtGuard.getIdentity === "function"
          ? window.HngtGuard.getIdentity()
          : {};

      const { data, error } = await window.OpenRoomDB.createRoom({
        title: sanitizedData.title,
        description: sanitizedData.description,
        category: sanitizedData.category,
        meetUrl: sanitizedData.meetUrl,
        durationMinutes: sanitizedData.durationMinutes,
        managementTokenHash: tokenHash,
        passcodeHash,
        creatorIpHash: identity.ipHash || null,
        creatorDeviceHash: identity.deviceHash || null,
      });

      if (error) {
        return {
          success: false,
          errors: [
            error.message || "Failed to save room to database. Please try again.",
          ],
        };
      }

      const managementUrl = this.buildManagementUrl(data.id, rawToken);

      return {
        success: true,
        room: data,
        rawToken,
        managementUrl,
        meetUrl: sanitizedData.meetUrl,
        isPrivate: sanitizedData.isPrivate,
        passcode: sanitizedData.passcode,
      };
    },

    /**
     * Unified entrypoint: routes to automated or manual depending on whether meetUrl is provided.
     */
    async publishmeet(formData) {
      if (formData.meetUrl && formData.meetUrl.trim().length > 0) {
        return this.publishRoomManual(formData);
      }
      return this.publishRoomEmbedded(formData);
    },

    async publishRoom(formData) {
      return this.publishmeet(formData);
    },
  };

  window.OpenRoomManager = RoomManagerService;
  window.hangoutManager = RoomManagerService;
})();
