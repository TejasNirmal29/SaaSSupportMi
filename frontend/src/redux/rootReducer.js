import { combineReducers } from "redux";
import authSlice from "./features/auth/slice";
import { baseApi } from "@redux/api/baseApi";
import { clearAuthPersist } from "@helpers/authPersist";

const slices = {
  auth: authSlice,
};

const reducers = {
  ...Object.fromEntries(
    Object.entries(slices).map(([key, slice]) => [key, slice.reducer]),
  ),
  [baseApi.reducerPath]: baseApi.reducer,
};

const appReducer = combineReducers(reducers);

const rootReducer = (state, action) => {
  if (action.type === slices.auth.actions.logout.type) {
    clearAuthPersist();
    // Full reset so RTK Query cache cannot keep data from a previous session
    return appReducer(undefined, action);
  }
  return appReducer(state, action);
};

export default rootReducer;
