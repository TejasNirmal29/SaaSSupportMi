import { configureStore } from "@reduxjs/toolkit";
import logger from "redux-logger";
import {
  persistReducer,
  persistStore,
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

/** Prefer sessionStorage over localStorage to reduce persistent XSS token theft. */
const persistConfig = {
  key: "root",
  storage,
  whitelist: ["auth"],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);
const isProduction = import.meta.env.MODE === "production";

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }).concat(baseApi.middleware, ...(isProduction ? [] : [logger])),
  devTools: !isProduction,
});

export const persistor = persistStore(store);
