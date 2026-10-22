import { describe, expect, it } from "vitest";
import type { TaskGraphDocument } from "@/lib/api/types";
import {
  addTaskFlowNode,
  layoutTaskGraph,
  removeTaskFlowNode,
  taskGraphHandlePolicy,
  type TaskFlowEdge,
  type TaskFlowNode,
} from "./task-graph-canvas";

describe("task graph canvas layout", () => {
  it("keeps invisible non-interactive handles in both canvases so edges have anchors", () => {
    expect(taskGraphHandlePolicy(false, "task")).toEqual({
      source: true,
      target: true,
      connectable: false,
    });
    expect(taskGraphHandlePolicy(false, "summary")).toEqual({
      source: false,
      target: true,
      connectable: false,
    });
    expect(taskGraphHandlePolicy(true, "task")).toEqual({
      source: true,
      target: true,
      connectable: false,
    });
  });

  it("provides explicit node dimensions required by the read-only minimap", async () => {
    const graph = graphFixture();

    const result = await layoutTaskGraph(graph);

    expect(result.nodes).toEqual([
      expect.objectContaining({ id: "n_task", width: 250, height: 142 }),
      expect.objectContaining({ id: "n_goal", width: 250, height: 116 }),
    ]);
  });

  it("keeps the summary position when deleting its preceding task", async () => {
    const graph = graphFixture();
    const task = flowNode(graph.nodes[0]!, { x: 320, y: 140 });
    const summary = flowNode(graph.nodes[1]!, { x: 920, y: 160 });
    const edge: TaskFlowEdge = {
      id: "e_task_goal",
      source: task.id,
      target: summary.id,
      data: { ref: "e_task_goal" },
    };

    const result = removeTaskFlowNode([task, summary], [edge], task.id);

    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0]?.id).toBe(summary.id);
    expect(result.nodes[0]?.position).toEqual(summary.position);
    expect(result.edges).toEqual([]);
  });

  it("adds a free task without changing existing positions or connections", async () => {
    const graph = graphFixture();
    const task = flowNode(graph.nodes[0]!, { x: 320, y: 140 });
    const summary = flowNode(graph.nodes[1]!, { x: 920, y: 160 });
    const edge: TaskFlowEdge = {
      id: "e_task_goal",
      source: task.id,
      target: summary.id,
      data: { ref: "e_task_goal" },
    };
    const addedTask = {
      ...graph.nodes[0]!,
      ref: "$node_added",
      attributes: { ...graph.nodes[0]!.attributes, title: "新增独立任务" },
    };
    const nextGraph = {
      ...graph,
      nodes: [...graph.nodes, addedTask],
      edges: graph.edges,
    };

    const result = await addTaskFlowNode(nextGraph, [task, summary], [edge]);

    expect(result.nodes.find((node) => node.id === task.id)?.position).toEqual(task.position);
    expect(result.nodes.find((node) => node.id === summary.id)?.position).toEqual(summary.position);
    expect(result.nodes.find((node) => node.id === addedTask.ref)?.position.x).toBe(task.position.x);
    expect(result.nodes.find((node) => node.id === addedTask.ref)?.position.y).toBeGreaterThan(task.position.y);
    expect(result.edges).toEqual([edge]);
  });
});

function graphFixture(): TaskGraphDocument {
  return {
    schema_version: "graph-document/v3",
    graph_type: "task-graph/v1",
    graph_id: "10000000-0000-4000-8000-000000000001",
    published_version_id: "20000000-0000-4000-8000-000000000001",
    nodes: [
      {
        ref: "n_task",
        type: "task",
        attributes: {
          title: "实现功能",
          description: "完成任务图",
          status: "implementing",
          priority: "high",
          assignee_developer_profile_ids: [],
          planned_start_at: null,
          estimated_minutes: 90,
          estimate_source: "manual",
        },
        metadata: { comment_count: 2 },
      },
      { ref: "n_goal", type: "summary", attributes: { title: "最终目的" }, metadata: { comment_count: 0 } },
    ],
    edges: [
      { ref: "e_task_goal", source: "n_task", target: "n_goal", attributes: {} },
    ],
  };
}

function flowNode(
  entity: TaskGraphDocument["nodes"][number],
  position: { x: number; y: number },
): TaskFlowNode {
  return {
    id: entity.ref,
    type: "taskGraph",
    position,
    data: { entity },
  };
}
