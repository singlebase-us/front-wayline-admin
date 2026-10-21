import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Activity, Edit3, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import {
  agentAnalysisResultsApi,
  type AgentAnalysisResultInput,
} from "@/lib/api/services";
import type { AgentAnalysisResult } from "@/lib/api/types";
import { formatDate, isUuid, shortId } from "@/lib/utils";

const jsonObjectText = z.string().refine((value) => {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}, "请输入有效的 JSON 对象");

const createSchema = z.object({
  organization_id: z.uuid("请输入有效的组织 UUID"),
  delivery_request_id: z.uuid("请输入有效的任务 UUID"),
  delivery_request_revision_number: z.number().int().positive("修订号必须大于 0"),
  base_graph_revision: z.number().int().nonnegative("图修订号不能小于 0"),
  prompt_id: z.uuid("请输入有效的提示词 UUID"),
  result_type: z.enum(["graph_document", "graph_mutation"]),
  input_text: z.string().trim().min(1, "请输入分析输入").max(100_000),
  output_text: z.string().trim().min(1, "请输入分析输出").max(100_000),
  payload: jsonObjectText,
});

const editSchema = z.object({
  result_type: z.enum(["graph_document", "graph_mutation"]),
  output_text: z.string().trim().min(1, "请输入分析输出").max(100_000),
  payload: jsonObjectText,
});

type CreateValue = z.infer<typeof createSchema>;
type EditValue = z.infer<typeof editSchema>;

function parseJsonObject(value: string): Record<string, unknown> {
  return JSON.parse(value) as Record<string, unknown>;
}

function payloadOf(result: AgentAnalysisResult): Record<string, unknown> {
  return result.result_type === "graph_document"
    ? result.graph_document_payload
    : result.graph_mutation_payload;
}

