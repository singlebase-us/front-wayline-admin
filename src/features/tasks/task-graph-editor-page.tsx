import {
  useEdgesState,
  useNodesState,
  MarkerType,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Focus,
  GitBranch,
  LayoutTemplate,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { useShellChrome } from "@/components/layout/shell-chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/errors";
import { taskGraphsApi, tasksApi } from "@/lib/api/services";
import type { TaskGraphDocument, TaskGraphTaskAttributes } from "@/lib/api/types";
import {
  TaskGraphEditorCanvas,
  addTaskFlowNode,
  flowElementsToGraph,
  layoutTaskGraph,
  removeTaskFlowNode,
  type TaskFlowEdge,
  type TaskFlowNode,
} from "./task-graph-canvas";
import { DeveloperMultiSelect } from "./developer-multi-select";
import {
  buildGraphMutation,
  completeTaskGraphApply,
  createGraphEdge,
  createTaskNode,
  nodeTitle,
  plannedStartAtFromInputValue,
  plannedStartAtToInputValue,
  prepareWorkingGraph,
  summaryAttributes,
  taskGraphMutationFingerprint,
  taskAttributes,
  taskGraphApplySteps,
  validateTaskGraph,
  validateTaskGraphConnection,
} from "./task-graph-model";
import {
  shouldFitTaskGraphViewport,
  type TaskGraphInstallReason,
} from "./task-graph-viewport";

export function TaskGraphEditorPage() {
  const { taskId } = useParams({ from: "/authenticated/tasks/$taskId/graph" });
  const { chromeVisible, toggleChrome } = useShellChrome();
  const queryClient = useQueryClient();
  const task = useQuery({ queryKey: ["task", taskId], queryFn: () => tasksApi.get(taskId) });
  const graph = useQuery({
    queryKey: ["task-graph", taskId],
    queryFn: () => taskGraphsApi.get(taskId),
    staleTime: 30_000,
  });
  const draft = useQuery({
    queryKey: ["task-graph-draft", taskId],
    queryFn: () => loadDraftState(taskId),
    enabled: Boolean(graph.data),
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [nodes, setNodes, onNodesChange] = useNodesState<TaskFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<TaskFlowEdge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectionSourceId, setConnectionSourceId] = useState<string | null>(null);
  const [draftStored, setDraftStored] = useState(false);
  const [draftLoadedOnEntry, setDraftLoadedOnEntry] = useState(false);
  const [savedMutationFingerprint, setSavedMutationFingerprint] = useState<string | null>(null);
  const installedSource = useRef<TaskGraphDocument | null>(null);
  const flow = useRef<ReactFlowInstance<TaskFlowNode, TaskFlowEdge> | null>(null);

  const installGraph = useCallback(
    async (document: TaskGraphDocument, reason: TaskGraphInstallReason) => {
      const elements = await layoutTaskGraph(document);
      setNodes(elements.nodes);
      setEdges(elements.edges);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setConnectionSourceId(null);
      if (shouldFitTaskGraphViewport(reason)) {
        requestAnimationFrame(() => void flow.current?.fitView({ padding: 0.2, duration: 320 }));
      }
    },
    [setEdges, setNodes],
  );

  useEffect(() => {
    if (!graph.data || draft.isLoading) return;
    const source = draft.data?.preview.graph ?? graph.data;
    if (installedSource.current === source) return;
    const reason = installedSource.current === null ? "initial" : "source-sync";
    const prepared = prepareWorkingGraph(graph.data, source);
    installedSource.current = source;
    setDraftStored(Boolean(draft.data));
    if (reason === "initial") {
      const restoredDraft = Boolean(draft.data);
      setDraftLoadedOnEntry(restoredDraft);
      if (restoredDraft) {
        toast.success("已加载上次的草稿", {
          description: "编辑器已自动应用保存的 mutation；可以继续修改、保存草稿或直接应用。",
        });
      }
    }
    setSavedMutationFingerprint(
      draft.data
        ? taskGraphMutationFingerprint(buildGraphMutation(graph.data, prepared))
        : null,
    );
    void installGraph(prepared, reason);
  }, [draft.data, draft.isLoading, graph.data, installGraph]);

  useEffect(() => {
    if (!connectionSourceId) return;
    const cancelConnection = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConnectionSourceId(null);
    };
    window.addEventListener("keydown", cancelConnection);
    return () => window.removeEventListener("keydown", cancelConnection);
  }, [connectionSourceId]);

  const working = useMemo(
    () => (graph.data ? flowElementsToGraph(graph.data, nodes, edges) : null),
    [edges, graph.data, nodes],
  );
  const validation = working ? validateTaskGraph(working) : { valid: false };
  const mutation = graph.data && working ? buildGraphMutation(graph.data, working) : null;
  const currentMutationFingerprint = taskGraphMutationFingerprint(mutation);
  const hasUnsavedDraftChanges =
    draftStored && currentMutationFingerprint !== savedMutationFingerprint;
  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const connectionSource = nodes.find((node) => node.id === connectionSourceId) ?? null;
  const connectableTargetIds = useMemo(() => {
    if (!working || !connectionSourceId) return new Set<string>();
    return new Set(
      working.nodes
        .filter(
          (node) =>
            validateTaskGraphConnection(working, connectionSourceId, node.ref).valid,
        )
        .map((node) => node.ref),
    );
  }, [connectionSourceId, working]);

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!mutation) throw new Error("当前任务图没有待校验的内容变更");
      return taskGraphsApi.previewMutation(taskId, mutation);
    },
    onSuccess: (result) => toast.success(`校验通过，将生成 GRAPH REV.${result.resulting_revision}`),
    onError: (error: Error) => toast.error(error.message),
  });
  const saveDraft = useMutation({
    mutationFn: async () => {
      if (!mutation) throw new Error("当前任务图没有待保存的内容变更");
      const record = await taskGraphsApi.saveDraft(taskId, mutation);
      const preview = await taskGraphsApi.previewDraft(taskId);
      return {
        record,
        preview,
        fingerprint: taskGraphMutationFingerprint(mutation),
      };
    },
    onSuccess: (saved) => {
      installedSource.current = saved.preview.graph;
      queryClient.setQueryData(["task-graph-draft", taskId], saved);
      setDraftStored(true);
      setSavedMutationFingerprint(saved.fingerprint);
      toast.success("任务图草稿已保存");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const applyGraph = useMutation({
    mutationFn: async () => {
      if (!graph.data || !working || !mutation) {
        throw new Error("当前任务图没有待应用的内容变更");
      }
      const steps = taskGraphApplySteps(draftStored, hasUnsavedDraftChanges);
      if (steps.includes("save-draft")) await taskGraphsApi.saveDraft(taskId, mutation);
      const result = steps.includes("apply-mutation")
        ? await taskGraphsApi.applyMutation(taskId, mutation)
        : await taskGraphsApi.applyDraft(taskId);
      return { base: graph.data, working, result };
    },
    onSuccess: async ({ base, working: publishedWorking, result }) => {
      const publishedGraph = completeTaskGraphApply(base, publishedWorking, result);
      installedSource.current = publishedGraph;
      queryClient.setQueryData(["task-graph", taskId], publishedGraph);
      queryClient.setQueryData(["task-graph-draft", taskId], null);
      setDraftStored(false);
      setDraftLoadedOnEntry(false);
      setSavedMutationFingerprint(null);
      await installGraph(publishedGraph, "source-sync");
      toast.success(`任务图已发布为 GRAPH REV.${result.revision}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["task", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task-graph", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task-graph-draft", taskId] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const discardDraft = useMutation({
    mutationFn: async () => {
      if (draftStored) await taskGraphsApi.deleteDraft(taskId);
    },
    onSuccess: async () => {
      if (!graph.data) return;
      setDraftStored(false);
      setDraftLoadedOnEntry(false);
      setSavedMutationFingerprint(null);
      queryClient.setQueryData(["task-graph-draft", taskId], null);
      installedSource.current = graph.data;
      await installGraph(prepareWorkingGraph(graph.data), "discard");
      toast.success("草稿与本地修改已丢弃");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const relayout = useCallback(async () => {
    if (!working) return;
    await installGraph(working, "relayout");
  }, [installGraph, working]);

  const addTask = useCallback(() => {
    if (!working) return;
    setConnectionSourceId(null);
    const goal = working.nodes.find((node) => node.type === "summary");
    if (!goal) return toast.error("请先保留一个最终目的节点");
    const taskNode = createTaskNode();
    const target = selectedNode?.data.entity.ref ?? goal.ref;
    const next = {
      ...working,
      nodes: [...working.nodes, taskNode],
      edges: [...working.edges, createGraphEdge(taskNode.ref, target)],
    };
    const elements = addTaskFlowNode(next, nodes, edges);
    setNodes(elements.nodes);
    setEdges(elements.edges);
    setSelectedNodeId(taskNode.ref);
    setSelectedEdgeId(null);
  }, [edges, nodes, selectedNode, setEdges, setNodes, working]);

  const connectNodes = useCallback(
    (source: string, target: string): boolean => {
      if (!working) return false;
      const result = validateTaskGraphConnection(working, source, target);
      if (!result.valid) {
        toast.error(result.message ?? "连线不合法");
        return false;
      }
      const newEdge = createGraphEdge(source, target);
      setEdges((current) => [
        ...current,
        {
          id: newEdge.ref,
          source: newEdge.source,
          target: newEdge.target,
          type: "smoothstep",
          data: { ref: newEdge.ref },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#00f0ff" },
          style: { stroke: "#00b8c6", strokeWidth: 1.6 },
        },
      ]);
      return true;
    },
    [setEdges, working],
  );

  const selectNode = useCallback(
    (nodeId: string) => {
      if (connectionSourceId) {
        if (connectNodes(connectionSourceId, nodeId)) {
          setConnectionSourceId(null);
          setSelectedNodeId(nodeId);
          setSelectedEdgeId(null);
        }
        return;
      }
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
    },
    [connectNodes, connectionSourceId],
  );

  const toggleConnectionMode = useCallback(() => {
    if (connectionSourceId) {
      setConnectionSourceId(null);
      return;
    }
    if (!selectedNode || selectedNode.data.entity.type === "summary") return;
    setConnectionSourceId(selectedNode.id);
    setSelectedEdgeId(null);
  }, [connectionSourceId, selectedNode]);

  const deleteSelection = useCallback(() => {
    if (!working) return;
    setConnectionSourceId(null);
    if (selectedEdgeId) {
      const next = { ...working, edges: working.edges.filter((edge) => edge.ref !== selectedEdgeId) };
      const result = validateTaskGraph(next);
      if (!result.valid) return toast.error(result.message ?? "删除后任务图不合法");
      setEdges((current) => current.filter((edge) => edge.id !== selectedEdgeId));
      setSelectedEdgeId(null);
      return;
    }
    if (!selectedNode) return;
    if (selectedNode.data.entity.type === "summary") return toast.error("最终目的节点不能删除");
    const next = removeTaskFlowNode(nodes, edges, selectedNode.id);
    setNodes(next.nodes);
    setEdges(next.edges);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  }, [edges, nodes, selectedEdgeId, selectedNode, setEdges, setNodes, working]);

  const updateSelectedNode = useCallback(
    (attributes: Record<string, unknown>) => {
      if (!selectedNodeId) return;
      setNodes((current) =>
        current.map((node) =>
          node.id === selectedNodeId
            ? {
                ...node,
                data: {
                  entity: {
                    ...node.data.entity,
                    attributes: { ...node.data.entity.attributes, ...attributes },
                  },
                },
              }
            : node,
        ),
      );
    },
    [selectedNodeId, setNodes],
  );

  if (graph.isLoading || draft.isLoading) {
    return <div className="wl-centered-state"><div className="wl-pulse-ring" /><p>正在装载任务图编辑器…</p></div>;
  }
  if (graph.error || !graph.data || draft.error) {
    const error = graph.error ?? draft.error;
    return (
      <div className="wl-centered-state">
        <div className="wl-error-code">GRAPH</div>
        <h1>无法打开图编辑器</h1>
        <p>{error instanceof Error ? error.message : "任务图不可用"}</p>
        <Button asChild variant="secondary"><Link to="/tasks/$taskId" params={{ taskId }}>返回任务</Link></Button>
      </div>
    );
  }

  const busy = validateMutation.isPending || saveDraft.isPending || applyGraph.isPending || discardDraft.isPending;
  return (
    <div className="wl-graph-editor-page">
      <div className="wl-detail-nav">
        <Button asChild variant="ghost"><Link to="/tasks/$taskId" params={{ taskId }}><ArrowLeft size={16} />返回任务详情</Link></Button>
        <span>GRAPH EDITOR // {taskId}</span>
      </div>
      <header className="wl-graph-editor-header">
        <div>
          <div className="wl-eyebrow">04 / DELIVERY / GRAPH EDITOR</div>
          <h1>{task.data?.title ?? "任务图编辑器"}</h1>
          <p>从左到右组织任务依赖；拖动画布改变视角，拖动节点调整当前工作区位置。</p>
        </div>
        <div className="wl-graph-editor-status">
          <span>BASE REV.{graph.data.revision}</span>
          <strong className={validation.valid ? "is-valid" : "is-invalid"}>{validation.valid ? "GRAPH VALID" : "CHECK REQUIRED"}</strong>
          {draftStored ? <em>{draftLoadedOnEntry ? "DRAFT RESTORED" : "DRAFT STORED"}</em> : null}
          {hasUnsavedDraftChanges ? <em className="is-unsaved">UNSAVED CHANGES</em> : null}
        </div>
      </header>
      <div className="wl-graph-toolbar">
        <Button onClick={() => void addTask()} disabled={busy}><Plus size={16} />添加前置任务</Button>
        <Button
          variant="secondary"
          onClick={toggleConnectionMode}
          disabled={busy || (!connectionSourceId && (!selectedNode || selectedNode.data.entity.type === "summary"))}
          title={connectionSourceId ? "取消添加连线" : "先选择一个前置任务，再选择它的后续节点"}
        >
          <GitBranch size={16} />{connectionSourceId ? "取消连线" : "添加连线"}
        </Button>
        {connectionSource ? (
          <span className="wl-graph-connection-hint">
            {nodeTitle(connectionSource.data.entity)} → 请选择后续节点 <kbd>ESC</kbd>
          </span>
        ) : null}
        <Button variant="secondary" onClick={() => void relayout()} disabled={busy}><LayoutTemplate size={16} />自动布局</Button>
        <Button variant="ghost" onClick={() => void flow.current?.fitView({ padding: 0.2, duration: 320 })}><Focus size={16} />定位全图</Button>
        <Button
          variant="ghost"
          onClick={toggleChrome}
          aria-pressed={!chromeVisible}
          title={chromeVisible ? "隐藏侧边导航和顶部栏" : "显示侧边导航和顶部栏"}
        >
          {chromeVisible ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          {chromeVisible ? "沉浸视图" : "显示导航"}
        </Button>
        <Button variant="ghost" onClick={() => validateMutation.mutate()} disabled={busy || !mutation || !validation.valid}><CheckCircle2 size={16} />后端校验</Button>
        <span className="wl-graph-toolbar__spacer" />
        <Button variant="ghost" onClick={() => discardDraft.mutate()} disabled={busy || (!mutation && !draftStored)}><Trash2 size={16} />丢弃</Button>
        <Button variant="secondary" onClick={() => saveDraft.mutate()} disabled={busy || !mutation || !validation.valid || (draftStored && !hasUnsavedDraftChanges)}><Save size={16} />保存草稿</Button>
        <Button title="直接应用当前修改；无需预先保存草稿" onClick={() => applyGraph.mutate()} disabled={busy || !mutation || !validation.valid}><Send size={16} />应用图</Button>
      </div>
      {!validation.valid ? <div className="wl-graph-validation"><GitBranch size={15} /><span>{validation.message ?? "任务图结构不完整"}</span></div> : null}
      <div className="wl-graph-editor-layout">
        <TaskGraphEditorCanvas
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeSelect={selectNode}
          onEdgeSelect={(id) => { setConnectionSourceId(null); setSelectedEdgeId(id); setSelectedNodeId(null); }}
          onPaneClick={() => { setConnectionSourceId(null); setSelectedNodeId(null); setSelectedEdgeId(null); }}
          onInit={(instance) => { flow.current = instance; }}
          connectionSourceId={connectionSourceId}
          connectableTargetIds={connectableTargetIds}
        />
        <aside className="wl-graph-inspector">
          <div className="wl-graph-inspector__head">
            <span>NODE INSPECTOR</span>
            {(selectedNode || selectedEdgeId) ? <Button variant="danger" size="icon" title="删除所选元素" onClick={deleteSelection}><Trash2 size={15} /></Button> : null}
          </div>
          {selectedNode ? (
            <NodeInspector node={selectedNode} onChange={updateSelectedNode} />
          ) : selectedEdgeId ? (
            <div className="wl-graph-selection-summary"><GitBranch size={22} /><strong>依赖连线</strong><p>删除连线前会检查所有任务是否仍然能够到达最终目的。</p></div>
          ) : (
            <div className="wl-graph-selection-summary"><Focus size={22} /><strong>选择一个节点</strong><p>点击节点编辑内容，拖动节点调整视图，连接右侧端口到下一阶段。</p></div>
          )}
        </aside>
      </div>
    </div>
  );
}

function NodeInspector({
  node,
  onChange,
}: {
  node: TaskFlowNode;
  onChange: (attributes: Record<string, unknown>) => void;
}) {
  const entity = node.data.entity;
  if (entity.type === "summary") {
    const attributes = summaryAttributes(entity);
    return (
      <div className="wl-graph-inspector__form">
        <div className="wl-graph-node-kind">FINAL OBJECTIVE</div>
        <FormField label="最终目的标题"><Input value={attributes.title} onChange={(event) => onChange({ title: event.target.value })} /></FormField>
        <p className="wl-graph-inspector__note">最终目的始终由 ELK 布局在最右侧，并且不能创建出边。</p>
      </div>
    );
  }
  const attributes = taskAttributes(entity);
  return (
    <div className="wl-graph-inspector__form">
      <div className="wl-graph-node-kind">TASK NODE // {nodeTitle(entity)}</div>
      <FormField label="任务标题"><Input value={attributes.title} onChange={(event) => onChange({ title: event.target.value })} /></FormField>
      <FormField label="任务说明"><Textarea rows={6} value={attributes.description} onChange={(event) => onChange({ description: event.target.value })} /></FormField>
      <div className="wl-form-grid wl-form-grid--two">
        <FormField label="状态"><Select value={attributes.status} onChange={(event) => onChange({ status: event.target.value as TaskGraphTaskAttributes["status"] })}><option value="not_started">未开始</option><option value="designing">设计中</option><option value="implementing">开发中</option><option value="completed">已完成</option></Select></FormField>
        <FormField label="优先级"><Select value={attributes.priority} onChange={(event) => onChange({ priority: event.target.value as TaskGraphTaskAttributes["priority"] })}><option value="low">低</option><option value="medium">中</option><option value="high">高</option><option value="urgent">紧急</option></Select></FormField>
      </div>
      <div className="wl-field">
        <span className="wl-field__label">关联开发者</span>
        <DeveloperMultiSelect
          value={attributes.assignee_developer_profile_ids}
          onChange={(developerIds) =>
            onChange({ assignee_developer_profile_ids: developerIds })
          }
        />
        <span className="wl-field__hint">搜索并选择最多 20 位开发者，可一次选择多位</span>
      </div>
      <FormField label="计划开始时间" hint="按当前浏览器时区显示；清空表示不设置开始时间">
        <Input
          type="datetime-local"
          step={60}
          value={plannedStartAtToInputValue(attributes.planned_start_at)}
          onChange={(event) =>
            onChange({
              planned_start_at: plannedStartAtFromInputValue(event.target.value),
            })
          }
        />
      </FormField>
      <FormField label="预估时间（分钟）" hint="留空表示尚未估时；超过一小时或一天时会自动换算"><Input type="number" min={0} step={1} value={attributes.estimated_minutes ?? ""} onChange={(event) => { const value = event.target.value; onChange(value === "" ? { estimated_minutes: null, estimate_source: null } : { estimated_minutes: Number(value), estimate_source: "manual" }); }} /></FormField>
    </div>
  );
}

async function loadDraftState(taskId: string) {
  try {
    const record = await taskGraphsApi.getDraft(taskId);
    const preview = await taskGraphsApi.previewDraft(taskId);
    return { record, preview };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
