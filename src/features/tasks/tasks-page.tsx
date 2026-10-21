import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpRight, Filter } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { tasksApi } from "@/lib/api/services";
import type { DeliveryRequestListItem, DeliveryStatus } from "@/lib/api/types";
import { formatDate, isUuid, shortId } from "@/lib/utils";

const statuses: DeliveryStatus[] = ["pending_analysis", "agent_analyzing", "analysis_failed", "needs_revision", "confirming", "developing", "completed"];

export function TasksPage() {
  const [taskId, setTaskId] = useState("");
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState<"" | DeliveryStatus>("");
  const taskIdValid = !taskId || isUuid(taskId);
  const userIdValid = !userId || isUuid(userId);
  const page = useCursorPagination(`${status}:${taskId}:${userId}`);
  const query = useQuery({
    queryKey: ["tasks", status, taskId, userId, page.cursor],
    queryFn: () =>
      tasksApi.list({
        limit: 20,
        cursor: page.cursor,
        status: status || undefined,
        id: taskId || undefined,
        user_id: userId || undefined,
      }),
    enabled: taskIdValid && userIdValid,
  });

  const columns = useMemo<ColumnDef<DeliveryRequestListItem>[]>(() => [
    { header: "交付任务", cell: ({ row }) => <div className="wl-task-title"><Link to="/tasks/$taskId" params={{ taskId: row.original.id }}>{row.original.title}</Link><span title={row.original.id}>{shortId(row.original.id)}</span></div> },
    { header: "状态", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { header: "用户", cell: ({ row }) => <code title={row.original.user_id}>{shortId(row.original.user_id)}</code> },
    { header: "组织", cell: ({ row }) => <div className="wl-task-title"><strong>{row.original.organization_name}</strong><span title={row.original.organization_id}>{shortId(row.original.organization_id)}</span></div> },
    { header: "修订", cell: ({ row }) => <span className="wl-revision">REV.{String(row.original.current_revision_number).padStart(2, "0")}</span> },
    { header: "更新时间", cell: ({ row }) => formatDate(row.original.updated_at) },
    { id: "actions", header: "操作", cell: ({ row }) => <Button asChild variant="ghost" size="icon" title="查看详情"><Link to="/tasks/$taskId" params={{ taskId: row.original.id }}><ArrowUpRight size={17} /></Link></Button> },
  ], []);

  const filterError = !taskIdValid
    ? "任务 ID 不是有效 UUID"
    : !userIdValid
      ? "用户 ID 不是有效 UUID"
      : undefined;

  return (
    <>
      <PageHeader code="04 / DELIVERY" title="任务管理" description="监控交付需求状态并查看不可变修订历史。本期不包含任务图。" />
      <DataTable data={query.data?.items ?? []} columns={columns} loading={query.isLoading || query.isFetching} error={filterError ?? (query.error instanceof Error ? query.error.message : undefined)} hasPrevious={page.hasPrevious} hasNext={Boolean(query.data?.next_cursor)} onPrevious={page.previous} onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)} toolbar={<><span className="wl-toolbar__title"><Filter size={16} /> 分类筛选</span><Select value={status} onChange={(event) => setStatus(event.target.value as "" | DeliveryStatus)} aria-label="任务状态"><option value="">全部状态</option>{statuses.map((value) => <option key={value} value={value}>{value}</option>)}</Select><Input className="wl-filter-id" value={taskId} onChange={(event) => setTaskId(event.target.value.trim())} placeholder="任务 UUID" aria-label="任务 ID" /><Input className="wl-filter-id" value={userId} onChange={(event) => setUserId(event.target.value.trim())} placeholder="用户 UUID" aria-label="用户 ID" /></>} />
    </>
  );
}
