import { describe, expect, it } from "vitest";
import type { AgentPrompt } from "@/lib/api/types";
import { filterPrompts, promptCategory } from "./prompt-filter";

const prompts: AgentPrompt[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    key: "delivery.analysis",
    prompt: "Analyze a delivery request",
    version: 2,
    created_by_admin_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    created_at: "2026-10-20T11:00:00.000Z",
    deleted_at: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    key: "summary",
    prompt: "Create a concise report",
    version: 1,
    created_by_admin_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    created_at: "2026-10-20T12:00:00.000Z",
    deleted_at: null,
  },
];

describe("prompt filters", () => {
  it("derives categories from the key namespace", () => {
    expect(promptCategory("delivery.analysis")).toBe("delivery");
    expect(promptCategory("summary")).toBe("root");
  });

  it("searches keys and prompt content within a category", () => {
    expect(filterPrompts(prompts, "ANALYZE", "delivery")).toEqual([prompts[0]]);
    expect(filterPrompts(prompts, "summary", "")).toEqual([prompts[1]]);
    expect(filterPrompts(prompts, "report", "delivery")).toEqual([]);
  });
});
