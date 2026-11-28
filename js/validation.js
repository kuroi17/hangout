/**
 * OpenRoom — Phase 3 Form & URL Validation
 * Validates room publication inputs, categories, Meet URLs, and honeypot protection.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  const ALLOWED_CATEGORIES = [
    "Study Together",
    "Coding Buddies",
    "Meet New People",
    "Gaming",
    "Casual Conversations",
  ];

  // Regex matching official embedded hngt rooms, MiroTalk, Google Meet, and Talky.io room URLs
  const EMBEDDED_ROOM_URL_REGEX =
    /^https:\/\/hangouttt\.me\/room\?r=[a-z0-9][a-z0-9_-]{2,64}$/i;
  const MIROTALK_URL_REGEX =
    /^https:\/\/(hngt-meet\.onrender\.com|p2p\.mirotalk\.com)\/join\/[a-z0-9][a-z0-9_-]{1,64}\/?(\?.*)?$/i;
  const MEET_URL_REGEX =
    /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$/i;
  const TALKY_URL_REGEX = /^https:\/\/talky\.io\/[a-z0-9][a-z0-9_-]{1,64}\/?(\?.*)?$/i;

  // Word-boundary profanity / NSFW filter (English + Tagalog) -> auto-asterisks cleanly
  const PROFANITY_WORDS = [
    // English profanity & NSFW
    "fuck", "fucking", "fucker", "fucked", "fck", "fuk", "motherfucker",
    "shit", "shitty", "bullshit", "bitch", "bitches", "asshole", "bastard",
    "cunt", "dick", "cock", "pussy", "whore", "slut", "porn", "porno",
    "hentai", "nude", "nudes", "nsfw", "horny", "sexting", "blowjob",
    "handjob", "cum", "jizz", "rape", "rapist", "nigger", "nigga",
    "faggot", "retard", "kys",
    // Tagalog / PH profanity & NSFW
    "putangina", "putang", "tangina", "tanginamo", "ptangina", "pota", "puta",
    "gago", "gagu", "tanga", "ulol", "bobo", "bubu", "tarantado", "pakyu",
    "kupal", "punyeta", "hayop", "kantot", "kantutan", "jakol", "jabol",
    "tite", "titi", "puke", "puki", "pekpek", "burat", "bayag", "chupa",
    "tsupa", "bold", "libog", "malibog", "pokpok", "hindot", "iyot", "bastos"
  ];

  const PROFANITY_REGEX = new RegExp(
    `\\b(${PROFANITY_WORDS.join("|")})\\b`,
    "gi"
  );

  function censorProfanity(text) {
    if (typeof text !== "string" || !text) return text || "";
    return text.replace(PROFANITY_REGEX, (match) => {
      if (match.length <= 2) return "*".repeat(match.length);
      return match[0] + "*".repeat(match.length - 1);
    });
  }

  function normalizeRoomUrl(url) {
    const trimmed = (url || "").trim();
    if (!trimmed) return "";
    // Normalize trailing slash before query string to avoid duplicate room entries
    return trimmed.replace(/\/(\?.*)?$/, "$1");
  }

  function isValidRoomUrl(url) {
    return (
      EMBEDDED_ROOM_URL_REGEX.test(url) ||
      MIROTALK_URL_REGEX.test(url) ||
      MEET_URL_REGEX.test(url) ||
      TALKY_URL_REGEX.test(url)
    );
  }

  const ValidationService = {
    ALLOWED_CATEGORIES,
    EMBEDDED_ROOM_URL_REGEX,
    MIROTALK_URL_REGEX,
    MEET_URL_REGEX,
    TALKY_URL_REGEX,
    normalizeRoomUrl,
    isValidRoomUrl,
    censorProfanity,

    /**
     * Validate room publication submission.
     * @param {Object} params
     * @param {string} params.title
     * @param {string} params.category
     * @param {string} [params.description]
     * @param {string} [params.meetUrl]
     * @param {number|string} params.durationMinutes
     * @param {string} [params.honeypot]
     * @param {boolean} [params.isAutoMeet] - When true, meetUrl is generated automatically.
     * Returns { isValid: boolean, errors: string[], sanitizedData: Object }
     */
    validateRoomInput({
      title,
      category,
      description,
      meetUrl,
      durationMinutes,
      honeypot,
      isAutoMeet = false,
      isPrivate = false,
      passcode = "",
    }) {
      const errors = [];

      // Honeypot spam check
      if (honeypot && honeypot.trim().length > 0) {
        errors.push("Automated submission detected.");
        return { isValid: false, errors, sanitizedData: null };
      }

      // Title validation + profanity auto-asterisk
      const trimmedTitle = censorProfanity((title || "").trim());
      if (!trimmedTitle) {
        errors.push("Room title is required.");
      } else if (trimmedTitle.length < 3) {
        errors.push("Room title must be at least 3 characters long.");
      } else if (trimmedTitle.length > 20) {
        errors.push("Room title must not exceed 20 characters.");
      }

      // Category validation
      if (!category || !ALLOWED_CATEGORIES.includes(category)) {
        errors.push("Please select a valid category from the list.");
      }

      // Description validation (optional) + profanity auto-asterisk
      const trimmedDesc = censorProfanity((description || "").trim());
      if (trimmedDesc.length > 30) {
        errors.push("Description must not exceed 30 characters.");
      }

      // Room URL validation (hngt, MiroTalk, or Google Meet)
      const trimmedUrl = normalizeRoomUrl(meetUrl);
      if (!isAutoMeet) {
        if (!trimmedUrl) {
          errors.push("Meeting URL is required when pasting a link manually.");
        } else if (!isValidRoomUrl(trimmedUrl)) {
          errors.push(
            "Invalid meeting URL. Must be a valid hngt, MiroTalk, or Google Meet link."
          );
        }
      } else if (trimmedUrl && !isValidRoomUrl(trimmedUrl)) {
        errors.push(
          "Invalid meeting URL. Must be a valid hngt, MiroTalk, or Google Meet link."
        );
      }

      // Optional private room passcode validation
      const trimmedPasscode = (passcode || "").trim();
      if (isPrivate) {
        if (trimmedPasscode.length < 4 || trimmedPasscode.length > 12) {
          errors.push("Private room passcode must be 4 to 12 characters.");
        }
      }

      // Duration validation
      const parsedDuration = parseInt(durationMinutes, 10);
      if (![15, 30, 45].includes(parsedDuration)) {
        errors.push("Duration must be 15, 30, or 45 minutes.");
      }

      return {
        isValid: errors.length === 0,
        errors,
        sanitizedData: {
          title: trimmedTitle,
          category,
          description: trimmedDesc || null,
          meetUrl: trimmedUrl || null,
          durationMinutes: parsedDuration,
          isPrivate: Boolean(isPrivate),
          passcode: isPrivate ? trimmedPasscode : null,
        },
      };
    },

    // Backwards-compatible alias
    validatemeetInput(data) {
      return this.validateRoomInput(data);
    },
  };

  window.OpenRoomValidation = ValidationService;
  window.hangoutValidation = ValidationService;
})();
