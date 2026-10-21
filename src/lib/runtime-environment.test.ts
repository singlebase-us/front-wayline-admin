import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("runtime environment", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", new MemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to development in a non-production build", async () => {
    const runtime = await import("./runtime-environment");
    expect(runtime.getRuntimeEnvironment()).toBe("development");
  });

  it("persists the selected environment and derives an isolated auth key", async () => {
    const runtime = await import("./runtime-environment");
    runtime.setRuntimeEnvironment("production");

    expect(runtime.getRuntimeEnvironment()).toBe("production");
    expect(runtime.authStorageKey()).toBe("wayline-admin-session:production");
  });

  it("ignores an invalid stored environment", async () => {
    localStorage.setItem("wayline-admin-environment", "staging");
    const runtime = await import("./runtime-environment");

    expect(runtime.getRuntimeEnvironment()).toBe("development");
  });
});
