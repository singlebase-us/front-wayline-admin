import axios, { type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "@/stores/auth-store";
import { apiBaseUrl, apiUrl } from "./config";
import { normalizeApiError } from "./errors";
import type { ApiResponse } from "./types";

interface RetriableRequest extends InternalAxiosRequestConfig {
  _waylineRetried?: boolean;
}

const bareClient = axios.create({ baseURL: apiBaseUrl, timeout: 30_000 });
export const apiClient = axios.create({ baseURL: apiBaseUrl, timeout: 30_000 });

let refreshPromise: Promise<string> | null = null;

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers.Accept = "application/json";
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) return Promise.reject(normalizeApiError(error));
    const request = error.config as RetriableRequest | undefined;
    const path = request?.url ?? "";
    const canRefresh =
      error.response?.status === 401 &&
      request &&
      !request._waylineRetried &&
      !path.includes("/admin/login") &&
      !path.includes("/admin/token/refresh");

    if (canRefresh) {
      request._waylineRetried = true;
      try {
        const token = await refreshAccessToken();
        request.headers.Authorization = `Bearer ${token}`;
        return await apiClient.request(request);
      } catch (refreshError) {
        useAuthStore.getState().clear();
        if (window.location.pathname !== "/sign-in") window.location.assign("/sign-in");
        return Promise.reject(normalizeApiError(refreshError));
      }
    }
    return Promise.reject(normalizeApiError(error));
  },
);

export function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return Promise.reject(new Error("登录状态已失效"));

  refreshPromise = bareClient
    .post<ApiResponse<{ access_token: string; expires_in: number }>>(
      "/user/api/v1/admin/token/refresh",
      {
        refresh_token: refreshToken,
      },
    )
    .then(({ data }) => {
      useAuthStore.getState().setAccessToken(data.data.access_token, data.data.expires_in);
      return data.data.access_token;
    })
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

export async function ensureAuthenticated(): Promise<void> {
  const state = useAuthStore.getState();
  if (state.accessToken) return;
  if (!state.refreshToken) throw new Error("未登录");
  await refreshAccessToken();
}

export function absoluteApiUrl(path: string): string {
  return apiUrl(path);
}
