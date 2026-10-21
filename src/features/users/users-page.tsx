import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Edit3, Plus, Search, ShieldCheck, Trash2, UsersRound } from "lucide-react";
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
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { useCursorPagination } from "@/hooks/use-cursor-pagination";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { adminUsersApi, hubUsersApi } from "@/lib/api/services";
import type { AdminUser, HubUser, UserStatus } from "@/lib/api/types";
import { formatDate, isUuid, shortId } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

const credentialsSchema = z.object({
  username: z.string().trim().min(1, "请输入用户名").max(64),
  email: z.email("请输入有效邮箱"),
  password: z.string().min(5, "密码至少 5 位").max(32),
});

const editSchema = z.object({
  username: z.string().trim().min(1, "请输入用户名").max(64),
  email: z.email("请输入有效邮箱"),
  status: z.enum(["active", "disabled"]),
  contacts: z.string().refine((value) => {
    try {
      const parsed: unknown = JSON.parse(value || "{}");
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    } catch {
      return false;
    }
  }, "联系方式必须是 JSON 对象"),
});

type CredentialsValue = z.infer<typeof credentialsSchema>;
type EditValue = z.infer<typeof editSchema>;
type IdentityTab = "hub-users" | "admin-users";

export function UsersPage() {
  const [activeTab, setActiveTab] = useState<IdentityTab>("hub-users");
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [createAdminOpen, setCreateAdminOpen] = useState(false);

  return (
    <>
      <PageHeader
        code="01 / IDENTITY"
        title="身份管理"
        description="Hub 用户与后台管理员使用独立身份域，数据和操作互不混合。"
        action={
          <Button
            onClick={() =>
              activeTab === "hub-users" ? setCreateUserOpen(true) : setCreateAdminOpen(true)
            }
          >
            <Plus size={17} /> {activeTab === "hub-users" ? "新建用户" : "新建管理员"}
          </Button>
        }
      />

      <div className="wl-entity-tabs" role="tablist" aria-label="身份类型">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "hub-users"}
          className={
            activeTab === "hub-users" ? "wl-entity-tab wl-entity-tab--active" : "wl-entity-tab"
          }
          onClick={() => setActiveTab("hub-users")}
        >
          <UsersRound size={16} />
          <span>用户管理</span>
          <small>HUB_USER</small>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "admin-users"}
          className={
            activeTab === "admin-users" ? "wl-entity-tab wl-entity-tab--active" : "wl-entity-tab"
          }
          onClick={() => setActiveTab("admin-users")}
        >
          <ShieldCheck size={16} />
          <span>管理员管理</span>
          <small>ADMIN_USER</small>
        </button>
      </div>

      <div role="tabpanel">
        {activeTab === "hub-users" ? <HubUsersPanel /> : <AdminUsersPanel />}
      </div>

      <CreateHubUserDialog open={createUserOpen} onOpenChange={setCreateUserOpen} />
      <CreateAdminDialog open={createAdminOpen} onOpenChange={setCreateAdminOpen} />
    </>
  );
}

