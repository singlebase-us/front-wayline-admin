import { describe, expect, it } from "vitest";
import { toggleDeveloperSelection } from "./developer-selection";

describe("developer multi-select", () => {
  it("adds and removes multiple unique developers", () => {
    expect(toggleDeveloperSelection(["developer-1"], "developer-2")).toEqual([
      "developer-1",
      "developer-2",
    ]);
    expect(
      toggleDeveloperSelection(["developer-1", "developer-2"], "developer-1"),
    ).toEqual(["developer-2"]);
  });

  it("does not exceed the backend limit of 20 assignees", () => {
    const selected = Array.from({ length: 20 }, (_, index) => `developer-${index}`);

    expect(toggleDeveloperSelection(selected, "developer-20")).toBe(selected);
  });
});
