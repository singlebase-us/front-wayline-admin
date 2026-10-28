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
import type { DeliveryListQuery, DeliveryRequestListItem, DeliveryStatus } from "@/lib/api/types";
import { formatDate, isUuid, shortId } from "@/lib/utils";

export function TasksPage() {
  const [taskId, setTaskId] = useState("");
  const [userId, setUserId] = useState("");
  const [organizationId, setOrganizationId] = useState("");
  const [status, setStatus] = useState<"" | DeliveryStatus>("");
  const [changeStatus, setChangeStatus] = useState<"" | NonNullable<DeliveryListQuery["change_status"]>>("");
  const taskIdValid = !taskId || isUuid(taskId);
  const userIdValid = !userId || isUuid(userId);
  const organizationIdValid = !organizationId || isUuid(organizationId);
  const page = useCursorPagination(`${status}:${changeStatus}:${taskId}:${userId}:${organizationId}`);
  const query = useQuery({
    queryKey: ["tasks", status, changeStatus, taskId, userId, organizationId, page.cursor],
    queryFn: () =>
      tasksApi.list({
        limit: 20,
        cursor: page.cursor,
        status: status || undefined,
        change_status: changeStatus || undefined,
        id: taskId || undefined,
        user_id: userId || undefined,
        organization_id: organizationId || undefined,
      }),
    enabled: taskIdValid && userIdValid && organizationIdValid,
  });

  const columns = useMemo<ColumnDef<DeliveryRequestListItem>[]>(() => [
    { header: "交付任务", cell: ({ row }) => <div className="wl-task-title"><Link to="/tasks/$taskId" params={{ taskId: row.original.id }}>{row.original.title}</Link><span title={row.original.id}>{shortId(row.original.id)}</span></div> },
    { header: "状态", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { header: "审批", cell: ({ row }) => {
      const change = row.original.open_change;
      if (!change) return "—";
      return <div className="wl-change-cell"><StatusBadge status={change.status} />{change.status === "waiting_review" ? <small>用户{change.user_confirmed ? "已确认" : "待确认"} · 管理员{change.admin_confirmed ? "已确认" : "待确认"}</small> : null}</div>;
    } },
    { header: "用户", cell: ({ row }) => <code title={row.original.user_id}>{shortId(row.original.user_id)}</code> },
    { header: "组织", cell: ({ row }) => <div className="wl-task-title"><strong>{row.original.organization_name}</strong><span title={row.original.organization_id}>{shortId(row.original.organization_id)}</span></div> },
    { header: "版本", cell: ({ row }) => <span className="wl-revision" title={row.original.current_version_id}>{row.original.current_version_id === row.original.published_version_id ? "已同步" : "有未发布修改"}</span> },
    { header: "更新时间", cell: ({ row }) => formatDate(row.original.updated_at) },
    { id: "actions", header: "操作", cell: ({ row }) => <Button asChild variant="ghost" size="icon" title="查看详情"><Link to="/tasks/$taskId" params={{ taskId: row.original.id }}><ArrowUpRight size={17} /></Link></Button> },
  ], []);

  const filterError = !taskIdValid
    ? "任务 ID 不是有效 UUID"
    : !userIdValid
      ? "用户 ID 不是有效 UUID"
      : !organizationIdValid
        ? "组织 ID 不是有效 UUID"
      : undefined;

  return (
    <>
      <PageHeader code="04 / DELIVERY" title="任务管理" description="查看交付状态、共享工作区版本与正式任务图。" />
      <DataTable data={query.data?.items ?? []} columns={columns} loading={query.isLoading || query.isFetching} error={filterError ?? (query.error instanceof Error ? query.error.message : undefined)} hasPrevious={page.hasPrevious} hasNext={Boolean(query.data?.next_cursor)} onPrevious={page.previous} onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)} toolbar={<><span className="wl-toolbar__title"><Filter size={16} /> 分类筛选</span><Select value={status} onChange={(event) => setStatus(event.target.value as "" | DeliveryStatus)} aria-label="任务状态"><option value="">全部状态</option><option value="planning">规划中</option><option value="developing">开发中</option><option value="completed">已完成</option></Select><Select value={changeStatus} onChange={(event) => setChangeStatus(event.target.value as typeof changeStatus)} aria-label="审批状态"><option value="">全部审批</option><option value="open">审批中</option><option value="waiting_review">等待双方确认</option><option value="changes_requested">已要求修改</option></Select><Input className="wl-filter-id" value={taskId} onChange={(event) => setTaskId(event.target.value.trim())} placeholder="任务 UUID" aria-label="任务 ID" /><Input className="wl-filter-id" value={userId} onChange={(event) => setUserId(event.target.value.trim())} placeholder="用户 UUID" aria-label="用户 ID" /><Input className="wl-filter-id" value={organizationId} onChange={(event) => setOrganizationId(event.target.value.trim())} placeholder="组织 UUID" aria-label="组织 ID" /></>} />
    </>
  );
}
