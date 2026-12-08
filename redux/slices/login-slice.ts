import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { axiosInstance } from "@/lib/axios/axios-instance";
import { setToken, setUserCookies, setActorId } from "@/lib/cookie/cookie";
import { requestNotificationPermission } from "@/lib/firebase/firebase";
import type { AppDispatch, RootState } from "@/redux/store";
import { UserModuleUser } from "@/app/[locale]/users/types/user";
import { createLogger } from "@/logger/logger";

const log = createLogger("firebase");

export interface LoginState {
  user: UserModuleUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  /** Populated when the logged-in actor is a vendor. Null for admin/rider actors. */
  vendorId: string | null;
  /** Role resolved by the backend: 'admin' | 'supervisor' | 'vendor' | 'rider' | etc. */
  role: string | null;
  /** Human-readable vendor name, populated for vendor actors. */
  vendorName: string | null;
  /** Active branch ID, populated for vendor actors where applicable. */
  branchId: string | null;
  /**
   * True when the actor is a vendor sub-user (role `vendor_sub`). Owners resolve
   * to role `vendor` with isSubUser=false. Drives nav/page gating in the portal.
   */
  isSubUser: boolean;
}

const initialState: LoginState = {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
  vendorId: null,
  role: null,
  vendorName: null,
  branchId: null,
  isSubUser: false,
};

/**
 * Generate FCM token after successful login
 */
const generateFcmToken = async () => {
  try {
    await requestNotificationPermission();
  } catch (error) {
    log.error({ error }, "Error generating FCM token");
  }
};

// Manual Login thunk
export const loginUser = createAsyncThunk<
  {
    token: string;
    user: UserModuleUser;
    vendorId: string | null;
    role: string | null;
    vendorName: string | null;
    branchId: string | null;
    isSubUser: boolean;
  },
  { email: string; password: string },
  { rejectValue: string }
>("login/manual", async ({ email, password }, { rejectWithValue }) => {
  try {
    const response = await axiosInstance.post("/api/v1/auth/login", {
      email,
      password,
    });
    // Backend shape: { success, data: { user, accessToken, refreshToken, role, profile } }
    // `role` is TOP-LEVEL in data (resolved role), `vendorId` is under profile.vendorId
    const data = response.data?.data ?? response.data;
    const token = data.accessToken ?? data.token;
    const user = data.user;
    const role: string | null = data.role ?? data.user?.role ?? null;
    const vendorId: string | null = data.profile?.vendorId ?? null;
    const vendorName: string | null = data.profile?.vendorName ?? null;
    const branchId: string | null = data.profile?.branchId ?? null;
    // Sub-user flag: explicit profile flag wins; otherwise infer from the role.
    const isSubUser: boolean = data.profile?.isSubUser ?? role === "vendor_sub";

    setToken(token);
    setUserCookies({ ...user, role: role ?? undefined });
    // Phase-1 auth: persist the signed-in user's id so the axios interceptor
    // sends it as x-dev-actor-id — this is what makes each vendor/admin act as
    // THEMSELVES (the backend has no JWT yet, only the dev-actor scheme).
    const actor = user as { id?: string; _id?: string } | undefined;
    setActorId(actor?.id ?? actor?._id);

    // Generate FCM token after successful login
    generateFcmToken();

    return { token, user, vendorId, role, vendorName, branchId, isSubUser };
  } catch (error: unknown) {
    const msg =
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      "Login failed";
    return rejectWithValue(msg);
  }
});

// Google Login thunk
export const googleLogin = createAsyncThunk<
  { token: string; user: UserModuleUser },
  { idToken: string },
  { dispatch: AppDispatch; state: RootState; rejectValue: string }
>("login/google", async ({ idToken }, { rejectWithValue }) => {
  try {
    const response = await axiosInstance.post("/auth/google", {
      idToken,
    });
    const { token, user } = response.data;
    setToken(token);
    setUserCookies(user);

    // Generate FCM token after successful login
    generateFcmToken();

    return { token, user };
  } catch (error: unknown) {
    const msg =
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      "Google login failed";
    return rejectWithValue(msg);
  }
});

/**
 * fetchMe — rehydrates auth state on cold load when a token cookie exists.
 * Calls GET /api/v1/auth/me which returns { user, role, profile }.
 */
export const fetchMe = createAsyncThunk<
  {
    user: UserModuleUser;
    role: string | null;
    vendorId: string | null;
    vendorName: string | null;
    branchId: string | null;
    isSubUser: boolean;
  },
  void,
  { rejectValue: string }
>("login/fetchMe", async (_, { rejectWithValue }) => {
  try {
    const response = await axiosInstance.get("/api/v1/auth/me");
    const data = response.data?.data ?? response.data;
    const user: UserModuleUser = data.user ?? data;
    const role: string | null = data.role ?? data.user?.role ?? null;
    const vendorId: string | null = data.profile?.vendorId ?? null;
    const vendorName: string | null = data.profile?.vendorName ?? null;
    const branchId: string | null = data.profile?.branchId ?? null;
    const isSubUser: boolean = data.profile?.isSubUser ?? role === "vendor_sub";
    const actor = user as { id?: string; _id?: string } | undefined;
    setActorId(actor?.id ?? actor?._id);
    return { user, role, vendorId, vendorName, branchId, isSubUser };
  } catch (error: unknown) {
    const msg =
      (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
      "Failed to load user";
    return rejectWithValue(msg);
  }
});

const loginSlice = createSlice({
  name: "login",
  initialState,
  reducers: {
    clearLoginError: (state) => {
      state.error = null;
    },
    resetLoginState: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = null;
      state.isLoading = false;
      state.vendorId = null;
      state.role = null;
      state.vendorName = null;
      state.branchId = null;
      state.isSubUser = false;
    },
  },
  extraReducers: (builder) => {
    // Manual Login
    builder
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isAuthenticated = true;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.vendorId = action.payload.vendorId;
        state.role = action.payload.role;
        state.vendorName = action.payload.vendorName;
        state.branchId = action.payload.branchId;
        state.isSubUser = action.payload.isSubUser;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });

    // Google Login
    builder
      .addCase(googleLogin.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(googleLogin.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isAuthenticated = true;
        state.token = action.payload.token;
        state.user = action.payload.user;
      })
      .addCase(googleLogin.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });

    // fetchMe
    builder
      .addCase(fetchMe.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isAuthenticated = true;
        state.user = action.payload.user;
        state.role = action.payload.role;
        state.vendorId = action.payload.vendorId;
        state.vendorName = action.payload.vendorName;
        state.branchId = action.payload.branchId;
        state.isSubUser = action.payload.isSubUser;
      })
      .addCase(fetchMe.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload as string;
      });
  },
});

export const { clearLoginError, resetLoginState } = loginSlice.actions;
export default loginSlice.reducer;
