/**
 * OpenRoom — Application Configuration
 * Public configuration constants for Supabase & Google OAuth Client.
 */

window.OPENROOM_CONFIG = {
  APP_URL: "https://hangout-indol-xi.vercel.app",
  SUPABASE_URL: "https://ysfvlehhyhompcsrjjut.supabase.co",
  SUPABASE_ANON_KEY:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzZnZsZWhoeWhvbXBjc3JqanV0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwMTY5NTYsImV4cCI6MjEwODU5Mjk1Nn0.Tmktd3ZoiN8kqT27GlD3HMM3DwjIFlO9GIBYBNCcmdo",

  // Support link for Buy Us a Coffee modal (update with your Ko-fi or Buy Me a Coffee URL)
  SUPPORT_URL: "https://ko-fi.com/kuroi17",

  // Google OAuth 2.0 Client ID for automated Google Meet creation (Verified with Google Accounts API)
  GOOGLE_CLIENT_ID: '598350459046-ql7gg43rqkpimuihasal0qlt5p3vfvkb.apps.googleusercontent.com'
};

// Alias for backwards compatibility
window.HANGOUT_CONFIG = window.OPENROOM_CONFIG;