export function AnalysisResultsPage() {
  const client = useQueryClient();
  const [organizationId, setOrganizationId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<AgentAnalysisResult | null>(null);
  const [deleting, setDeleting] = useState<AgentAnalysisResult | null>(null);
  const organizationFilter = organizationId.trim();
  const taskFilter = taskId.trim();
  const organizationValid = !organizationFilter || isUuid(organizationFilter);
  const taskValid = !taskFilter || isUuid(taskFilter);
  const page = useCursorPagination(`${organizationFilter}:${taskFilter}`);
  const query = useQuery({
    queryKey: ["agent-analysis-results", organizationFilter, taskFilter, page.cursor],
    queryFn: () =>
      agentAnalysisResultsApi.list({
        limit: 20,
        cursor: page.cursor,
        organization_id: organizationFilter || undefined,
        delivery_request_id: taskFilter || undefined,
      }),
    enabled: organizationValid && taskValid,
  });
  const remove = useMutation({
    mutationFn: agentAnalysisResultsApi.delete,
    onSuccess: async () => {
      toast.success("分析结果已删除");
      setDeleting(null);
      await client.invalidateQueries({ queryKey: ["agent-analysis-results"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const columns = useMemo<ColumnDef<AgentAnalysisResult>[]>(
    () => [
      {
        header: "结果类型",
        cell: ({ row }) => (
          <div className="wl-prompt-key">
            <strong>{row.original.result_type}</strong>
            <span title={row.original.id}>{shortId(row.original.id)}</span>
          </div>
        ),
      },
      {
        header: "任务",
        cell: ({ row }) => (
          <code title={row.original.delivery_request_id}>
            {shortId(row.original.delivery_request_id)}
          </code>
        ),
      },
      {
        header: "组织",
        cell: ({ row }) => (
          <code title={row.original.organization_id}>{shortId(row.original.organization_id)}</code>
        ),
      },
      {
        header: "修订",
        cell: ({ row }) => (
          <span className="wl-revision">
            REQ.{row.original.delivery_request_revision_number} / GRAPH.{row.original.base_graph_revision}
          </span>
        ),
      },
      {
        header: "输出",
        cell: ({ row }) => (
          <span className="wl-prompt-preview" title={row.original.output_text}>
            {row.original.output_text}
          </span>
        ),
      },
      { header: "更新时间", cell: ({ row }) => formatDate(row.original.updated_at) },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="wl-row-actions">
            <Button variant="ghost" size="icon" title="编辑" onClick={() => setEditing(row.original)}>
              <Edit3 size={16} />
            </Button>
            <Button variant="ghost" size="icon" title="删除" onClick={() => setDeleting(row.original)}>
              <Trash2 size={16} />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );
  const filterError = !organizationValid
    ? "组织 ID 不是有效 UUID"
    : !taskValid
      ? "任务 ID 不是有效 UUID"
      : undefined;

  return (
    <>
      <PageHeader
        code="06 / AI RESULT"
        title="分析结果"
        description="查看和维护 AI Worker 生成的任务分析输入、图结果与输出消息。"
        action={<Button onClick={() => setCreateOpen(true)}><Plus size={17} /> 新建分析结果</Button>}
      />
      <DataTable
        data={query.data?.items ?? []}
        columns={columns}
        loading={query.isLoading || query.isFetching}
        error={filterError ?? (query.error instanceof Error ? query.error.message : undefined)}
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(query.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)}
        toolbar={
          <>
            <Input
              className="wl-filter-id"
              value={organizationId}
              onChange={(event) => setOrganizationId(event.target.value)}
              placeholder="组织 UUID"
              aria-label="组织 ID"
            />
            <Input
              className="wl-filter-id"
              value={taskId}
              onChange={(event) => setTaskId(event.target.value)}
              placeholder="任务 UUID"
              aria-label="任务 ID"
            />
            <span className="wl-toolbar__readout"><Activity size={14} /> ANALYSIS STREAM</span>
          </>
        }
      />
      <CreateAnalysisDialog open={createOpen} onOpenChange={setCreateOpen} />
      <EditAnalysisDialog result={editing} onOpenChange={(open) => !open && setEditing(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`删除分析结果「${deleting ? shortId(deleting.id) : ""}」？`}
        description="删除后，该分析结果将不再出现在管理列表中。"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  );
}

function CreateAnalysisDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const form = useForm<CreateValue>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      organization_id: "",
      delivery_request_id: "",
      delivery_request_revision_number: 1,
      base_graph_revision: 0,
      prompt_id: "",
      result_type: "graph_document",
      input_text: "",
      output_text: "",
      payload: "{}",
    },
  });
  const mutation = useMutation({
    mutationFn: (value: CreateValue) => {
      const common = {
        organization_id: value.organization_id,
        delivery_request_id: value.delivery_request_id,
        delivery_request_revision_number: value.delivery_request_revision_number,
        base_graph_revision: value.base_graph_revision,
        prompt_id: value.prompt_id,
        input_text: value.input_text,
        output_text: value.output_text,
      };
      const input: AgentAnalysisResultInput = value.result_type === "graph_document"
        ? { ...common, result_type: value.result_type, graph_document_payload: parseJsonObject(value.payload) }
        : { ...common, result_type: value.result_type, graph_mutation_payload: parseJsonObject(value.payload) };
      return agentAnalysisResultsApi.create(input);
    },
    onSuccess: async () => {
      toast.success("分析结果已创建");
      form.reset();
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["agent-analysis-results"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} wide title="新建分析结果" description="登记 AI Worker 分析上下文、输出类型及图 JSON。" footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button onClick={form.handleSubmit((value) => mutation.mutate(value))} disabled={mutation.isPending}>{mutation.isPending ? "正在创建…" : "创建结果"}</Button></>}>
      <form className="wl-form-grid wl-form-grid--two" onSubmit={form.handleSubmit((value) => mutation.mutate(value))}>
        <FormField label="组织 UUID" error={form.formState.errors.organization_id?.message}><Input className="wl-code-input" {...form.register("organization_id")} /></FormField>
        <FormField label="任务 UUID" error={form.formState.errors.delivery_request_id?.message}><Input className="wl-code-input" {...form.register("delivery_request_id")} /></FormField>
        <FormField label="任务修订号" error={form.formState.errors.delivery_request_revision_number?.message}><Input type="number" min={1} {...form.register("delivery_request_revision_number", { valueAsNumber: true })} /></FormField>
        <FormField label="基础图修订号" error={form.formState.errors.base_graph_revision?.message}><Input type="number" min={0} {...form.register("base_graph_revision", { valueAsNumber: true })} /></FormField>
        <FormField label="提示词 UUID" error={form.formState.errors.prompt_id?.message}><Input className="wl-code-input" {...form.register("prompt_id")} /></FormField>
        <FormField label="结果类型"><Select {...form.register("result_type")}><option value="graph_document">GRAPH DOCUMENT</option><option value="graph_mutation">GRAPH MUTATION</option></Select></FormField>
        <FormField label="分析输入" error={form.formState.errors.input_text?.message}><Textarea rows={8} {...form.register("input_text")} /></FormField>
        <FormField label="输出消息" error={form.formState.errors.output_text?.message}><Textarea rows={8} {...form.register("output_text")} /></FormField>
        <FormField label="图结果 JSON" error={form.formState.errors.payload?.message}><Textarea rows={14} className="wl-code-input wl-analysis-json" {...form.register("payload")} /></FormField>
      </form>
    </Dialog>
  );
}

function EditAnalysisDialog({ result, onOpenChange }: { result: AgentAnalysisResult | null; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const form = useForm<EditValue>({
    resolver: zodResolver(editSchema),
    values: result
      ? { result_type: result.result_type, output_text: result.output_text, payload: JSON.stringify(payloadOf(result), null, 2) }
      : { result_type: "graph_document", output_text: "", payload: "{}" },
  });
  const mutation = useMutation({
    mutationFn: (value: EditValue) => agentAnalysisResultsApi.update(
      result!.id,
      value.result_type === "graph_document"
        ? { output_text: value.output_text, graph_document_payload: parseJsonObject(value.payload) }
        : { output_text: value.output_text, graph_mutation_payload: parseJsonObject(value.payload) },
    ),
    onSuccess: async () => {
      toast.success("分析结果已更新");
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["agent-analysis-results"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog open={Boolean(result)} onOpenChange={onOpenChange} wide title="编辑分析结果" description={result ? `RESULT_ID // ${result.id}` : undefined} footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button onClick={form.handleSubmit((value) => mutation.mutate(value))} disabled={mutation.isPending}>{mutation.isPending ? "正在保存…" : "保存变更"}</Button></>}>
      {result ? <div className="wl-analysis-context"><div><span>ORGANIZATION</span><code>{result.organization_id}</code></div><div><span>DELIVERY REQUEST</span><code>{result.delivery_request_id}</code></div><div><span>PROMPT</span><code>{result.prompt_id}</code></div><div><span>INPUT</span><p>{result.input_text}</p></div></div> : null}
      <form className="wl-form-grid" onSubmit={form.handleSubmit((value) => mutation.mutate(value))}>
        <FormField label="结果类型"><Select {...form.register("result_type")}><option value="graph_document">GRAPH DOCUMENT</option><option value="graph_mutation">GRAPH MUTATION</option></Select></FormField>
        <FormField label="输出消息" error={form.formState.errors.output_text?.message}><Textarea rows={7} {...form.register("output_text")} /></FormField>
        <FormField label="图结果 JSON" error={form.formState.errors.payload?.message}><Textarea rows={14} className="wl-code-input wl-analysis-json" {...form.register("payload")} /></FormField>
      </form>
    </Dialog>
  );
}
