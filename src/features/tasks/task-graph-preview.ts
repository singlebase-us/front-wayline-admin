import type {
  DeliveryRequestVersionDiff,
  DeliveryRequestVersionPayload,
  TaskGraphDocument,
  TaskGraphEdge,
  TaskGraphNode,
} from "@/lib/api/types";

export type TaskGraphDiffKind = "added" | "removed" | "updated";
export type TaskGraphNodeDiffField =
  | "type"
  | "title"
  | "description"
  | "estimated_minutes"
  | "estimate_source";

export interface TaskGraphNodeVisualChange {
  kind: TaskGraphDiffKind;
  changedFields: TaskGraphNodeDiffField[];
  before?: DeliveryRequestVersionPayload["graph"]["nodes"][number];
  after?: DeliveryRequestVersionPayload["graph"]["nodes"][number];
}

export interface TaskGraphEdgeVisualChange {
  kind: TaskGraphDiffKind;
  before?: DeliveryRequestVersionPayload["graph"]["edges"][number];
  after?: DeliveryRequestVersionPayload["graph"]["edges"][number];
}

export interface TaskGraphVisualChanges {
  nodes: Record<string, TaskGraphNodeVisualChange>;
  edges: Record<string, TaskGraphEdgeVisualChange>;
}

export interface TaskGraphApprovalPreview {
  graph: TaskGraphDocument;
  changes: TaskGraphVisualChanges;
}

const structuralFields: TaskGraphNodeDiffField[] = [
  "type",
  "title",
  "description",
  "estimated_minutes",
  "estimate_source",
];

export function buildTaskGraphApprovalPreview(
  published: TaskGraphDocument,
  diff: DeliveryRequestVersionDiff,
): TaskGraphApprovalPreview {
  const nodeChanges: Record<string, TaskGraphNodeVisualChange> = {};
  const edgeChanges: Record<string, TaskGraphEdgeVisualChange> = {};
  const nodes = new Map(published.nodes.map((node) => [node.ref, cloneNode(node)]));
  const edges = new Map(published.edges.map((edge) => [edge.ref, cloneEdge(edge)]));

  for (const node of diff.nodes.added) {
    nodes.set(node.ref, versionNodeToGraphNode(node));
    nodeChanges[node.ref] = {
      kind: "added",
      changedFields: structuralFields.filter((field) => fieldApplies(node, field)),
      after: node,
    };
  }
  for (const node of diff.nodes.removed) {
    if (!nodes.has(node.ref)) nodes.set(node.ref, versionNodeToGraphNode(node));
    nodeChanges[node.ref] = {
      kind: "removed",
      changedFields: structuralFields.filter((field) => fieldApplies(node, field)),
      before: node,
    };
  }
  for (const update of diff.nodes.updated) {
    const runtime = nodes.get(update.before.ref);
    nodes.set(update.after.ref, versionNodeToGraphNode(update.after, runtime));
    nodeChanges[update.after.ref] = {
      kind: "updated",
      changedFields: changedNodeFields(update.before, update.after),
      before: update.before,
      after: update.after,
    };
  }

  for (const edge of diff.edges.added) {
    edges.set(edge.ref, versionEdgeToGraphEdge(edge));
    edgeChanges[edge.ref] = { kind: "added", after: edge };
  }
  for (const edge of diff.edges.removed) {
    if (!edges.has(edge.ref)) edges.set(edge.ref, versionEdgeToGraphEdge(edge));
    edgeChanges[edge.ref] = { kind: "removed", before: edge };
  }
  for (const update of diff.edges.updated) {
    edges.set(update.after.ref, versionEdgeToGraphEdge(update.after));
    edgeChanges[update.after.ref] = {
      kind: "updated",
      before: update.before,
      after: update.after,
    };
  }

  return {
    graph: {
      ...published,
      nodes: [...nodes.values()],
      edges: [...edges.values()],
    },
    changes: { nodes: nodeChanges, edges: edgeChanges },
  };
}

function changedNodeFields(
  before: DeliveryRequestVersionPayload["graph"]["nodes"][number],
  after: DeliveryRequestVersionPayload["graph"]["nodes"][number],
): TaskGraphNodeDiffField[] {
  return structuralFields.filter((field) => fieldValue(before, field) !== fieldValue(after, field));
}

function fieldApplies(
  node: DeliveryRequestVersionPayload["graph"]["nodes"][number],
  field: TaskGraphNodeDiffField,
): boolean {
  return field === "type" || field === "title" || node.type === "task";
}

function fieldValue(
  node: DeliveryRequestVersionPayload["graph"]["nodes"][number],
  field: TaskGraphNodeDiffField,
): unknown {
  if (field === "type") return node.type;
  if (field === "title") return node.attributes.title;
  if (node.type === "summary") return undefined;
  if (field === "description") return node.attributes.description;
  if (field === "estimated_minutes") return node.attributes.estimated_minutes;
  return node.attributes.estimate_source;
}

function versionNodeToGraphNode(
  node: DeliveryRequestVersionPayload["graph"]["nodes"][number],
  runtime?: TaskGraphNode,
): TaskGraphNode {
  return {
    ref: node.ref,
    type: node.type,
    attributes: {
      ...(runtime?.attributes ?? {}),
      ...node.attributes,
    },
    metadata: runtime?.metadata ?? { comment_count: 0 },
  };
}

function versionEdgeToGraphEdge(
  edge: DeliveryRequestVersionPayload["graph"]["edges"][number],
): TaskGraphEdge {
  return { ...edge, attributes: {} };
}

function cloneNode(node: TaskGraphNode): TaskGraphNode {
  return {
    ...node,
    attributes: { ...node.attributes },
    metadata: { ...node.metadata },
  };
}

function cloneEdge(edge: TaskGraphEdge): TaskGraphEdge {
  return { ...edge, attributes: { ...edge.attributes } };
}
