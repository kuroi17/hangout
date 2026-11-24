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

  // Regex strictly matching official Google Meet room URLs
  const MEET_URL_REGEX =
    /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$/i;

  const ValidationService = {
    ALLOWED_CATEGORIES,
    MEET_URL_REGEX,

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
    }) {
      const errors = [];

      // Honeypot spam check
      if (honeypot && honeypot.trim().length > 0) {
        errors.push("Automated submission detected.");
        return { isValid: false, errors, sanitizedData: null };
      }

      // Title validation
      const trimmedTitle = (title || "").trim();
      if (!trimmedTitle) {
        errors.push("Room title is required.");
      } else if (trimmedTitle.length < 3) {
        errors.push("Room title must be at least 3 characters long.");
      } else if (trimmedTitle.length > 60) {
        errors.push("Room title must not exceed 60 characters.");
      }

      // Category validation
      if (!category || !ALLOWED_CATEGORIES.includes(category)) {
        errors.push("Please select a valid category from the list.");
      }

      // Description validation (optional)
      const trimmedDesc = (description || "").trim();
      if (trimmedDesc.length > 160) {
        errors.push("Description must not exceed 160 characters.");
      }

      // Google Meet URL validation
      const trimmedUrl = (meetUrl || "").trim();
      if (!isAutoMeet) {
        if (!trimmedUrl) {
          errors.push("Google Meet URL is required when not using automatic link creation.");
        } else if (!MEET_URL_REGEX.test(trimmedUrl)) {
          errors.push(
            "Invalid Google Meet URL format. Must look like: https://meet.google.com/abc-defg-hij"
          );
        }
      } else if (trimmedUrl && !MEET_URL_REGEX.test(trimmedUrl)) {
        errors.push(
          "Invalid Google Meet URL format. Must look like: https://meet.google.com/abc-defg-hij"
        );
      }

      // Duration validation
      const parsedDuration = parseInt(durationMinutes, 10);
      if (![30, 60, 120].includes(parsedDuration)) {
        errors.push("Duration must be 30, 60, or 120 minutes.");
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
