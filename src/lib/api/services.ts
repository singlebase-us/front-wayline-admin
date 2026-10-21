import { apiClient } from "./client";
import type {
  AdminIdentity,
  AdminUser,
  AdminUserListQuery,
  AgentAnalysisResult,
  AgentAnalysisResultListQuery,
  AgentPrompt,
  ApiResponse,
  AuthResponse,
  CursorPage,
  DeliveryListQuery,
  DeliveryRequest,
  DeliveryRequestListItem,
  DeliveryRevision,
  DeliveryStatus,
  DeveloperListQuery,
  DeveloperProfile,
  HubUser,
  HubUserListQuery,
  Organization,
  OrganizationListQuery,
  TaskGraphDocument,
  TaskGraphDraft,
  TaskGraphDraftPreview,
  TaskGraphMutationPreview,
  TaskGraphMutationRequest,
  TaskGraphMutationResult,
  UserStatus,
} from "./types";

const userBase = "/user/api/v1/admin";
const hubBase = "/hub/api/v1/admin";
const aiBase = "/ai/api/v1/admin";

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
  updateStatus: (id: string, status: DeliveryStatus) =>
    dataOf<DeliveryRequest>(
      apiClient.patch(`${hubBase}/delivery-requests/${id}`, { status }),
    ),
  listRevisions: (id: string, query: { limit?: number; cursor?: string }) =>
    dataOf<CursorPage<DeliveryRevision>>(
      apiClient.get(`${hubBase}/delivery-requests/${id}/revisions`, {
        params: compactParams(query),
      }),
    ),
};

function taskGraphPath(id: string): string {
  return `${hubBase}/delivery-requests/${id}/task-graph`;
}

export const taskGraphsApi = {
  get: (id: string) => dataOf<TaskGraphDocument>(apiClient.get(taskGraphPath(id))),
  getDraft: (id: string) =>
    dataOf<TaskGraphDraft>(apiClient.get(`${taskGraphPath(id)}/draft`)),
  saveDraft: (id: string, mutation: TaskGraphMutationRequest) =>
    dataOf<TaskGraphDraft>(apiClient.put(`${taskGraphPath(id)}/draft`, mutation)),
  previewDraft: (id: string) =>
    dataOf<TaskGraphDraftPreview>(apiClient.post(`${taskGraphPath(id)}/draft/preview`)),
  applyDraft: (id: string) =>
    dataOf<TaskGraphMutationResult>(apiClient.post(`${taskGraphPath(id)}/draft/apply`)),
  applyMutation: (id: string, mutation: TaskGraphMutationRequest) =>
    dataOf<TaskGraphMutationResult>(
      apiClient.post(`${taskGraphPath(id)}/mutations`, mutation),
    ),
  deleteDraft: (id: string) =>
    dataOf<{ delivery_request_id: string }>(
      apiClient.delete(`${taskGraphPath(id)}/draft`),
    ),
  previewMutation: (id: string, mutation: TaskGraphMutationRequest) =>
    dataOf<TaskGraphMutationPreview>(
      apiClient.post(`${taskGraphPath(id)}/mutation-previews`, mutation),
    ),
};

function promptPath(key: string): string {
  return `${aiBase}/agent-prompts/${encodeURIComponent(key)}`;
}

export const agentPromptsApi = {
  list: () => dataOf<AgentPrompt[]>(apiClient.get(`${aiBase}/agent-prompts`)),
  get: (key: string) => dataOf<AgentPrompt>(apiClient.get(promptPath(key))),
  create: (input: { key: string; prompt: string }) =>
    dataOf<AgentPrompt>(apiClient.post(`${aiBase}/agent-prompts`, input)),
  update: (key: string, input: { prompt: string }) =>
    dataOf<AgentPrompt>(apiClient.patch(promptPath(key), input)),
  delete: (key: string) =>
    dataOf<{ key: string }>(apiClient.delete(promptPath(key))),
  listVersions: (key: string) =>
    dataOf<AgentPrompt[]>(apiClient.get(`${promptPath(key)}/versions`)),
  getVersion: (key: string, version: number) =>
    dataOf<AgentPrompt>(apiClient.get(`${promptPath(key)}/versions/${version}`)),
  rollback: (key: string, version: number) =>
    dataOf<AgentPrompt>(apiClient.post(`${promptPath(key)}/rollback`, { version })),
};

export type AgentAnalysisResultInput = {
  organization_id: string;
  delivery_request_id: string;
  delivery_request_revision_number: number;
  base_graph_revision: number;
  prompt_id: string;
  input_text: string;
  output_text: string;
} &
  (
    | { result_type: "graph_document"; graph_document_payload: Record<string, unknown> }
    | { result_type: "graph_mutation"; graph_mutation_payload: Record<string, unknown> }
  );

export type AgentAnalysisResultUpdate = {
  output_text?: string;
  graph_document_payload?: Record<string, unknown>;
  graph_mutation_payload?: Record<string, unknown>;
};

export const agentAnalysisResultsApi = {
  list: (query: AgentAnalysisResultListQuery) =>
    dataOf<CursorPage<AgentAnalysisResult>>(
      apiClient.get(`${aiBase}/agent-analysis-results`, { params: compactParams(query) }),
    ),
  get: (id: string) =>
    dataOf<AgentAnalysisResult>(apiClient.get(`${aiBase}/agent-analysis-results/${id}`)),
  create: (input: AgentAnalysisResultInput) =>
    dataOf<AgentAnalysisResult>(apiClient.post(`${aiBase}/agent-analysis-results`, input)),
  update: (id: string, input: AgentAnalysisResultUpdate) =>
    dataOf<AgentAnalysisResult>(
      apiClient.patch(`${aiBase}/agent-analysis-results/${id}`, input),
    ),
  delete: (id: string) =>
    dataOf<{ id: string }>(apiClient.delete(`${aiBase}/agent-analysis-results/${id}`)),
};

export type { AdminIdentity };
