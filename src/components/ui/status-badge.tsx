import { cn } from "@/lib/utils";

const labels: Record<string, string> = {
  active: "运行中",
  disabled: "已禁用",
  suspended: "已暂停",
  archived: "已归档",
  pending_analysis: "待分析",
  agent_analyzing: "分析中",
  analysis_failed: "分析失败",
  needs_revision: "待修订",
  confirming: "待确认",
  developing: "开发中",
  completed: "已完成",
};

const positive = new Set(["active", "completed"]);
const warning = new Set(["pending_analysis", "needs_revision", "confirming", "suspended"]);
const danger = new Set(["disabled", "analysis_failed"]);

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "wl-badge",
        positive.has(status) && "wl-badge--positive",
        warning.has(status) && "wl-badge--warning",
        danger.has(status) && "wl-badge--danger",
      )}
    >
      <span className="wl-badge__dot" />
      {labels[status] ?? status}
    </span>
  );
}
