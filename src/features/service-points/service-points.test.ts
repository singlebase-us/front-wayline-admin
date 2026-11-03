import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import {
  deductionProblem,
  formatMultiplier,
  formatServiceMinutes,
  formatSignedPoints,
  isServicePointConflict,
  manualEntryProblem,
  previewDeductionPoints,
  servicePointErrorMessage,
} from "./service-points";

describe("service point formatting", () => {
  it("renders minutes as hours and minutes", () => {
    expect(formatServiceMinutes(0)).toBe("0m");
    expect(formatServiceMinutes(45)).toBe("45m");
    expect(formatServiceMinutes(60)).toBe("1h");
    expect(formatServiceMinutes(750)).toBe("12h 30m");
    expect(formatServiceMinutes(-65)).toBe("-1h 5m");
  });

  it("renders signed points and basis-point multipliers", () => {
    expect(formatSignedPoints(90)).toBe("+90");
    expect(formatSignedPoints(-90)).toBe("-90");
    expect(formatSignedPoints(0)).toBe("0");
    expect(formatMultiplier(10_000)).toBe("×1.0");
    expect(formatMultiplier(15_000)).toBe("×1.5");
    expect(formatMultiplier(12_500)).toBe("×1.25");
  });
});

describe("deduction preview", () => {
  it("rounds weekend points up like the server", () => {
    expect(previewDeductionPoints(60, "workday")).toBe(60);
    expect(previewDeductionPoints(60, "weekend")).toBe(90);
    expect(previewDeductionPoints(1, "weekend")).toBe(2);
    expect(previewDeductionPoints(3, "weekend")).toBe(5);
  });

  it("validates work minutes against the remaining quota and balance", () => {
    const base = { rateType: "workday" as const, remainingMinutes: 120, balance: 1000 };
    expect(deductionProblem({ ...base, workMinutes: 120 })).toBeUndefined();
    expect(deductionProblem({ ...base, workMinutes: 0 })).toMatch("至少 1 分钟");
    expect(deductionProblem({ ...base, workMinutes: 1.5 })).toMatch("至少 1 分钟");
    expect(deductionProblem({ ...base, workMinutes: 121 })).toMatch("超出任务额度");
    expect(deductionProblem({ ...base, remainingMinutes: null, workMinutes: 1 })).toMatch("没有正式预估");
    expect(
      deductionProblem({ ...base, rateType: "weekend", balance: 89, workMinutes: 60 }),
    ).toMatch("需要 90 点");
  });
});

describe("manual entry validation", () => {
  it("requires positive grants and non-zero adjustments", () => {
    expect(manualEntryProblem("grant", 1800, 0)).toBeUndefined();
    expect(manualEntryProblem("grant", 0, 0)).toMatch("大于 0");
    expect(manualEntryProblem("grant", -5, 100)).toMatch("大于 0");
    expect(manualEntryProblem("adjustment", 0, 100)).toMatch("不能为 0");
    expect(manualEntryProblem("adjustment", -100, 100)).toBeUndefined();
    expect(manualEntryProblem("adjustment", -101, 100)).toMatch("余额不足");
  });
});

describe("service point errors", () => {
  it("maps 423xxx business codes to specific guidance", () => {
    expect(servicePointErrorMessage(new ApiError("conflict", 409, 423005))).toMatch("已刷新最新余额");
    expect(servicePointErrorMessage(new ApiError("balance", 409, "423006"))).toMatch("余额不足");
    expect(servicePointErrorMessage(new ApiError("quota", 409, 423007))).toMatch("超出任务额度");
    expect(servicePointErrorMessage(new ApiError("node", 409, 423008))).toMatch("不可扣除");
  });

  it("uses server details to state the exact shortfall", () => {
    expect(
      servicePointErrorMessage(
        new ApiError("balance", 409, 423006, undefined, { required_points: 90, balance_points: 50 }),
      ),
    ).toBe("余额不足：需要 90 点，当前余额 50 点，请先充值");
    expect(
      servicePointErrorMessage(
        new ApiError("quota", 409, 423007, undefined, {
          estimated_minutes: 300,
          deducted_minutes: 280,
          remaining_minutes: 20,
          work_minutes: 60,
        }),
      ),
    ).toBe("超出任务额度：本次 60 分钟，剩余 20m（20 分钟），已刷新剩余额度");
  });

  it("falls back to the normalized message and detects conflicts", () => {
    expect(servicePointErrorMessage(new ApiError("网关超时", 504, 900001))).toBe("网关超时");
    expect(servicePointErrorMessage(new Error("boom"))).toBe("boom");
    expect(isServicePointConflict(new ApiError("conflict", 409, 423005))).toBe(true);
    expect(isServicePointConflict(new ApiError("bad", 400, 423001))).toBe(false);
  });
});
