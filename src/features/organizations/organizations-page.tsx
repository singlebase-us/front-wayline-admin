import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, Eye, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { organizationsApi } from "@/lib/api/services";
import type { Organization, OrganizationStatus } from "@/lib/api/types";
import { formatDate, isUuid, shortId } from "@/lib/utils";
import { OrganizationServicePoints } from "../service-points/organization-service-points";

export function OrganizationsPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [owner, setOwner] = useState("");
  const [status, setStatus] = useState<"" | OrganizationStatus>("");
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Organization | null>(null);
  const q = useDebouncedValue(search.trim());
  const ownerId = useDebouncedValue(owner.trim());
  const ownerValid = !ownerId || isUuid(ownerId);
  const page = useCursorPagination(`${q}:${status}:${ownerId}`);
  const query = useQuery({
    queryKey: ["organizations", q, status, ownerId, page.cursor],
    queryFn: () =>
      organizationsApi.list({
        limit: 20,
        cursor: page.cursor,
        q: q || undefined,
        status: status || undefined,
        owner_hub_user_id: ownerId || undefined,
      }),
    enabled: ownerValid,
  });
  const remove = useMutation({
    mutationFn: organizationsApi.delete,
    onSuccess: async () => {
      toast.success("组织已删除");
      setDeleting(null);
      await client.invalidateQueries({ queryKey: ["organizations"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const columns = useMemo<ColumnDef<Organization>[]>(
    () => [
      {
        header: "组织",
        cell: ({ row }) => (
          <div className="wl-primary-cell">
            <span className="wl-avatar wl-avatar--square"><Building2 size={18} /></span>
            <div><strong>{row.original.name}</strong><span title={row.original.id}>{shortId(row.original.id)}</span></div>
          </div>
        ),
      },
      { header: "状态", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      { header: "Owner", cell: ({ row }) => <code title={row.original.owner_hub_user_id}>{shortId(row.original.owner_hub_user_id)}</code> },
      { header: "更新时间", cell: ({ row }) => formatDate(row.original.updated_at) },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="wl-row-actions">
            <Button variant="ghost" size="icon" title="查看详情" onClick={() => setViewingId(row.original.id)}><Eye size={16} /></Button>
            <Button variant="ghost" size="icon" title="删除" onClick={() => setDeleting(row.original)}><Trash2 size={16} /></Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <>
      <PageHeader code="02 / TENANCY" title="组织管理" description="查看客户组织及 Owner 归属，必要时执行删除。" />
      <DataTable
        data={query.data?.items ?? []}
        columns={columns}
        loading={query.isLoading || query.isFetching}
        error={!ownerValid ? "Owner ID 不是有效 UUID" : query.error instanceof Error ? query.error.message : undefined}
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(query.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)}
        toolbar={
          <>
            <div className="wl-search"><Search size={17} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索组织名称或 UUID" /></div>
            <Select value={status} onChange={(event) => setStatus(event.target.value as "" | OrganizationStatus)} aria-label="组织状态"><option value="">全部状态</option><option value="active">运行中</option><option value="suspended">已暂停</option><option value="archived">已归档</option></Select>
            <Input className="wl-filter-id" value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="Owner UUID" aria-label="Owner UUID" />
          </>
        }
      />
      <OrganizationDetailDialog organizationId={viewingId} onOpenChange={(open) => !open && setViewingId(null)} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)} title={`删除组织「${deleting?.name ?? ""}」？`} description="删除后，该组织将不再出现在管理列表中。" busy={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.id)} />
    </>
  );
}

function OrganizationDetailDialog({ organizationId, onOpenChange }: { organizationId: string | null; onOpenChange: (open: boolean) => void }) {
  const query = useQuery({
    queryKey: ["organization", organizationId],
    queryFn: () => organizationsApi.get(organizationId!),
    enabled: Boolean(organizationId),
  });
  const organization = query.data;
  return (
    <Dialog open={Boolean(organizationId)} onOpenChange={onOpenChange} wide title="组织详情" description={organizationId ? `ORG_ID // ${organizationId}` : undefined} footer={<Button variant="secondary" onClick={() => onOpenChange(false)}>关闭</Button>}>
      {query.isLoading ? (
        <div className="wl-table-state">正在读取组织详情…</div>
      ) : query.error instanceof Error ? (
        <div className="wl-table-state wl-table-state--error">{query.error.message}</div>
      ) : organization ? (
        <>
          <dl className="wl-detail-list">
            <div><dt>组织名称</dt><dd>{organization.name}</dd></div>
            <div><dt>状态</dt><dd><StatusBadge status={organization.status} /></dd></div>
            <div><dt>Owner Hub User</dt><dd><code>{organization.owner_hub_user_id}</code></dd></div>
            <div><dt>创建时间</dt><dd>{formatDate(organization.created_at)}</dd></div>
            <div><dt>更新时间</dt><dd>{formatDate(organization.updated_at)}</dd></div>
          </dl>
          <OrganizationServicePoints organizationId={organization.id} />
        </>
      ) : null}
    </Dialog>
  );
}
