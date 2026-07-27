const PERSIST_KEY = "persist:root";

/** Clear redux-persist auth blob from session + legacy localStorage. */
export function clearAuthPersist() {
  try {
    sessionStorage.removeItem(PERSIST_KEY);
    localStorage.removeItem(PERSIST_KEY);
  } catch {
    /* ignore */
  }
}
