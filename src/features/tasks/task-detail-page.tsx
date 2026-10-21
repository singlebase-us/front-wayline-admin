import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, FileClock, Fingerprint, Network, PencilRuler } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { taskGraphsApi, tasksApi } from "@/lib/api/services";
import type { DeliveryRevision, DeliveryStatus } from "@/lib/api/types";
import { formatDate, shortId } from "@/lib/utils";
import { TaskGraphViewer } from "./task-graph-canvas";

const statuses: DeliveryStatus[] = ["pending_analysis", "agent_analyzing", "analysis_failed", "needs_revision", "confirming", "developing", "completed"];

export function TaskDetailPage() {
  const { taskId } = useParams({ from: "/authenticated/tasks/$taskId" });
  const client = useQueryClient();
  const task = useQuery({ queryKey: ["task", taskId], queryFn: () => tasksApi.get(taskId) });
  const graph = useQuery({ queryKey: ["task-graph", taskId], queryFn: () => taskGraphsApi.get(taskId), retry: false });
  const page = useCursorPagination(taskId);
  const revisions = useQuery({ queryKey: ["task-revisions", taskId, page.cursor], queryFn: () => tasksApi.listRevisions(taskId, { limit: 20, cursor: page.cursor }) });
  const update = useMutation({ mutationFn: (status: DeliveryStatus) => tasksApi.updateStatus(taskId, status), onSuccess: async () => { toast.success("任务状态已更新"); await Promise.all([client.invalidateQueries({ queryKey: ["task", taskId] }), client.invalidateQueries({ queryKey: ["tasks"] })]); }, onError: (error: Error) => toast.error(error.message) });

  const columns = useMemo<ColumnDef<DeliveryRevision>[]>(() => [
    { header: "修订", cell: ({ row }) => <span className="wl-revision">REV.{String(row.original.revision_number).padStart(2, "0")}</span> },
    { header: "标题", accessorKey: "title" },
    { header: "变更摘要", cell: ({ row }) => <span className="wl-clamp" title={row.original.change_summary ?? ""}>{row.original.change_summary ?? "—"}</span> },
    { header: "提交用户", cell: ({ row }) => <code title={row.original.user_id}>{shortId(row.original.user_id)}</code> },
    { header: "提交时间", cell: ({ row }) => formatDate(row.original.created_at) },
  ], []);

  if (task.isLoading) return <div className="wl-centered-state"><div className="wl-pulse-ring" /><p>正在读取任务快照…</p></div>;
  if (task.error || !task.data) return <div className="wl-centered-state"><div className="wl-error-code">ERR</div><h1>无法读取任务</h1><p>{task.error instanceof Error ? task.error.message : "任务不存在"}</p><Button asChild variant="secondary"><Link to="/tasks">返回任务列表</Link></Button></div>;

  return (
    <>
      <div className="wl-detail-nav"><Button asChild variant="ghost"><Link to="/tasks"><ArrowLeft size={16} /> 返回任务列表</Link></Button><span>DELIVERY_REQUEST // {task.data.id}</span></div>
      <header className="wl-detail-hero">
        <div><div className="wl-eyebrow">04 / DELIVERY / SNAPSHOT</div><h1>{task.data.title}</h1><div className="wl-detail-status"><StatusBadge status={task.data.status} /><span>REV.{task.data.current_revision_number}</span></div></div>
        <label className="wl-status-control"><span>变更交付状态</span><Select value={task.data.status} onChange={(event) => update.mutate(event.target.value as DeliveryStatus)} disabled={update.isPending}>{statuses.map((value) => <option key={value} value={value}>{value}</option>)}</Select></label>
      </header>
      <section className="wl-detail-grid">
        <article className="wl-panel wl-description-panel"><div className="wl-panel__marker">REQUIREMENT SNAPSHOT</div><h2>需求描述</h2><p>{task.data.description || "暂无描述"}</p></article>
        <aside className="wl-panel wl-meta-panel"><div className="wl-panel__marker">ENTITY METADATA</div><dl><div><dt><Network size={15} />组织</dt><dd>{task.data.organization_id}</dd></div><div><dt><Fingerprint size={15} />分组</dt><dd>{task.data.task_group_id}</dd></div><div><dt><FileClock size={15} />创建时间</dt><dd>{formatDate(task.data.created_at)}</dd></div><div><dt>GRAPH REV</dt><dd>{task.data.graph_revision}</dd></div></dl></aside>
      </section>
      <div className="wl-section-title wl-section-title--graph"><div><span>DELIVERY TECH TREE</span><h2>任务图</h2></div><div className="wl-graph-section-actions"><small>{graph.data ? `${graph.data.nodes.length} NODES / ${graph.data.edges.length} LINKS / REV.${graph.data.revision}` : "GRAPH CHANNEL"}</small><Button asChild size="sm"><Link to="/tasks/$taskId/graph" params={{ taskId }}><PencilRuler size={15} />打开图编辑器</Link></Button></div></div>
      <section className="wl-panel wl-graph-viewer-panel">
        <div className="wl-panel__marker">READ-ONLY GRAPH VIEW</div>
        {graph.isLoading ? <div className="wl-graph-loading">正在读取任务图…</div> : graph.data ? <TaskGraphViewer graph={graph.data} /> : <div className="wl-graph-empty"><Network size={24} /><strong>任务图读取失败</strong><span>{graph.error instanceof Error ? graph.error.message : "任务图暂不可用"}</span></div>}
      </section>
      <div className="wl-section-title"><div><span>IMMUTABLE HISTORY</span><h2>修订记录</h2></div><small>所有内容修订只读</small></div>
      <DataTable data={revisions.data?.items ?? []} columns={columns} loading={revisions.isLoading || revisions.isFetching} error={revisions.error instanceof Error ? revisions.error.message : undefined} hasPrevious={page.hasPrevious} hasNext={Boolean(revisions.data?.next_cursor)} onPrevious={page.previous} onNext={() => revisions.data?.next_cursor && page.next(revisions.data.next_cursor)} />
    </>
  );
}
