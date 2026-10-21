import { describe, expect, it } from "vitest";
import {
  shouldFitTaskGraphViewport,
  type TaskGraphInstallReason,
} from "./task-graph-viewport";

describe("task graph viewport policy", () => {
  it("fits only the first graph installation", () => {
    expect(shouldFitTaskGraphViewport("initial")).toBe(true);

    const preservingReasons: TaskGraphInstallReason[] = [
      "source-sync",
      "discard",
      "relayout",
    ];
    for (const reason of preservingReasons) {
      expect(shouldFitTaskGraphViewport(reason), reason).toBe(false);
    }
  });
});
