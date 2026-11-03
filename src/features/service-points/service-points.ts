import { ApiError } from "@/lib/api/errors";
import type {
  ServicePointEntryKind,
  ServicePointManualEntryKind,
  ServiceRateType,
} from "@/lib/api/types";

/**
 * 计费倍率（基点）仅用于表单预览。服务端拥有倍率常量并据此实际扣点，客户端只提交 rate_type。
 */
export const PREVIEW_MULTIPLIER_BP: Record<ServiceRateType, number> = {
  workday: 10_000,
  weekend: 15_000,
};

export const NOTE_MAX_LENGTH = 2000;

export const servicePointKeys = {
  account: (organizationId: string) => ["service-point-account", organizationId] as const,
  entries: (organizationId: string) => ["service-point-entries", organizationId] as const,
  usageAll: ["service-point-usage"] as const,
  usage: (deliveryRequestId: string) => ["service-point-usage", deliveryRequestId] as const,
  deductions: (deliveryRequestId: string) =>
    ["service-point-deductions", deliveryRequestId] as const,
};

/** 扣除点数 = ceil(Y × 倍率)，与服务端相同的整数运算，避免浮点误差。 */
export function previewDeductionPoints(workMinutes: number, rateType: ServiceRateType): number {
  return Math.floor((workMinutes * PREVIEW_MULTIPLIER_BP[rateType] + 9_999) / 10_000);
}

/** 1 点 = 1 分钟；以 "12h 30m" 形式展示，负数保留符号。 */
export function formatServiceMinutes(minutes: number): string {
  const sign = minutes < 0 ? "-" : "";
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;
  if (hours === 0) return `${sign}${rest}m`;
  return rest === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${rest}m`;
}

export function formatSignedPoints(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

export function formatMultiplier(multiplierBp: number): string {
  const value = multiplierBp / 10_000;
  return `×${Number.isInteger(value) ? value.toFixed(1) : String(value)}`;
}

export function rateTypeLabel(rateType: ServiceRateType): string {
  return { workday: "工作日", weekend: "周末" }[rateType];
}

export function entryKindLabel(kind: ServicePointEntryKind): string {
  return { grant: "充值", adjustment: "调整", task_deduction: "任务扣除" }[kind];
}

/** 充值 / 调整的业务前置校验；返回错误文案，合法时返回 undefined。 */
export function manualEntryProblem(
  kind: ServicePointManualEntryKind,
  points: number,
  balance: number,
): string | undefined {
  if (!Number.isInteger(points)) return "点数必须是整数";
  if (kind === "grant" && points <= 0) return "充值点数必须大于 0";
  if (kind === "adjustment" && points === 0) return "调整点数不能为 0";
  if (balance + points < 0) return `余额不足：当前余额 ${balance} 点，调整后不能小于 0`;
  return undefined;
}

/** 任务节点扣除的前置校验：Y ≥ 1、累计不超过剩余额度、余额足以支付折算点数。 */
export function deductionProblem(input: {
  workMinutes: number;
  rateType: ServiceRateType;
  remainingMinutes: number | null;
  balance: number;
}): string | undefined {
  const { workMinutes, rateType, remainingMinutes, balance } = input;
  if (!Number.isInteger(workMinutes) || workMinutes < 1) return "扣除工时必须是至少 1 分钟的整数";
  if (remainingMinutes === null) return "该任务没有正式预估，不能扣除";
  if (workMinutes > remainingMinutes) {
    return `超出任务额度：剩余 ${formatServiceMinutes(remainingMinutes)}（${remainingMinutes} 分钟）`;
  }
  const points = previewDeductionPoints(workMinutes, rateType);
  if (points > balance) return `余额不足：需要 ${points} 点，当前余额 ${balance} 点`;
  return undefined;
}

const servicePointErrorMessages: Record<number, string> = {
  423001: "点数请求不合法，请检查填写内容",
  423004: "组织、任务或任务节点不存在",
  423005: "账户已被其他操作更新，已刷新最新余额，请核对后重新提交",
  423006: "组织服务点数余额不足，本次操作不能让余额低于 0，请先充值",
  423007: "超出任务额度：累计扣除工时将超过该任务的正式预估，已刷新剩余额度",
  423008: "该任务当前不可扣除：不在正式任务图中、是最终目的节点或尚未设置预估",
};

export function servicePointErrorCode(error: unknown): number | undefined {
  if (!(error instanceof ApiError) || error.code === undefined) return undefined;
  const code = Number(error.code);
  return Number.isFinite(code) ? code : undefined;
}

/** 将 423xxx 业务错误码转为中文提示；余额与额度冲突优先使用服务端 details 给出具体数字。 */
export function servicePointErrorMessage(error: unknown): string {
  const code = servicePointErrorCode(error);
  const details = error instanceof ApiError ? error.details : undefined;
  if (code === 423006 && isNumber(details?.required_points) && isNumber(details?.balance_points)) {
    return `余额不足：需要 ${details.required_points} 点，当前余额 ${details.balance_points} 点，请先充值`;
  }
  if (code === 423007 && isNumber(details?.remaining_minutes) && isNumber(details?.work_minutes)) {
    const remaining = details.remaining_minutes;
    return `超出任务额度：本次 ${details.work_minutes} 分钟，剩余 ${formatServiceMinutes(remaining)}（${remaining} 分钟），已刷新剩余额度`;
  }
  if (code !== undefined && servicePointErrorMessages[code]) return servicePointErrorMessages[code];
  return error instanceof Error ? error.message : "请求失败";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** 409 表示账户、余额或额度已与页面不一致，需要刷新后让管理员重试。 */
export function isServicePointConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}
