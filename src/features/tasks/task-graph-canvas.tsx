/* eslint-disable react-refresh/only-export-components */
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useQuery } from "@tanstack/react-query";
import ELK from "elkjs/lib/elk.bundled.js";
import type { ElkNode } from "elkjs/lib/elk-api";
import { Flag, MessageSquare, Timer, UserRoundX, Zap } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { DeveloperAvatar } from "@/features/developers/developer-avatar";
import { developersApi } from "@/lib/api/services";
import type {
  DeveloperProfile,
  TaskGraphDocument,
  TaskGraphEdge,
  TaskGraphNode,
} from "@/lib/api/types";
import {
  formatTaskDuration,
  nodeTitle,
  taskAttributes,
} from "./task-graph-model";
import type {
  TaskGraphEdgeVisualChange,
  TaskGraphNodeVisualChange,
  TaskGraphVisualChanges,
} from "./task-graph-preview";

const nodeWidth = 250;
const taskNodeHeight = 142;
const summaryNodeHeight = 116;
const horizontalLayerGap = 108;
const verticalNodeGap = 44;
const elk = new ELK();
const assigneeContext = createContext<ReadonlyMap<string, DeveloperProfile>>(new Map());
const connectionContext = createContext<{
  editable: boolean;
  sourceId: string | null;
  targetIds: ReadonlySet<string>;
}>({ editable: false, sourceId: null, targetIds: new Set() });

export interface TaskGraphNodeData extends Record<string, unknown> {
  entity: TaskGraphNode;
  visualChange?: TaskGraphNodeVisualChange;
}

export interface TaskGraphEdgeData extends Record<string, unknown> {
  ref: string;
  visualChange?: TaskGraphEdgeVisualChange;
}

export type TaskFlowNode = Node<TaskGraphNodeData, "taskGraph">;
export type TaskFlowEdge = Edge<TaskGraphEdgeData>;

export function taskGraphHandlePolicy(
  _editable: boolean,
  nodeType: TaskGraphNode["type"],
): { source: boolean; target: boolean; connectable: boolean } {
  return {
    source: nodeType === "task",
    target: true,
    connectable: false,
  };
}

const nodeTypes = { taskGraph: TaskGraphNodeCard };

export async function layoutTaskGraph(
  graph: TaskGraphDocument,
  changes?: TaskGraphVisualChanges,
): Promise<{ nodes: TaskFlowNode[]; edges: TaskFlowEdge[] }> {
  const layout = await elk.layout({
    id: "task-graph",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "44",
      "elk.layered.spacing.nodeNodeBetweenLayers": "108",
      "elk.layered.spacing.edgeNodeBetweenLayers": "36",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.padding": "[top=36,left=36,bottom=36,right=36]",
    },
    children: graph.nodes.map((node) => ({
      id: node.ref,
      width: nodeWidth,
      height: node.type === "summary" ? summaryNodeHeight : taskNodeHeight,
    })),
    edges: graph.edges.map((edge) => ({
      id: edge.ref,
      sources: [edge.source],
      targets: [edge.target],
    })),
  } satisfies ElkNode);
  const positions = new Map(
    (layout.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]),
  );

  return {
    nodes: graph.nodes.map((node) =>
      taskFlowNode(
        node,
        positions.get(node.ref) ?? { x: 0, y: 0 },
        changes?.nodes[node.ref],
      ),
    ),
    edges: graph.edges.map((edge) => taskFlowEdge(edge, changes?.edges[edge.ref])),
  };
}

export function flowElementsToGraph(
  template: TaskGraphDocument,
  nodes: TaskFlowNode[],
  edges: TaskFlowEdge[],
): TaskGraphDocument {
  return {
    ...template,
    nodes: nodes.map((node) => node.data.entity),
    edges: edges.map((edge) => ({
      ref: edge.data?.ref ?? edge.id,
      source: edge.source,
      target: edge.target,
      attributes: {},
    })),
  };
}

export function removeTaskFlowNode(
  nodes: TaskFlowNode[],
  edges: TaskFlowEdge[],
  nodeId: string,
): { nodes: TaskFlowNode[]; edges: TaskFlowEdge[] } {
  return {
    nodes: nodes.filter((node) => node.id !== nodeId),
    edges: edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
  };
}

