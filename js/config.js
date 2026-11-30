/**
 * OpenRoom — Application Configuration
 * Public configuration constants for Supabase & Google OAuth Client.
 */

window.OPENROOM_CONFIG = {
  APP_URL: "https://hangouttt.me",
  MEET_ORIGIN: "https://hngt-meet.onrender.com",
  SUPABASE_URL: "https://boduurgfvhvmbqvrfarn.supabase.co",
  SUPABASE_ANON_KEY:
    "sb_publishable_0W6eHFVqt6o7q5Lc8z9SIQ_t_08XVcl",

  // Support link for Buy Us a Coffee modal
  SUPPORT_URL: "https://buymeacoffee.com/painkira517",

  // Google OAuth 2.0 Client ID for automated Google Meet creation (Verified with Google Accounts API)
  GOOGLE_CLIENT_ID: '598350459046-ql7gg43rqkpimuihasal0qlt5p3vfvkb.apps.googleusercontent.com'
};

// Alias for backwards compatibility
window.HANGOUT_CONFIG = window.OPENROOM_CONFIG;
