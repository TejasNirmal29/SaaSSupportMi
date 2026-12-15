import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import Services from "@services";
import CommonHelpers from "@helpers/common";

/** Shape persisted to sessionStorage (token + session user only). */
export const AUTH_PERSIST_KEYS = ["token", "user", "clockLog", "clockedIn"];

const initialState = {
  loading: false,
  token: null,
  user: {},
  clockLog: null,
  clockedIn: false,
  error: null,
  success: null,
};

function clearSessionFields(state) {
  state.token = null;
  state.user = {};
  state.clockLog = null;
  state.clockedIn = false;
  state.error = null;
  state.success = null;
}

export const refreshSession = createAsyncThunk(
  "auth/refreshSession",
  async (_, { rejectWithValue, dispatch }) => {
    try {
      return await Services.getSession();
    } catch (error) {
      const status = error?.status ?? error?.statusCode;
      // Invalid / expired session → full logout (clears persist via rootReducer)
      if (status === 401 || status === 403) {
        dispatch({ type: "AUTH/logout" });
      }
      return rejectWithValue(error);
    }
  },
);

export const loginAsOrgMember = createAsyncThunk(
  "auth/loginOrgMember",
  async (payload, { rejectWithValue }) => {
    try {
      return await Services.loginAsOrgMember(payload);
    } catch (error) {
      return rejectWithValue(error);
    }
  },
);

export const loginAsPlatformAdmin = createAsyncThunk(
  "auth/loginPlatformAdmin",
  async (payload, { rejectWithValue }) => {
    try {
      return await Services.loginAsPlatformAdmin(payload);
    } catch (error) {
      return rejectWithValue(error);
    }
  },
);

const authSlice = createSlice({
  name: "AUTH",
  initialState,
  reducers: {
    completeLogin: (state, action) => {
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.loading = false;
      state.error = null;
    },
    logout: (state) => {
      clearSessionFields(state);
      state.loading = false;
    },
  },
  extraReducers: (builder) => {
    const handleLoginPending = (state) => {
      state.loading = true;
      state.error = null;
      state.success = null;
      // Drop previous JWT before a new login so interceptors never send a stale token
      clearSessionFields(state);
      state.loading = true;
    };

    const handleLoginFulfilled = (state, action) => {
      const token = action.payload?.data?.token;
      const user = action.payload?.data?.user || {};
      state.loading = false;
      state.token = typeof token === "string" && token.trim() ? token.trim() : null;
      state.user = user;
      state.clockLog = action.payload?.data?.clockLog || null;
      state.clockedIn = !!action.payload?.data?.clockedIn;
      state.success = action.payload?.message || "Success";
      state.error = null;
    };

    const handleLoginRejected = (state, action) => {
      state.loading = false;
      state.token = null;
      state.user = {};
      state.clockLog = null;
      state.clockedIn = false;
      state.error =
        CommonHelpers.errorHandler(action.payload || action.error) ||
        "Operation failed";
    };

    builder
      .addCase(loginAsOrgMember.pending, handleLoginPending)
      .addCase(loginAsOrgMember.fulfilled, handleLoginFulfilled)
      .addCase(loginAsOrgMember.rejected, handleLoginRejected)
      .addCase(loginAsPlatformAdmin.pending, handleLoginPending)
      .addCase(loginAsPlatformAdmin.fulfilled, handleLoginFulfilled)
      .addCase(loginAsPlatformAdmin.rejected, handleLoginRejected)
      .addCase(refreshSession.fulfilled, (state, action) => {
        const freshUser = action.payload?.data?.user;
        if (freshUser) {
          state.user = {
            ...state.user,
            ...freshUser,
            permissions: freshUser.permissions ?? state.user.permissions,
            ticketVisibility:
              freshUser.ticketVisibility ?? state.user.ticketVisibility,
          };
        }
      });
  },
});

export default authSlice;
export const { logout, completeLogin } = authSlice.actions;
