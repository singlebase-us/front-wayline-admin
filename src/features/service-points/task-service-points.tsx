import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Filter, History, MinusCircle } from "lucide-react";
import { useMemo, useState } from "react";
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
  ServicePointDeduction,
  ServicePointUsageNode,
  TaskGraphDocument,
} from "@/lib/api/types";
import { formatDate } from "@/lib/utils";
import { nodeTitle } from "../tasks/task-graph-model";
import { PointsValue, RateTypeValue } from "./organization-service-points";
import {
  deductionProblem,
  formatMultiplier,
  formatServiceMinutes,
  isServicePointConflict,
  NOTE_MAX_LENGTH,
  PREVIEW_MULTIPLIER_BP,
  previewDeductionPoints,
  rateTypeLabel,
  servicePointErrorMessage,
  servicePointKeys,
} from "./service-points";
import { useAdminNames } from "./use-admin-names";

const REMOVED_NODE_TITLE = "已不在正式任务图中的任务";

/** 交付需求的服务工时面板：额度使用情况、按节点扣除与扣费记录。 */
export function TaskServicePoints({ taskId, graph }: { taskId: string; graph?: TaskGraphDocument }) {
  const [deductingRef, setDeductingRef] = useState<string | null>(null);
  const [historyNodeRef, setHistoryNodeRef] = useState("");
  const usage = useQuery({
    queryKey: servicePointKeys.usage(taskId),
    queryFn: () => servicePointsApi.usage(taskId),
  });
  const page = useCursorPagination(`${taskId}:${historyNodeRef}`);
  const deductions = useQuery({
    queryKey: [...servicePointKeys.deductions(taskId), historyNodeRef, page.cursor],
    queryFn: () =>
      historyNodeRef
        ? servicePointsApi.listNodeDeductions(taskId, historyNodeRef, { limit: 20, cursor: page.cursor })
        : servicePointsApi.listDeductions(taskId, { limit: 20, cursor: page.cursor }),
  });
  const titles = useMemo(
    () => new Map(graph?.nodes.map((node) => [node.ref, nodeTitle(node)]) ?? []),
    [graph],
  );
  const titleOf = (nodeRef: string) => titles.get(nodeRef) ?? REMOVED_NODE_TITLE;
  const adminName = useAdminNames(deductions.data?.items.map((item) => item.actor_admin_user_id) ?? []);
  const account = usage.data?.account;
  const deductingNode = usage.data?.nodes.find((node) => node.node_ref === deductingRef) ?? null;

  const showHistory = (nodeRef: string) => {
    setHistoryNodeRef(nodeRef);
    document.getElementById("service-point-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const nodeColumns: ColumnDef<ServicePointUsageNode>[] = [
    {
      header: "任务",
      cell: ({ row }) => <div className="wl-task-title"><strong>{titleOf(row.original.node_ref)}</strong></div>,
    },
    {
      header: "预估 X",
      cell: ({ row }) =>
        row.original.estimated_minutes === null ? (
          <span className="wl-muted-text">未预估</span>
        ) : (
          <MinutesCell minutes={row.original.estimated_minutes} />
        ),
    },
    { header: "已扣 Y", cell: ({ row }) => <MinutesCell minutes={row.original.deducted_minutes} /> },
    {
      header: "剩余",
      cell: ({ row }) => {
        const node = row.original;
        if (node.remaining_minutes === null) return <span className="wl-muted-text">—</span>;
        const overrun = node.estimated_minutes !== null && node.deducted_minutes > node.estimated_minutes;
        return (
          <div className="wl-cell-stack">
            <strong>{formatServiceMinutes(node.remaining_minutes)}</strong>
            {overrun ? <span className="wl-badge wl-badge--danger"><span className="wl-badge__dot" />已扣超出当前预估</span> : <small>{node.remaining_minutes} 分钟</small>}
          </div>
        );
      },
    },
    { header: "已扣点数", cell: ({ row }) => <strong className="wl-points">{row.original.deducted_points}</strong> },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <div className="wl-row-actions wl-row-actions--labelled">
          <Button
            size="sm"
            variant="secondary"
            disabled={!row.original.deductible || !account}
            title={row.original.deductible ? "按实际工时扣除点数" : notDeductibleReason(row.original)}
            onClick={() => setDeductingRef(row.original.node_ref)}
          >
            <MinusCircle size={14} />扣除
          </Button>
          <Button variant="ghost" size="icon" title="查看该任务的扣费记录" onClick={() => showHistory(row.original.node_ref)}>
            <History size={16} />
          </Button>
        </div>
      ),
    },
  ];

  const historyColumns: ColumnDef<ServicePointDeduction>[] = [
    { header: "任务", cell: ({ row }) => <div className="wl-task-title"><strong>{titleOf(row.original.node_ref)}</strong></div> },
    { header: "工时 Y", cell: ({ row }) => <MinutesCell minutes={row.original.work_minutes} /> },
    { header: "计费类型", cell: ({ row }) => <RateTypeValue rateType={row.original.rate_type} multiplierBp={row.original.multiplier_bp} /> },
    { header: "扣除点数", cell: ({ row }) => <PointsValue points={-row.original.points} /> },
    { header: "备注", cell: ({ row }) => <span className="wl-clamp" title={row.original.note}>{row.original.note || "—"}</span> },
    { header: "操作人", cell: ({ row }) => <code title={row.original.actor_admin_user_id}>{adminName(row.original.actor_admin_user_id)}</code> },
    { header: "时间", cell: ({ row }) => formatDate(row.original.created_at) },
  ];

  return (
    <>
      <div className="wl-section-title">
        <div><span>SERVICE HOURS // 1 PT = 1 MIN</span><h2>服务工时</h2></div>
        <small>按正式任务图预估 X 人工扣除，累计扣除不超过 X；误扣以组织充值补发</small>
      </div>
      {usage.isLoading ? (
        <section className="wl-panel wl-workflow-panel"><div className="wl-table-state">正在读取服务工时…</div></section>
      ) : usage.error instanceof Error ? (
        <section className="wl-panel wl-workflow-panel"><div className="wl-table-state wl-table-state--error">{usage.error.message}</div></section>
      ) : usage.data ? (
        <>
          <div className="wl-service-summary">
            <div>
              <span>ORG BALANCE</span>
              <strong>{formatServiceMinutes(usage.data.account.balance_points)}</strong>
              <small>{usage.data.account.balance_points} 点</small>
            </div>
            <div>
              <span>ESTIMATED</span>
              <strong>{formatServiceMinutes(usage.data.totals.estimated_minutes)}</strong>
              <small>{usage.data.totals.estimated_minutes} 分钟（正式版本合计）</small>
            </div>
            <div>
              <span>DEDUCTED</span>
              <strong>{formatServiceMinutes(usage.data.totals.deducted_minutes)}</strong>
              <small>{usage.data.totals.deducted_minutes} 分钟（含已删除节点）</small>
            </div>
            <div>
              <span>POINTS CHARGED</span>
              <strong>{usage.data.totals.deducted_points}</strong>
              <small>点</small>
            </div>
          </div>
          <DataTable
            data={usage.data.nodes}
            columns={nodeColumns}
            emptyTitle="正式任务图中没有任务节点"
            emptyDescription="发布包含任务预估的正式版本后即可扣除。"
            pagination={false}
            hasPrevious={false}
            hasNext={false}
            onPrevious={() => undefined}
            onNext={() => undefined}
          />
        </>
      ) : null}

      <div id="service-point-history" className="wl-section-title">
        <div><span>DEDUCTION LEDGER</span><h2>扣费记录</h2></div>
        <small>扣除只追加、不可撤销</small>
      </div>
      <DataTable
        data={deductions.data?.items ?? []}
        columns={historyColumns}
        loading={deductions.isLoading || deductions.isFetching}
        error={deductions.error instanceof Error ? deductions.error.message : undefined}
        emptyTitle="暂无扣费记录"
        emptyDescription={historyNodeRef ? "该任务还没有扣除记录。" : "在上方任务列表中发起扣除后显示在这里。"}
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(deductions.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => deductions.data?.next_cursor && page.next(deductions.data.next_cursor)}
        toolbar={
          <>
            <span className="wl-toolbar__title"><Filter size={16} /> 按任务筛选</span>
            <Select aria-label="按任务筛选扣费记录" value={historyNodeRef} onChange={(event) => setHistoryNodeRef(event.target.value)}>
              <option value="">全部任务</option>
              {usage.data?.nodes.map((node) => (
                <option key={node.node_ref} value={node.node_ref}>{titleOf(node.node_ref)}</option>
              ))}
            </Select>
          </>
        }
      />

      {account ? (
        <DeductionDialog
          taskId={taskId}
          node={deductingNode}
          title={deductingRef ? titleOf(deductingRef) : ""}
          account={account}
          syncing={usage.isFetching}
          onClose={() => setDeductingRef(null)}
        />
      ) : null}
    </>
  );
}

