import type {
  DeliveryRequestVersionPayload,
  TaskExecutionDocument,
  TaskExecutionNode,
  TaskGraphDocument,
  TaskGraphEdge,
  TaskGraphNode,
  TaskGraphSummaryAttributes,
  TaskGraphTaskAttributes,
} from "@/lib/api/types";

export interface GraphValidation {
  valid: boolean;
  message?: string;
}

export function taskAttributes(node: TaskGraphNode): TaskGraphTaskAttributes {
  const attributes = node.attributes;
  return {
    title: stringAttribute(attributes.title, "未命名任务"),
    description: stringAttribute(attributes.description, "待补充任务说明"),
    status: isTaskStatus(attributes.status) ? attributes.status : "not_started",
    priority: isTaskPriority(attributes.priority) ? attributes.priority : "medium",
    assignee_developer_profile_ids: stringArrayAttribute(
      attributes.assignee_developer_profile_ids,
    ),
    planned_start_at:
      typeof attributes.planned_start_at === "string" ? attributes.planned_start_at : null,
    estimated_minutes:
      typeof attributes.estimated_minutes === "number" ? attributes.estimated_minutes : null,
    estimate_source:
      attributes.estimate_source === "manual" || attributes.estimate_source === "ai"
        ? attributes.estimate_source
        : null,
  };
}

export function summaryAttributes(node: TaskGraphNode): TaskGraphSummaryAttributes {
  return { title: stringAttribute(node.attributes.title, "最终目的") };
}

export function nodeTitle(node: TaskGraphNode): string {
  return node.type === "summary" ? summaryAttributes(node).title : taskAttributes(node).title;
}

export function formatTaskDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes <= 60) return `${minutes} MIN`;
  if (minutes <= 24 * 60) return `${(minutes / 60).toFixed(1)} HOUR`;
  return `${(minutes / (24 * 60)).toFixed(1)} DAY`;
}

export function plannedStartAtToInputValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 16);
}

export function plannedStartAtFromInputValue(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createTaskNode(existingRefs: Iterable<string> = []): TaskGraphNode {
  return {
    ref: compactRef("task", existingRefs),
    type: "task",
    attributes: {
      title: "新任务",
      description: "待补充任务说明",
      status: "not_started",
      priority: "medium",
      assignee_developer_profile_ids: [],
      planned_start_at: null,
      estimated_minutes: null,
      estimate_source: null,
    } satisfies TaskGraphTaskAttributes,
    metadata: { comment_count: 0 },
  };
}

export function createSummaryNode(existingRefs: Iterable<string> = []): TaskGraphNode {
  return {
    ref: summaryRef(existingRefs),
    type: "summary",
    attributes: { title: "最终目的" } satisfies TaskGraphSummaryAttributes,
    metadata: { comment_count: 0 },
  };
}

export function createGraphEdge(
  source: string,
  target: string,
  existingRefs: Iterable<string> = [],
): TaskGraphEdge {
  return { ref: compactRef("dependency", existingRefs), source, target, attributes: {} };
}

export function removeTaskNode(
  graph: TaskGraphDocument,
  nodeRef: string,
): TaskGraphDocument {
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => node.ref !== nodeRef),
    edges: graph.edges.filter(
      (edge) => edge.source !== nodeRef && edge.target !== nodeRef,
    ),
  };
}

export function prepareWorkingGraph(source: TaskGraphDocument): TaskGraphDocument {
  const nodes = source.nodes.map((node) => ({
    ...node,
    attributes: { ...node.attributes },
    metadata: { ...node.metadata },
  }));
  if (!nodes.some((node) => node.type === "summary")) {
    nodes.push(createSummaryNode(nodes.map((node) => node.ref)));
  }
  return {
    ...source,
    nodes,
    edges: source.edges.map((edge) => ({ ...edge, attributes: {} })),
  };
}