function HubUsersPanel() {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | UserStatus>("");
  const [editing, setEditing] = useState<HubUser | null>(null);
  const [deleting, setDeleting] = useState<HubUser | null>(null);
  const q = useDebouncedValue(search.trim());
  const page = useCursorPagination(`${q}:${status}`);
  const query = useQuery({
    queryKey: ["hub-users", q, status, page.cursor],
    queryFn: () =>
      hubUsersApi.list({
        limit: 20,
        cursor: page.cursor,
        q: q || undefined,
        status: status || undefined,
      }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => hubUsersApi.delete(id),
    onSuccess: async () => {
      toast.success("用户已删除");
      setDeleting(null);
      await client.invalidateQueries({ queryKey: ["hub-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const columns = useMemo<ColumnDef<HubUser>[]>(
    () => [
      {
        header: "用户",
        cell: ({ row }) => (
          <div className="wl-primary-cell">
            <span className="wl-avatar">{row.original.username.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{row.original.username}</strong>
              <span>{row.original.email}</span>
            </div>
          </div>
        ),
      },
      {
        header: "状态",
        accessorKey: "status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        header: "用户 ID",
        accessorKey: "id",
        cell: ({ row }) => <code title={row.original.id}>{shortId(row.original.id)}</code>,
      },
      {
        header: "最后登录",
        accessorKey: "last_login_at",
        cell: ({ row }) => formatDate(row.original.last_login_at),
      },
      {
        header: "创建时间",
        accessorKey: "created_at",
        cell: ({ row }) => formatDate(row.original.created_at),
      },
      {
        id: "actions",
        header: "操作",
        cell: ({ row }) => (
          <div className="wl-row-actions">
            <Button
              variant="ghost"
              size="icon"
              title="编辑"
              aria-label={`编辑 ${row.original.username}`}
              onClick={() => setEditing(row.original)}
            >
              <Edit3 size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="删除"
              aria-label={`删除 ${row.original.username}`}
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
      <DataTable
        data={query.data?.items ?? []}
        columns={columns}
        loading={query.isLoading || query.isFetching}
        error={query.error instanceof Error ? query.error.message : undefined}
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(query.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)}
        toolbar={
          <>
            <div className="wl-search">
              <Search size={17} />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索用户名、邮箱或 UUID"
              />
            </div>
            <Select
              aria-label="用户状态"
              value={status}
              onChange={(event) => setStatus(event.target.value as "" | UserStatus)}
            >
              <option value="">全部状态</option>
              <option value="active">运行中</option>
              <option value="disabled">已禁用</option>
            </Select>
            <span className="wl-toolbar__readout">TYPE://HUB_USER · FILTER://{status || "ALL"}</span>
          </>
        }
      />
      <EditUserDialog user={editing} onOpenChange={(open) => !open && setEditing(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`删除用户「${deleting?.username ?? ""}」？`}
        description="删除后，该用户将无法继续访问系统。"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  );
}

function AdminUsersPanel() {
  const client = useQueryClient();
  const auth = useAuthStore();
  const [adminId, setAdminId] = useState("");
  const [status, setStatus] = useState<"" | UserStatus>("");
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const id = adminId.trim();
  const idValid = !id || isUuid(id);
  const page = useCursorPagination(`${id}:${status}`);
  const query = useQuery({
    queryKey: ["admin-users", id, status, page.cursor],
    queryFn: async () => {
      if (id) {
        const admin = await adminUsersApi.get(id);
        return { items: !status || admin.status === status ? [admin] : [], next_cursor: null };
      }
      return adminUsersApi.list({
        limit: 20,
        cursor: page.cursor,
        status: status || undefined,
      });
    },
    enabled: idValid,
  });
  const remove = useMutation({
    mutationFn: adminUsersApi.delete,
    onSuccess: async ({ id: deletedId }) => {
      toast.success("管理员已删除");
      setDeleting(null);
      if (deletedId === auth.user?.id) {
        auth.clear();
        window.location.assign("/sign-in");
        return;
      }
      await client.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const columns = useMemo<ColumnDef<AdminUser>[]>(
    () => [
      {
        header: "管理员",
        cell: ({ row }) => (
          <div className="wl-primary-cell">
            <span className="wl-avatar wl-avatar--admin">
              <ShieldCheck size={17} />
            </span>
            <div>
              <strong>{row.original.username}</strong>
              <span>{row.original.email}</span>
            </div>
          </div>
        ),
      },
      {
        header: "状态",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        header: "管理员 ID",
        cell: ({ row }) => <code title={row.original.id}>{shortId(row.original.id)}</code>,
      },
      {
        header: "最后登录",
        cell: ({ row }) => formatDate(row.original.last_login_at),
      },
      {
        header: "创建时间",
        cell: ({ row }) => formatDate(row.original.created_at),
      },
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

  return (
    <>
      <DataTable
        data={query.data?.items ?? []}
        columns={columns}
        loading={query.isLoading || query.isFetching}
        error={!idValid ? "管理员 ID 不是有效 UUID" : query.error instanceof Error ? query.error.message : undefined}
        hasPrevious={page.hasPrevious}
        hasNext={Boolean(query.data?.next_cursor)}
        onPrevious={page.previous}
        onNext={() => query.data?.next_cursor && page.next(query.data.next_cursor)}
        emptyTitle="未找到管理员"
        emptyDescription="调整管理员 ID 或状态筛选后重试。"
        toolbar={
          <>
            <div className="wl-search">
              <Search size={17} />
              <Input
                value={adminId}
                onChange={(event) => setAdminId(event.target.value)}
                placeholder="按管理员 UUID 精确搜索"
              />
            </div>
            <Select value={status} onChange={(event) => setStatus(event.target.value as "" | UserStatus)} aria-label="管理员状态">
              <option value="">全部状态</option>
              <option value="active">运行中</option>
              <option value="disabled">已禁用</option>
            </Select>
            <span className="wl-toolbar__readout">TYPE://ADMIN_USER · FILTER://{status || "ALL"}</span>
          </>
        }
      />
      <EditAdminDialog admin={editing} onOpenChange={(open) => !open && setEditing(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`删除管理员「${deleting?.username ?? ""}」？`}
        description="删除后，该管理员将无法继续访问后台。"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
      />
    </>
  );
}

function CreateHubUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const form = useForm<CredentialsValue>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: "", email: "", password: "" },
  });
  const mutation = useMutation({
    mutationFn: hubUsersApi.create,
    onSuccess: async () => {
      toast.success("Hub 用户已创建");
      form.reset();
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["hub-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="新建 Hub 用户"
      description="创建面向业务端的密码登录用户。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={form.handleSubmit((value) => mutation.mutate(value))}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "正在创建…" : "创建用户"}
          </Button>
        </>
      }
    >
      <CredentialsForm form={form} onSubmit={(value) => mutation.mutate(value)} />
    </Dialog>
  );
}

function CreateAdminDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const form = useForm<CredentialsValue>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: "", email: "", password: "" },
  });
  const mutation = useMutation({
    mutationFn: adminUsersApi.create,
    onSuccess: async () => {
      toast.success("管理员已创建");
      form.reset();
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="新建管理员"
      description="创建独立的后台管理员身份；不会创建 Hub 用户。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={form.handleSubmit((value) => mutation.mutate(value))}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "正在创建…" : "创建管理员"}
          </Button>
        </>
      }
    >
      <CredentialsForm form={form} onSubmit={(value) => mutation.mutate(value)} />
    </Dialog>
  );
}

function CredentialsForm({
  form,
  onSubmit,
}: {
  form: ReturnType<typeof useForm<CredentialsValue>>;
  onSubmit: (value: CredentialsValue) => void;
}) {
  return (
    <form className="wl-form-grid" onSubmit={form.handleSubmit(onSubmit)}>
      <FormField label="用户名" error={form.formState.errors.username?.message}>
        <Input autoFocus {...form.register("username")} />
      </FormField>
      <FormField label="邮箱" error={form.formState.errors.email?.message}>
        <Input type="email" {...form.register("email")} />
      </FormField>
      <FormField label="初始密码" error={form.formState.errors.password?.message}>
        <Input type="password" autoComplete="new-password" {...form.register("password")} />
      </FormField>
    </form>
  );
}

function EditUserDialog({
  user,
  onOpenChange,
}: {
  user: HubUser | null;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const form = useForm<EditValue>({
    resolver: zodResolver(editSchema),
    values: user
      ? {
          username: user.username,
          email: user.email,
          status: user.status,
          contacts: JSON.stringify(user.contact_info, null, 2),
        }
      : { username: "", email: "", status: "active", contacts: "{}" },
  });
  const mutation = useMutation({
    mutationFn: (value: EditValue) =>
      hubUsersApi.update(user!.id, {
        username: value.username,
        email: value.email,
        status: value.status,
        contact_info: JSON.parse(value.contacts) as Record<string, string>,
      }),
    onSuccess: async () => {
      toast.success("用户资料已更新");
      onOpenChange(false);
      await client.invalidateQueries({ queryKey: ["hub-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Dialog
      open={Boolean(user)}
      onOpenChange={onOpenChange}
      title="编辑 Hub 用户"
      description={user ? `USER_ID // ${user.id}` : undefined}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={form.handleSubmit((value) => mutation.mutate(value))}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "正在保存…" : "保存变更"}
          </Button>
        </>
      }
    >
      <form
        className="wl-form-grid wl-form-grid--two"
        onSubmit={form.handleSubmit((value) => mutation.mutate(value))}
      >
        <FormField label="用户名" error={form.formState.errors.username?.message}>
          <Input {...form.register("username")} />
        </FormField>
        <FormField label="邮箱" error={form.formState.errors.email?.message}>
          <Input type="email" {...form.register("email")} />
        </FormField>
        <FormField label="状态">
          <Select {...form.register("status")}>
            <option value="active">运行中</option>
            <option value="disabled">已禁用</option>
          </Select>
        </FormField>
        <FormField
          label="联系方式 JSON"
          error={form.formState.errors.contacts?.message}
          hint='例如 {"telegram":"@operator"}'
        >
          <Textarea rows={7} className="wl-code-input" {...form.register("contacts")} />
        </FormField>
      </form>
    </Dialog>
  );
}

function EditAdminDialog({
  admin,
  onOpenChange,
}: {
  admin: AdminUser | null;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useQueryClient();
  const auth = useAuthStore();
  const form = useForm<EditValue>({
    resolver: zodResolver(editSchema),
    values: admin
      ? {
          username: admin.username,
          email: admin.email,
          status: admin.status,
          contacts: JSON.stringify(admin.contact_info, null, 2),
        }
      : { username: "", email: "", status: "active", contacts: "{}" },
  });
  const mutation = useMutation({
    mutationFn: (value: EditValue) =>
      adminUsersApi.update(admin!.id, {
        username: value.username,
        email: value.email,
        status: value.status,
        contact_info: JSON.parse(value.contacts) as Record<string, string>,
      }),
    onSuccess: async (saved) => {
      toast.success("管理员资料已更新");
      onOpenChange(false);
      if (saved.id === auth.user?.id) {
        if (saved.status === "disabled") {
          auth.clear();
          window.location.assign("/sign-in");
          return;
        }
        auth.setUser(saved);
      }
      await client.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog
      open={Boolean(admin)}
      onOpenChange={onOpenChange}
      title="编辑管理员"
      description={admin ? `ADMIN_ID // ${admin.id}` : undefined}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={form.handleSubmit((value) => mutation.mutate(value))}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "正在保存…" : "保存变更"}
          </Button>
        </>
      }
    >
      <form
        className="wl-form-grid wl-form-grid--two"
        onSubmit={form.handleSubmit((value) => mutation.mutate(value))}
      >
        <FormField label="用户名" error={form.formState.errors.username?.message}>
          <Input {...form.register("username")} />
        </FormField>
        <FormField label="邮箱" error={form.formState.errors.email?.message}>
          <Input type="email" {...form.register("email")} />
        </FormField>
        <FormField label="状态">
          <Select {...form.register("status")}>
            <option value="active">运行中</option>
            <option value="disabled">已禁用</option>
          </Select>
        </FormField>
        <FormField
          label="联系方式 JSON"
          error={form.formState.errors.contacts?.message}
          hint='例如 {"telegram":"@operator"}'
        >
          <Textarea rows={7} className="wl-code-input" {...form.register("contacts")} />
        </FormField>
      </form>
    </Dialog>
  );
}