export function addTaskFlowNode(
  graph: TaskGraphDocument,
  nodes: TaskFlowNode[],
  edges: TaskFlowEdge[],
): { nodes: TaskFlowNode[]; edges: TaskFlowEdge[] } {
  const existingNodeIds = new Set(nodes.map((node) => node.id));
  const existingEdgeIds = new Set(edges.map((edge) => edge.id));
  const addedNode = graph.nodes.find((node) => !existingNodeIds.has(node.ref));
  if (!addedNode) return { nodes, edges };

  const addedEdges = graph.edges.filter((edge) => !existingEdgeIds.has(edge.ref));
  const position = independentTaskPosition(nodes);

  return {
    nodes: [...nodes, taskFlowNode(addedNode, position)],
    edges: [...edges, ...addedEdges.map((edge) => taskFlowEdge(edge))],
  };
}

function independentTaskPosition(nodes: TaskFlowNode[]): { x: number; y: number } {
  const taskNodes = nodes.filter((node) => node.data.entity.type === "task");
  const summary = nodes.find((node) => node.data.entity.type === "summary");
  const base = taskNodes.length > 0
    ? {
        x: Math.min(...taskNodes.map((node) => node.position.x)),
        y: Math.max(...taskNodes.map((node) => node.position.y + (node.height ?? taskNodeHeight))) + verticalNodeGap,
      }
    : {
        x: (summary?.position.x ?? horizontalLayerGap) - nodeWidth - horizontalLayerGap,
        y: summary?.position.y ?? 0,
      };
  let position = base;
  let attempt = 0;
  while (nodes.some((node) => positionsOverlap(position, node))) {
    attempt += 1;
    const lane = Math.ceil(attempt / 2);
    const direction = attempt % 2 === 1 ? 1 : -1;
    position = {
      x: base.x,
      y: base.y + direction * lane * (taskNodeHeight + verticalNodeGap),
    };
  }
  return position;
}

function positionsOverlap(position: { x: number; y: number }, node: TaskFlowNode): boolean {
  const nodeHeight = node.height ?? (node.data.entity.type === "summary" ? summaryNodeHeight : taskNodeHeight);
  return (
    Math.abs(position.x - node.position.x) < nodeWidth + horizontalLayerGap / 2 &&
    Math.abs(position.y - node.position.y) < Math.max(taskNodeHeight, nodeHeight) + verticalNodeGap
  );
}

function taskFlowNode(
  entity: TaskGraphNode,
  position: { x: number; y: number },
  visualChange?: TaskGraphNodeVisualChange,
): TaskFlowNode {
  return {
    id: entity.ref,
    type: "taskGraph",
    position,
    width: nodeWidth,
    height: entity.type === "summary" ? summaryNodeHeight : taskNodeHeight,
    data: { entity, visualChange },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  };
}

function taskFlowEdge(
  edge: TaskGraphEdge,
  visualChange?: TaskGraphEdgeVisualChange,
): TaskFlowEdge {
  const color = visualChange ? diffColor(visualChange.kind) : "#00b8c6";
  return {
    id: edge.ref,
    source: edge.source,
    target: edge.target,
    type: "smoothstep",
    data: { ref: edge.ref, visualChange },
    className: visualChange ? `wl-graph-edge--${visualChange.kind}` : undefined,
    markerEnd: { type: MarkerType.ArrowClosed, color },
    style: {
      stroke: color,
      strokeWidth: visualChange ? 2.6 : 1.6,
      strokeDasharray: visualChange?.kind === "removed" ? "7 5" : undefined,
    },
  };
}

