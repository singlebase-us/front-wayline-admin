export type UserStatus = "active" | "disabled";
export type OrganizationStatus = "active" | "suspended" | "archived";
export type DeliveryStatus =
  | "pending_analysis"
  | "agent_analyzing"
  | "analysis_failed"
  | "needs_revision"
  | "confirming"
  | "developing"
  | "completed";

export interface ApiResponse<T> {
  code: 0;
  message: "ok";
  data: T;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor: string | null;
}

export interface AdminIdentity {
  id: string;
  username: string;
  email: string;
  avatar_uri: string | null;
  contact_info: Record<string, string>;
}

export interface AdminUser extends AdminIdentity {
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_expires_in: number;
  user: AdminIdentity;
}

export interface HubUser {
  id: string;
  username: string;
  email: string;
  avatar_uri: string | null;
  contact_info: Record<string, string>;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Organization {
  id: string;
  owner_hub_user_id: string;
  name: string;
  status: OrganizationStatus;
  created_at: string;
  updated_at: string;
}

export interface DeveloperProfile {
  id: string;
  name: string;
  avatar_uri: string | null;
  bio: string;
  technology_stack: string;
  strengths: string;
  created_at: string;
  updated_at: string;
}

export interface DeliveryRequest {
  id: string;
  organization_id: string;
  task_group_id: string;
  title: string;
  description: string;
  status: DeliveryStatus;
  current_revision_number: number;
  graph_revision: number;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface DeliveryRequestListItem extends DeliveryRequest {
  organization_name: string;
}

export interface DeliveryRevision {
  id: string;
  delivery_request_id: string;
  revision_number: number;
  title: string;
  description: string;
  change_summary: string | null;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export type TaskGraphNodeStatus = "not_started" | "designing" | "implementing" | "completed";
export type TaskGraphPriority = "low" | "medium" | "high" | "urgent";
export type TaskGraphEstimateSource = "manual" | "ai";

export interface TaskGraphTaskAttributes {
  title: string;
  description: string;
  status: TaskGraphNodeStatus;
  priority: TaskGraphPriority;
  assignee_developer_profile_ids: string[];
  planned_start_at: string | null;
  estimated_minutes: number | null;
  estimate_source: TaskGraphEstimateSource | null;
}

export interface TaskGraphSummaryAttributes {
  title: string;
}

export interface TaskGraphNode {
  ref: string;
  type: "task" | "summary";
  attributes: Record<string, unknown>;
}

export interface TaskGraphEdge {
  ref: string;
  source: string;
  target: string;
  attributes: Record<string, unknown>;
}

export interface TaskGraphDocument {
  schema_version: "graph-document/v1";
  graph_type: "task-graph/v1";
  graph_id: string;
  revision: number;
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
}

export type TaskGraphOperation =
  | {
      op_id: string;
      op: "create_node";
      local_ref: string;
      node_type: "task";
      attributes: TaskGraphTaskAttributes;
    }
  | {
      op_id: string;
      op: "create_node";
      local_ref: string;
      node_type: "summary";
      attributes: TaskGraphSummaryAttributes;
    }
  | {
      op_id: string;
      op: "update_node";
      node_ref: string;
      set_attributes: Partial<TaskGraphTaskAttributes> | TaskGraphSummaryAttributes;
      unset_attributes: Array<"planned_start_at" | "estimated_minutes" | "estimate_source">;
    }
  | { op_id: string; op: "delete_node"; node_ref: string }
  | {
      op_id: string;
      op: "create_edge";
      local_ref: string;
      source_ref: string;
      target_ref: string;
      attributes: Record<string, never>;
    }
  | { op_id: string; op: "delete_edge"; edge_ref: string };

export interface TaskGraphMutationRequest {
  schema_version: "graph-mutation/v1";
  graph_type: "task-graph/v1";
  graph_id: string;
  base_revision: number;
  mutation_id: string;
  summary: string;
  operations: TaskGraphOperation[];
}

export interface TaskGraphMutationPreview {
  valid: true;
  graph_id: string;
  base_revision: number;
  resulting_revision: number;
  diff: {
    created_nodes: string[];
    updated_nodes: string[];
    deleted_nodes: string[];
    created_edges: string[];
    updated_edges: string[];
    deleted_edges: string[];
  };
}

export interface TaskGraphDraftPreview extends TaskGraphMutationPreview {
  graph: TaskGraphDocument;
}

export interface TaskGraphDraft {
  delivery_request_id: string;
  base_graph_revision: number;
  mutation: TaskGraphMutationRequest;
  created_by_admin_id: string;
  updated_by_admin_id: string;
  created_at: string;
  updated_at: string;
}

export interface TaskGraphMutationResult {
  mutation_id: string;
  graph_id: string;
  previous_revision: number;
  revision: number;
  created_refs: {
    nodes: Record<string, string>;
    edges: Record<string, string>;
  };
}

export interface AgentPrompt {
  id: string;
  key: string;
  prompt: string;
  version: number;
  created_by_admin_id: string;
  created_at: string;
  deleted_at: string | null;
}

interface AgentAnalysisResultBase {
  id: string;
  organization_id: string;
  delivery_request_id: string;
  delivery_request_revision_number: number;
  base_graph_revision: number;
  prompt_id: string;
  input_text: string;
  output_text: string;
  created_at: string;
  updated_at: string;
}

export type AgentAnalysisResult = AgentAnalysisResultBase &
  (
    | {
        result_type: "graph_document";
        graph_document_payload: Record<string, unknown>;
        graph_mutation_payload: null;
      }
    | {
        result_type: "graph_mutation";
        graph_document_payload: null;
        graph_mutation_payload: Record<string, unknown>;
      }
  );

export interface PageQuery {
  limit?: number;
  cursor?: string;
}

export interface HubUserListQuery extends PageQuery {
  q?: string;
  status?: UserStatus;
}

export interface AdminUserListQuery extends PageQuery {
  status?: UserStatus;
}

export interface OrganizationListQuery extends PageQuery {
  q?: string;
  status?: OrganizationStatus;
  owner_hub_user_id?: string;
}

export interface DeveloperListQuery extends PageQuery {
  q?: string;
}

export interface DeliveryListQuery extends PageQuery {
  id?: string;
  user_id?: string;
  status?: DeliveryStatus;
}

export interface AgentAnalysisResultListQuery extends PageQuery {
  organization_id?: string;
  delivery_request_id?: string;
}
