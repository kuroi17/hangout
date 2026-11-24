/**
 * OpenRoom — Google Identity Services (GIS) & Google Calendar Conference Integration
 * Automates Google Meet room creation without requiring manual copy-pasting.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  const TOKEN_STORAGE_KEY = "hangout_google_oauth_token";
  let tokenClient = null;
  let cachedAccessToken = null;
  let tokenExpirationTime = 0;

  function loadStoredToken() {
    try {
      const raw = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.accessToken === "string" &&
        typeof parsed.expiresAt === "number" &&
        Date.now() < parsed.expiresAt - 60000
      ) {
        cachedAccessToken = parsed.accessToken;
        tokenExpirationTime = parsed.expiresAt;
        return parsed.accessToken;
      }
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (e) {
      // Ignore storage access errors in restricted contexts
    }
    return null;
  }

  function saveStoredToken(accessToken, expiresAt) {
    cachedAccessToken = accessToken;
    tokenExpirationTime = expiresAt;
    try {
      window.sessionStorage.setItem(
        TOKEN_STORAGE_KEY,
        JSON.stringify({ accessToken, expiresAt })
      );
    } catch (e) {
      // Ignore storage write errors
    }
  }

  function clearStoredToken() {
    cachedAccessToken = null;
    tokenExpirationTime = 0;
    try {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (e) {
      // Ignore storage errors
    }
  }

  function getConfig() {
    return window.OPENROOM_CONFIG || window.HANGOUT_CONFIG || {};
  }

  window.GoogleMeetService = {
    /**
     * Check if Google Identity Services script is loaded.
     */
    isGisLoaded() {
      return typeof window.google !== "undefined" && window.google.accounts && window.google.accounts.oauth2;
    },

    /**
     * Initialize GIS Token Client with calendar.events scope.
     */
    initClient() {
      const config = getConfig();
      if (!config.GOOGLE_CLIENT_ID) {
        throw new Error("Google Client ID is missing in js/config.js.");
      }

      if (!this.isGisLoaded()) {
        throw new Error("Google Identity Services script is not loaded yet. Please check your internet connection.");
      }

      if (!tokenClient) {
        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: config.GOOGLE_CLIENT_ID,
          scope: "https://www.googleapis.com/auth/calendar.events",
          callback: () => {}, // Dynamically assigned in requestAccessToken
          error_callback: (err) => {
            if (tokenClient._errorHandler) {
              tokenClient._errorHandler(err);
            }
          },
        });
      }

      return tokenClient;
    },

    /**
     * Request an OAuth 2.0 access token via Google Identity Services popup.
     * Resolves with the access token string.
     */
    requestAccessToken() {
      return new Promise((resolve, reject) => {
        // Return valid cached token (memory or sessionStorage across refreshes)
        const now = Date.now();
        if (cachedAccessToken && now < tokenExpirationTime - 60000) {
          return resolve(cachedAccessToken);
        }
        const storedToken = loadStoredToken();
        if (storedToken) {
          return resolve(storedToken);
        }

        try {
          const client = this.initClient();

          let popupCompleted = false;

          client._errorHandler = (err) => {
            popupCompleted = true;
            if (err && (err.type === "popup_closed" || err.type === "popup_failed_to_open")) {
              return reject(
                new Error("Google sign-in popup was closed before authorization completed.")
              );
            }
            if (err && err.type === "popup_blocked_by_browser") {
              return reject(
                new Error("Google popup was blocked by browser. Please allow popups for this site.")
              );
            }
            return reject(new Error(err?.message || "Google authorization failed."));
          };

          client.callback = (response) => {
            popupCompleted = true;
            if (response.error) {
              if (response.error === "access_denied") {
                return reject(
                  new Error(
                    "Google authorization was declined or unavailable. You can still publish by clicking 'Or paste an existing Google Meet link manually' below."
                  )
                );
              }
              return reject(new Error(`Google authorization error: ${response.error}`));
            }

            if (response.access_token) {
              const expiresInSec = parseInt(response.expires_in, 10) || 3600;
              const expiresAt = Date.now() + expiresInSec * 1000;
              saveStoredToken(response.access_token, expiresAt);
              return resolve(response.access_token);
            }

            reject(new Error("No access token returned by Google."));
          };

          // Trigger the standard Google OAuth account / consent prompt
          client.requestAccessToken({ prompt: "" });

        } catch (err) {
          reject(err);
        }
      });
    },

    /**
     * Create a Google Calendar event configured with Google Meet conference data.
     * Returns the generated https://meet.google.com/xxx-xxxx-xxx link.
     */
    async createMeetSpace(accessToken, { title, description, durationMinutes }) {
      if (!accessToken) {
        throw new Error("Access token is required to create a Google Meet.");
      }

      const now = new Date();
      const durationMs = (parseInt(durationMinutes, 10) || 60) * 60 * 1000;
      const endTime = new Date(now.getTime() + durationMs);

      const requestBody = {
        summary: title || "hangout Public Meet",
        description: (description || "hangout Public Meeting") + "\n\nCreated via hangout (https://hangout-indol-xi.vercel.app)",
        start: {
          dateTime: now.toISOString(),
        },
        end: {
          dateTime: endTime.toISOString(),
        },
        conferenceData: {
          createRequest: {
            requestId: crypto.randomUUID ? crypto.randomUUID() : `meet-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            conferenceSolutionKey: {
              type: "hangoutsMeet",
            },
          },
        },
      };

      const endpoint = "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        let errData;
        try {
          errData = await response.json();
        } catch (e) {
          errData = { error: { message: response.statusText } };
        }

        const message = errData?.error?.message || "Failed to create Google Calendar event.";

        // Check if Calendar API is not yet enabled in the Google Cloud Console project
        if (response.status === 403 && message.includes("has not been used in project")) {
          throw new Error("Google Calendar API is not enabled in your Google Cloud Console project. Please enable Google Calendar API in Google Cloud Console > APIs & Services > Library.");
        }

        if (response.status === 401) {
          // Token expired, clear memory & sessionStorage cache
          clearStoredToken();
          throw new Error("Google session expired. Please try publishing again to refresh authorization.");
        }

        throw new Error(`Google Meet creation error (${response.status}): ${message}`);
      }

      const eventData = await response.json();

      // Extract Meet URL from conferenceData entry points
      let meetUrl = null;
      if (eventData.conferenceData && Array.isArray(eventData.conferenceData.entryPoints)) {
        const videoEntry = eventData.conferenceData.entryPoints.find(
          (ep) => ep.entryPointType === "video"
        );
        if (videoEntry && videoEntry.uri) {
          meetUrl = videoEntry.uri;
        }
      }

      // Fallback to hangoutLink property if present
      if (!meetUrl && eventData.hangoutLink) {
        meetUrl = eventData.hangoutLink;
      }

      if (!meetUrl) {
        throw new Error("Google Calendar event was created, but no Google Meet link was returned.");
      }

      return {
        meetUrl,
        eventId: eventData.id,
      };
    },
  };
})();
