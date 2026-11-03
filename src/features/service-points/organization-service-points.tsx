import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Coins, Filter } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch, type DefaultValues } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { DataTable } from "@/components/data-table";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { servicePointsApi } from "@/lib/api/services";
import type {
  ServicePointAccount,
  ServicePointEntryKind,
  ServicePointLedgerEntry,
} from "@/lib/api/types";
import { cn, formatDate, shortId } from "@/lib/utils";
import {
  entryKindLabel,
  formatMultiplier,
  formatServiceMinutes,
  formatSignedPoints,
  isServicePointConflict,
  manualEntryProblem,
  NOTE_MAX_LENGTH,
  rateTypeLabel,
  servicePointErrorMessage,
  servicePointKeys,
} from "./service-points";
import { useAdminNames } from "./use-admin-names";

const PAGE_SIZE = 10;

export function OrganizationServicePoints({ organizationId }: { organizationId: string }) {
  const [kind, setKind] = useState<"" | ServicePointEntryKind>("");
  const [entryOpen, setEntryOpen] = useState(false);
  const page = useCursorPagination(`${organizationId}:${kind}`);
  const account = useQuery({
    queryKey: servicePointKeys.account(organizationId),
    queryFn: () => servicePointsApi.getAccount(organizationId),
  });
  const entries = useQuery({
    queryKey: [...servicePointKeys.entries(organizationId), kind, page.cursor],
    queryFn: () =>
      servicePointsApi.listEntries(organizationId, {
        limit: PAGE_SIZE,
        cursor: page.cursor,
        kind: kind || undefined,
      }),
  });
  const adminName = useAdminNames(entries.data?.items.map((item) => item.actor_admin_user_id) ?? []);

  const columns: ColumnDef<ServicePointLedgerEntry>[] = [
    { header: "类型", cell: ({ row }) => <EntryKindBadge kind={row.original.kind} /> },
    {
      header: "点数",
      cell: ({ row }) => (
        <div className="wl-cell-stack">
          <PointsValue points={row.original.points} />
          <small>{formatServiceMinutes(row.original.points)}</small>
        </div>
      ),
    },
    { header: "工时明细", cell: ({ row }) => <DeductionDetail entry={row.original} /> },
    {
      header: "备注",
      cell: ({ row }) => <span className="wl-clamp" title={row.original.note}>{row.original.note || "—"}</span>,
    },
    {
      header: "操作人",
      cell: ({ row }) => <code title={row.original.actor_admin_user_id}>{adminName(row.original.actor_admin_user_id)}</code>,
    },
    { header: "时间", cell: ({ row }) => formatDate(row.original.created_at) },
  ];

  return (
    <>
      <div className="wl-section-title">
        <div><span>SERVICE POINTS // 1 PT = 1 MIN</span><h2>服务点数</h2></div>
        <Button size="sm" onClick={() => setEntryOpen(true)} disabled={!account.data}>
          <Coins size={15} />充值 / 调整
        </Button>
      </div>
      {account.isLoading ? (
        <div className="wl-table-state">正在读取服务点数账户…</div>
      ) : account.error instanceof Error ? (
        <div className="wl-table-state wl-table-state--error">{account.error.message}</div>
      ) : account.data ? (
        <div className="wl-service-summary wl-service-summary--three">
          <div>
            <span>BALANCE</span>
            <strong>{formatServiceMinutes(account.data.balance_points)}</strong>
            <small>可用工时</small>
          </div>
          <div>
            <span>POINTS</span>
            <strong>{account.data.balance_points}</strong>
            <small>点 · 1 点 = 1 分钟</small>
          </div>
          <div>
            <span>LAST CHANGE</span>
            <strong>{account.data.updated_at ? formatDate(account.data.updated_at) : "尚无流水"}</strong>
            <small>{account.data.updated_at ? "最近一次点数写入" : "首次充值时开户"}</small>
          </div>
        </div>
      ) : null}
      <DataTable
        data={entries.data?.items ?? []}
        columns={columns}
        loading={entries.isLoading || entries.isFetching}
        error={entries.error instanceof Error ? entries.error.message : undefined}
        emptyTitle="暂无点数流水"
        emptyDescription="充值、调整与任务扣除都会追加到这里。"
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(entries.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => entries.data?.next_cursor && page.next(entries.data.next_cursor)}
        toolbar={
          <>
            <span className="wl-toolbar__title"><Filter size={16} /> 流水类型</span>
            <Select
              aria-label="流水类型"
              value={kind}
              onChange={(event) => setKind(event.target.value as "" | ServicePointEntryKind)}
            >
              <option value="">全部类型</option>
              <option value="grant">充值</option>
              <option value="adjustment">调整</option>
              <option value="task_deduction">任务扣除</option>
            </Select>
          </>
        }
      />
      {account.data ? (
        <ServicePointEntryDialog
          open={entryOpen}
          onOpenChange={setEntryOpen}
          account={account.data}
          syncing={account.isFetching}
        />
      ) : null}
    </>
  );
}

function EntryKindBadge({ kind }: { kind: ServicePointEntryKind }) {
  return (
    <span
      className={cn(
        "wl-badge",
        kind === "grant" && "wl-badge--positive",
        kind === "task_deduction" && "wl-badge--warning",
      )}
    >
      <span className="wl-badge__dot" />
      {entryKindLabel(kind)}
    </span>
  );
}

export function PointsValue({ points }: { points: number }) {
  return (
    <strong className={cn("wl-points", points > 0 && "wl-points--positive", points < 0 && "wl-points--negative")}>
      {formatSignedPoints(points)}
    </strong>
  );
}

