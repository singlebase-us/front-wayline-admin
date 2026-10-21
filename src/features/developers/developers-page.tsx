import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Code2, Edit3, Plus, Search, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { FormField } from "@/components/form-field";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { developersApi, type DeveloperInput } from "@/lib/api/services";
import type { DeveloperProfile } from "@/lib/api/types";
import { formatDate, shortId } from "@/lib/utils";
import { DeveloperAvatar } from "./developer-avatar";

const schema = z.object({
  name: z.string().trim().min(1, "请输入姓名").max(128),
  bio: z.string().max(4000),
  technology_stack: z.string().max(4000),
  strengths: z.string().max(4000),
});
type FormValue = z.infer<typeof schema>;

export function DevelopersPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<DeveloperProfile | null>(null);
  const [deleting, setDeleting] = useState<DeveloperProfile | null>(null);
  const q = useDebouncedValue(search.trim());
  const page = useCursorPagination(q);
  const query = useQuery({ queryKey: ["developers", q, page.cursor], queryFn: () => developersApi.list({ limit: 20, cursor: page.cursor, q: q || undefined }) });
  const remove = useMutation({ mutationFn: developersApi.delete, onSuccess: async () => { toast.success("开发者资料已删除"); setDeleting(null); await client.invalidateQueries({ queryKey: ["developers"] }); }, onError: (error: Error) => toast.error(error.message) });

  const columns = useMemo<ColumnDef<DeveloperProfile>[]>(() => [
    { header: "开发者", cell: ({ row }) => <div className="wl-primary-cell"><DeveloperAvatar name={row.original.name} avatarUri={row.original.avatar_uri} /><div><strong>{row.original.name}</strong><span title={row.original.id}>{shortId(row.original.id)}</span></div></div> },
    { header: "技术栈", cell: ({ row }) => <span className="wl-clamp" title={row.original.technology_stack}>{row.original.technology_stack || "—"}</span> },
    { header: "优势", cell: ({ row }) => <span className="wl-clamp" title={row.original.strengths}>{row.original.strengths || "—"}</span> },
    { header: "资料", cell: ({ row }) => <span className={`wl-profile-state ${row.original.bio && row.original.technology_stack && row.original.strengths ? "wl-profile-state--complete" : ""}`}>{row.original.bio && row.original.technology_stack && row.original.strengths ? "完整" : "待补充"}</span> },
    { header: "更新时间", cell: ({ row }) => formatDate(row.original.updated_at) },
    { id: "actions", header: "操作", cell: ({ row }) => <div className="wl-row-actions"><Button variant="ghost" size="icon" title="编辑" onClick={() => setEditing(row.original)}><Edit3 size={16} /></Button><Button variant="ghost" size="icon" title="删除" onClick={() => setDeleting(row.original)}><Trash2 size={16} /></Button></div> },
  ], []);

  return (
    <>
      <PageHeader code="03 / TALENT" title="开发者管理" description="维护交付任务可引用的开发者资料与能力描述。" action={<Button onClick={() => setCreateOpen(true)}><Plus size={17} /> 新建开发者</Button>} />
      <DataTable data={query.data?.items ?? []} columns={columns} loading={query.isLoading || query.isFetching} error={query.error instanceof Error ? query.error.message : undefined} hasPrevious={page.hasPrevious} hasNext={Boolean(query.data?.next_cursor)} onPrevious={page.previous} onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)} toolbar={<><div className="wl-search"><Search size={17} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索姓名、介绍、技术栈或优势" /></div><span className="wl-toolbar__readout"><Code2 size={14} /> PROFILE INDEX</span></>} />
      <DeveloperDialog open={createOpen} onOpenChange={setCreateOpen} />
      <DeveloperDialog profile={editing} open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)} title={`删除开发者「${deleting?.name ?? ""}」？`} description="资料将不再出现在新的任务分配候选中。" busy={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.id)} />
    </>
  );
}
function DeveloperDialog({ profile, open, onOpenChange }: { profile?: DeveloperProfile | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const [avatar, setAvatar] = useState<File | null>(null);
  const avatarPreviewUrl = useMemo(() => avatar ? URL.createObjectURL(avatar) : null, [avatar]);
  useEffect(() => () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
  }, [avatarPreviewUrl]);
  const form = useForm<FormValue>({
    resolver: zodResolver(schema),
    values: profile ? { name: profile.name, bio: profile.bio, technology_stack: profile.technology_stack, strengths: profile.strengths } : undefined,
    defaultValues: { name: "", bio: "", technology_stack: "", strengths: "" },
  });
  const displayName = useWatch({ control: form.control, name: "name" });
  const mutation = useMutation({
    mutationFn: async (value: FormValue) => {
      const input: DeveloperInput = value;
      const saved = profile ? await developersApi.update(profile.id, input) : await developersApi.create(input);
      if (!avatar) return saved;
      const upload = await developersApi.uploadAvatar(avatar);
      return developersApi.setAvatar(saved.id, upload.avatar_uri);
    },
    onSuccess: async () => {
      toast.success(profile ? "开发者资料已更新" : "开发者资料已创建");
      form.reset(); setAvatar(null); onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["developers"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} wide title={profile ? "编辑开发者资料" : "新建开发者资料"} description={profile ? `PROFILE_ID // ${profile.id}` : "创建可被任务引用的独立开发者实体。"} footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button onClick={form.handleSubmit((value) => mutation.mutate(value))} disabled={mutation.isPending}>{mutation.isPending ? "正在同步…" : profile ? "保存变更" : "创建资料"}</Button></>}>
      <form className="wl-form-grid wl-form-grid--two" onSubmit={form.handleSubmit((value) => mutation.mutate(value))}>
        <FormField label="显示姓名" error={form.formState.errors.name?.message}><Input autoFocus {...form.register("name")} /></FormField>
        <FormField label="头像文件" hint="JPEG / PNG / WebP，最大 10 MiB"><div className="wl-avatar-editor"><DeveloperAvatar name={displayName || profile?.name || ""} avatarUri={avatarPreviewUrl ?? profile?.avatar_uri} preview /><label className="wl-file-input"><Upload size={17} /><span>{avatar?.name ?? (profile?.avatar_uri ? "替换现有头像" : "选择头像")}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setAvatar(event.target.files?.[0] ?? null)} /></label></div></FormField>
        <FormField label="个人介绍" error={form.formState.errors.bio?.message}><Textarea rows={5} {...form.register("bio")} /></FormField>
        <FormField label="技术栈" error={form.formState.errors.technology_stack?.message}><Textarea rows={5} placeholder="React, TypeScript, Cloudflare…" {...form.register("technology_stack")} /></FormField>
        <FormField label="优势描述" error={form.formState.errors.strengths?.message}><Textarea rows={5} {...form.register("strengths")} /></FormField>
      </form>
    </Dialog>
  );
}
