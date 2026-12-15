import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import {
  persistReducer,
  persistStore,
  createTransform,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from "redux-persist";
import storage from "redux-persist/lib/storage/session";
import rootReducer from "./rootReducer";
import { baseApi } from "@redux/api/baseApi";
import { AUTH_PERSIST_KEYS } from "./features/auth/slice";

/**
 * Persist only session fields (token + user).
 * Never persist loading / error / success ephemeral UI state.
 */
const authTransform = createTransform(
  (inboundState) => {
    if (!inboundState || typeof inboundState !== "object") return inboundState;
    const out = {};
    for (const key of AUTH_PERSIST_KEYS) {
      out[key] = inboundState[key];
    }
    return out;
  },
  (outboundState) => ({
    loading: false,
    error: null,
    success: null,
    token: null,
    user: {},
    clockLog: null,
    clockedIn: false,
    ...outboundState,
  }),
  { whitelist: ["auth"] },
);

/** Prefer sessionStorage over localStorage to reduce persistent XSS token theft. */
const persistConfig = {
  key: "root",
  storage,
  whitelist: ["auth"],
  transforms: [authTransform],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }).concat(baseApi.middleware),
  // Authentication actions contain credentials and session tokens.
  devTools: false,
});

export const persistor = persistStore(store);
setupListeners(store.dispatch);
