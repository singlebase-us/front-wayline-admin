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

describe("API environment config", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", new MemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves a distinct Gateway base URL for each runtime environment", async () => {
    const config = await import("./config");

    expect(config.getApiBaseUrl("development")).toBe(
      "https://back-wayline-gateway-dev.wayline-cc4.workers.dev",
    );
    expect(config.getApiBaseUrl("production")).toBe(
      "https://back-wayline-gateway-prod.wayline-cc4.workers.dev",
    );
    expect(config.getOssBaseUrl("development")).toBe(
      "https://pdkgwytjwbiqsffuikxf.supabase.co/storage/v1/object/public/wayline",
    );
    expect(config.getOssBaseUrl("production")).toBe(
      "https://pdkgwytjwbiqsffuikxf.supabase.co/storage/v1/object/public/wayline",
    );
  });

  it("resolves relative object paths through the public OSS bucket", async () => {
    const config = await import("./config");

    expect(config.objectContentUrl("avatar/profile image.jpg")).toBe(
      "https://pdkgwytjwbiqsffuikxf.supabase.co/storage/v1/object/public/wayline/avatar/profile%20image.jpg",
    );
    expect(config.objectContentUrl("https://example.com/avatar.jpg?token=temporary")).toBe(
      "https://example.com/avatar.jpg?token=temporary",
    );
  });
});