export function versionPayloadToGraph(
  graphId: string,
  payload: DeliveryRequestVersionPayload,
  published: TaskGraphDocument,
  execution: TaskExecutionDocument,
): TaskGraphDocument {
  const publishedNodes = new Map(published.nodes.map((node) => [node.ref, node]));
  const graph: TaskGraphDocument = {
    schema_version: "graph-document/v3",
    graph_type: "task-graph/v1",
    graph_id: graphId,
    published_version_id: published.published_version_id,
    nodes: payload.graph.nodes.map((node) => {
      const runtime = publishedNodes.get(node.ref);
      if (node.type === "summary") {
        return {
          ref: node.ref,
          type: "summary" as const,
          attributes: { ...node.attributes },
          metadata: runtime?.metadata ?? { comment_count: 0 },
        };
      }
      return {
        ref: node.ref,
        type: "task" as const,
        attributes: {
          ...node.attributes,
        },
        metadata: runtime?.metadata ?? { comment_count: 0 },
      };
    }),
    edges: payload.graph.edges.map((edge) => ({ ...edge, attributes: {} })),
  };
  return hydrateGraphExecution(graph, execution);
}

export function hydrateGraphExecution(
  graph: TaskGraphDocument,
  execution: TaskExecutionDocument,
): TaskGraphDocument {
  const executionByRef = new Map(execution.nodes.map((node) => [node.node_ref, node]));
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (node.type !== "task") return node;
      return {
        ...node,
        attributes: {
          ...node.attributes,
          ...executionAttributes(executionByRef.get(node.ref)),
        },
      };
    }),
  };
}

function executionAttributes(node?: TaskExecutionNode): Pick<
  TaskGraphTaskAttributes,
  "status" | "priority" | "assignee_developer_profile_ids" | "planned_start_at"
> {
  return {
    status: node?.status ?? "not_started",
    priority: node?.priority ?? "medium",
    assignee_developer_profile_ids: node?.assignee_developer_profile_ids ?? [],
    planned_start_at: node?.planned_start_at ?? null,
  };
}

export function graphToVersionPayload(
  graph: TaskGraphDocument,
): DeliveryRequestVersionPayload {
  return {
    schema_version: "task-graph-version/v1",
    graph: {
      nodes: graph.nodes
        .map((node) =>
          node.type === "summary"
            ? { ref: node.ref, type: "summary" as const, attributes: summaryAttributes(node) }
            : {
                ref: node.ref,
                type: "task" as const,
                attributes: {
                  title: taskAttributes(node).title,
                  description: taskAttributes(node).description,
                  estimated_minutes: taskAttributes(node).estimated_minutes,
                  estimate_source: taskAttributes(node).estimate_source,
                },
              },
        )
        .sort((left, right) => left.ref.localeCompare(right.ref)),
      edges: graph.edges
        .map(({ ref, source, target }) => ({ ref, source, target }))
        .sort((left, right) => left.ref.localeCompare(right.ref)),
    },
  };
}

