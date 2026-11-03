import { apiClient } from "./client";
import type {
  AdminIdentity,
  CreateServicePointDeductionInput,
  CreateServicePointEntryInput,
  AdminUser,
  AdminUserListQuery,
  ApiResponse,
  AuthResponse,
  CursorPage,
  DeliveryListQuery,
  DeliveryRequest,
  DeliveryRequestListItem,
  DeliveryRequestChange,
  DeliveryRequestEditLease,
  DeliveryRequestVersion,
  DeliveryRequestVersionSummary,
  DeliveryRequestVersionDiff,
  DeliveryRequestVersionPayload,
  DeliveryRequestWorkspace,
  DeliveryStatus,
  DeveloperListQuery,
  DeveloperProfile,
  HubUser,
  HubUserListQuery,
  Organization,
  OrganizationListQuery,
  PageQuery,
  ServicePointAccount,
  ServicePointDeduction,
  ServicePointEntryListQuery,
  ServicePointLedgerEntry,
  ServicePointNodeQuota,
  ServicePointUsage,
  TaskExecutionDocument,
  TaskExecutionNode,
  TaskGraphDocument,
  TaskGraphNodeStatus,
  TaskGraphPriority,
  UserStatus,
} from "./types";

const userBase = "/user/api/v1/admin";
const hubBase = "/hub/api/v1/admin";

function compactParams<T extends object>(params: T): T {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== "" && value !== undefined),
  ) as T;
}

async function dataOf<T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> {
  return (await promise).data.data;
}

export const authApi = {
  login: (input: { email: string; password: string }) =>
    dataOf<AuthResponse>(apiClient.post(`${userBase}/login`, input)),
  logout: (refreshToken: string) =>
    dataOf<{ revoked: true }>(
      apiClient.post(`${userBase}/logout`, { refresh_token: refreshToken }),
    ),
};

export const hubUsersApi = {
  list: (query: HubUserListQuery) =>
    dataOf<CursorPage<HubUser>>(
      apiClient.get(`${userBase}/hub-users`, { params: compactParams(query) }),
    ),
  get: (id: string) => dataOf<HubUser>(apiClient.get(`${userBase}/hub-users/${id}`)),
  create: (input: { username: string; email: string; password: string }) =>
    dataOf<HubUser>(apiClient.post(`${userBase}/hub-users`, input)),
  update: (
    id: string,
    input: {
      username?: string;
      email?: string;
      contact_info?: Record<string, string>;
      status?: UserStatus;
    },
  ) => dataOf<HubUser>(apiClient.patch(`${userBase}/hub-users/${id}`, input)),
  delete: (id: string) =>
    dataOf<{ id: string }>(apiClient.delete(`${userBase}/hub-users/${id}`)),
};

export const adminUsersApi = {
  list: (query: AdminUserListQuery) =>
    dataOf<CursorPage<AdminUser>>(
      apiClient.get(`${userBase}/users`, { params: compactParams(query) }),
    ),
  get: (id: string) => dataOf<AdminUser>(apiClient.get(`${userBase}/users/${id}`)),
  create: (input: { username: string; email: string; password: string }) =>
    dataOf<AdminIdentity>(apiClient.post(`${userBase}/users`, input)),
  update: (
    id: string,
    input: {
      username?: string;
      email?: string;
      contact_info?: Record<string, string>;
      status?: UserStatus;
    },
  ) => dataOf<AdminUser>(apiClient.patch(`${userBase}/users/${id}`, input)),
  delete: (id: string) =>
    dataOf<{ id: string }>(apiClient.delete(`${userBase}/users/${id}`)),
};

export const organizationsApi = {
  list: (query: OrganizationListQuery) =>
    dataOf<CursorPage<Organization>>(
      apiClient.get(`${hubBase}/organizations`, { params: compactParams(query) }),
    ),
  get: (id: string) => dataOf<Organization>(apiClient.get(`${hubBase}/organizations/${id}`)),
  delete: (id: string) =>
    dataOf<{ id: string }>(apiClient.delete(`${hubBase}/organizations/${id}`)),
};

export interface DeveloperInput {
  name: string;
  avatar_url?: string | null;
  bio?: string;
  technology_stack?: string;
  strengths?: string;
}

