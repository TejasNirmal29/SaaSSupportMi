/**
 * Map API / network errors to short, user-facing copy.
 * Never expose stack traces, Prisma, JWT, or raw role internals.
 */

const FRIENDLY_BY_PATTERN = [
  {
    test: /forbidden|insufficient\s+role|insufficient\s+permission|not\s+allowed/i,
    message: "You don't have permission to do that.",
  },
  {
    test: /unauthorized|invalid\s+token|jwt|token\s+expired|authentication\s+required/i,
    message: "Your session has expired. Please sign in again.",
  },
  {
    test: /network\s*error|failed\s+to\s+fetch|err_network|econnrefused|etimedout/i,
    message: "Unable to reach the server. Check your connection and try again.",
  },
  {
    test: /timeout/i,
    message: "The request timed out. Please try again.",
  },
  {
    test: /too\s+many\s+requests|rate\s+limit/i,
    message: "Too many attempts. Please wait a moment and try again.",
  },
  {
    test: /prisma|sql|database|internal\s+server/i,
    message: "Something went wrong on our side. Please try again.",
  },
  {
    test: /organization\s+(is\s+)?suspended|account\s+suspended/i,
    message: "This organization is suspended. Contact support if you need access.",
  },
  {
    test: /plan\s+limit|quota|storage\s+limit|upgrade\s+your\s+plan/i,
    message: "You've reached a plan limit. Upgrade your plan or free up capacity.",
  },
];

function extractRawMessage(err) {
  if (err == null) return "";

  if (typeof err === "string") return err;

  // RTK Query / axios-normalized: { messages: [...] }
  if (Array.isArray(err.messages) && err.messages.length) {
    const first = err.messages[0];
    if (typeof first === "string") return first;
    if (first && typeof first === "object") {
      return (
        first.message ||
        first.msg ||
        first.errors?.message ||
        first.errors?.msg ||
        first.error?.message ||
        first.error?.msg ||
        JSON.stringify(first)
      );
    }
  }

  if (typeof err.message === "string" && err.message && err.message !== "Rejected") {
    return err.message;
  }

  if (typeof err.error === "string") return err.error;
  if (err.error?.message) return String(err.error.message);
  if (err.data?.message) return String(err.data.message);

  return "";
}

function extractStatus(err) {
  return (
    err?.status ||
    err?.statusCode ||
    err?.originalStatus ||
    err?.response?.status ||
    null
  );
}

/**
 * @param {unknown} err
 * @returns {string}
 */
export function toUserMessage(err) {
  const status = extractStatus(err);
  const raw = extractRawMessage(err).trim();

  if (status === 401) {
    // Login failures must not be shown as "session expired"
    if (/invalid\s+credentials/i.test(raw) || /incorrect\s+password/i.test(raw)) {
      return "Login failed. Please check your email and password.";
    }

    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    return "You don't have permission to do that.";
  }
  if (status === 404) {
    return "We couldn't find what you were looking for.";
  }
  if (status === 429) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (status >= 500) {
    return "Something went wrong on our side. Please try again.";
  }
  if (!raw) {
    return "Something went wrong. Please try again.";
  }

  for (const { test, message } of FRIENDLY_BY_PATTERN) {
    if (test.test(raw)) return message;
  }

  // Avoid dumping huge JSON / technical blobs
  if (raw.length > 180 || /^[\[{]/.test(raw)) {
    return "Something went wrong. Please try again.";
  }

  return raw;
}

export default toUserMessage;
