import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import Services from "@services";
import CommonHelpers from "@helpers/common";

export const refreshSession = createAsyncThunk(
  "auth/refreshSession",
  async (_, { rejectWithValue }) => {
    try {
      return await Services.getSession();
    } catch (error) {
      return rejectWithValue(error);
    }
  },
);

const initialState = {
  loading: false,
  token: null,
  user: {},
  clockLog: null,
  clockedIn: false,
  error: null,
  success: null,
};

const authSlice = createSlice({
  name: "AUTH",
  initialState,
  reducers: {
    logout: (state) => {
      state.token = null;
      state.user = {};
      state.clockLog = null;
      state.clockedIn = false;
      state.error = null;
      state.success = null;
    },
  },
  extraReducers: (builder) => {
    const handlePending = (state) => {
      state.loading = true;
      state.error = null;
    };
    const handleFulfilled = (state, action) => {
      state.loading = false;
      state.token = action.payload?.data?.token || null;
      const user = action.payload?.data?.user || {};
      state.user = user;
      state.clockLog = action.payload?.data?.clockLog || null;
      state.clockedIn = !!action.payload?.data?.clockedIn;
      state.success = action.payload?.message || "Success";
    };
    const handleRejected = (state, action) => {
      state.loading = false;
      state.error =
        CommonHelpers.errorHandler(action.payload || action.error) ||
        "Operation failed";
    };

    builder
      .addCase(loginAsOrgMember.pending, handlePending)
      .addCase(loginAsOrgMember.fulfilled, handleFulfilled)
      .addCase(loginAsOrgMember.rejected, handleRejected)
      .addCase(loginAsPlatformAdmin.pending, handlePending)
      .addCase(loginAsPlatformAdmin.fulfilled, handleFulfilled)
      .addCase(loginAsPlatformAdmin.rejected, handleRejected)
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
      })
      .addCase(refreshSession.rejected, (state, action) => {
        const status =
          action.payload?.response?.status || action.payload?.status;
        if (status === 401 || status === 403) {
          state.token = null;
          state.user = {};
          state.clockedIn = false;
        }
      });
  },
});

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

export default authSlice;
export const { logout } = authSlice.actions;
