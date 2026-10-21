import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthResponse } from "@/lib/api/types";

const session: AuthResponse = {
  access_token: "access-token",
  refresh_token: "refresh-token",
  token_type: "Bearer",
  expires_in: 900,
  refresh_expires_in: 604_800,
  user: {
    id: "9f723f10-b43b-4a79-9a22-97c1de38cf27",
    username: "Operator",
    email: "operator@example.com",
    avatar_uri: null,
    contact_info: {},
  },
};

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("auth store session recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-20T11:00:00.000Z"));
    vi.stubGlobal("localStorage", new MemoryStorage());
    vi.stubGlobal("sessionStorage", new MemoryStorage());
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("restores an unexpired access token after a page reload", async () => {
    const firstLoad = await import("./auth-store");
    firstLoad.useAuthStore.getState().setSession(session);

    vi.resetModules();
    const reloaded = await import("./auth-store");

    expect(reloaded.useAuthStore.getState()).toMatchObject({
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      user: session.user,
    });
  });

  it("does not restore an expired access token", async () => {
    const firstLoad = await import("./auth-store");
    firstLoad.useAuthStore.getState().setSession(session);
    vi.advanceTimersByTime(901_000);

    vi.resetModules();
    const reloaded = await import("./auth-store");

    expect(reloaded.useAuthStore.getState()).toMatchObject({
      accessToken: null,
      refreshToken: session.refresh_token,
      user: session.user,
    });
  });

  it("persists a refreshed access token with its new lifetime", async () => {
    const firstLoad = await import("./auth-store");
    firstLoad.useAuthStore.getState().setSession(session);
    firstLoad.useAuthStore.getState().setAccessToken("refreshed-access-token", 1_200);

    vi.resetModules();
    const reloaded = await import("./auth-store");

    expect(reloaded.useAuthStore.getState().accessToken).toBe("refreshed-access-token");
  });

  it("persists an updated current administrator identity", async () => {
    const firstLoad = await import("./auth-store");
    firstLoad.useAuthStore.getState().setSession(session);
    firstLoad.useAuthStore.getState().setUser({
      ...session.user,
      username: "Updated Operator",
      email: "updated@example.com",
    });

    vi.resetModules();
    const reloaded = await import("./auth-store");

    expect(reloaded.useAuthStore.getState().user).toMatchObject({
      username: "Updated Operator",
      email: "updated@example.com",
    });
  });

  it("keeps development and production sessions isolated", async () => {
    const runtime = await import("@/lib/runtime-environment");
    runtime.setRuntimeEnvironment("development");
    const development = await import("./auth-store");
    development.useAuthStore.getState().setSession(session);

    runtime.setRuntimeEnvironment("production");
    vi.resetModules();
    const production = await import("./auth-store");
    expect(production.useAuthStore.getState()).toMatchObject({
      accessToken: null,
      refreshToken: null,
      user: null,
    });
    production.useAuthStore.getState().setSession({
      ...session,
      access_token: "production-access-token",
      refresh_token: "production-refresh-token",
    });

    runtime.setRuntimeEnvironment("development");
    vi.resetModules();
    const restoredDevelopment = await import("./auth-store");
    expect(restoredDevelopment.useAuthStore.getState()).toMatchObject({
      accessToken: "access-token",
      refreshToken: "refresh-token",
    });
  });

  it("migrates the legacy sessionStorage session into the selected environment", async () => {
    sessionStorage.setItem(
      "wayline-admin-session",
      JSON.stringify({
        accessToken: session.access_token,
        accessTokenExpiresAt: Date.now() + session.expires_in * 1000,
        refreshToken: session.refresh_token,
        user: session.user,
      }),
    );

    const auth = await import("./auth-store");

    expect(auth.useAuthStore.getState().accessToken).toBe(session.access_token);
    expect(localStorage.getItem("wayline-admin-session:development")).not.toBeNull();
    expect(sessionStorage.getItem("wayline-admin-session")).toBeNull();
  });
});
