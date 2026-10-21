import type {
  TaskGraphDocument,
  TaskGraphEdge,
  TaskGraphMutationResult,
  TaskGraphMutationRequest,
  TaskGraphNode,
  TaskGraphSummaryAttributes,
  TaskGraphTaskAttributes,
} from "@/lib/api/types";

export interface GraphValidation {
  valid: boolean;
  message?: string;
}

export type TaskGraphApplyStep = "apply-mutation" | "save-draft" | "apply-draft";

export function taskGraphApplySteps(
  draftStored: boolean,
  hasUnsavedDraftChanges: boolean,
): TaskGraphApplyStep[] {
  if (!draftStored) return ["apply-mutation"];
  return hasUnsavedDraftChanges ? ["save-draft", "apply-draft"] : ["apply-draft"];
}

export function completeTaskGraphApply(
  _base: TaskGraphDocument,
  working: TaskGraphDocument,
  result: TaskGraphMutationResult,
): TaskGraphDocument {
  const nodeRef = (ref: string) => result.created_refs.nodes[ref] ?? ref;
  const edgeRef = (ref: string) => result.created_refs.edges[ref] ?? ref;
  return {
    ...working,
    graph_id: result.graph_id,
    revision: result.revision,
    nodes: working.nodes.map((node) => ({ ...node, ref: nodeRef(node.ref) })),
    edges: working.edges.map((edge) => ({
      ...edge,
      ref: edgeRef(edge.ref),
      source: nodeRef(edge.source),
      target: nodeRef(edge.target),
    })),
  };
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

export function createTaskNode(): TaskGraphNode {
  return {
    ref: localRef("node"),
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
  };
}

export function createSummaryNode(): TaskGraphNode {
  return {
    ref: localRef("node"),
    type: "summary",
    attributes: { title: "最终目的" } satisfies TaskGraphSummaryAttributes,
  };
}

export function createGraphEdge(source: string, target: string): TaskGraphEdge {
  return { ref: localRef("edge"), source, target, attributes: {} };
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

export function prepareWorkingGraph(
  base: TaskGraphDocument,
  source: TaskGraphDocument = base,
): TaskGraphDocument {
  const baseNodeRefs = new Set(base.nodes.map((node) => node.ref));
  const baseEdgeRefs = new Set(base.edges.map((edge) => edge.ref));
  const nodeRefs = new Map<string, string>();
  const nodes = source.nodes.map((node) => {
    const ref = baseNodeRefs.has(node.ref) ? node.ref : localRef("node");
    nodeRefs.set(node.ref, ref);
    return { ...node, ref, attributes: { ...node.attributes } };
  });
  const edges = source.edges.map((edge) => ({
    ...edge,
    ref: baseEdgeRefs.has(edge.ref) ? edge.ref : localRef("edge"),
    source: nodeRefs.get(edge.source) ?? edge.source,
    target: nodeRefs.get(edge.target) ?? edge.target,
    attributes: {},
  }));

  if (!nodes.some((node) => node.type === "summary")) nodes.push(createSummaryNode());
  return { ...base, nodes, edges };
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

export function buildGraphMutation(
  base: TaskGraphDocument,
  working: TaskGraphDocument,
): TaskGraphMutationRequest | null {
  const operations: TaskGraphMutationRequest["operations"] = [];
  let operationNumber = 0;
  const opId = (name: string) => `op_${String(++operationNumber).padStart(3, "0")}_${name}`;
  const baseNodes = new Map(base.nodes.map((node) => [node.ref, node]));
  const workingNodes = new Map(working.nodes.map((node) => [node.ref, node]));
  const baseEdges = new Map(base.edges.map((edge) => [edge.ref, edge]));
  const workingEdges = new Map(working.edges.map((edge) => [edge.ref, edge]));

  for (const edge of base.edges) {
    if (!workingEdges.has(edge.ref)) {
      operations.push({ op_id: opId("delete_edge"), op: "delete_edge", edge_ref: edge.ref });
    }
  }
  for (const node of base.nodes) {
    if (!workingNodes.has(node.ref)) {
      operations.push({ op_id: opId("delete_node"), op: "delete_node", node_ref: node.ref });
    }
  }
  for (const node of working.nodes) {
    const previous = baseNodes.get(node.ref);
    if (!previous) continue;
    const attributes = normalizedAttributes(node);
    if (JSON.stringify(attributes) !== JSON.stringify(normalizedAttributes(previous))) {
      operations.push({
        op_id: opId("update_node"),
        op: "update_node",
        node_ref: node.ref,
        set_attributes: attributes,
        unset_attributes: [],
      });
    }
  }
  for (const node of working.nodes) {
    if (baseNodes.has(node.ref)) continue;
    if (node.type === "summary") {
      operations.push({
        op_id: opId("create_goal"),
        op: "create_node",
        local_ref: ensureLocalRef(node.ref, "node"),
        node_type: "summary",
        attributes: summaryAttributes(node),
      });
    } else {
      operations.push({
        op_id: opId("create_task"),
        op: "create_node",
        local_ref: ensureLocalRef(node.ref, "node"),
        node_type: "task",
        attributes: taskAttributes(node),
      });
    }
  }
  for (const edge of working.edges) {
    if (baseEdges.has(edge.ref)) continue;
    operations.push({
      op_id: opId("create_edge"),
      op: "create_edge",
      local_ref: ensureLocalRef(edge.ref, "edge"),
      source_ref: edge.source,
      target_ref: edge.target,
      attributes: {},
    });
  }

  if (operations.length === 0) return null;
  return {
    schema_version: "graph-mutation/v1",
    graph_type: "task-graph/v1",
    graph_id: base.graph_id,
    base_revision: base.revision,
    mutation_id: crypto.randomUUID(),
    summary: `管理员编辑任务图：${operations.length} 项变更`,
    operations,
  };
}

export function taskGraphMutationFingerprint(
  mutation: TaskGraphMutationRequest | null,
): string | null {
  if (!mutation) return null;
  return JSON.stringify({
    schema_version: mutation.schema_version,
    graph_type: mutation.graph_type,
    graph_id: mutation.graph_id,
    base_revision: mutation.base_revision,
    summary: mutation.summary,
    operations: mutation.operations,
  });
}

function normalizedAttributes(
  node: TaskGraphNode,
): TaskGraphTaskAttributes | TaskGraphSummaryAttributes {
  return node.type === "summary" ? summaryAttributes(node) : taskAttributes(node);
}

function localRef(type: "node" | "edge"): string {
  return `$${type}_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

function ensureLocalRef(ref: string, type: "node" | "edge"): string {
  return ref.startsWith(`$${type}_`) ? ref : localRef(type);
}

function invalid(message: string): GraphValidation {
  return { valid: false, message };
}

function stringAttribute(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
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
