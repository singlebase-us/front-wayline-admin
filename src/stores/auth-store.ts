import { create } from "zustand";
import type { AdminIdentity, AuthResponse } from "@/lib/api/types";
import { authStorageKey } from "@/lib/runtime-environment";

const legacyStorageKey = "wayline-admin-session";
const storageKey = authStorageKey();

interface StoredSession {
  accessToken?: string;
  accessTokenExpiresAt?: number;
  refreshToken: string;
  user: AdminIdentity;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AdminIdentity | null;
  setSession: (session: AuthResponse) => void;
  setAccessToken: (accessToken: string, expiresInSeconds: number) => void;
  setUser: (user: AdminIdentity) => void;
  clear: () => void;
}

const accessTokenExpiryLeewayMs = 30_000;

function readStoredSession(): StoredSession | null {
  try {
    const legacy = sessionStorage.getItem(legacyStorageKey);
    const environmentSession = localStorage.getItem(storageKey);
    const raw = environmentSession ?? legacy;
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredSession>;
    if (!value.refreshToken || !value.user) return null;
    if (legacy) {
      if (!environmentSession) localStorage.setItem(storageKey, legacy);
      sessionStorage.removeItem(legacyStorageKey);
    }
    return value as StoredSession;
  } catch {
    return null;
  }
}

const stored = readStoredSession();
const restoredAccessToken =
  stored?.accessToken &&
  stored.accessTokenExpiresAt &&
  stored.accessTokenExpiresAt - Date.now() > accessTokenExpiryLeewayMs
    ? stored.accessToken
    : null;

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: restoredAccessToken,
  refreshToken: stored?.refreshToken ?? null,
  user: stored?.user ?? null,
  setSession: (session) => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        accessToken: session.access_token,
        accessTokenExpiresAt: Date.now() + session.expires_in * 1000,
        refreshToken: session.refresh_token,
        user: session.user,
      }),
    );
    set({
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      user: session.user,
    });
  },
  setAccessToken: (accessToken, expiresInSeconds) =>
    set((state) => {
      if (state.refreshToken && state.user) {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            accessToken,
            accessTokenExpiresAt: Date.now() + expiresInSeconds * 1000,
            refreshToken: state.refreshToken,
            user: state.user,
          }),
        );
      }
      return { accessToken };
    }),
  setUser: (user) => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const session = JSON.parse(raw) as StoredSession;
        localStorage.setItem(storageKey, JSON.stringify({ ...session, user }));
      }
    } catch {
      // The in-memory identity still updates when persistent storage is unavailable.
    }
    set({ user });
  },
  clear: () => {
    localStorage.removeItem(storageKey);
    sessionStorage.removeItem(legacyStorageKey);
    set({ accessToken: null, refreshToken: null, user: null });
  },
}));