export function RateTypeValue({ rateType, multiplierBp }: { rateType: "workday" | "weekend"; multiplierBp: number }) {
  return (
    <span className={cn("wl-rate", rateType === "weekend" && "wl-rate--weekend")}>
      {rateTypeLabel(rateType)} {formatMultiplier(multiplierBp)}
    </span>
  );
}

function DeductionDetail({ entry }: { entry: ServicePointLedgerEntry }) {
  if (entry.kind !== "task_deduction" || entry.work_minutes === null) return <span>—</span>;
  return (
    <div className="wl-cell-stack">
      <span>
        {formatServiceMinutes(entry.work_minutes)} ·{" "}
        {entry.rate_type && entry.multiplier_bp !== null ? (
          <RateTypeValue rateType={entry.rate_type} multiplierBp={entry.multiplier_bp} />
        ) : null}
      </span>
      {entry.delivery_request_id ? (
        <small>
          <Link className="wl-inline-link" to="/tasks/$taskId" params={{ taskId: entry.delivery_request_id }} title={entry.delivery_request_id}>
            任务 {shortId(entry.delivery_request_id)}
          </Link>
        </small>
      ) : null}
    </div>
  );
}

const entrySchema = z.object({
  kind: z.enum(["grant", "adjustment"]),
  points: z.number({ error: "请输入整数点数" }).int("点数必须是整数"),
  note: z.string().trim().min(1, "请填写备注").max(NOTE_MAX_LENGTH, `备注不能超过 ${NOTE_MAX_LENGTH} 字`),
});

type EntryValue = z.infer<typeof entrySchema>;

// 点数留空，避免数字输入框显示默认值；未填写时 zod 给出 "请输入整数点数"。
const entryDefaults: DefaultValues<EntryValue> = { kind: "grant", note: "" };

function ServicePointEntryDialog({
  open,
  onOpenChange,
  account,
  syncing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: ServicePointAccount;
  syncing: boolean;
}) {
  const client = useQueryClient();
  const organizationId = account.organization_id;
  const form = useForm<EntryValue>({ resolver: zodResolver(entrySchema), defaultValues: entryDefaults });
  const [kind, points] = useWatch({ control: form.control, name: ["kind", "points"] });
  const pointsEntered = Number.isFinite(points);
  const problem = pointsEntered ? manualEntryProblem(kind, points, account.balance_points) : undefined;
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: servicePointKeys.account(organizationId) }),
      client.invalidateQueries({ queryKey: servicePointKeys.entries(organizationId) }),
      client.invalidateQueries({ queryKey: servicePointKeys.usageAll }),
    ]);
  const mutation = useMutation({
    mutationFn: (value: EntryValue) =>
      servicePointsApi.createEntry(organizationId, {
        kind: value.kind,
        points: value.points,
        note: value.note.trim(),
        expected_lock_version: account.lock_version,
      }),
    onSuccess: async ({ entry, account: updated }) => {
      toast.success(`${entryKindLabel(entry.kind)}已写入，当前余额 ${updated.balance_points} 点`);
      form.reset(entryDefaults);
      onOpenChange(false);
      await refresh();
    },
    onError: async (error: Error) => {
      toast.error(servicePointErrorMessage(error));
      if (isServicePointConflict(error)) await refresh();
    },
  });
  const close = (next: boolean) => {
    if (!next) form.reset(entryDefaults);
    onOpenChange(next);
  };
  const submit = form.handleSubmit((value) => {
    const blocking = manualEntryProblem(value.kind, value.points, account.balance_points);
    if (blocking) {
      form.setError("points", { message: blocking });
      return;
    }
    mutation.mutate(value);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="充值或调整点数"
      description="1 点 = 1 分钟。充值点数为正；调整可正可负，用于不对应任务节点的修正。误扣请以充值补发。"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>取消</Button>
          <Button onClick={submit} disabled={mutation.isPending || syncing || Boolean(problem)}>
            <Coins size={15} />
            {mutation.isPending ? "正在提交…" : syncing ? "正在同步余额…" : "提交"}
          </Button>
        </>
      }
    >
      <form className="wl-form-grid" onSubmit={submit}>
        <div className="wl-service-summary wl-service-summary--three">
          <div><span>CURRENT</span><strong>{formatServiceMinutes(account.balance_points)}</strong><small>{account.balance_points} 点</small></div>
          <div><span>CHANGE</span><strong>{pointsEntered ? formatSignedPoints(points) : "—"}</strong><small>{pointsEntered ? formatServiceMinutes(points) : "待填写"}</small></div>
          <div><span>AFTER</span><strong>{pointsEntered ? formatServiceMinutes(account.balance_points + points) : "—"}</strong><small>{pointsEntered ? `${account.balance_points + points} 点` : "待填写"}</small></div>
        </div>
        <FormField label="类型" error={form.formState.errors.kind?.message}>
          <Select {...form.register("kind")}>
            <option value="grant">充值（grant，点数 &gt; 0）</option>
            <option value="adjustment">调整（adjustment，可为负数）</option>
          </Select>
        </FormField>
        <FormField
          label="点数（分钟）"
          error={form.formState.errors.points?.message ?? problem}
          hint={kind === "grant" ? "例如每周 30 小时 = 1800 点" : "负数表示扣回，调整后余额不能小于 0"}
        >
          <Input type="number" step={1} inputMode="numeric" {...form.register("points", { valueAsNumber: true })} />
        </FormField>
        <FormField label="备注" error={form.formState.errors.note?.message} hint="必填，说明充值周期、补发原因或调整依据">
          <Textarea rows={4} maxLength={NOTE_MAX_LENGTH} {...form.register("note")} />
        </FormField>
      </form>
    </Dialog>
  );
}
