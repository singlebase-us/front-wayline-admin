import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileClock,
  Fingerprint,
  GitCompareArrows,
  History,
  Network,
  ScanSearch,
  Pencil,
  PencilRuler,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import {
  deliveryWorkflowApi,
  taskExecutionsApi,
  taskGraphsApi,
  tasksApi,
} from "@/lib/api/services";
import type {
  DeliveryRequestChange,
  DeliveryRequestVersionSummary,
  DeliveryRequestVersionDiff,
  DeliveryRequestVersionPayload,
  DeliveryRequestWorkspace,
  DeliveryStatus,
} from "@/lib/api/types";
import { formatDate, shortId } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { servicePointKeys } from "../service-points/service-points";
import { TaskServicePoints } from "../service-points/task-service-points";
import { TaskGraphViewer } from "./task-graph-canvas";
import { hydrateGraphExecution } from "./task-graph-model";
import {
  buildTaskGraphApprovalPreview,
  type TaskGraphNodeDiffField,
  type TaskGraphNodeVisualChange,
} from "./task-graph-preview";

export function TaskDetailPage() {
  const { taskId } = useParams({ from: "/authenticated/tasks/$taskId" });
  const client = useQueryClient();
  const adminId = useAuthStore((state) => state.user?.id);
  const task = useQuery({ queryKey: ["task", taskId], queryFn: () => tasksApi.get(taskId) });
  const graph = useQuery({ queryKey: ["task-graph", taskId], queryFn: () => taskGraphsApi.get(taskId), retry: false });
  const execution = useQuery({ queryKey: ["task-execution", taskId], queryFn: () => taskExecutionsApi.get(taskId), retry: false });
  const workspace = useQuery({ queryKey: ["delivery-workspace", taskId], queryFn: () => deliveryWorkflowApi.workspace(taskId) });
  const page = useCursorPagination(taskId);
  const versions = useQuery({
    queryKey: ["delivery-versions", taskId, page.cursor],
    queryFn: () => deliveryWorkflowApi.listVersions(taskId, { limit: 20, cursor: page.cursor }),
  });
  const [diffVersion, setDiffVersion] = useState<DeliveryRequestVersionSummary | null>(null);
  const [restoreVersion, setRestoreVersion] = useState<DeliveryRequestVersionSummary | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [contentOpen, setContentOpen] = useState(false);
  const [contentTitle, setContentTitle] = useState("");
  const [contentDescription, setContentDescription] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewNodeRef, setPreviewNodeRef] = useState<string | null>(null);
  const versionDiff = useQuery({
    queryKey: ["delivery-version-diff", taskId, workspace.data?.published.id, diffVersion?.id],
    queryFn: () => deliveryWorkflowApi.diffVersions(taskId, workspace.data!.published.id, diffVersion!.id),
    enabled: Boolean(workspace.data && diffVersion),
  });
  const changeDetail = useQuery({
    queryKey: ["delivery-change", taskId, workspace.data?.change?.id],
    queryFn: () => deliveryWorkflowApi.getChange(taskId, workspace.data!.change!.id),
    enabled: Boolean(workspace.data?.change),
  });
  const runtimeGraph = useMemo(
    () => graph.data && execution.data
      ? hydrateGraphExecution(graph.data, execution.data)
      : null,
    [execution.data, graph.data],
  );
  const approvalPreview = useMemo(() => {
    if (!graph.data || !changeDetail.data?.diff) return null;
    const preview = buildTaskGraphApprovalPreview(graph.data, changeDetail.data.diff);
    return {
      ...preview,
      graph: execution.data ? hydrateGraphExecution(preview.graph, execution.data) : preview.graph,
    };
  }, [changeDetail.data, execution.data, graph.data]);

  const updateStatus = useMutation({
    mutationFn: (status: DeliveryStatus) => {
      if (!task.data) throw new Error("需求信息尚未加载");
      return tasksApi.updateStatus(taskId, status, task.data.lock_version);
    },
    onSuccess: async (updated) => {
      client.setQueryData(["task", taskId], updated);
      toast.success(`交付状态已切换为${deliveryStatusLabel(updated.status)}`);
      await client.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const updateContent = useMutation({
    mutationFn: () => {
      if (!task.data) throw new Error("需求信息尚未加载");
      const title = contentTitle.trim();
      if (!title) throw new Error("需求标题不能为空");
      return tasksApi.updateContent(taskId, {
        title,
        description: contentDescription,
        expected_lock_version: task.data.lock_version,
      });
    },
    onSuccess: async (updated) => {
      client.setQueryData(["task", taskId], updated);
      setContentOpen(false);
      toast.success("需求信息已保存");
      await client.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const commandChange = useMutation({
    mutationFn: ({ change, action, feedbackText }: { change: DeliveryRequestChange; action: "confirm" | "request_changes" | "withdraw"; feedbackText?: string }) =>
      deliveryWorkflowApi.commandChange(
        taskId,
        change.id,
        action === "confirm"
          ? { action, expected_lock_version: change.lock_version, candidate_version_id: change.candidate_version_id }
          : action === "request_changes"
            ? { action, expected_lock_version: change.lock_version, feedback: feedbackText!.trim() }
            : { action, expected_lock_version: change.lock_version },
      ),
    onSuccess: async (change) => {
      setFeedbackOpen(false);
      setFeedback("");
      toast.success(change.status === "applied" ? "双方已确认，候选版本已发布" : "审批状态已更新");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["delivery-workspace", taskId] }),
        client.invalidateQueries({ queryKey: ["delivery-change", taskId] }),
        client.invalidateQueries({ queryKey: ["delivery-changes", taskId] }),
        client.invalidateQueries({ queryKey: ["task", taskId] }),
        client.invalidateQueries({ queryKey: ["task-graph", taskId] }),
        client.invalidateQueries({ queryKey: ["task-execution", taskId] }),
        client.invalidateQueries({ queryKey: servicePointKeys.usage(taskId) }),
        client.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const restore = useMutation({
    mutationFn: async (version: DeliveryRequestVersionSummary) => {
      if (!workspace.data) throw new Error("工作区尚未加载");
      const lease = await deliveryWorkflowApi.acquireLease(taskId);
      try {
        return await deliveryWorkflowApi.restoreVersion(taskId, version.id, {
          expected_current_version_id: workspace.data.current.id,
          lease_token: lease.lease_token,
        });
      } finally {
        try {
          await deliveryWorkflowApi.releaseLease(taskId, lease.lease_token);
        } catch {
          // Lease expiry is the final fallback.
        }
      }
    },
    onSuccess: async () => {
      setRestoreVersion(null);
      toast.success("历史内容已复制为新的当前版本");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["delivery-workspace", taskId] }),
        client.invalidateQueries({ queryKey: ["delivery-versions", taskId] }),
        client.invalidateQueries({ queryKey: ["task-execution", taskId] }),
        client.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const columns: ColumnDef<DeliveryRequestVersionSummary>[] = [
    {
      header: "版本",
      cell: ({ row }) => (
        <div className="wl-version-cell">
          <strong>{row.original.name || shortId(row.original.id)}</strong>
          <span>{versionMarkers(row.original, workspace.data)}</span>
        </div>
      ),
    },
    { header: "版本说明", cell: ({ row }) => <span className="wl-clamp" title={row.original.description ?? ""}>{row.original.description ?? (row.original.is_autosaved ? "自动保存" : "—")}</span> },
    { header: "创建者", cell: ({ row }) => <span className="wl-revision">{row.original.created_by_type.toUpperCase()} {row.original.created_by_id ? shortId(row.original.created_by_id) : "SYSTEM"}</span> },
    { header: "创建时间", cell: ({ row }) => formatDate(row.original.created_at) },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <div className="wl-row-actions">
          <Button variant="ghost" size="icon" title="与已发布版本比较" onClick={() => setDiffVersion(row.original)}><GitCompareArrows size={16} /></Button>
          <Button variant="ghost" size="icon" title="恢复为新的当前版本" disabled={row.original.id === workspace.data?.current.id} onClick={() => setRestoreVersion(row.original)}><RotateCcw size={16} /></Button>
        </div>
      ),
    },
  ];

  if (task.isLoading) return <div className="wl-centered-state"><div className="wl-pulse-ring" /><p>正在读取任务快照…</p></div>;
  if (task.error || !task.data) return <div className="wl-centered-state"><div className="wl-error-code">ERR</div><h1>无法读取任务</h1><p>{task.error instanceof Error ? task.error.message : "任务不存在"}</p><Button asChild variant="secondary"><Link to="/tasks">返回任务列表</Link></Button></div>;

  const change = workspace.data?.change ?? null;
  const openContentEditor = () => {
    setContentTitle(task.data.title);
    setContentDescription(task.data.description);
    setContentOpen(true);
  };
  const openApprovalPreview = () => {
    if (!approvalPreview) return;
    setPreviewNodeRef(
      Object.keys(approvalPreview.changes.nodes).find(
        (ref) => approvalPreview.changes.nodes[ref]?.kind === "updated",
      ) ?? Object.keys(approvalPreview.changes.nodes)[0] ?? null,
    );
    setPreviewOpen(true);
  };
  return (
    <>
      <div className="wl-detail-nav"><Button asChild variant="ghost"><Link to="/tasks"><ArrowLeft size={16} /> 返回任务列表</Link></Button><span>DELIVERY_REQUEST // {task.data.id}</span></div>
      <header className="wl-detail-hero">
        <div><div className="wl-eyebrow">04 / DELIVERY / CURRENT REQUEST</div><h1>{task.data.title}</h1><div className="wl-detail-status"><StatusBadge status={task.data.status} />{task.data.current_version_id !== task.data.published_version_id ? <span>UNPUBLISHED WORKSPACE</span> : <span>WORKSPACE SYNCED</span>}</div></div>
        <div className="wl-detail-hero__actions"><label className="wl-status-control"><span>DELIVERY STATUS</span><Select aria-label="交付状态" value={task.data.status} disabled={updateStatus.isPending} onChange={(event) => updateStatus.mutate(event.target.value as DeliveryStatus)}><option value="planning">规划中</option><option value="developing">开发中</option><option value="completed">已完成</option></Select></label><Button variant="secondary" onClick={openContentEditor}><Pencil size={16} />编辑需求信息</Button></div>
      </header>
      <section className="wl-detail-grid">
        <article className="wl-panel wl-description-panel"><div className="wl-panel__marker">DISPLAY CONTENT</div><h2>需求说明</h2><p>{task.data.description || "暂无描述"}</p></article>
        <aside className="wl-panel wl-meta-panel"><div className="wl-panel__marker">ENTITY METADATA</div><dl><div><dt><Network size={15} />组织</dt><dd>{task.data.organization_id}</dd></div><div><dt><Fingerprint size={15} />分组</dt><dd>{task.data.task_group_id}</dd></div><div><dt><FileClock size={15} />创建时间</dt><dd>{formatDate(task.data.created_at)}</dd></div><div><dt>PUBLISHED</dt><dd>{shortId(task.data.published_version_id)}</dd></div></dl></aside>
      </section>

      <div className="wl-section-title"><div><span>DUAL CONFIRMATION</span><h2>版本审批</h2></div><small>{change ? changeStatusLabel(change.status) : "当前没有开放审批"}</small></div>
      <WorkflowPanel
        change={change}
        diff={changeDetail.data?.diff}
        loading={workspace.isLoading || changeDetail.isLoading}
        adminId={adminId}
        busy={commandChange.isPending}
        onConfirm={() => change && commandChange.mutate({ change, action: "confirm" })}
        onRequestChanges={() => setFeedbackOpen(true)}
        onWithdraw={() => change && commandChange.mutate({ change, action: "withdraw" })}
        onPreview={approvalPreview ? openApprovalPreview : undefined}
      />

      <div className="wl-section-title wl-section-title--graph"><div><span>DELIVERY TECH TREE</span><h2>正式任务图</h2></div><div className="wl-graph-section-actions"><small>{graph.data ? `${graph.data.nodes.length} NODES / ${graph.data.edges.length} LINKS / ${shortId(graph.data.published_version_id)}` : "GRAPH CHANNEL"}</small><Button asChild size="sm"><Link to="/tasks/$taskId/graph" params={{ taskId }}><PencilRuler size={15} />打开共享编辑器</Link></Button></div></div>
      <section className="wl-panel wl-graph-viewer-panel"><div className="wl-panel__marker">PUBLISHED GRAPH VIEW</div>{graph.isLoading || execution.isLoading ? <div className="wl-graph-loading">正在读取任务图…</div> : runtimeGraph ? <TaskGraphViewer graph={runtimeGraph} /> : <div className="wl-graph-empty"><Network size={24} /><strong>任务图读取失败</strong><span>{graph.error instanceof Error ? graph.error.message : execution.error instanceof Error ? execution.error.message : "任务图暂不可用"}</span></div>}</section>

      <TaskServicePoints taskId={taskId} graph={graph.data} />

      <div className="wl-section-title"><div><span>IMMUTABLE HISTORY</span><h2>版本历史</h2></div><small>保存、比较并恢复任务图快照</small></div>
      <DataTable data={versions.data?.items ?? []} columns={columns} loading={versions.isLoading || versions.isFetching} error={versions.error instanceof Error ? versions.error.message : undefined} hasPrevious={page.hasPrevious} hasNext={Boolean(versions.data?.next_cursor)} onPrevious={page.previous} onNext={() => versions.data?.next_cursor && page.next(versions.data.next_cursor)} />

      <Dialog open={Boolean(diffVersion)} onOpenChange={(open) => !open && setDiffVersion(null)} wide title="版本差异" description={diffVersion ? `已发布版本 → ${diffVersion.name || shortId(diffVersion.id)}` : undefined}>
        {versionDiff.isLoading ? <div className="wl-table-state">正在计算版本差异…</div> : versionDiff.data ? <VersionDiffView diff={versionDiff.data} /> : <div className="wl-table-state wl-table-state--error">{versionDiff.error instanceof Error ? versionDiff.error.message : "无法读取差异"}</div>}
      </Dialog>
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen} graphPreview title="预览审批内容" description={change ? `正式版本 ${shortId(change.baseline_version_id)} → 候选版本 ${shortId(change.candidate_version_id)}` : undefined}>
        {approvalPreview ? (
          <ApprovalPreview
            preview={approvalPreview}
            selectedNodeRef={previewNodeRef}
            onNodeSelect={setPreviewNodeRef}
          />
        ) : (
          <div className="wl-table-state">正在生成审批预览…</div>
        )}
      </Dialog>
      <Dialog open={Boolean(restoreVersion)} onOpenChange={(open) => !open && setRestoreVersion(null)} title="恢复历史版本" description="历史任务图会复制成新的当前版本，不会删除后续历史。" footer={<><Button variant="ghost" onClick={() => setRestoreVersion(null)}>取消</Button><Button onClick={() => restoreVersion && restore.mutate(restoreVersion)} disabled={restore.isPending}><RotateCcw size={15} />{restore.isPending ? "正在恢复…" : "创建恢复版本"}</Button></>}><div className="wl-warning-box"><History size={22} /><span>恢复后仍需重新提交审批，才会更新正式任务图。</span></div></Dialog>
      <Dialog open={contentOpen} onOpenChange={setContentOpen} title="编辑需求信息" description="标题和描述会直接更新，不进入任务图版本或审批。" footer={<><Button variant="ghost" onClick={() => setContentOpen(false)}>取消</Button><Button disabled={!contentTitle.trim() || updateContent.isPending} onClick={() => updateContent.mutate()}><Pencil size={15} />{updateContent.isPending ? "正在保存…" : "保存需求信息"}</Button></>}><div className="wl-form-grid"><FormField label="需求标题"><Input value={contentTitle} maxLength={255} onChange={(event) => setContentTitle(event.target.value)} /></FormField><FormField label="需求描述"><Textarea rows={7} maxLength={20_000} value={contentDescription} onChange={(event) => setContentDescription(event.target.value)} /></FormField></div></Dialog>
      <Dialog open={feedbackOpen} onOpenChange={setFeedbackOpen} title="要求修改候选版本" description="双方已有的确认会被清除，审批进入要求修改状态。" footer={<><Button variant="ghost" onClick={() => setFeedbackOpen(false)}>取消</Button><Button variant="danger" disabled={!feedback.trim() || commandChange.isPending} onClick={() => change && commandChange.mutate({ change, action: "request_changes", feedbackText: feedback })}><X size={15} />提交修改意见</Button></>}><Textarea rows={6} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="说明需要调整的任务图内容" /></Dialog>
    </>
  );
}

function WorkflowPanel({
  change,
  diff,
  loading,
  adminId,
  busy,
  onConfirm,
  onRequestChanges,
  onWithdraw,
  onPreview,
}: {
  change: DeliveryRequestChange | null;
  diff?: DeliveryRequestVersionDiff;
  loading: boolean;
  adminId?: string;
  busy: boolean;
  onConfirm: () => void;
  onRequestChanges: () => void;
  onWithdraw: () => void;
  onPreview?: () => void;
}) {
  if (loading) return <section className="wl-panel wl-workflow-panel"><div className="wl-table-state">正在同步审批状态…</div></section>;
  if (!change) return <section className="wl-panel wl-workflow-panel wl-workflow-panel--empty"><CheckCircle2 size={24} /><div><strong>没有开放审批</strong><p>在共享编辑器保存完整版本后，可以提交用户与管理员双方确认。</p></div></section>;
  const canConfirm = change.status === "waiting_review" && change.admin_confirmed_version_id !== change.candidate_version_id;
  const canAct = change.status === "waiting_review" || change.status === "changes_requested";
  const canWithdraw = canAct && change.created_by_type === "admin" && change.created_by_id === adminId;
  return (
    <section className="wl-panel wl-workflow-panel">
      <div className="wl-panel__marker">CHANGE // {change.status.toUpperCase()}</div>
      <div className="wl-workflow-summary">
        <div><span>CANDIDATE</span><strong>{shortId(change.candidate_version_id)}</strong></div>
        <div><span>USER CONFIRM</span><strong className={change.user_confirmed_version_id === change.candidate_version_id ? "is-ok" : ""}>{change.user_confirmed_version_id === change.candidate_version_id ? "CONFIRMED" : "WAITING"}</strong></div>
        <div><span>ADMIN CONFIRM</span><strong className={change.admin_confirmed_version_id === change.candidate_version_id ? "is-ok" : ""}>{change.admin_confirmed_version_id === change.candidate_version_id ? "CONFIRMED" : "WAITING"}</strong></div>
        <div><span>CHANGES</span><strong>{diff ? `${diff.nodes.added.length + diff.nodes.removed.length + diff.nodes.updated.length} NODES / ${diff.edges.added.length + diff.edges.removed.length + diff.edges.updated.length} EDGES` : "—"}</strong></div>
      </div>
      {change.feedback ? <div className="wl-workflow-feedback"><span>修改意见</span><p>{change.feedback}</p></div> : null}
      {onPreview || canAct ? <div className="wl-workflow-actions">{onPreview ? <Button variant="secondary" onClick={onPreview}><ScanSearch size={15} />预览审批内容</Button> : null}{canAct ? <><Button onClick={onConfirm} disabled={!canConfirm || busy}><Check size={15} />确认候选版本</Button><Button variant="secondary" onClick={onRequestChanges} disabled={busy}><Send size={15} />要求修改</Button>{canWithdraw ? <Button variant="ghost" onClick={onWithdraw} disabled={busy}>撤回审批</Button> : null}</> : null}</div> : null}
    </section>
  );
}

function ApprovalPreview({
  preview,
  selectedNodeRef,
  onNodeSelect,
}: {
  preview: ReturnType<typeof buildTaskGraphApprovalPreview>;
  selectedNodeRef: string | null;
  onNodeSelect: (nodeRef: string) => void;
}) {
  const nodeChange = selectedNodeRef ? preview.changes.nodes[selectedNodeRef] : undefined;
  const changedNodeCount = Object.keys(preview.changes.nodes).length;
  const changedEdgeCount = Object.keys(preview.changes.edges).length;
  return (
    <div className="wl-approval-preview">
      <div className="wl-approval-preview__toolbar">
        <div className="wl-approval-preview__legend">
          <span className="is-added"><i />新增</span>
          <span className="is-removed"><i />删除</span>
          <span className="is-updated"><i />修改后的值</span>
        </div>
        <strong>{changedNodeCount} 个节点变化 / {changedEdgeCount} 条连线变化</strong>
      </div>
      <div className="wl-approval-preview__layout">
        <TaskGraphViewer
          graph={preview.graph}
          changes={preview.changes}
          onNodeSelect={onNodeSelect}
          preview
        />
        <ApprovalNodeDiff change={nodeChange} />
      </div>
    </div>
  );
}

function ApprovalNodeDiff({ change }: { change?: TaskGraphNodeVisualChange }) {
  if (!change) {
    return <aside className="wl-approval-preview__inspector"><div className="wl-graph-selection-summary"><ScanSearch size={22} /><strong>选择变化节点</strong><p>点击图中的彩色节点，查看本次审批涉及的具体字段和值。</p></div></aside>;
  }
  return (
    <aside className="wl-approval-preview__inspector">
      <div className="wl-approval-preview__inspector-head">
        <span>{change.kind === "added" ? "ADDED NODE" : change.kind === "removed" ? "REMOVED NODE" : "UPDATED NODE"}</span>
        <strong>{change.after?.ref ?? change.before?.ref}</strong>
      </div>
      <div className="wl-approval-preview__fields">
        {change.changedFields.map((field) => (
          <div key={field} className={`is-${change.kind}`}>
            <span>{nodeDiffFieldLabel(field)}</span>
            {change.kind === "updated" ? (
              <div className="wl-approval-preview__value-change">
                <del>{formatNodeDiffValue(change.before, field)}</del>
                <strong>{formatNodeDiffValue(change.after, field)}</strong>
              </div>
            ) : (
              <strong>{formatNodeDiffValue(change.after ?? change.before, field)}</strong>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}

function nodeDiffFieldLabel(field: TaskGraphNodeDiffField): string {
  return {
    type: "节点类型",
    title: "标题",
    description: "描述",
    estimated_minutes: "预估时间",
    estimate_source: "预估来源",
  }[field];
}

function formatNodeDiffValue(
  node: DeliveryRequestVersionPayload["graph"]["nodes"][number] | undefined,
  field: TaskGraphNodeDiffField,
): string {
  if (!node) return "—";
  const value = nodeDiffFieldValue(node, field);
  if (field === "estimated_minutes") return typeof value === "number" ? `${value} 分钟` : "未设置";
  if (field === "estimate_source") return value === "manual" ? "手动" : value === "ai" ? "AI" : "未设置";
  if (field === "type") return value === "task" ? "任务" : "最终目的";
  return typeof value === "string" && value ? value : "—";
}

function nodeDiffFieldValue(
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

function VersionDiffView({ diff }: { diff: DeliveryRequestVersionDiff }) {
  return (
    <div className="wl-version-diff">
      <div><span>新增节点</span><strong>{diff.nodes.added.length}</strong></div>
      <div><span>修改节点</span><strong>{diff.nodes.updated.length}</strong></div>
      <div><span>删除节点</span><strong>{diff.nodes.removed.length}</strong></div>
      <div><span>新增连线</span><strong>{diff.edges.added.length}</strong></div>
      <div><span>修改连线</span><strong>{diff.edges.updated.length}</strong></div>
      <div><span>删除连线</span><strong>{diff.edges.removed.length}</strong></div>
    </div>
  );
}

function versionMarkers(version: DeliveryRequestVersionSummary, workspace?: DeliveryRequestWorkspace): string {
  const markers: string[] = [];
  if (version.id === workspace?.current.id) markers.push("CURRENT");
  if (version.id === workspace?.published.id) markers.push("PUBLISHED");
  if (version.id === workspace?.change?.candidate_version_id) markers.push("CANDIDATE");
  if (version.is_autosaved) markers.push("AUTOSAVE");
  return markers.join(" · ") || "HISTORY";
}

function changeStatusLabel(status: DeliveryRequestChange["status"]): string {
  return { waiting_review: "等待双方确认", changes_requested: "已要求修改", applied: "已发布", withdrawn: "已撤回" }[status];
}

function deliveryStatusLabel(status: DeliveryStatus): string {
  return { planning: "规划中", developing: "开发中", completed: "已完成" }[status];
}