export function TaskGraphViewer({
  graph,
  changes,
  onNodeSelect,
  preview = false,
}: {
  graph: TaskGraphDocument;
  changes?: TaskGraphVisualChanges;
  onNodeSelect?: (nodeId: string) => void;
  preview?: boolean;
}) {
  const [elements, setElements] = useState<{
    nodes: TaskFlowNode[];
    edges: TaskFlowEdge[];
  } | null>(null);
  const assignees = useTaskGraphAssignees(graph.nodes);

  useEffect(() => {
    let active = true;
    void layoutTaskGraph(graph, changes).then((next) => active && setElements(next));
    return () => {
      active = false;
    };
  }, [changes, graph]);

  if (graph.nodes.length === 0) {
    return (
      <div className="wl-graph-empty">
        <Flag size={25} />
        <strong>任务图尚未建立</strong>
        <span>进入图编辑器，从第一步开始规划交付路径。</span>
      </div>
    );
  }
  if (!elements) {
    return <div className="wl-graph-loading">正在计算横向任务路径…</div>;
  }

  return (
    <assigneeContext.Provider value={assignees}>
      <div className={`wl-graph-canvas wl-graph-canvas--viewer ${preview ? "wl-graph-canvas--preview" : ""}`}>
        <ReactFlow
          nodes={elements.nodes}
          edges={elements.edges}
          nodeTypes={nodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          onNodeClick={onNodeSelect ? (_, node) => onNodeSelect(node.id) : undefined}
          panOnDrag
          fitView
          fitViewOptions={{ padding: 0.18 }}
          minZoom={0.25}
          maxZoom={1.6}
          colorMode="dark"
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#26313a" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor={miniMapColor} />
        </ReactFlow>
      </div>
    </assigneeContext.Provider>
  );
}

export function TaskGraphEditorCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onNodeSelect,
  onEdgeSelect,
  onPaneClick,
  onInit,
  connectionSourceId,
  connectableTargetIds,
  editable,
}: {
  nodes: TaskFlowNode[];
  edges: TaskFlowEdge[];
  onNodesChange: OnNodesChange<TaskFlowNode>;
  onEdgesChange: OnEdgesChange<TaskFlowEdge>;
  onNodeSelect: (nodeId: string) => void;
  onEdgeSelect: (edgeId: string) => void;
  onPaneClick: () => void;
  onInit: (instance: ReactFlowInstance<TaskFlowNode, TaskFlowEdge>) => void;
  connectionSourceId: string | null;
  connectableTargetIds: ReadonlySet<string>;
  editable: boolean;
}) {
  const assignees = useTaskGraphAssignees(nodes.map((node) => node.data.entity));
  return (
    <connectionContext.Provider
      value={{ editable, sourceId: connectionSourceId, targetIds: connectableTargetIds }}
    >
      <assigneeContext.Provider value={assignees}>
        <div className="wl-graph-canvas wl-graph-canvas--editor">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => onNodeSelect(node.id)}
            onEdgeClick={(_, edge) => onEdgeSelect(edge.id)}
            onPaneClick={onPaneClick}
            onInit={onInit}
            nodesDraggable={editable}
            panOnDrag
            selectionOnDrag={false}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            connectionRadius={28}
            connectionLineStyle={{ stroke: "#fcee0a", strokeWidth: 2 }}
            minZoom={0.2}
            maxZoom={1.8}
            colorMode="dark"
            deleteKeyCode={null}
          >
            <Background variant={BackgroundVariant.Lines} gap={28} size={1} color="#202a32" />
            <Controls />
            <MiniMap pannable zoomable nodeColor={miniMapColor} />
          </ReactFlow>
        </div>
      </assigneeContext.Provider>
    </connectionContext.Provider>
  );
}

function TaskGraphNodeCard({ data, selected }: NodeProps<TaskFlowNode>) {
  const node = data.entity;
  const visualChange = data.visualChange;
  const assignees = useContext(assigneeContext);
  const connection = useContext(connectionContext);
  const handles = taskGraphHandlePolicy(connection.editable, node.type);
  const connectionClass = connection.sourceId
    ? node.ref === connection.sourceId
      ? "is-connection-source"
      : connection.targetIds.has(node.ref)
        ? "is-connection-target"
        : "is-connection-blocked"
    : "";
  const diffClass = visualChange ? `is-diff-${visualChange.kind}` : "";
  if (node.type === "summary") {
    return (
      <div className="wl-graph-node-frame wl-graph-node-frame--summary">
        <article className={`wl-graph-node wl-graph-node--summary ${selected ? "is-selected" : ""} ${connectionClass} ${diffClass}`}>
          {handles.target ? <Handle type="target" position={Position.Left} title="连接到最终目的" isConnectable={handles.connectable} /> : null}
          <div className="wl-graph-node__code">FINAL OBJECTIVE</div>
          <Flag size={18} />
          <strong className={isChanged(visualChange, "title") ? "is-diff-value" : ""}>{nodeTitle(node)}</strong>
          <span>所有交付路径在此汇合</span>
        </article>
        {visualChange ? <DiffLabel kind={visualChange.kind} /> : null}
      </div>
    );
  }

  const attributes = taskAttributes(node);
  return (
    <div className="wl-graph-node-frame">
      <article
        className={`wl-graph-node wl-graph-node--${attributes.status} ${selected ? "is-selected" : ""} ${connectionClass} ${diffClass}`}
      >
        {handles.target ? <Handle type="target" position={Position.Left} title="作为后续任务" isConnectable={handles.connectable} /> : null}
        <div className="wl-graph-node__head">
          <span>{attributes.priority.toUpperCase()}</span>
          <AssigneeAvatars
            assigneeIds={attributes.assignee_developer_profile_ids}
            profiles={assignees}
          />
        </div>
        <strong className={isChanged(visualChange, "title") ? "is-diff-value" : ""}>{attributes.title}</strong>
        <p className={isChanged(visualChange, "description") ? "is-diff-value" : ""}>{attributes.description}</p>
        <footer>
          <span><Zap size={11} />{statusLabel(attributes.status)}</span>
          <span className={isChanged(visualChange, "estimated_minutes") || isChanged(visualChange, "estimate_source") ? "is-diff-value" : ""}><Timer size={11} />{formatTaskDuration(attributes.estimated_minutes)}</span>
          {node.metadata.comment_count > 0 ? <span><MessageSquare size={11} />{node.metadata.comment_count}</span> : null}
        </footer>
        {handles.source ? <Handle type="source" position={Position.Right} title="拖动以添加连线" isConnectable={handles.connectable} /> : null}
      </article>
      {visualChange ? <DiffLabel kind={visualChange.kind} /> : null}
    </div>
  );
}

