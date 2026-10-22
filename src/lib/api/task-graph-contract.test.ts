/// <reference types="node" />

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const contractDirectory = new URL("../../../docs/contracts/task-graph/", import.meta.url);
const schemaNames = ["graph-document.v3.schema.json", "task-graph-version.v1.schema.json"] as const;

interface ProtocolManifest {
  schema_version: "wayline-task-graph-protocol-manifest/v1";
  files: Record<(typeof schemaNames)[number], { sha256: string }>;
}

describe("Task Graph protocol contract", () => {
  it("matches the canonical byte-level manifest and uses English Schema text", async () => {
    const manifest = JSON.parse(
      await readFile(new URL("protocol-manifest.json", contractDirectory), "utf8"),
    ) as ProtocolManifest;

    expect(manifest.schema_version).toBe("wayline-task-graph-protocol-manifest/v1");
    for (const schemaName of schemaNames) {
      const contents = await readFile(new URL(schemaName, contractDirectory));
      expect(createHash("sha256").update(contents).digest("hex")).toBe(
        manifest.files[schemaName].sha256,
      );
      const text = contents.toString("utf8");
      expect([...text].every((character) => character.charCodeAt(0) <= 0x7f)).toBe(true);
      const schema = JSON.parse(text) as { examples?: unknown[] };
      expect(schema.examples?.length ?? 0).toBeGreaterThan(0);
    }
  });
});

