import { describe, expect, it } from "vitest";
import { isTaskGraphEditorPath, shouldShowShellChrome } from "./shell-chrome";

describe("task graph editor shell chrome", () => {
  it.each([
    "/tasks/8a19d424-c7ba-4b3f-b985-b54ff85d38bf/graph",
    "/tasks/task-01/graph/",
  ])("recognizes graph editor paths: %s", (pathname) => {
    expect(isTaskGraphEditorPath(pathname)).toBe(true);
  });

  it.each([
    "/tasks",
    "/tasks/task-01",
    "/tasks/task-01/graph/history",
    "/organizations/task-01/graph",
  ])("keeps normal shell chrome outside graph editor paths: %s", (pathname) => {
    expect(isTaskGraphEditorPath(pathname)).toBe(false);
  });

  it("hides chrome by default and shows it only for the explicitly expanded editor", () => {
    const editorPath = "/tasks/task-01/graph";

    expect(shouldShowShellChrome(editorPath, null)).toBe(false);
    expect(shouldShowShellChrome(editorPath, editorPath)).toBe(true);
    expect(shouldShowShellChrome("/tasks/task-02/graph", editorPath)).toBe(false);
    expect(shouldShowShellChrome("/tasks/task-01", null)).toBe(true);
  });
});
