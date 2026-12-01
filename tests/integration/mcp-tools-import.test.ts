/**
 * Integration tests for MCP tool definitions import
 * Covers: AC-13
 *
 * Tests that handleToolsList correctly imports and returns TOOL_DEFINITIONS.
 */

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TOOL_DEFINITIONS } from "../../src/mcp/tools.js";
import type { GroupSchema, NodeSchema } from "../../src/types/schema.js";
import { type McpTestServer, startMcpServer } from "./mcp-harness.js";

describe("MCP handleToolsList Integration", () => {
  let tempDir: string;
  let configPath: string;
  let server: McpTestServer | undefined;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-tools-test-"));
    configPath = path.join(tempDir, "sidechain.json");

    const groupSchema: GroupSchema = {
      "schema-id": "test-group",
      slots: [{ id: "requirements", schema: "test-node" }],
    };

    const nodeSchema: NodeSchema = {
      "schema-id": "test-node",
      metadata: {
        required: ["schema-id"],
        fields: {
          "schema-id": { type: "string" },
        },
      },
      sections: {
        required: [{ id: "overview", type: "text" }],
        optional: [],
      },
    };

    const config = {
      groupSchemas: {
        "test-group": groupSchema,
      },
      nodeSchemas: {
        "test-node": nodeSchema,
      },
      mounts: {
        main: { path: tempDir, groupSchema: "test-group" },
      },
      nodeExtension: ".md",
    };

    await fs.writeFile(configPath, JSON.stringify(config, null, 2));
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("AC-13: handleToolsList returns imported TOOL_DEFINITIONS", async () => {
    server = startMcpServer(configPath);
    await server.request(1, "initialize", {});

    const returnedTools = await server.listTools(2);

    // Verify exact match with TOOL_DEFINITIONS
    expect(returnedTools.length).toBe(TOOL_DEFINITIONS.length);
    for (let i = 0; i < TOOL_DEFINITIONS.length; i++) {
      const expected = TOOL_DEFINITIONS[i];
      const actual = returnedTools[i];
      expect(actual?.name).toBe(expected?.name);
      expect(actual?.description).toBe(expected?.description);
      expect(actual?.inputSchema).toEqual(expected?.inputSchema);
    }
  });

  it("AC-13: Tool definitions match between module and server response", async () => {
    server = startMcpServer(configPath);
    await server.request(1, "initialize");

    const returnedTools = await server.listTools(2);

    expect(returnedTools.map((t) => t.name)).toEqual(TOOL_DEFINITIONS.map((t) => t.name));
  });
});
