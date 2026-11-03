export type UserStatus = "active" | "disabled";
export type OrganizationStatus = "active" | "suspended" | "archived";
export type DeliveryStatus =
  | "planning"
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
  current_version_id: string;
  published_version_id: string;
  lock_version: number;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface OpenChangeSummary {
  id: string;
  status: Extract<DeliveryRequestChangeStatus, "waiting_review" | "changes_requested">;
  user_confirmed: boolean;
  admin_confirmed: boolean;
  updated_at: string;
}

export interface DeliveryRequestListItem extends DeliveryRequest {
  organization_name: string;
  open_change: OpenChangeSummary | null;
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
  metadata: { comment_count: number };
}

export interface TaskGraphEdge {
  ref: string;
  source: string;
  target: string;
  attributes: Record<string, unknown>;
}

export interface TaskGraphDocument {
  schema_version: "graph-document/v3";
  graph_type: "task-graph/v1";
  graph_id: string;
  published_version_id: string;
  nodes: TaskGraphNode[];
  edges: TaskGraphEdge[];
}

export interface TaskExecutionNode {
  node_ref: string;
  status: TaskGraphNodeStatus;
  priority: TaskGraphPriority;
  planned_start_at: string | null;
  assignee_developer_profile_ids: string[];
  lock_version: number;
  updated_at: string;
}

export interface TaskExecutionDocument {
  schema_version: "task-execution-document/v1";
  delivery_request_id: string;
  nodes: TaskExecutionNode[];
}

export interface DeliveryRequestVersionPayload {
  schema_version: "task-graph-version/v1";
  graph: {
    nodes: Array<
      | {
          ref: string;
          type: "task";
          attributes: Pick<
            TaskGraphTaskAttributes,
            "title" | "description" | "estimated_minutes" | "estimate_source"
          >;
        }
      | { ref: string; type: "summary"; attributes: TaskGraphSummaryAttributes }
    >;
    edges: Array<{ ref: string; source: string; target: string }>;
  };
}

export interface DeliveryRequestVersion {
  id: string;
  delivery_request_id: string;
  version_payload: DeliveryRequestVersionPayload;
  content_hash: string;
  name: string | null;
  description: string | null;
  is_autosaved: boolean;
  source_agent_analysis_id: string | null;
  created_by_type: "user" | "admin" | "agent" | "system";
  created_by_id: string | null;
  created_at: string;
}

/** 版本列表只返回元数据，任务图内容需按版本单独读取。 */
export type DeliveryRequestVersionSummary = Omit<DeliveryRequestVersion, "version_payload">;

export type DeliveryRequestChangeStatus =
  | "waiting_review"
  | "changes_requested"
  | "applied"
  | "withdrawn";

export interface DeliveryRequestChange {
  id: string;
  delivery_request_id: string;
  baseline_version_id: string;
  candidate_version_id: string;
  status: DeliveryRequestChangeStatus;
  user_confirmed_version_id: string | null;
  user_confirmed_at: string | null;
  admin_confirmed_version_id: string | null;
  admin_confirmed_by: string | null;
  admin_confirmed_at: string | null;
  feedback: string | null;
  lock_version: number;
  created_by_type: "user" | "admin" | "agent";
  created_by_id: string;
  updated_by_type: "user" | "admin" | "agent";
  updated_by_id: string;
  applied_at: string | null;
  withdrawn_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryRequestLeaseSummary {
  editor_type: string;
  editor_id: string;
  expires_at: string;
}

export interface DeliveryRequestEditLease extends DeliveryRequestLeaseSummary {
  delivery_request_id: string;
  lease_token: string;
  acquired_at: string;
  updated_at: string;
}

export interface DeliveryRequestWorkspace {
  current: DeliveryRequestVersion;
  published: DeliveryRequestVersion;
  change: DeliveryRequestChange | null;
  lease: DeliveryRequestLeaseSummary | null;
}

export interface DeliveryRequestVersionDiff {
  nodes: {
    added: DeliveryRequestVersionPayload["graph"]["nodes"];
    removed: DeliveryRequestVersionPayload["graph"]["nodes"];
    updated: Array<{
      before: DeliveryRequestVersionPayload["graph"]["nodes"][number];
      after: DeliveryRequestVersionPayload["graph"]["nodes"][number];
    }>;
  };
  edges: {
    added: DeliveryRequestVersionPayload["graph"]["edges"];
    removed: DeliveryRequestVersionPayload["graph"]["edges"];
    updated: Array<{
      before: DeliveryRequestVersionPayload["graph"]["edges"][number];
      after: DeliveryRequestVersionPayload["graph"]["edges"][number];
    }>;
  };
}

export type ServicePointEntryKind = "grant" | "adjustment" | "task_deduction";
export type ServicePointManualEntryKind = Exclude<ServicePointEntryKind, "task_deduction">;
export type ServiceRateType = "workday" | "weekend";

/** 组织服务点数账户；1 点 = 1 分钟。尚未写入过的组织读取为余额 0、lock_version 0。 */
export interface ServicePointAccount {
  organization_id: string;
  balance_points: number;
  lock_version: number;
  updated_at: string | null;
}

export interface ServicePointLedgerEntry {
  id: string;
  kind: ServicePointEntryKind;
  /** 带符号点数：充值为正，扣除为负，调整可正可负。 */
  points: number;
  delivery_request_id: string | null;
  node_ref: string | null;
  work_minutes: number | null;
  rate_type: ServiceRateType | null;
  multiplier_bp: number | null;
  note: string;
  created_at: string;
  actor_admin_user_id: string;
}

export interface ServicePointDeduction {
  id: string;
  delivery_request_id: string;
  node_ref: string;
  work_minutes: number;
  rate_type: ServiceRateType;
  multiplier_bp: number;
  /** 本次扣除的点数（正数）。 */
  points: number;
  note: string;
  created_at: string;
  actor_admin_user_id: string;
}

export interface ServicePointNodeQuota {
  node_ref: string;
  estimated_minutes: number | null;
  deducted_minutes: number;
  remaining_minutes: number | null;
}

export type ServicePointNotDeductibleReason = "no_estimate" | "quota_exhausted";

export interface ServicePointUsageNode extends ServicePointNodeQuota {
  deducted_points: number;
  deductible: boolean;
  /** 不可扣除的原因；可扣除时为 null。 */
  not_deductible_reason: ServicePointNotDeductibleReason | null;
}

export interface ServicePointUsage {
  delivery_request_id: string;
  published_version_id: string;
  account: ServicePointAccount;
  nodes: ServicePointUsageNode[];
  /** 已扣合计包含已从正式版本删除的节点上的历史扣除。 */
  totals: {
    estimated_minutes: number;
    deducted_minutes: number;
    deducted_points: number;
  };
}

export interface CreateServicePointEntryInput {
  kind: ServicePointManualEntryKind;
  points: number;
  note: string;
  expected_lock_version: number;
}

export interface CreateServicePointDeductionInput {
  work_minutes: number;
  rate_type: ServiceRateType;
  note?: string;
  expected_lock_version: number;
}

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
  organization_id?: string;
  status?: DeliveryStatus;
  change_status?: "open" | OpenChangeSummary["status"];
}

export interface ServicePointEntryListQuery extends PageQuery {
  kind?: ServicePointEntryKind;
}