export function validateTaskGraph(graph: TaskGraphDocument): GraphValidation {
  const nodeByRef = new Map(graph.nodes.map((node) => [node.ref, node]));
  const summaries = graph.nodes.filter((node) => node.type === "summary");
  if (summaries.length !== 1) return invalid("工作流必须且只能包含一个最终目的");
  const summary = summaries[0];
  if (!summary) return invalid("工作流缺少最终目的");

  for (const node of graph.nodes) {
    if (!nodeTitle(node).trim()) return invalid("所有节点都必须填写标题");
    if (node.type === "task" && !taskAttributes(node).description.trim()) {
      return invalid(`任务「${nodeTitle(node)}」需要填写说明`);
    }
    if (
      node.type === "task" &&
      (taskAttributes(node).estimated_minutes === null) !==
        (taskAttributes(node).estimate_source === null)
    ) {
      return invalid(`任务「${nodeTitle(node)}」的工时与估算来源必须同时填写`);
    }
  }

  const adjacency = new Map(graph.nodes.map((node) => [node.ref, [] as string[]]));
  const reverse = new Map(graph.nodes.map((node) => [node.ref, [] as string[]]));
  const pairs = new Set<string>();
  for (const edge of graph.edges) {
    if (!nodeByRef.has(edge.source) || !nodeByRef.has(edge.target)) {
      return invalid("连线引用了不存在的节点");
    }
    if (edge.source === edge.target) return invalid("节点不能连接到自身");
    const pair = `${edge.source}\0${edge.target}`;
    if (pairs.has(pair)) return invalid("相同方向的依赖连线不能重复");
    pairs.add(pair);
    adjacency.get(edge.source)?.push(edge.target);
    reverse.get(edge.target)?.push(edge.source);
  }
  if ((adjacency.get(summary.ref)?.length ?? 0) > 0) {
    return invalid("最终目的必须位于最右侧，不能再指向其他节点");
  }
  if (graph.nodes.some((node) => node.type === "task" && adjacency.get(node.ref)?.length === 0)) {
    return invalid("每个任务都必须通向最终目的");
  }

  const indegrees = new Map(graph.nodes.map((node) => [node.ref, 0]));
  for (const targets of adjacency.values()) {
    for (const target of targets) indegrees.set(target, (indegrees.get(target) ?? 0) + 1);
  }
  const queue = [...indegrees].filter(([, degree]) => degree === 0).map(([ref]) => ref);
  let visited = 0;
  while (queue.length > 0) {
    const ref = queue.shift();
    if (!ref) continue;
    visited += 1;
    for (const target of adjacency.get(ref) ?? []) {
      const degree = (indegrees.get(target) ?? 0) - 1;
      indegrees.set(target, degree);
      if (degree === 0) queue.push(target);
    }
  }
  if (visited !== graph.nodes.length) return invalid("工作流不能形成循环依赖");

  const reachesGoal = new Set([summary.ref]);
  const reverseQueue = [summary.ref];
  while (reverseQueue.length > 0) {
    const ref = reverseQueue.shift();
    if (!ref) continue;
    for (const predecessor of reverse.get(ref) ?? []) {
      if (reachesGoal.has(predecessor)) continue;
      reachesGoal.add(predecessor);
      reverseQueue.push(predecessor);
    }
  }
  const orphan = graph.nodes.find((node) => node.type === "task" && !reachesGoal.has(node.ref));
  if (orphan) return invalid(`任务「${nodeTitle(orphan)}」尚未通向最终目的`);
  return { valid: true };
}

export function validateTaskGraphConnection(
  graph: TaskGraphDocument,
  source: string,
  target: string,
): GraphValidation {
  const nodeByRef = new Map(graph.nodes.map((node) => [node.ref, node]));
  if (!nodeByRef.has(source) || !nodeByRef.has(target)) {
    return invalid("连线引用了不存在的节点");
  }
  if (source === target) return invalid("节点不能连接到自身");
  if (nodeByRef.get(source)?.type === "summary") {
    return invalid("最终目的不能再指向其他节点");
  }
  if (graph.edges.some((edge) => edge.source === source && edge.target === target)) {
    return invalid("该依赖关系已经存在");
  }
  const adjacency = new Map(graph.nodes.map((node) => [node.ref, [] as string[]]));
  for (const edge of graph.edges) adjacency.get(edge.source)?.push(edge.target);
  const pending = [target];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const ref = pending.shift();
    if (!ref || visited.has(ref)) continue;
    if (ref === source) return invalid("工作流不能形成循环依赖");
    visited.add(ref);
    pending.push(...(adjacency.get(ref) ?? []));
  }
  return { valid: true };
}

const compactRefAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function compactRef(type: "task" | "dependency", existingRefs: Iterable<string>): string {
  const prefix = type === "task" ? "n_T" : "e_D";
  const existing = new Set(existingRefs);
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    const token = Array.from(bytes, (byte) => compactRefAlphabet[byte & 31]).join("");
    const ref = `${prefix}${token}`;
    if (!existing.has(ref)) return ref;
  }
  throw new Error("Unable to generate a unique task graph ref");
}

function summaryRef(existingRefs: Iterable<string>): string {
  const existing = new Set(existingRefs);
  if (!existing.has("n_SUMMARY")) return "n_SUMMARY";
  let suffix = 2;
  while (existing.has(`n_SUMMARY${suffix}`)) suffix += 1;
  return `n_SUMMARY${suffix}`;
}

function invalid(message: string): GraphValidation {
  return { valid: false, message };
}

function stringAttribute(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function stringArrayAttribute(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string"))];
}

function isTaskStatus(value: unknown): value is TaskGraphTaskAttributes["status"] {
  return ["not_started", "designing", "implementing", "completed"].includes(String(value));
}

function isTaskPriority(value: unknown): value is TaskGraphTaskAttributes["priority"] {
  return ["low", "medium", "high", "urgent"].includes(String(value));
}
