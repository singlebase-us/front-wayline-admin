import { describe, expect, it } from "vitest";
import type { TaskGraphDocument } from "@/lib/api/types";
import {
  buildGraphMutation,
  completeTaskGraphApply,
  createGraphEdge,
  createSummaryNode,
  createTaskNode,
  formatTaskDuration,
  plannedStartAtFromInputValue,
  plannedStartAtToInputValue,
  removeTaskNode,
  taskAttributes,
  taskGraphApplySteps,
  taskGraphMutationFingerprint,
  validateTaskGraphConnection,
  validateTaskGraph,
} from "./task-graph-model";

describe("task graph model", () => {
  it("accepts a left-to-right task chain ending at the single goal", () => {
    const task = createTaskNode();
    const goal = createSummaryNode();
    const graph = document([task, goal], [createGraphEdge(task.ref, goal.ref)]);

    expect(validateTaskGraph(graph)).toEqual({ valid: true });
  });

  it("rejects cycles and tasks that do not reach the final goal", () => {
    const first = createTaskNode();
    const second = createTaskNode();
    const goal = createSummaryNode();
    expect(
      validateTaskGraph(
        document(
          [first, second, goal],
          [createGraphEdge(first.ref, second.ref), createGraphEdge(second.ref, first.ref)],
        ),
      ).message,
    ).toBe("工作流不能形成循环依赖");
  });

  it("validates interactive edge creation with the graph rules", () => {
    const first = { ...createTaskNode(), ref: "n_first" };
    const second = { ...createTaskNode(), ref: "n_second" };
    const goal = { ...createSummaryNode(), ref: "n_goal" };
    const graph = document(
      [first, second, goal],
      [createGraphEdge(first.ref, second.ref), createGraphEdge(second.ref, goal.ref)],
    );

    expect(validateTaskGraphConnection(graph, first.ref, goal.ref)).toEqual({ valid: true });
    expect(validateTaskGraphConnection(graph, first.ref, first.ref).message).toBe(
      "节点不能连接到自身",
    );
    expect(validateTaskGraphConnection(graph, goal.ref, first.ref).message).toBe(
      "最终目的不能再指向其他节点",
    );
    expect(validateTaskGraphConnection(graph, first.ref, second.ref).message).toBe(
      "该依赖关系已经存在",
    );
    expect(validateTaskGraphConnection(graph, second.ref, first.ref).message).toBe(
      "工作流不能形成循环依赖",
    );

    const disconnected = document([first, second, goal], []);
    expect(validateTaskGraphConnection(disconnected, first.ref, goal.ref)).toEqual({
      valid: true,
    });
  });

  it("builds one atomic mutation for new nodes and edges", () => {
    const base = document([], []);
    const task = createTaskNode();
    const goal = createSummaryNode();
    const mutation = buildGraphMutation(
      base,
      document([task, goal], [createGraphEdge(task.ref, goal.ref)]),
    );

    expect(mutation?.base_revision).toBe(0);
    expect(mutation?.operations.map((operation) => operation.op)).toEqual([
      "create_node",
      "create_node",
      "create_edge",
    ]);
    expect(mutation?.operations[0]).toMatchObject({
      op: "create_node",
      node_type: "task",
      attributes: {
        assignee_developer_profile_ids: [],
      },
    });
    expect(mutation?.operations[0]).not.toHaveProperty(
      "attributes.assignee_developer_profile_id",
    );
  });

  it("preserves all assignee IDs from graph documents", () => {
    const task = createTaskNode();
    task.attributes = {
      ...task.attributes,
      assignee_developer_profile_ids: [
        "10000000-0000-4000-8000-000000000002",
        "10000000-0000-4000-8000-000000000003",
      ],
    };

    expect(taskAttributes(task).assignee_developer_profile_ids).toEqual([
      "10000000-0000-4000-8000-000000000002",
      "10000000-0000-4000-8000-000000000003",
    ]);
  });

  it("writes all selected developer IDs into task update mutations", () => {
    const task = { ...createTaskNode(), ref: "n_TASK000001" };
    const base = document([task], []);
    const developerIds = [
      "10000000-0000-4000-8000-000000000002",
      "10000000-0000-4000-8000-000000000003",
    ];
    const working = document(
      [
        {
          ...task,
          attributes: {
            ...task.attributes,
            assignee_developer_profile_ids: developerIds,
          },
        },
      ],
      [],
    );

    expect(buildGraphMutation(base, working)?.operations).toEqual([
      expect.objectContaining({
        op: "update_node",
        node_ref: task.ref,
        set_attributes: expect.objectContaining({
          assignee_developer_profile_ids: developerIds,
        }),
      }),
    ]);
  });

  it("fingerprints mutation content without its request identity", () => {
    const base = document([], []);
    const task = createTaskNode();
    const goal = createSummaryNode();
    const working = document([task, goal], [createGraphEdge(task.ref, goal.ref)]);
    const first = buildGraphMutation(base, working);
    const second = buildGraphMutation(base, working);

    expect(first?.mutation_id).not.toBe(second?.mutation_id);
    expect(taskGraphMutationFingerprint(first)).toBe(taskGraphMutationFingerprint(second));
  });

  it("publishes directly when no draft was saved", () => {
    expect(taskGraphApplySteps(false, false)).toEqual(["apply-mutation"]);
    expect(taskGraphApplySteps(true, false)).toEqual(["apply-draft"]);
    expect(taskGraphApplySteps(true, true)).toEqual(["save-draft", "apply-draft"]);
  });

  it("promotes the working graph immediately after apply instead of restoring the old base", () => {
    const base = document(
      [{ ...createSummaryNode(), ref: "n_goal", attributes: { title: "旧目标" } }],
      [],
    );
    const added = { ...createTaskNode(), ref: "$node_added" };
    const working = document(
      [added, { ...base.nodes[0]!, attributes: { title: "新目标" } }],
      [{ ...createGraphEdge(added.ref, "n_goal"), ref: "$edge_added" }],
    );

    const published = completeTaskGraphApply(base, working, {
      mutation_id: "10000000-0000-4000-8000-000000000010",
      graph_id: base.graph_id,
      previous_revision: 0,
      revision: 1,
      created_refs: {
        nodes: { $node_added: "n_added" },
        edges: { $edge_added: "e_added" },
      },
    });

    expect(published.revision).toBe(1);
    expect(published.nodes.map((node) => [node.ref, node.attributes.title])).toEqual([
      ["n_added", "新任务"],
      ["n_goal", "新目标"],
    ]);
    expect(published.edges).toEqual([
      expect.objectContaining({ ref: "e_added", source: "n_added", target: "n_goal" }),
    ]);
  });

  it("removes every incident edge when deleting a task node", () => {
    const first = { ...createTaskNode(), ref: "$node_first" };
    const deleted = { ...createTaskNode(), ref: "$node_deleted" };
    const goal = { ...createSummaryNode(), ref: "$node_goal" };
    const graph = document(
      [first, deleted, goal],
      [
        { ...createGraphEdge(first.ref, deleted.ref), ref: "$edge_in" },
        { ...createGraphEdge(deleted.ref, goal.ref), ref: "$edge_out" },
      ],
    );

    const result = removeTaskNode(graph, deleted.ref);

    expect(result.nodes.map((node) => node.ref)).toEqual([first.ref, goal.ref]);
    expect(result.edges).toEqual([]);
  });

  it("formats estimates as minutes, hours and days", () => {
    expect(formatTaskDuration(null)).toBe("—");
    expect(formatTaskDuration(59)).toBe("59 MIN");
    expect(formatTaskDuration(60)).toBe("60 MIN");
    expect(formatTaskDuration(90)).toBe("1.5 HOUR");
    expect(formatTaskDuration(1_440)).toBe("24.0 HOUR");
    expect(formatTaskDuration(1_500)).toBe("1.0 DAY");
    expect(formatTaskDuration(2_160)).toBe("1.5 DAY");
  });

  it("round-trips planned start times through a browser-local datetime value", () => {
    const plannedStartAt = "2026-10-21T08:30:00.000Z";

    expect(
      plannedStartAtFromInputValue(plannedStartAtToInputValue(plannedStartAt)),
    ).toBe(plannedStartAt);
    expect(plannedStartAtToInputValue(null)).toBe("");
    expect(plannedStartAtFromInputValue("")).toBeNull();
  });
});

function document(
  nodes: TaskGraphDocument["nodes"],
  edges: TaskGraphDocument["edges"],
): TaskGraphDocument {
  return {
    schema_version: "graph-document/v1",
    graph_type: "task-graph/v1",
    graph_id: "10000000-0000-4000-8000-000000000001",
    revision: 0,
    nodes,
    edges,
  };
}
