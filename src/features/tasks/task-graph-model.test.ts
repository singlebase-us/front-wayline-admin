import { describe, expect, it } from "vitest";
import type {
  DeliveryRequestVersionPayload,
  TaskExecutionDocument,
  TaskGraphDocument,
} from "@/lib/api/types";
import {
  createGraphEdge,
  createSummaryNode,
  createTaskNode,
  formatTaskDuration,
  graphToVersionPayload,
  plannedStartAtFromInputValue,
  plannedStartAtToInputValue,
  removeTaskNode,
  taskAttributes,
  validateTaskGraph,
  validateTaskGraphConnection,
  versionPayloadToGraph,
} from "./task-graph-model";

describe("task graph model", () => {
  it("accepts a left-to-right task chain ending at the single goal", () => {
    const task = createTaskNode();
    const goal = createSummaryNode();
    const graph = document([task, goal], [createGraphEdge(task.ref, goal.ref)]);
    expect(validateTaskGraph(graph)).toEqual({ valid: true });
  });

  it("generates compact AI-readable refs accepted by the version contract", () => {
    expect(createTaskNode().ref).toMatch(/^n_T[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{9}$/);
    expect(createSummaryNode().ref).toBe("n_SUMMARY");
    expect(createGraphEdge("n_TASK001", "n_SUMMARY").ref).toMatch(
      /^e_D[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{9}$/,
    );
  });

  it("validates cycles, duplicates and task convergence", () => {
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

    const chain = document(
      [first, second, goal],
      [createGraphEdge(first.ref, second.ref), createGraphEdge(second.ref, goal.ref)],
    );
    expect(validateTaskGraphConnection(chain, first.ref, goal.ref)).toEqual({ valid: true });
    expect(validateTaskGraphConnection(chain, first.ref, first.ref).message).toBe("节点不能连接到自身");
    expect(validateTaskGraphConnection(chain, first.ref, second.ref).message).toBe("该依赖关系已经存在");
  });

  it("serializes only contract fields into a full version payload", () => {
    const task = createTaskNode();
    task.attributes = {
      ...task.attributes,
      status: "implementing",
      priority: "urgent",
      assignee_developer_profile_ids: ["10000000-0000-4000-8000-000000000002"],
      planned_start_at: "2026-10-21T08:30:00.000Z",
      estimated_minutes: 90,
      estimate_source: "manual",
    };
    const goal = createSummaryNode();
    const payload = graphToVersionPayload(
      document([task, goal], [createGraphEdge(task.ref, goal.ref)]),
    );

    expect(payload.schema_version).toBe("task-graph-version/v1");
    expect(payload).not.toHaveProperty("request");
    const serializedTask = payload.graph.nodes.find((node) => node.type === "task");
    expect(serializedTask?.attributes).toEqual({
      title: "新任务",
      description: "待补充任务说明",
      estimated_minutes: 90,
      estimate_source: "manual",
    });
    expect(serializedTask?.attributes).not.toHaveProperty("status");
    expect(payload.graph.edges[0]).not.toHaveProperty("attributes");
    expect(payload.graph.nodes.map((node) => node.ref)).toEqual(
      [...payload.graph.nodes.map((node) => node.ref)].sort(),
    );
  });

  it("hydrates version nodes with request-wide execution data", () => {
    const publishedTask = createTaskNode();
    const published = document([publishedTask], []);
    const execution: TaskExecutionDocument = {
      schema_version: "task-execution-document/v1",
      delivery_request_id: published.graph_id,
      nodes: [{
        node_ref: publishedTask.ref,
        status: "implementing",
        priority: "high",
        assignee_developer_profile_ids: ["10000000-0000-4000-8000-000000000002"],
        planned_start_at: null,
        lock_version: 2,
        updated_at: "2026-10-21T08:30:00.000Z",
      }],
    };
    const payload: DeliveryRequestVersionPayload = {
      schema_version: "task-graph-version/v1",
      graph: {
        nodes: [{
          ref: publishedTask.ref,
          type: "task",
          attributes: {
            title: "新标题",
            description: "新说明",
            estimated_minutes: null,
            estimate_source: null,
          },
        }],
        edges: [],
      },
    };

    const hydrated = versionPayloadToGraph(published.graph_id, payload, published, execution);
    expect(taskAttributes(hydrated.nodes[0]!).status).toBe("implementing");
    expect(taskAttributes(hydrated.nodes[0]!).title).toBe("新标题");
  });

  it("removes every incident edge when deleting a task node", () => {
    const first = createTaskNode();
    const deleted = createTaskNode();
    const goal = createSummaryNode();
    const graph = document(
      [first, deleted, goal],
      [createGraphEdge(first.ref, deleted.ref), createGraphEdge(deleted.ref, goal.ref)],
    );
    expect(removeTaskNode(graph, deleted.ref).edges).toEqual([]);
  });

  it("formats estimates and browser-local planned start values", () => {
    expect(formatTaskDuration(null)).toBe("—");
    expect(formatTaskDuration(90)).toBe("1.5 HOUR");
    expect(formatTaskDuration(1_500)).toBe("1.0 DAY");
    const planned = "2026-10-21T08:30:00.000Z";
    expect(plannedStartAtFromInputValue(plannedStartAtToInputValue(planned))).toBe(planned);
  });
});

function document(
  nodes: TaskGraphDocument["nodes"],
  edges: TaskGraphDocument["edges"],
): TaskGraphDocument {
  return {
    schema_version: "graph-document/v3",
    graph_type: "task-graph/v1",
    graph_id: "10000000-0000-4000-8000-000000000001",
    published_version_id: "20000000-0000-4000-8000-000000000001",
    nodes,
    edges,
  };
}