function MinutesCell({ minutes }: { minutes: number }) {
  return (
    <div className="wl-cell-stack">
      <strong>{formatServiceMinutes(minutes)}</strong>
      <small>{minutes} 分钟</small>
    </div>
  );
}

function notDeductibleReason(node: ServicePointUsageNode): string {
  return node.not_deductible_reason === "no_estimate"
    ? "该任务在正式版本中没有预估，不能扣除"
    : "该任务的预估额度已用完";
}

const deductionSchema = z.object({
  work_minutes: z.number({ error: "请输入扣除工时" }).int("扣除工时必须是整数分钟").min(1, "扣除工时至少 1 分钟"),
  rate_type: z.enum(["workday", "weekend"]),
  note: z.string().max(NOTE_MAX_LENGTH, `备注不能超过 ${NOTE_MAX_LENGTH} 字`),
});

type DeductionValue = z.infer<typeof deductionSchema>;

const deductionDefaults: DefaultValues<DeductionValue> = { rate_type: "workday", note: "" };

function DeductionDialog({
  taskId,
  node,
  title,
  account,
  syncing,
  onClose,
}: {
  taskId: string;
  node: ServicePointUsageNode | null;
  title: string;
  account: ServicePointAccount;
  syncing: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const form = useForm<DeductionValue>({ resolver: zodResolver(deductionSchema), defaultValues: deductionDefaults });
  const [workMinutes, rateType] = useWatch({ control: form.control, name: ["work_minutes", "rate_type"] });
  const minutesEntered = Number.isFinite(workMinutes);
  const remaining = node?.remaining_minutes ?? null;
  const problem = node && minutesEntered
    ? deductionProblem({ workMinutes, rateType, remainingMinutes: remaining, balance: account.balance_points })
    : undefined;
  const previewPoints = minutesEntered && workMinutes >= 1 && Number.isInteger(workMinutes)
    ? previewDeductionPoints(workMinutes, rateType)
    : null;
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: servicePointKeys.usage(taskId) }),
      client.invalidateQueries({ queryKey: servicePointKeys.deductions(taskId) }),
      client.invalidateQueries({ queryKey: servicePointKeys.account(account.organization_id) }),
      client.invalidateQueries({ queryKey: servicePointKeys.entries(account.organization_id) }),
    ]);
  const mutation = useMutation({
    mutationFn: ({ nodeRef, value }: { nodeRef: string; value: DeductionValue }) =>
      servicePointsApi.createDeduction(taskId, nodeRef, {
        work_minutes: value.work_minutes,
        rate_type: value.rate_type,
        note: value.note.trim() || undefined,
        expected_lock_version: account.lock_version,
      }),
    onSuccess: async ({ deduction, account: updated }) => {
      toast.success(`已扣除 ${deduction.points} 点，组织余额 ${updated.balance_points} 点`);
      form.reset(deductionDefaults);
      onClose();
      await refresh();
    },
    onError: async (error: Error) => {
      toast.error(servicePointErrorMessage(error));
      if (isServicePointConflict(error)) await refresh();
    },
  });
  const close = () => {
    form.reset(deductionDefaults);
    onClose();
  };
  const submit = form.handleSubmit((value) => {
    if (!node) return;
    const blocking = deductionProblem({
      workMinutes: value.work_minutes,
      rateType: value.rate_type,
      remainingMinutes: node.remaining_minutes,
      balance: account.balance_points,
    });
    if (blocking) {
      form.setError("work_minutes", { message: blocking });
      return;
    }
    mutation.mutate({ nodeRef: node.node_ref, value });
  });

  return (
    <Dialog
      open={Boolean(node)}
      onOpenChange={(open) => !open && close()}
      wide
      title="扣除服务工时"
      description={title ? `任务：${title}。扣除立即生效且不可撤销，误扣需通过组织充值补发。` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={close}>取消</Button>
          <Button onClick={submit} disabled={mutation.isPending || syncing || Boolean(problem) || !node?.deductible}>
            <MinusCircle size={15} />
            {mutation.isPending ? "正在扣除…" : syncing ? "正在同步额度…" : previewPoints !== null ? `扣除 ${previewPoints} 点` : "确认扣除"}
          </Button>
        </>
      }
    >
      {node ? (
        <form className="wl-form-grid" onSubmit={submit}>
          <div className="wl-service-summary">
            <div><span>ESTIMATE X</span><strong>{node.estimated_minutes === null ? "—" : formatServiceMinutes(node.estimated_minutes)}</strong><small>已扣 {formatServiceMinutes(node.deducted_minutes)}</small></div>
            <div><span>REMAINING</span><strong>{remaining === null ? "—" : formatServiceMinutes(remaining)}</strong><small>{previewPoints !== null && remaining !== null ? `扣除后剩余 ${formatServiceMinutes(Math.max(0, remaining - workMinutes))}` : `${remaining ?? 0} 分钟`}</small></div>
            <div><span>CHARGE</span><strong>{previewPoints !== null ? `${previewPoints} 点` : "—"}</strong><small>{rateTypeLabel(rateType)} {formatMultiplier(PREVIEW_MULTIPLIER_BP[rateType])}，向上取整</small></div>
            <div><span>BALANCE</span><strong>{account.balance_points} 点</strong><small>{previewPoints !== null ? `扣除后 ${account.balance_points - previewPoints} 点` : formatServiceMinutes(account.balance_points)}</small></div>
          </div>
          <FormField
            label="扣除工时 Y（分钟）"
            error={form.formState.errors.work_minutes?.message ?? problem}
            hint={remaining !== null ? `最多 ${remaining} 分钟（${formatServiceMinutes(remaining)}）` : undefined}
          >
            <Input type="number" min={1} max={remaining ?? undefined} step={1} inputMode="numeric" autoFocus {...form.register("work_minutes", { valueAsNumber: true })} />
          </FormField>
          <FormField label="计费类型" hint="按实际工作时段选择；倍率由服务端决定">
            <Select {...form.register("rate_type")}>
              <option value="workday">{rateTypeLabel("workday")} {formatMultiplier(PREVIEW_MULTIPLIER_BP.workday)}</option>
              <option value="weekend">{rateTypeLabel("weekend")} {formatMultiplier(PREVIEW_MULTIPLIER_BP.weekend)}</option>
            </Select>
          </FormField>
          <FormField label="备注（可选）" error={form.formState.errors.note?.message}>
            <Textarea rows={3} maxLength={NOTE_MAX_LENGTH} {...form.register("note")} />
          </FormField>
        </form>
      ) : null}
    </Dialog>
  );
}