function DiffLabel({ kind }: { kind: TaskGraphNodeVisualChange["kind"] }) {
  return <div className={`wl-graph-node__diff-label wl-graph-node__diff-label--${kind}`}>{diffLabel(kind)}</div>;
}

function isChanged(
  change: TaskGraphNodeVisualChange | undefined,
  field: TaskGraphNodeVisualChange["changedFields"][number],
): boolean {
  return change?.kind === "updated" && change.changedFields.includes(field);
}

function diffLabel(kind: TaskGraphNodeVisualChange["kind"]): string {
  return { added: "新增", removed: "删除", updated: "修改" }[kind];
}

function diffColor(kind: TaskGraphNodeVisualChange["kind"]): string {
  return { added: "#05ffa1", removed: "#ff2a6d", updated: "#fcee0a" }[kind];
}

function AssigneeAvatars({
  assigneeIds,
  profiles,
}: {
  assigneeIds: string[];
  profiles: ReadonlyMap<string, DeveloperProfile>;
}) {
  if (assigneeIds.length === 0) {
    return <UnavailableAssigneeAvatar />;
  }
  const visibleIds = assigneeIds.slice(0, 3);
  return (
    <span className="wl-graph-node__assignees" title={`已分配 ${assigneeIds.length} 位负责人`}>
      {visibleIds.map((assigneeId) => {
        const profile = profiles.get(assigneeId);
        return (
          <span key={assigneeId} className="wl-graph-node__assignee">
            {profile ? (
              <DeveloperAvatar name={profile.name} avatarUri={profile.avatar_uri} compact />
            ) : (
              <UnavailableAssigneeAvatar unavailable />
            )}
          </span>
        );
      })}
      {assigneeIds.length > visibleIds.length ? (
        <span className="wl-graph-node__assignee-overflow">
          +{assigneeIds.length - visibleIds.length}
        </span>
      ) : null}
    </span>
  );
}

function UnavailableAssigneeAvatar({ unavailable = false }: { unavailable?: boolean }) {
  return (
    <span
      className="wl-avatar wl-avatar--dev wl-avatar--graph wl-avatar--unassigned"
      title={unavailable ? "负责人资料不可用" : "未分配负责人"}
    >
      <UserRoundX size={13} />
    </span>
  );
}

function useTaskGraphAssignees(nodes: TaskGraphNode[]): ReadonlyMap<string, DeveloperProfile> {
  const ids = useMemo(
    () => [
      ...new Set(
        nodes
          .filter((node) => node.type === "task")
          .flatMap((node) => taskAttributes(node).assignee_developer_profile_ids),
      ),
    ],
    [nodes],
  );
  const profiles = useQuery({
    queryKey: ["developer-profiles", "batch", ids],
    queryFn: () => developersApi.batchGet(ids),
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return new Map(
    (profiles.data ?? []).map((profile) => [profile.id, profile] as const),
  );
}

function statusLabel(status: ReturnType<typeof taskAttributes>["status"]): string {
  return {
    not_started: "未开始",
    designing: "设计中",
    implementing: "开发中",
    completed: "已完成",
  }[status];
}

function miniMapColor(node: TaskFlowNode): string {
  if (node.data.visualChange) return diffColor(node.data.visualChange.kind);
  return node.data.entity.type === "summary" ? "#fcee0a" : "#00f0ff";
}
