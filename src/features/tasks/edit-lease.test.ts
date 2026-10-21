import { describe, expect, it, vi } from "vitest";
import type { DeliveryRequestEditLease } from "@/lib/api/types";
import { acquireTaskEditLease } from "./edit-lease";

const lease: DeliveryRequestEditLease = {
  delivery_request_id: "10000000-0000-4000-8000-000000000001",
  editor_type: "admin",
  editor_id: "10000000-0000-4000-8000-000000000002",
  lease_token: "10000000-0000-4000-8000-000000000003",
  expires_at: "2026-10-21T12:01:00.000Z",
  acquired_at: "2026-10-21T12:00:00.000Z",
  updated_at: "2026-10-21T12:00:00.000Z",
};

describe("task edit lease acquisition", () => {
  it("coalesces the duplicate acquisition caused by Strict Mode effects", async () => {
    let resolve!: (value: DeliveryRequestEditLease) => void;
    const pending = new Promise<DeliveryRequestEditLease>((done) => {
      resolve = done;
    });
    const api = {
      acquireLease: vi.fn(() => pending),
      renewLease: vi.fn(),
    };

    const first = acquireTaskEditLease(lease.delivery_request_id, null, api);
    const second = acquireTaskEditLease(lease.delivery_request_id, null, api);
    expect(api.acquireLease).toHaveBeenCalledTimes(1);
    resolve(lease);
    await expect(Promise.all([first, second])).resolves.toEqual([lease, lease]);
  });
});
