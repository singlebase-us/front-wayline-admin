import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, RadioTower, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { EnvironmentSwitch } from "@/components/environment-switch";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/errors";
import { authApi } from "@/lib/api/services";
import { useAuthStore } from "@/stores/auth-store";

const schema = z.object({
  email: z.email("请输入有效邮箱"),
  password: z.string().min(1, "请输入密码"),
});
type FormValue = z.infer<typeof schema>;

export function SignInPage() {
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const form = useForm<FormValue>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });
  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: async (session) => {
      setSession(session);
      toast.success("身份验证通过");
      await router.invalidate();
      await router.navigate({ to: "/users" });
    },
  });

  const error = login.error instanceof ApiError ? login.error : null;

  return (
    <main className="wl-login">
      <div className="wl-login__grid" aria-hidden="true" />
      <section className="wl-login__intro">
        <div className="wl-login__brand"><RadioTower /> WAYLINE / CONTROL</div>
        <div className="wl-login__kicker">INTERNAL ACCESS NODE 07</div>
        <h1>让运营系统<br /><em>保持在线。</em></h1>
        <p>用户、组织、开发者与交付任务的统一控制终端。</p>
        <div className="wl-login__telemetry">
          <span><i /> GATEWAY</span><strong>READY</strong>
          <span><i /> IDENTITY</span><strong>RSA-256</strong>
          <span><i /> SESSION</span><strong>ISOLATED</strong>
        </div>
      </section>
      <section className="wl-login__panel">
        <div className="wl-login__panel-head">
          <span>AUTHORIZATION_REQUIRED</span>
          <strong>01</strong>
        </div>
        <div className="wl-login__environment">
          <span>ENVIRONMENT</span>
          <EnvironmentSwitch />
        </div>
        <div className="wl-login__icon"><LockKeyhole /></div>
        <h2>管理员接入</h2>
        <p>输入内部凭据以建立加密会话</p>
        <form onSubmit={form.handleSubmit((value) => login.mutate(value))}>
          <FormField label="ADMIN EMAIL" error={form.formState.errors.email?.message}>
            <Input type="email" autoComplete="username" placeholder="operator@wayline.io" {...form.register("email")} />
          </FormField>
          <FormField label="ACCESS KEY" error={form.formState.errors.password?.message}>
            <div className="wl-password-field">
              <Input type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="••••••••••••" {...form.register("password")} />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "隐藏密码" : "显示密码"}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </FormField>
          {error ? (
            <div className="wl-form-error">
              <strong>AUTH_DENIED</strong> {error.message}
              {error.requestId ? <small>REQ: {error.requestId}</small> : null}
            </div>
          ) : null}
          <Button type="submit" className="wl-login__submit" disabled={login.isPending}>
            <ShieldCheck size={18} /> {login.isPending ? "正在验证…" : "建立安全连接"}
          </Button>
        </form>
        <footer>AUTHORIZED PERSONNEL ONLY // SESSION AUDITED</footer>
      </section>
    </main>
  );
}
