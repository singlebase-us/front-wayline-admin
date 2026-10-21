import { describe, expect, it } from "vitest";
import { isUuid, shortId } from "./utils";

describe("display utilities", () => {
  it("recognizes API UUIDs", () => {
    expect(isUuid("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isUuid("not-an-id")).toBe(false);
  });

  it("shortens identifiers without losing both ends", () => {
    expect(shortId("123e4567-e89b-42d3-a456-426614174000")).toBe("123e4567…4000");
  });
});