export const developersApi = {
  batchGet: (ids: string[]) =>
    dataOf<{ items: DeveloperProfile[] }>(
      apiClient.post("/hub/api/v1/developer-profiles/batch", { ids }),
    ).then(({ items }) => items),
  list: (query: DeveloperListQuery) =>
    dataOf<CursorPage<DeveloperProfile>>(
      apiClient.get(`${hubBase}/developer-profiles`, { params: compactParams(query) }),
    ),
  get: (id: string) =>
    dataOf<DeveloperProfile>(apiClient.get(`${hubBase}/developer-profiles/${id}`)),
  create: (input: DeveloperInput) =>
    dataOf<DeveloperProfile>(apiClient.post(`${hubBase}/developer-profiles`, input)),
  update: (id: string, input: Partial<DeveloperInput>) =>
    dataOf<DeveloperProfile>(apiClient.patch(`${hubBase}/developer-profiles/${id}`, input)),
  delete: (id: string) =>
    dataOf<{ id: string }>(apiClient.delete(`${hubBase}/developer-profiles/${id}`)),
  uploadAvatar: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return dataOf<{ avatar_uri: string }>(
      apiClient.post(`${hubBase}/developer-profiles/avatar`, form),
    );
  },
  setAvatar: (id: string, avatarUri: string) =>
    dataOf<DeveloperProfile>(
      apiClient.patch(`${hubBase}/developer-profiles/${id}/avatar`, {
        avatar_uri: avatarUri,
      }),
    ),
};

export const tasksApi = {
  list: (query: DeliveryListQuery) =>
    dataOf<CursorPage<DeliveryRequestListItem>>(
      apiClient.get(`${hubBase}/delivery-requests`, { params: compactParams(query) }),
    ),
  get: (id: string) =>
    dataOf<DeliveryRequest>(apiClient.get(`${hubBase}/delivery-requests/${id}`)),
  updateStatus: (id: string, status: DeliveryStatus, expectedLockVersion: number) =>
    dataOf<DeliveryRequest>(
      apiClient.patch(`${hubBase}/delivery-requests/${id}`, {
        status,
        expected_lock_version: expectedLockVersion,
      }),
    ),
  updateContent: (
    id: string,
    input: { title?: string; description?: string; expected_lock_version: number },
  ) =>
    dataOf<DeliveryRequest>(
      apiClient.patch(`${hubBase}/delivery-requests/${id}/content`, input),
    ),
};

function taskGraphPath(id: string): string {
  return `${hubBase}/delivery-requests/${id}/task-graph`;
}

export const taskGraphsApi = {
  get: (id: string) => dataOf<TaskGraphDocument>(apiClient.get(taskGraphPath(id))),
};

function taskExecutionPath(id: string): string {
  return `${hubBase}/delivery-requests/${id}/task-execution`;
}

export const taskExecutionsApi = {
  get: (id: string) =>
    dataOf<TaskExecutionDocument>(apiClient.get(taskExecutionPath(id))),
  update: (
    id: string,
    nodeRef: string,
    input: {
      expected_lock_version: number;
      status?: TaskGraphNodeStatus;
      priority?: TaskGraphPriority;
      planned_start_at?: string | null;
      assignee_developer_profile_ids?: string[];
    },
  ) =>
    dataOf<TaskExecutionNode>(
      apiClient.patch(
        `${taskExecutionPath(id)}/nodes/${encodeURIComponent(nodeRef)}`,
        input,
      ),
    ),
};

function workflowPath(id: string): string {
  return `${hubBase}/delivery-requests/${id}`;
}

export type ChangeCommand =
  | { action: "confirm"; expected_lock_version: number; candidate_version_id: string }
  | { action: "request_changes"; expected_lock_version: number; feedback: string }
  | { action: "replace_candidate"; expected_lock_version: number; candidate_version_id: string }
  | { action: "withdraw"; expected_lock_version: number };

