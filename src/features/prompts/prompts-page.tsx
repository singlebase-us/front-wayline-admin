import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BrainCircuit, Edit3, History, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { agentPromptsApi } from "@/lib/api/services";
import type { AgentPrompt } from "@/lib/api/types";
import { formatDate, shortId } from "@/lib/utils";
import { filterPrompts, promptCategory } from "./prompt-filter";

const promptSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9._-]{0,127}$/u, "以小写字母开头，仅允许小写字母、数字、点、横线和下划线"),
  prompt: z.string().trim().min(1, "请输入提示词内容").max(100_000, "提示词不能超过 100000 个字符"),
});

type PromptFormValue = z.infer<typeof promptSchema>;

export function PromptsPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<AgentPrompt | null>(null);
  const [historyPrompt, setHistoryPrompt] = useState<AgentPrompt | null>(null);
  const [deleting, setDeleting] = useState<AgentPrompt | null>(null);
  const debouncedSearch = useDebouncedValue(search);
  const query = useQuery({
    queryKey: ["agent-prompts"],
    queryFn: agentPromptsApi.list,
  });
  const prompts = useMemo(() => query.data ?? [], [query.data]);
  const categories = useMemo(
    () => [...new Set(prompts.map((prompt) => promptCategory(prompt.key)))].sort(),
    [prompts],
  );
  const filteredPrompts = useMemo(
    () => filterPrompts(prompts, debouncedSearch, category),
    [prompts, debouncedSearch, category],
  );
  const remove = useMutation({
    mutationFn: agentPromptsApi.delete,
    onSuccess: async () => {
      toast.success("提示词已删除");
      setDeleting(null);
      await client.invalidateQueries({ queryKey: ["agent-prompts"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const columns = useMemo<ColumnDef<AgentPrompt>[]>(
    () => [
      {
        header: "提示词 KEY",
        cell: ({ row }) => (
          <div className="wl-prompt-key">
            <strong>{row.original.key}</strong>
            <span>{promptCategory(row.original.key).toUpperCase()} / AI</span>
          </div>
        ),
      },
      {
        header: "当前内容",
        cell: ({ row }) => (
          <span className="wl-prompt-preview" title={row.original.prompt}>
            {row.original.prompt}
          </span>
        ),
      },
      {
        header: "版本",
        cell: ({ row }) => (
          <span className="wl-revision">VER.{String(row.original.version).padStart(2, "0")}</span>
        ),
      },
      {
        header: "创建管理员",
        cell: ({ row }) => (
          <code title={row.original.created_by_admin_id}>
            {shortId(row.original.created_by_admin_id)}
          </code>
        ),
      },
      { header: "更新时间", cell: ({ row }) => formatDate(row.original.created_at) },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="wl-row-actions">
            <Button
              variant="ghost"
              size="icon"
              title="版本历史"
              onClick={() => setHistoryPrompt(row.original)}
            >
              <History size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="追加新版本"
              onClick={() => setEditing(row.original)}
            >
              <Edit3 size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="删除"
              onClick={() => setDeleting(row.original)}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <>
      <PageHeader
        code="05 / AI CORE"
        title="提示词管理"
        description="维护 AI Worker 使用的系统提示词、不可变版本历史与回滚记录。"
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={17} /> 新建提示词
          </Button>
        }
      />
      <DataTable
        data={filteredPrompts}
        columns={columns}
        loading={query.isLoading || query.isFetching}
        error={query.error instanceof Error ? query.error.message : undefined}
        emptyTitle="未发现提示词"
        emptyDescription="调整 key、内容搜索或命名空间分类后重试。"
        hasPrevious={false}
        hasNext={false}
        onPrevious={() => undefined}
        onNext={() => undefined}
        pagination={false}
        toolbar={
          <>
            <div className="wl-search">
              <Search size={17} />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索提示词 key 或内容"
                aria-label="搜索提示词"
              />
            </div>
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="提示词命名空间"
            >
              <option value="">全部命名空间</option>
              {categories.map((value) => (
                <option key={value} value={value}>
                  {value === "root" ? "ROOT" : value}
                </option>
              ))}
            </Select>
            <span className="wl-toolbar__readout">
              <BrainCircuit size={14} /> PROMPT REGISTRY / {filteredPrompts.length}
            </span>
          </>
        }
      />
      <PromptDialog open={createOpen} onOpenChange={setCreateOpen} />
      <PromptDialog
        prompt={editing}
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <PromptVersionsDialog
        prompt={historyPrompt}
        open={Boolean(historyPrompt)}
        onOpenChange={(open) => !open && setHistoryPrompt(null)}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`删除提示词「${deleting?.key ?? ""}」？`}
        description="该 key 的全部版本将从当前提示词列表中移除。"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.key)}
      />
    </>
  );
}

function PromptDialog({
  prompt,
  open,
  onOpenChange,
}: {
  prompt?: AgentPrompt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const form = useForm<PromptFormValue>({
    resolver: zodResolver(promptSchema),
    defaultValues: { key: "", prompt: "" },
  });

  useEffect(() => {
    if (open) form.reset(prompt ? { key: prompt.key, prompt: prompt.prompt } : { key: "", prompt: "" });
  }, [form, open, prompt]);

  const mutation = useMutation({
    mutationFn: (value: PromptFormValue) =>
      prompt
        ? agentPromptsApi.update(prompt.key, { prompt: value.prompt })
        : agentPromptsApi.create(value),
    onSuccess: async (saved) => {
      toast.success(prompt ? `已创建版本 ${saved.version}` : "提示词已创建");
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["agent-prompts"] });
      await client.invalidateQueries({ queryKey: ["agent-prompt-versions", saved.key] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={prompt ? "追加提示词版本" : "新建提示词"}
      description={
        prompt
          ? `${prompt.key} // 当前版本 ${prompt.version}；保存不会覆盖历史内容。`
          : "创建唯一的提示词 key 与初始版本。key 创建后不可修改。"
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
            取消
          </Button>
          <Button
            onClick={form.handleSubmit((value) => mutation.mutate(value))}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "正在同步…" : prompt ? "创建新版本" : "创建提示词"}
          </Button>
        </>
      }
    >
      <form
        className="wl-form-grid"
        onSubmit={form.handleSubmit((value) => mutation.mutate(value))}
      >
        <FormField label="PROMPT KEY" error={form.formState.errors.key?.message}>
          <Input
            className="wl-code-input"
            placeholder="delivery.analysis"
            disabled={Boolean(prompt)}
            {...form.register("key")}
          />
        </FormField>
        <FormField label="PROMPT CONTENT" error={form.formState.errors.prompt?.message}>
          <Textarea
            className="wl-prompt-editor"
            rows={16}
            placeholder="输入发送给 AI Worker 的完整提示词…"
            {...form.register("prompt")}
          />
        </FormField>
      </form>
    </Dialog>
  );
}

function PromptVersionsDialog({
  prompt,
  open,
  onOpenChange,
}: {
  prompt: AgentPrompt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const key = prompt?.key ?? "";
  const query = useQuery({
    queryKey: ["agent-prompt-versions", key],
    queryFn: () => agentPromptsApi.listVersions(key),
    enabled: open && Boolean(key),
  });
  const rollback = useMutation({
    mutationFn: (version: number) => agentPromptsApi.rollback(key, version),
    onSuccess: async (saved) => {
      toast.success(`已将版本 ${saved.version} 设为新的当前版本`);
      await client.invalidateQueries({ queryKey: ["agent-prompts"] });
      await client.invalidateQueries({ queryKey: ["agent-prompt-versions", key] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const currentVersion = Math.max(0, ...(query.data ?? []).map((version) => version.version));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title="提示词版本历史"
      description={key ? `${key} // 回滚会复制目标内容并创建新的当前版本。` : undefined}
      footer={<Button variant="ghost" onClick={() => onOpenChange(false)}>关闭</Button>}
    >
      {query.isLoading ? (
        <div className="wl-table-state">正在同步版本历史…</div>
      ) : query.error instanceof Error ? (
        <div className="wl-table-state wl-table-state--error">连接失败 // {query.error.message}</div>
      ) : (
        <div className="wl-prompt-versions">
          {(query.data ?? []).map((version) => (
            <article key={version.id}>
              <header>
                <div>
                  <strong>VERSION {String(version.version).padStart(2, "0")}</strong>
                  <span>{formatDate(version.created_at)} · {shortId(version.created_by_admin_id)}</span>
                </div>
                {version.version === currentVersion ? (
                  <span className="wl-prompt-current">CURRENT</span>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => rollback.mutate(version.version)}
                    disabled={rollback.isPending}
                  >
                    <RotateCcw size={14} /> 回滚到此版本
                  </Button>
                )}
              </header>
              <pre>{version.prompt}</pre>
            </article>
          ))}
          {query.data?.length === 0 ? <div className="wl-empty"><strong>无版本记录</strong></div> : null}
        </div>
      )}
    </Dialog>
  );
}
