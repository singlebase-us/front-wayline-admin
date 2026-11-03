import { beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("./client", () => ({ apiClient: http }));

const { servicePointsApi } = await import("./services");

const organizationId = "10000000-0000-4000-8000-000000000001";
const requestId = "10000000-0000-4000-8000-000000000002";
const account = {
  organization_id: organizationId,
  balance_points: 1800,
  lock_version: 3,
  updated_at: "2026-11-03T00:00:00.000Z",
};

function ok<T>(data: T) {
  return Promise.resolve({ data: { code: 0, message: "ok", data } });
}

describe("service point API", () => {
  beforeEach(() => {
    http.get.mockReset();
    http.post.mockReset();
  });

  it("reads an organization account from the admin hub prefix", async () => {
    http.get.mockReturnValue(ok(account));
    await expect(servicePointsApi.getAccount(organizationId)).resolves.toEqual(account);
    expect(http.get).toHaveBeenCalledWith(
      `/hub/api/v1/admin/organizations/${organizationId}/service-point-account`,
    );
  });

  it("lists ledger entries with compacted kind and cursor filters", async () => {
    http.get.mockReturnValue(ok({ items: [], next_cursor: null }));
    await servicePointsApi.listEntries(organizationId, { limit: 20, kind: undefined, cursor: "" });
    expect(http.get).toHaveBeenLastCalledWith(
      `/hub/api/v1/admin/organizations/${organizationId}/service-point-entries`,
      { params: { limit: 20 } },
    );
    await servicePointsApi.listEntries(organizationId, { limit: 20, kind: "grant", cursor: "c1" });
    expect(http.get).toHaveBeenLastCalledWith(
      `/hub/api/v1/admin/organizations/${organizationId}/service-point-entries`,
      { params: { limit: 20, kind: "grant", cursor: "c1" } },
    );
  });

  it("creates a grant with the expected lock version", async () => {
    http.post.mockReturnValue(ok({ account, entry: {} }));
    const input = { kind: "grant" as const, points: 1800, note: "当周 30 小时", expected_lock_version: 2 };
    await servicePointsApi.createEntry(organizationId, input);
    expect(http.post).toHaveBeenCalledWith(
      `/hub/api/v1/admin/organizations/${organizationId}/service-point-entries`,
      input,
    );
  });

  it("reads task usage and request-wide deduction history", async () => {
    http.get.mockReturnValue(ok({}));
    await servicePointsApi.usage(requestId);
    expect(http.get).toHaveBeenLastCalledWith(
      `/hub/api/v1/admin/delivery-requests/${requestId}/service-point-usage`,
    );
    http.get.mockReturnValue(ok({ items: [], next_cursor: null }));
    await servicePointsApi.listDeductions(requestId, { limit: 20 });
    expect(http.get).toHaveBeenLastCalledWith(
      `/hub/api/v1/admin/delivery-requests/${requestId}/deductions`,
      { params: { limit: 20 } },
    );
  });

  it("addresses node deductions by node ref without an organization query", async () => {
    http.get.mockReturnValue(ok({ items: [], next_cursor: null }));
    await servicePointsApi.listNodeDeductions(requestId, "n_T7K2M9QP", { limit: 20, cursor: "c2" });
    expect(http.get).toHaveBeenLastCalledWith(
      `/hub/api/v1/admin/delivery-requests/${requestId}/task-graph/nodes/n_T7K2M9QP/deductions`,
      { params: { limit: 20, cursor: "c2" } },
    );

    http.post.mockReturnValue(ok({ account, deduction: {}, node: {} }));
    const input = { work_minutes: 60, rate_type: "weekend" as const, expected_lock_version: 3 };
    await servicePointsApi.createDeduction(requestId, "n_T7K2M9QP", input);
    expect(http.post).toHaveBeenCalledWith(
      `/hub/api/v1/admin/delivery-requests/${requestId}/task-graph/nodes/n_T7K2M9QP/deductions`,
      input,
    );
    expect(http.post.mock.calls[0]?.[1]).not.toHaveProperty("multiplier_bp");
  });
});
