/**
 * Map API / network errors to short, user-facing copy.
 * Never expose stack traces, Prisma, JWT, or raw role internals.
 */

const FRIENDLY_BY_PATTERN = [
  {
    test: /invalid\s+credentials|incorrect\s+password|login\s+failed/i,
    message: "Login failed. Please check your email and password.",
  },
  {
    test: /account\s+is\s+deactivated|account\s+is\s+inactive|user\s+account\s+is\s+inactive/i,
    message: "This account is deactivated. Contact your administrator.",
  },
  {
    test: /portal\s+access\s+is\s+disabled/i,
    message: "Portal access is disabled for your role. Contact your administrator.",
  },
  {
    test: /organization\s+(is\s+)?suspended|account\s+suspended/i,
    message: "This organization is suspended. Contact support if you need access.",
  },
  {
    test: /forbidden|insufficient\s+role|insufficient\s+permission|not\s+allowed/i,
    message: "You don't have permission to do that.",
  },
  {
    test: /unauthorized|invalid\s+token|jwt|token\s+expired|authentication\s+required|session\s+expired/i,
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
    test: /too\s+many\s+requests|rate\s+limit|too\s+many\s+login\s+attempts/i,
    message: "Too many attempts. Please wait a moment and try again.",
  },
  {
    test: /prisma|sql|database|internal\s+server/i,
    message: "Something went wrong on our side. Please try again.",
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
  const retryAfter = Number(
    err?.retryAfter ??
    err?.data?.retryAfter ??
    err?.data?.response?.data?.retryAfter ??
    err?.response?.data?.retryAfter,
  );

  if (status === 429) {
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      const wait = Math.ceil(retryAfter);
      return `Too many requests. Please try again in about ${wait} ${wait === 1 ? "second" : "seconds"}.`;
    }
    return "Too many requests. Please wait a moment and try again.";
  }

  // Pattern matches first so login/deactivated messages beat generic status mapping
  for (const { test, message } of FRIENDLY_BY_PATTERN) {
    if (test.test(raw)) return message;
  }

  if (status === 401) {
    if (/invalid\s+credentials/i.test(raw) || /incorrect\s+password/i.test(raw)) {
      return "Login failed. Please check your email and password.";
    }
    return "Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    if (/deactivated|inactive/i.test(raw)) {
      return "This account is deactivated. Contact your administrator.";
    }
    if (/portal\s+access/i.test(raw)) {
      return "Portal access is disabled for your role. Contact your administrator.";
    }
    return "You don't have permission to do that.";
  }
  if (status === 404) {
    return "We couldn't find what you were looking for.";
  }
  if (status >= 500) {
    return "Something went wrong on our side. Please try again.";
  }
  if (!raw) {
    return "Something went wrong. Please try again.";
  }

  // Avoid dumping huge JSON / technical blobs
  if (raw.length > 180 || /^[\[{]/.test(raw)) {
    return "Something went wrong. Please try again.";
  }

  return raw;
}

export default toUserMessage;
