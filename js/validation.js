/**
 * OpenRoom — Phase 3 Form & URL Validation
 * Validates room publication inputs, categories, Meet URLs, and honeypot protection.
 * Strictly NO emojis and NO icons.
 */

(function () {
  "use strict";

  const ALLOWED_CATEGORIES = [
    "Study Together",
    "Music & Chill",
    "Gaming",
    "Casual Chat",
  ];

  function normalizeCategory(category) {
    if (category === "Coding Buddies") return "Music & Chill";
    if (category === "Casual Conversations" || category === "Meet New People") {
      return "Casual Chat";
    }
    return category;
  }

  // Regex matching official embedded hngt rooms, MiroTalk, Google Meet, and Talky.io room URLs
  const EMBEDDED_ROOM_URL_REGEX =
    /^https:\/\/hangouttt\.me\/room\?r=[a-z0-9][a-z0-9_-]{2,64}$/i;
  const MIROTALK_URL_REGEX =
    /^https:\/\/(hngt-meet\.onrender\.com|p2p\.mirotalk\.com)\/join\/[a-z0-9][a-z0-9_-]{1,64}\/?(\?.*)?$/i;
  const MEET_URL_REGEX =
    /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$/i;
  const TALKY_URL_REGEX = /^https:\/\/talky\.io\/[a-z0-9][a-z0-9_-]{1,64}\/?(\?.*)?$/i;

  // Word-boundary profanity / NSFW filter (English + Tagalog + Bisaya) -> auto-asterisks cleanly
  const PROFANITY_WORDS = [
    // English profanity, slurs & NSFW
    "fuck", "fucking", "fucker", "fucked", "fck", "fuk", "fvck", "fuxk",
    "motherfucker", "mofo", "shit", "shitty", "bullshit", "sht", "bitch",
    "bitches", "btch", "asshole", "arsehole", "bastard", "cunt", "dick",
    "dck", "cock", "pussy", "whore", "slut", "hoe", "porn", "porno",
    "hentai", "nude", "nudes", "nsfw", "horny", "sexting", "blowjob",
    "handjob", "cum", "jizz", "rape", "rapist", "nigger", "nigga",
    "faggot", "fag", "retard", "retarded", "kys", "stfu", "gtfo",
    "milf", "dildo", "boobs", "tits", "penis", "vagina", "orgasm",
    // Tagalog / Bisaya / PH profanity & NSFW
    "putangina", "putang", "tangina", "tanginamo", "ptangina", "pota",
    "puta", "putragis", "pucha", "puchang", "gago", "gagu", "gaga",
    "tanga", "ulol", "ulul", "bobo", "bubu", "vovo", "tarantado",
    "pakyu", "pakyo", "kupal", "punyeta", "hayop", "hayup", "lintik",
    "leche", "letse", "inutil", "bwisit", "bwiset", "buwisit", "kingina",
    "taena", "taenamo", "yawa", "piste", "pisti", "giatay", "atay",
    "buang", "boang", "kantot", "kantutan", "jakol", "jabol",
    "tite", "titi", "etits", "oten", "utin", "puke", "puki", "pekpek",
    "pepe", "bilat", "burat", "bayag", "chupa", "tsupa", "bold", "libog",
    "malibog", "pokpok", "hindot", "iyot", "bastos", "suso", "dede",
    "kangkang", "tirahin", "katol", "shabu"
  ];

  const PROFANITY_SET = new Set(PROFANITY_WORDS);

  const LEET_MAP = {
    "0": "o",
    "1": "i",
    "3": "e",
    "4": "a",
    "5": "s",
    "7": "t",
    "8": "b",
    "@": "a",
    "$": "s",
    "!": "i",
  };

  function normalizeForProfanityCheck(token) {
    const mapped = token
      .toLowerCase()
      .replace(/[0134578@$!]/g, (ch) => LEET_MAP[ch] || ch)
      .replace(/[^a-z]/g, "");
    // Collapse elongated letters ("fuuuuck" -> "fuck", "gagooo" -> "gago")
    const collapsed1 = mapped.replace(/(.)\1+/g, "$1");
    const collapsed2 = mapped.replace(/(.)\1{2,}/g, "$1$1");
    return { mapped, collapsed1, collapsed2 };
  }

  function maskToken(token) {
    if (token.length <= 2) return "*".repeat(token.length);
    return token[0] + "*".repeat(token.length - 1);
  }

  function censorProfanity(text) {
    if (typeof text !== "string" || !text) return text || "";
    return text.replace(/[a-zA-Z0-9@$!*._-]+/g, (token) => {
      if (token.length < 3) return token;
      const { mapped, collapsed1, collapsed2 } = normalizeForProfanityCheck(token);
      if (
        PROFANITY_SET.has(mapped) ||
        PROFANITY_SET.has(collapsed2) ||
        PROFANITY_SET.has(collapsed1)
      ) {
        return maskToken(token);
      }
      // Catch obfuscated roots embedded inside short attached tokens (e.g. "tanginaka", "putanginamo", "fuckyou")
      if (
        /(putangina|tangina|motherfuck|fuck|bitch|nigger|nigga|kantot|jakol|pakyu|kupal|punyeta|tarantado)/.test(
          collapsed1
        )
      ) {
        return maskToken(token);
      }
      return token;
    });
  }

  function collapseRepeats(text) {
    if (typeof text !== "string" || !text) return "";
    // Limit any repeated single character run to max 3 (e.g. "aaaaaaaa" -> "aaa")
    return text.replace(/(.)\1{3,}/g, "$1$1$1").replace(/\s{2,}/g, " ");
  }

  function isGibberishSpam(text) {
    if (typeof text !== "string") return false;
    const cleaned = text.trim();
    if (!cleaned) return false;

    const words = cleaned.split(/\s+/);
    for (const rawWord of words) {
      // Ignore URLs
      if (/^https?:\/\//i.test(rawWord)) continue;
      const alnum = rawWord.replace(/[^a-z0-9]/gi, "");
      if (alnum.length < 9) continue;

      const lettersOnly = alnum.replace(/[^a-z]/gi, "");
      const lowerLetters = lettersOnly.toLowerCase();

      // Allow natural laughs & expressive PH/EN elongations ("hahhahaha", "bwahahaha", "huhuhuhu", "hahahas", "lololol", "wkwkwk", "sksksk")
      const isHarmlessLaugh =
        /^(?:[abwmpny]*h+[aeio]+)+[hsa]*$/.test(lowerLetters) ||
        /^(?:[aeou]+h+)+[aeouh]*$/.test(lowerLetters) ||
        /^(?:lo|ol|lm|ao|wk|ja|ke|sk|he|hi|ha|ho|hu)+[a-z]?$/.test(lowerLetters);
      if (isHarmlessLaugh) continue;

      const hasDigits = /\d/.test(alnum);
      const vowelCount = (lettersOnly.match(/[aeiouy]/gi) || []).length;
      const vowelRatio = lettersOnly.length ? vowelCount / lettersOnly.length : 0;
      const uniqueLetters = new Set(lowerLetters).size;

      // 1. 6+ consecutive consonants (catches "skfnksdfnksdfsasdlk2322", "asdfghjkl", "fdsfsdfdsfsf")
      if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(lettersOnly)) {
        return true;
      }
      // 2. Very long low-variety mash (catches "asdasdasdas", "sdsadasdsadadsd", "qweqweqweqw") without flagging real words like "sleepless" or "malalaman"
      if (lowerLetters.length >= 11 && uniqueLetters <= 3) {
        return true;
      }
      // 3. Left-hand keyboard row mash (e.g. "asdfsadgfasd", "asdasdasda", "qwerqwerqwer")
      if (
        lowerLetters.length >= 10 &&
        uniqueLetters <= 5 &&
        vowelRatio < 0.34 &&
        /^[asdfgqwerzxc]+$/.test(lowerLetters)
      ) {
        return true;
      }
      // 4. Long mixed letter+digit keyboard mash with very low vowel ratio
      if (hasDigits && lettersOnly.length >= 8 && vowelRatio < 0.16) {
        return true;
      }
      // 5. Very long unbroken word with almost no vowels
      if (lettersOnly.length >= 14 && vowelRatio < 0.14) {
        return true;
      }
      // 6. Long repeating chunk mash (e.g. "zxcvzxcvzxcvzxcv")
      if (alnum.length >= 16 && /(.{2,4})\1{3,}/i.test(alnum)) {
        return true;
      }
    }
    return false;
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
    normalizeCategory,
    EMBEDDED_ROOM_URL_REGEX,
    MIROTALK_URL_REGEX,
    MEET_URL_REGEX,
    TALKY_URL_REGEX,
    normalizeRoomUrl,
    isValidRoomUrl,
    censorProfanity,
    collapseRepeats,
    isGibberishSpam,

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

      // Category validation (accepts new 4 categories + normalizes legacy names)
      const normalizedCategory = normalizeCategory(category);
      if (!normalizedCategory || !ALLOWED_CATEGORIES.includes(normalizedCategory)) {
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
      if (![15, 30, 45, 60, 120].includes(parsedDuration)) {
        errors.push("Duration must be 30, 60, or 120 minutes.");
      }

      return {
        isValid: errors.length === 0,
        errors,
        sanitizedData: {
          title: trimmedTitle,
          category: normalizedCategory,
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
