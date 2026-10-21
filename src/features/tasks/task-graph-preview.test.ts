import { describe, expect, it } from "vitest";
import type { DeliveryRequestVersionDiff, TaskGraphDocument } from "@/lib/api/types";
import { buildTaskGraphApprovalPreview } from "./task-graph-preview";

describe("approval graph preview", () => {
  it("builds a union graph and keeps field-level structural changes", () => {
    const preview = buildTaskGraphApprovalPreview(publishedGraph(), diffFixture());

    expect(preview.graph.nodes.map((node) => node.ref)).toEqual([
      "task-update",
      "task-remove",
      "summary",
      "task-add",
    ]);
    expect(preview.graph.nodes.find((node) => node.ref === "task-update")?.attributes).toMatchObject({
      title: "实现审批预览",
      description: "展示字段级差异",
      status: "implementing",
      priority: "high",
    });
    expect(preview.changes.nodes["task-update"]).toMatchObject({
      kind: "updated",
      changedFields: ["title", "description", "estimated_minutes"],
    });
    expect(preview.changes.nodes["task-add"]?.kind).toBe("added");
    expect(preview.changes.nodes["task-remove"]?.kind).toBe("removed");
    expect(preview.changes.edges["edge-update"]?.kind).toBe("updated");
    expect(preview.changes.edges["edge-add"]?.kind).toBe("added");
    expect(preview.changes.edges["edge-remove"]?.kind).toBe("removed");
  });
});

function publishedGraph(): TaskGraphDocument {
  return {
    schema_version: "graph-document/v3",
    graph_type: "task-graph/v1",
    graph_id: "request-id",
    published_version_id: "published-id",
    nodes: [
      {
        ref: "task-update",
        type: "task",
        attributes: {
          title: "实现预览",
          description: "展示图差异",
          estimated_minutes: 60,
          estimate_source: "manual",
          status: "implementing",
          priority: "high",
          assignee_developer_profile_ids: [],
          planned_start_at: null,
        },
        metadata: { comment_count: 2 },
      },
      {
        ref: "task-remove",
        type: "task",
        attributes: { title: "旧任务", description: "将被删除" },
        metadata: { comment_count: 0 },
      },
      { ref: "summary", type: "summary", attributes: { title: "完成迭代" }, metadata: { comment_count: 0 } },
    ],
    edges: [
      { ref: "edge-update", source: "task-update", target: "summary", attributes: {} },
      { ref: "edge-remove", source: "task-remove", target: "summary", attributes: {} },
    ],
  };
}

function diffFixture(): DeliveryRequestVersionDiff {
  return {
    nodes: {
      added: [{ ref: "task-add", type: "task", attributes: { title: "补充测试", description: "覆盖差异图", estimated_minutes: 30, estimate_source: "manual" } }],
      removed: [{ ref: "task-remove", type: "task", attributes: { title: "旧任务", description: "将被删除", estimated_minutes: null, estimate_source: null } }],
      updated: [{
        before: { ref: "task-update", type: "task", attributes: { title: "实现预览", description: "展示图差异", estimated_minutes: 60, estimate_source: "manual" } },
        after: { ref: "task-update", type: "task", attributes: { title: "实现审批预览", description: "展示字段级差异", estimated_minutes: 90, estimate_source: "manual" } },
      }],
    },
    edges: {
      added: [{ ref: "edge-add", source: "task-add", target: "summary" }],
      removed: [{ ref: "edge-remove", source: "task-remove", target: "summary" }],
      updated: [{
        before: { ref: "edge-update", source: "task-update", target: "summary" },
        after: { ref: "edge-update", source: "task-update", target: "task-add" },
      }],
    },
  };
}
