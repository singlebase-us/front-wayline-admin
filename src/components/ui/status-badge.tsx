import { cn } from "@/lib/utils";

const labels: Record<string, string> = {
  active: "运行中",
  disabled: "已禁用",
  suspended: "已暂停",
  archived: "已归档",
  planning: "规划中",
  developing: "开发中",
  completed: "已完成",
  waiting_review: "等待双方确认",
  changes_requested: "已要求修改",
};

const positive = new Set(["active", "completed"]);
const warning = new Set(["planning", "suspended", "waiting_review"]);
const danger = new Set(["disabled"]);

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
