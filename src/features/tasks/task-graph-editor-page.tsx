import {
  MarkerType,
  useEdgesState,
  useNodesState,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  Focus,
  GitBranch,
  LayoutTemplate,
  LockKeyhole,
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
import {
  deliveryWorkflowApi,
  taskExecutionsApi,
  taskGraphsApi,
  tasksApi,
} from "@/lib/api/services";
import type {
  DeliveryRequestEditLease,
  DeliveryRequestVersion,
  TaskExecutionDocument,
  TaskGraphDocument,
  TaskGraphNodeStatus,
  TaskGraphPriority,
} from "@/lib/api/types";
import { shortId } from "@/lib/utils";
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
import { acquireTaskEditLease } from "./edit-lease";
import {
  createGraphEdge,
  createTaskNode,
  graphToVersionPayload,
  nodeTitle,
  plannedStartAtFromInputValue,
  plannedStartAtToInputValue,
  prepareWorkingGraph,
  summaryAttributes,
  taskAttributes,
  validateTaskGraph,
  validateTaskGraphConnection,
  versionPayloadToGraph,
} from "./task-graph-model";
import {
  shouldFitTaskGraphViewport,
  type TaskGraphInstallReason,
} from "./task-graph-viewport";

type ExecutionInput = {
  status?: TaskGraphNodeStatus;
  priority?: TaskGraphPriority;
  planned_start_at?: string | null;
  assignee_developer_profile_ids?: string[];
};

type LeaseMode = "loading" | "edit" | "view";

export function TaskGraphEditorPage() {
  const { taskId } = useParams({ from: "/authenticated/tasks/$taskId/graph" });
  const router = useRouter();
  const { chromeVisible, toggleChrome } = useShellChrome();
  const queryClient = useQueryClient();
  const task = useQuery({ queryKey: ["task", taskId], queryFn: () => tasksApi.get(taskId) });
  const graph = useQuery({
    queryKey: ["task-graph", taskId],
    queryFn: () => taskGraphsApi.get(taskId),
    staleTime: 30_000,
  });
  const execution = useQuery({
    queryKey: ["task-execution", taskId],
    queryFn: () => taskExecutionsApi.get(taskId),
    staleTime: 10_000,
  });
  const workspace = useQuery({
    queryKey: ["delivery-workspace", taskId],
    queryFn: () => deliveryWorkflowApi.workspace(taskId),
    staleTime: 0,
  });
  const refetchWorkspace = workspace.refetch;
  const workspaceReady = Boolean(workspace.data);
  const occupiedLeaseExpiresAt = workspace.data?.lease?.expires_at;
  const [lease, setLease] = useState<DeliveryRequestEditLease | null>(null);
  const [leaseMode, setLeaseMode] = useState<LeaseMode>("loading");
  const [leaseMessage, setLeaseMessage] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<TaskFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<TaskFlowEdge>([]);
  const [requestTitle, setRequestTitle] = useState("");
  const [requestDescription, setRequestDescription] = useState("");
  const [versionName, setVersionName] = useState("");
  const [versionDescription, setVersionDescription] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectionSourceId, setConnectionSourceId] = useState<string | null>(null);
  const installedVersionId = useRef<string | null>(null);
  const installedRequestId = useRef<string | null>(null);
  const leaving = useRef(false);
  const knownWorkspaceLease = useRef(workspace.data?.lease);
  const flow = useRef<ReactFlowInstance<TaskFlowNode, TaskFlowEdge> | null>(null);
  const leaseStorageKey = `wayline-task-edit-lease:${taskId}`;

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
    knownWorkspaceLease.current = workspace.data?.lease;
  }, [workspace.data?.lease]);

  useEffect(() => {
    if (!task.data || installedRequestId.current === task.data.id) return;
    installedRequestId.current = task.data.id;
    setRequestTitle(task.data.title);
    setRequestDescription(task.data.description);
  }, [task.data]);

  useEffect(() => {
    if (!workspace.data || !graph.data || !execution.data) return;
    if (installedVersionId.current === workspace.data.current.id) return;
    const reason = installedVersionId.current === null ? "initial" : "source-sync";
    const document = prepareWorkingGraph(
      versionPayloadToGraph(
        taskId,
        workspace.data.current.version_payload,
        graph.data,
        execution.data,
      ),
    );
    installedVersionId.current = workspace.data.current.id;
    void installGraph(document, reason);
  }, [execution.data, graph.data, installGraph, taskId, workspace.data]);

  useEffect(() => {
    if (!execution.data) return;
    const executionByRef = new Map(execution.data.nodes.map((node) => [node.node_ref, node]));
    setNodes((current) =>
      current.map((node) => {
        const state = executionByRef.get(node.id);
        if (!state || node.data.entity.type !== "task") return node;
        return {
          ...node,
          data: {
            entity: {
              ...node.data.entity,
              attributes: {
                ...node.data.entity.attributes,
                status: state.status,
                priority: state.priority,
                planned_start_at: state.planned_start_at,
                assignee_developer_profile_ids: state.assignee_developer_profile_ids,
              },
            },
          },
        };
      }),
    );
  }, [execution.data, setNodes]);

  useEffect(() => {
    if (!workspaceReady || leaseMode !== "loading" || leaving.current) return;
    let active = true;
    const acquire = async () => {
      setLeaseMessage(null);
      const storedToken = sessionStorage.getItem(leaseStorageKey);
      try {
        const next = await acquireTaskEditLease(taskId, storedToken);
        if (!active) return;
        sessionStorage.setItem(leaseStorageKey, next.lease_token);
        setLease(next);
        setLeaseMode("edit");
      } catch {
        if (storedToken) sessionStorage.removeItem(leaseStorageKey);
        if (!active) return;
        let holder = knownWorkspaceLease.current;
        try {
          holder = (await refetchWorkspace()).data?.lease ?? holder;
        } catch {
          // Keep the lease information from the initial workspace response.
        }
        if (!active) return;
        setLeaseMessage(
          holder
            ? `工作区正由 ${holder.editor_type} ${shortId(holder.editor_id)} 编辑，租约到期后可重试。`
            : "暂时无法取得编辑租约，请稍后重试。",
        );
        setLeaseMode("view");
      }
    };
    void acquire();
    return () => {
      active = false;
    };
  }, [leaseMode, leaseStorageKey, refetchWorkspace, taskId, workspaceReady]);

  useEffect(() => {
    if (leaseMode !== "view" || !occupiedLeaseExpiresAt) return;
    const expiresAt = new Date(occupiedLeaseExpiresAt).getTime();
    if (Number.isNaN(expiresAt)) return;
    const timer = window.setTimeout(() => {
      setLeaseMode("loading");
    }, Math.max(expiresAt - Date.now() + 250, 250));
    return () => window.clearTimeout(timer);
  }, [leaseMode, occupiedLeaseExpiresAt]);

  useEffect(() => {
    if (!lease) return;
    const timer = window.setInterval(() => {
      void deliveryWorkflowApi
        .renewLease(taskId, lease.lease_token)
        .then(setLease)
        .catch(() => {
          sessionStorage.removeItem(leaseStorageKey);
          setLease(null);
          setLeaseMessage("编辑租约已失效，请重新进入编辑状态后继续保存。");
          setLeaseMode("view");
        });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [lease, leaseStorageKey, taskId]);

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
  const payload = working ? graphToVersionPayload(working) : null;
  const validation = working ? validateTaskGraph(working) : { valid: false };
  const publishValidation = validation;
  const dirty = Boolean(
    payload &&
      workspace.data &&
      JSON.stringify(payload) !== JSON.stringify(workspace.data.current.version_payload),
  );
  const hasVersionMetadata = Boolean(versionName.trim() || versionDescription.trim());
  const hasPendingVersion = dirty || hasVersionMetadata;
  const contentDirty = Boolean(
    task.data &&
      (requestTitle.trim() !== task.data.title || requestDescription !== task.data.description),
  );
  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;
  const connectionSource = nodes.find((node) => node.id === connectionSourceId) ?? null;
  const executionByRef = useMemo(
    () => new Map(execution.data?.nodes.map((node) => [node.node_ref, node]) ?? []),
    [execution.data],
  );
  const connectableTargetIds = useMemo(() => {
    if (!working || !connectionSourceId) return new Set<string>();
    return new Set(
      working.nodes
        .filter((node) => validateTaskGraphConnection(working, connectionSourceId, node.ref).valid)
        .map((node) => node.ref),
    );
  }, [connectionSourceId, working]);

  const saveCurrentVersion = useCallback(async (): Promise<DeliveryRequestVersion> => {
    if (!lease || !workspace.data || !payload) throw new Error("尚未取得有效编辑租约");
    if (!hasPendingVersion) return workspace.data.current;
    return deliveryWorkflowApi.saveVersion(taskId, {
      expected_current_version_id: workspace.data.current.id,
      lease_token: lease.lease_token,
      payload,
      ...(versionName.trim() ? { name: versionName.trim() } : {}),
      description: versionDescription.trim() || "管理员更新共享工作区",
      is_autosaved: false,
    });
  }, [hasPendingVersion, lease, payload, taskId, versionDescription, versionName, workspace.data]);

  const saveVersion = useMutation({
    mutationFn: saveCurrentVersion,
    onSuccess: async (version) => {
      installedVersionId.current = version.id;
      queryClient.setQueryData(["delivery-workspace", taskId], (current: typeof workspace.data) =>
        current ? { ...current, current: version } : current,
      );
      setVersionName("");
      setVersionDescription("");
      toast.success("工作区版本已保存");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["delivery-workspace", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["delivery-versions", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task-execution", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const submitReview = useMutation({
    mutationFn: async () => {
      if (!workspace.data) throw new Error("工作区尚未加载");
      if (!publishValidation.valid) throw new Error(publishValidation.message ?? "任务图尚未完成");
      const candidate = await saveCurrentVersion();
      const change = workspace.data.change;
      if (!change) {
        return deliveryWorkflowApi.createChange(taskId, {
          candidate_version_id: candidate.id,
          expected_published_version_id: workspace.data.published.id,
        });
      }
      if (change.candidate_version_id === candidate.id && change.status === "waiting_review") {
        throw new Error("当前版本已经在等待审批");
      }
      return deliveryWorkflowApi.commandChange(taskId, change.id, {
        action: "replace_candidate",
        expected_lock_version: change.lock_version,
        candidate_version_id: candidate.id,
      });
    },
    onSuccess: async () => {
      setVersionName("");
      setVersionDescription("");
      toast.success("当前版本已提交审批");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["delivery-workspace", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["delivery-changes", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["delivery-versions", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task-execution", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["task", taskId] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateFlowExecution = useCallback(
    (nodeRef: string, input: ExecutionInput) => {
      setNodes((current) =>
        current.map((node) =>
          node.id === nodeRef
            ? {
                ...node,
                data: {
                  entity: {
                    ...node.data.entity,
                    attributes: { ...node.data.entity.attributes, ...input },
                  },
                },
              }
            : node,
        ),
      );
    },
    [setNodes],
  );

  const updateExecution = useMutation({
    mutationFn: ({ nodeRef, input }: { nodeRef: string; input: ExecutionInput }) => {
      const current = queryClient
        .getQueryData<TaskExecutionDocument>(["task-execution", taskId])
        ?.nodes.find((node) => node.node_ref === nodeRef);
      if (!current) throw new Error("请先保存当前结构版本，再设置执行信息");
      return taskExecutionsApi.update(taskId, nodeRef, {
        ...input,
        expected_lock_version: current.lock_version,
      });
    },
    onMutate: async ({ nodeRef, input }) => {
      await queryClient.cancelQueries({ queryKey: ["task-execution", taskId] });
      const previousExecution = queryClient.getQueryData<TaskExecutionDocument>([
        "task-execution",
        taskId,
      ]);
      queryClient.setQueryData<TaskExecutionDocument>(
        ["task-execution", taskId],
        (current) => current && {
          ...current,
          nodes: current.nodes.map((node) =>
            node.node_ref === nodeRef
              ? { ...node, ...input, updated_at: new Date().toISOString() }
              : node,
          ),
        },
      );
      updateFlowExecution(nodeRef, input);
      return { previousExecution };
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<TaskExecutionDocument>(
        ["task-execution", taskId],
        (current) => current && {
          ...current,
          nodes: current.nodes.map((node) =>
            node.node_ref === updated.node_ref ? updated : node,
          ),
        },
      );
      updateFlowExecution(updated.node_ref, {
        status: updated.status,
        priority: updated.priority,
        planned_start_at: updated.planned_start_at,
        assignee_developer_profile_ids: updated.assignee_developer_profile_ids,
      });
      toast.success("执行信息已更新");
    },
    onError: (error: Error, variables, context) => {
      if (context?.previousExecution) {
        queryClient.setQueryData(
          ["task-execution", taskId],
          context.previousExecution,
        );
        const previous = context.previousExecution.nodes.find(
          (node) => node.node_ref === variables.nodeRef,
        );
        if (previous) {
          updateFlowExecution(previous.node_ref, {
            status: previous.status,
            priority: previous.priority,
            planned_start_at: previous.planned_start_at,
            assignee_developer_profile_ids: previous.assignee_developer_profile_ids,
          });
        }
      }
      toast.error(error.message);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["task-execution", taskId] }),
  });

  const updateContent = useMutation({
    mutationFn: () => {
      if (!task.data) throw new Error("需求信息尚未加载");
      const title = requestTitle.trim();
      if (!title) throw new Error("需求标题不能为空");
      return tasksApi.updateContent(taskId, {
        title,
        description: requestDescription,
        expected_lock_version: task.data.lock_version,
      });
    },
    onSuccess: async (updated) => {
      setRequestTitle(updated.title);
      setRequestDescription(updated.description);
      queryClient.setQueryData(["task", taskId], updated);
      toast.success("需求信息已保存");
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const releaseAndLeave = useCallback(async () => {
    leaving.current = true;
    if (lease) {
      try {
        await deliveryWorkflowApi.releaseLease(taskId, lease.lease_token);
      } catch {
        // The short lease will expire if release races with navigation.
      }
      sessionStorage.removeItem(leaseStorageKey);
      setLease(null);
    }
    await router.navigate({ to: "/tasks/$taskId", params: { taskId } });
  }, [lease, leaseStorageKey, router, taskId]);

  const relayout = useCallback(async () => {
    if (working) await installGraph(working, "relayout");
  }, [installGraph, working]);

  const addTask = useCallback(() => {
    if (!working || !lease) return;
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
  }, [edges, lease, nodes, selectedNode, setEdges, setNodes, working]);

  const connectNodes = useCallback(
    (source: string, target: string): boolean => {
      if (!working || !lease) return false;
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
    [lease, setEdges, working],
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
    if (connectionSourceId) return setConnectionSourceId(null);
    if (!selectedNode || selectedNode.data.entity.type === "summary" || !lease) return;
    setConnectionSourceId(selectedNode.id);
    setSelectedEdgeId(null);
  }, [connectionSourceId, lease, selectedNode]);

  const deleteSelection = useCallback(() => {
    if (!working || !lease) return;
    setConnectionSourceId(null);
    if (selectedEdgeId) {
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
  }, [edges, lease, nodes, selectedEdgeId, selectedNode, setEdges, setNodes, working]);

  const updateSelectedNode = useCallback(
    (attributes: Record<string, unknown>) => {
      if (!selectedNodeId || !lease) return;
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
    [lease, selectedNodeId, setNodes],
  );

  const retryLease = useCallback(() => {
    setLeaseMessage(null);
    setLeaseMode("loading");
  }, []);

  if (task.isLoading || graph.isLoading || execution.isLoading || workspace.isLoading) {
    return <div className="wl-centered-state"><div className="wl-pulse-ring" /><p>正在装载共享工作区…</p></div>;
  }
  if (task.error || graph.error || execution.error || workspace.error || !task.data || !graph.data || !execution.data || !workspace.data) {
    const error = task.error ?? graph.error ?? execution.error ?? workspace.error;
    return (
      <div className="wl-centered-state">
        <div className="wl-error-code">GRAPH</div><h1>无法打开图编辑器</h1>
        <p>{error instanceof Error ? error.message : "任务图不可用"}</p>
        <Button asChild variant="secondary"><Link to="/tasks/$taskId" params={{ taskId }}>返回任务</Link></Button>
      </div>
    );
  }
  if (leaseMode === "loading") {
    return <div className="wl-centered-state"><div className="wl-pulse-ring" /><p>正在确认工作区编辑权限…</p></div>;
  }

  const busy =
    saveVersion.isPending ||
    submitReview.isPending ||
    updateExecution.isPending ||
    updateContent.isPending;
  return (
    <div className="wl-graph-editor-page">
      <div className="wl-detail-nav">
        <Button variant="ghost" onClick={() => void releaseAndLeave()}><ArrowLeft size={16} />结束编辑并返回</Button>
        <span>SHARED WORKSPACE // {taskId}</span>
      </div>
      <header className="wl-graph-editor-header">
        <div>
          <div className="wl-eyebrow">04 / DELIVERY / VERSION WORKSPACE</div>
          <h1>{requestTitle || task.data?.title || "任务图编辑器"}</h1>
          <p>需求信息独立保存；任务图保存为不可变版本，提交后由用户与管理员共同确认。</p>
        </div>
        <div className="wl-graph-editor-status">
          <span>CURRENT {shortId(workspace.data.current.id)}</span>
          <span>PUBLISHED {shortId(workspace.data.published.id)}</span>
          <strong className={publishValidation.valid ? "is-valid" : "is-invalid"}>{publishValidation.valid ? "READY FOR REVIEW" : "DRAFT ALLOWED"}</strong>
          {hasPendingVersion ? <em className="is-unsaved">UNSAVED VERSION</em> : null}
          {lease ? <em>LEASE ACTIVE</em> : <em className="is-unsaved">READ ONLY</em>}
        </div>
      </header>
      {leaseMessage ? <div className="wl-graph-lease"><LockKeyhole size={15} /><span>{leaseMessage}</span><Button size="sm" variant="ghost" onClick={retryLease}>重试获取租约</Button></div> : null}
      <div className="wl-graph-toolbar">
        <Button onClick={addTask} disabled={busy || !lease}><Plus size={16} />添加前置任务</Button>
        <Button variant="secondary" onClick={toggleConnectionMode} disabled={busy || !lease || (!connectionSourceId && (!selectedNode || selectedNode.data.entity.type === "summary"))}>
          <GitBranch size={16} />{connectionSourceId ? "取消连线" : "添加连线"}
        </Button>
        {connectionSource ? <span className="wl-graph-connection-hint">{nodeTitle(connectionSource.data.entity)} → 请选择后续节点 <kbd>ESC</kbd></span> : null}
        <Button variant="secondary" onClick={() => void relayout()} disabled={busy}><LayoutTemplate size={16} />自动布局</Button>
        <Button variant="ghost" onClick={() => void flow.current?.fitView({ padding: 0.2, duration: 320 })}><Focus size={16} />定位全图</Button>
        <Button variant="ghost" onClick={toggleChrome}>{chromeVisible ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}{chromeVisible ? "沉浸视图" : "显示导航"}</Button>
        <span className="wl-graph-toolbar__spacer" />
        <Button variant="secondary" onClick={() => saveVersion.mutate()} disabled={busy || !lease || !hasPendingVersion}><Save size={16} />保存版本</Button>
        <Button title="保存当前内容并提交双方审批" onClick={() => submitReview.mutate()} disabled={busy || !lease || !publishValidation.valid || (!hasPendingVersion && workspace.data.change?.candidate_version_id === workspace.data.current.id)}><Send size={16} />提交审批</Button>
      </div>
      {!publishValidation.valid ? <div className="wl-graph-validation"><GitBranch size={15} /><span>{publishValidation.message ?? "当前内容可保存，但提交审批前需要补完整。"}</span></div> : null}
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
          editable={Boolean(lease)}
        />
        <aside className="wl-graph-inspector">
          <div className="wl-graph-inspector__head">
            <span>{selectedNode ? "NODE INSPECTOR" : selectedEdgeId ? "EDGE INSPECTOR" : "REQUEST INSPECTOR"}</span>
            {(selectedNode || selectedEdgeId) && lease ? <Button variant="danger" size="icon" title="删除所选元素" onClick={deleteSelection}><Trash2 size={15} /></Button> : null}
          </div>
          {selectedNode ? (
            <NodeInspector
              node={selectedNode}
              editable={Boolean(lease)}
              executionAvailable={executionByRef.has(selectedNode.id)}
              executionBusy={updateExecution.isPending}
              onContractChange={updateSelectedNode}
              onExecutionChange={(input) => updateExecution.mutate({ nodeRef: selectedNode.id, input })}
            />
          ) : selectedEdgeId ? (
            <div className="wl-graph-selection-summary"><GitBranch size={22} /><strong>依赖连线</strong><p>连线随下一个 Version 保存，提交审批后才会进入正式任务图。</p></div>
          ) : (
            <RequestInspector
              title={requestTitle}
              description={requestDescription}
              versionName={versionName}
              versionDescription={versionDescription}
              versionEditable={Boolean(lease)}
              contentDirty={contentDirty}
              contentBusy={updateContent.isPending}
              onTitleChange={setRequestTitle}
              onDescriptionChange={setRequestDescription}
              onVersionNameChange={setVersionName}
              onVersionDescriptionChange={setVersionDescription}
              onSaveContent={() => updateContent.mutate()}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function RequestInspector({
  title,
  description,
  versionName,
  versionDescription,
  versionEditable,
  contentDirty,
  contentBusy,
  onTitleChange,
  onDescriptionChange,
  onVersionNameChange,
  onVersionDescriptionChange,
  onSaveContent,
}: {
  title: string;
  description: string;
  versionName: string;
  versionDescription: string;
  versionEditable: boolean;
  contentDirty: boolean;
  contentBusy: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onVersionNameChange: (value: string) => void;
  onVersionDescriptionChange: (value: string) => void;
  onSaveContent: () => void;
}) {
  return (
    <div className="wl-graph-inspector__form">
      <FormField label="需求标题"><Input value={title} maxLength={255} onChange={(event) => onTitleChange(event.target.value)} /></FormField>
      <FormField label="需求描述"><Textarea rows={10} maxLength={20_000} value={description} onChange={(event) => onDescriptionChange(event.target.value)} /></FormField>
      <Button variant="secondary" disabled={!contentDirty || contentBusy || !title.trim()} onClick={onSaveContent}><Save size={15} />{contentBusy ? "正在保存…" : "保存需求信息"}</Button>
      <p className="wl-graph-inspector__note">标题和描述独立保存，不进入任务图 Version 或审批。</p>
      <div className="wl-graph-inspector__divider">NEXT VERSION // OPTIONAL</div>
      <FormField label="版本名称"><Input maxLength={255} value={versionName} disabled={!versionEditable} onChange={(event) => onVersionNameChange(event.target.value)} placeholder="例如：登录流程第一版" /></FormField>
      <FormField label="版本说明"><Textarea rows={4} maxLength={20_000} value={versionDescription} disabled={!versionEditable} onChange={(event) => onVersionDescriptionChange(event.target.value)} placeholder="说明本次任务图的主要变化" /></FormField>
    </div>
  );
}

function NodeInspector({
  node,
  editable,
  executionAvailable,
  executionBusy,
  onContractChange,
  onExecutionChange,
}: {
  node: TaskFlowNode;
  editable: boolean;
  executionAvailable: boolean;
  executionBusy: boolean;
  onContractChange: (attributes: Record<string, unknown>) => void;
  onExecutionChange: (input: ExecutionInput) => void;
}) {
  const entity = node.data.entity;
  if (entity.type === "summary") {
    const attributes = summaryAttributes(entity);
    return (
      <div className="wl-graph-inspector__form">
        <div className="wl-graph-node-kind">FINAL OBJECTIVE</div>
        <FormField label="最终目的标题"><Input value={attributes.title} disabled={!editable} onChange={(event) => onContractChange({ title: event.target.value })} /></FormField>
        <p className="wl-graph-inspector__note">最终目的必须是唯一汇聚点，不能创建出边。</p>
      </div>
    );
  }
  const attributes = taskAttributes(entity);
  const executionDisabled = !executionAvailable || executionBusy;
  return (
    <div className="wl-graph-inspector__form">
      <div className="wl-graph-node-kind">TASK NODE // {nodeTitle(entity)}</div>
      <FormField label="任务标题"><Input value={attributes.title} disabled={!editable} onChange={(event) => onContractChange({ title: event.target.value })} /></FormField>
      <FormField label="任务说明"><Textarea rows={5} value={attributes.description} disabled={!editable} onChange={(event) => onContractChange({ description: event.target.value })} /></FormField>
      <FormField label="预估时间（分钟）" hint="属于 Version 内容，审批发布后生效">
        <Input type="number" min={0} step={1} disabled={!editable} value={attributes.estimated_minutes ?? ""} onChange={(event) => { const value = event.target.value; onContractChange(value === "" ? { estimated_minutes: null, estimate_source: null } : { estimated_minutes: Number(value), estimate_source: "manual" }); }} />
      </FormField>
      <div className="wl-graph-inspector__divider">EXECUTION // IMMEDIATE</div>
      {!executionAvailable ? <p className="wl-graph-inspector__note">先保存当前结构版本即可设置执行状态、负责人和排期，无需等待审批发布。</p> : null}
      <div className="wl-form-grid wl-form-grid--two">
        <FormField label="状态"><Select value={attributes.status} disabled={executionDisabled} onChange={(event) => onExecutionChange({ status: event.target.value as TaskGraphNodeStatus })}><option value="not_started">未开始</option><option value="designing">设计中</option><option value="implementing">开发中</option><option value="completed">已完成</option></Select></FormField>
        <FormField label="优先级"><Select value={attributes.priority} disabled={executionDisabled} onChange={(event) => onExecutionChange({ priority: event.target.value as TaskGraphPriority })}><option value="low">低</option><option value="medium">中</option><option value="high">高</option><option value="urgent">紧急</option></Select></FormField>
      </div>
      <div className="wl-field">
        <span className="wl-field__label">关联开发者</span>
        <DeveloperMultiSelect value={attributes.assignee_developer_profile_ids} disabled={executionDisabled} onChange={(ids) => onExecutionChange({ assignee_developer_profile_ids: ids })} />
      </div>
      <FormField label="计划开始时间" hint="执行字段保存后立即生效">
        <Input type="datetime-local" step={60} disabled={executionDisabled} value={plannedStartAtToInputValue(attributes.planned_start_at)} onChange={(event) => onExecutionChange({ planned_start_at: plannedStartAtFromInputValue(event.target.value) })} />
      </FormField>
    </div>
  );
}