export const deliveryWorkflowApi = {
  workspace: (id: string) =>
    dataOf<DeliveryRequestWorkspace>(apiClient.get(`${workflowPath(id)}/workspace`)),
  acquireLease: (id: string) =>
    dataOf<DeliveryRequestEditLease>(apiClient.post(`${workflowPath(id)}/edit-lease`)),
  renewLease: (id: string, leaseToken: string) =>
    dataOf<DeliveryRequestEditLease>(
      apiClient.put(`${workflowPath(id)}/edit-lease`, { lease_token: leaseToken }),
    ),
  releaseLease: (id: string, leaseToken: string) =>
    dataOf<{ id: string }>(
      apiClient.delete(`${workflowPath(id)}/edit-lease`, {
        data: { lease_token: leaseToken },
      }),
    ),
  saveVersion: (
    id: string,
    input: {
      expected_current_version_id: string;
      lease_token: string;
      payload: DeliveryRequestVersionPayload;
      name?: string;
      description?: string;
      is_autosaved?: boolean;
    },
  ) => dataOf<DeliveryRequestVersion>(apiClient.post(`${workflowPath(id)}/versions`, input)),
  listVersions: (id: string, query: PageQuery) =>
    dataOf<CursorPage<DeliveryRequestVersionSummary>>(
      apiClient.get(`${workflowPath(id)}/versions`, { params: compactParams(query) }),
    ),
  restoreVersion: (
    id: string,
    versionId: string,
    input: { expected_current_version_id: string; lease_token: string },
  ) =>
    dataOf<DeliveryRequestVersion>(
      apiClient.post(`${workflowPath(id)}/versions/${versionId}/restore`, input),
    ),
  diffVersions: (id: string, before: string, after: string) =>
    dataOf<DeliveryRequestVersionDiff>(
      apiClient.get(`${workflowPath(id)}/version-diff`, { params: { before, after } }),
    ),
  createChange: (
    id: string,
    input: { candidate_version_id: string; expected_published_version_id: string },
  ) => dataOf<DeliveryRequestChange>(apiClient.post(`${workflowPath(id)}/changes`, input)),
  listChanges: (id: string, query: PageQuery) =>
    dataOf<CursorPage<DeliveryRequestChange>>(
      apiClient.get(`${workflowPath(id)}/changes`, { params: compactParams(query) }),
    ),
  getChange: (id: string, changeId: string) =>
    dataOf<{ change: DeliveryRequestChange; diff: DeliveryRequestVersionDiff }>(
      apiClient.get(`${workflowPath(id)}/changes/${changeId}`),
    ),
  commandChange: (id: string, changeId: string, command: ChangeCommand) =>
    dataOf<DeliveryRequestChange>(
      apiClient.post(`${workflowPath(id)}/changes/${changeId}/commands`, command),
    ),
};

function deliveryNodeDeductionsPath(id: string, nodeRef: string): string {
  return `${hubBase}/delivery-requests/${id}/task-graph/nodes/${encodeURIComponent(nodeRef)}/deductions`;
}

export const servicePointsApi = {
  getAccount: (organizationId: string) =>
    dataOf<ServicePointAccount>(
      apiClient.get(`${hubBase}/organizations/${organizationId}/service-point-account`),
    ),
  listEntries: (organizationId: string, query: ServicePointEntryListQuery) =>
    dataOf<CursorPage<ServicePointLedgerEntry>>(
      apiClient.get(`${hubBase}/organizations/${organizationId}/service-point-entries`, {
        params: compactParams(query),
      }),
    ),
  /** 充值或调整；倍率与扣除只在任务节点扣除接口中出现。 */
  createEntry: (organizationId: string, input: CreateServicePointEntryInput) =>
    dataOf<{ account: ServicePointAccount; entry: ServicePointLedgerEntry }>(
      apiClient.post(`${hubBase}/organizations/${organizationId}/service-point-entries`, input),
    ),
  usage: (deliveryRequestId: string) =>
    dataOf<ServicePointUsage>(
      apiClient.get(`${hubBase}/delivery-requests/${deliveryRequestId}/service-point-usage`),
    ),
  listDeductions: (deliveryRequestId: string, query: PageQuery) =>
    dataOf<CursorPage<ServicePointDeduction>>(
      apiClient.get(`${hubBase}/delivery-requests/${deliveryRequestId}/deductions`, {
        params: compactParams(query),
      }),
    ),
  listNodeDeductions: (deliveryRequestId: string, nodeRef: string, query: PageQuery) =>
    dataOf<CursorPage<ServicePointDeduction>>(
      apiClient.get(deliveryNodeDeductionsPath(deliveryRequestId, nodeRef), {
        params: compactParams(query),
      }),
    ),
  /** 倍率由服务端按 rate_type 决定，客户端不发送 multiplier。 */
  createDeduction: (
    deliveryRequestId: string,
    nodeRef: string,
    input: CreateServicePointDeductionInput,
  ) =>
    dataOf<{
      account: ServicePointAccount;
      deduction: ServicePointDeduction;
      node: ServicePointNodeQuota;
    }>(apiClient.post(deliveryNodeDeductionsPath(deliveryRequestId, nodeRef), input)),
};

export type { AdminIdentity };
