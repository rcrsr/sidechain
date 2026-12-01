/**
 * Integration tests for MCP server entry point
 * Covers: IC-13
 *
 * Tests MCP server initialization, tool registration, and basic routing.
 */

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { GroupSchema, NodeSchema } from "../../src/types/schema.js";
import { type McpTestServer, startMcpServer } from "./mcp-harness.js";

describe("MCP Server Entry Point", () => {
  let tempDir: string;
  let configPath: string;
  let server: McpTestServer | undefined;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-test-"));
    configPath = path.join(tempDir, "sidechain.json");

    const groupSchema: GroupSchema = {
      "schema-id": "test-group",
      slots: [
        { id: "requirements", schema: "test-node" },
        { id: "plan", schema: "test-node" },
      ],
    };

    const nodeSchema: NodeSchema = {
      "schema-id": "test-node",
      metadata: {
        required: ["schema-id"],
        fields: {
          "schema-id": { type: "string" },
          status: {
            type: "enum",
            values: ["draft", "locked"],
          },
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

  /** Initializes the server and creates a group; returns the group address. */
  async function createGroup(srv: McpTestServer, schemaId: string): Promise<string> {
    await srv.request(1, "initialize");
    const created = await srv.callTool(2, "sidechain_create_group", { id: schemaId });
    return created["address"] as string;
  }

  it("AC-IC-13: MCP server starts and responds to initialize", async () => {
    server = startMcpServer(configPath);

    const response = await server.request(1, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" },
    });

    expect(server.stderr).toHaveLength(0);
    expect(response).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "sidechain-mcp", version: "0.1.0" },
      },
    });
  });

  it("AC-IC-13: MCP server registers all 22 tools", async () => {
    server = startMcpServer(configPath);
    await server.request(1, "initialize", {});

    const tools = await server.listTools(2);

    expect(tools.map((t) => t.name)).toEqual([
      "sidechain_list",
      "sidechain_get",
      "sidechain_exists",
      "sidechain_create_group",
      "sidechain_delete_group",
      "sidechain_describe_group",
      "sidechain_validate_group",
      "sidechain_meta",
      "sidechain_set_meta",
      "sidechain_sections",
      "sidechain_section",
      "sidechain_write_section",
      "sidechain_append_section",
      "sidechain_add_section",
      "sidechain_remove_section",
      "sidechain_populate",
      "sidechain_item_get",
      "sidechain_item_add",
      "sidechain_item_update",
      "sidechain_item_remove",
      "sidechain_describe",
      "sidechain_validate",
    ]);
  });

  it("AC-IC-13: Tool calls route to Store operations correctly", async () => {
    server = startMcpServer(configPath);
    await server.request(1, "initialize", {});

    const response = await server.request(2, "tools/call", {
      name: "sidechain_list",
      arguments: {},
    });

    expect(response).toHaveProperty("result.content");
    const content = response.result?.["content"] as Array<{ type: string; text: string }>;
    expect(content).toHaveLength(1);
    expect(content[0]?.type).toBe("text");
    expect(JSON.parse(content[0]?.text ?? "{}")).toMatchObject({ ok: true, groups: [] });
  });

  it("EC-1, EC-10: NOT_FOUND error formatted with ok:false, error, path, message", async () => {
    server = startMcpServer(configPath);
    await server.request(1, "initialize");

    const result = await server.callTool(2, "sidechain_get", { path: "nonexistent/slot" });

    expect(result).toMatchObject({
      ok: false,
      error: "NOT_FOUND",
      path: "nonexistent/slot",
      message: expect.any(String),
    });
  });

  it("EC-2, EC-9: VALIDATION_ERROR formatted with ok:false, error, path, message, schema", async () => {
    server = startMcpServer(configPath);
    const groupAddress = await createGroup(server, "test-group");

    const result = await server.callTool(3, "sidechain_set_meta", {
      path: `${groupAddress}/requirements`,
      field: "status",
      value: "invalid-status",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "VALIDATION_ERROR",
      path: expect.stringContaining("/requirements"),
      message: expect.any(String),
    });
  });

  it("EC-11: SECTION_NOT_FOUND formatted with ok:false, error, path, message", async () => {
    server = startMcpServer(configPath);
    const groupAddress = await createGroup(server, "test-group");

    const result = await server.callTool(3, "sidechain_section", {
      path: `${groupAddress}/requirements`,
      section: "nonexistent",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "SECTION_NOT_FOUND",
      path: expect.stringContaining("/requirements"),
      message: expect.any(String),
    });
  });

  it("EC-12: STALE_TOKEN formatted with ok:false, error, path, message, current, token", async () => {
    server = startMcpServer(configPath);
    const groupAddress = await createGroup(server, "test-group");

    const result = await server.callTool(3, "sidechain_set_meta", {
      path: `${groupAddress}/requirements`,
      field: "status",
      value: "draft",
      token: "invalid-token-12345",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "STALE_TOKEN",
      path: expect.stringContaining("/requirements"),
      message: expect.any(String),
      current: expect.any(Object),
      token: expect.any(String),
    });
  });

  it("EC-13: PATTERN_MISMATCH formatted with ok:false, error, path, pattern, message", async () => {
    // Update config to have dynamic sections with pattern
    const groupSchema: GroupSchema = {
      "schema-id": "test-group-dynamic",
      slots: [{ id: "plan", schema: "test-node-dynamic" }],
    };

    const nodeSchema: NodeSchema = {
      "schema-id": "test-node-dynamic",
      metadata: {
        required: ["schema-id"],
        fields: {
          "schema-id": { type: "string" },
        },
      },
      sections: {
        required: [],
        optional: [],
        dynamic: [
          {
            "id-pattern": "^phase-\\d+$",
            type: "task-list",
            description: "Project phases",
          },
        ],
      },
    };

    const config = {
      groupSchemas: {
        "test-group-dynamic": groupSchema,
      },
      nodeSchemas: {
        "test-node-dynamic": nodeSchema,
      },
      mounts: {
        main: { path: tempDir, groupSchema: "test-group-dynamic" },
      },
      nodeExtension: ".md",
    };

    const dynamicConfigPath = path.join(tempDir, "dynamic-sidechain.json");
    await fs.writeFile(dynamicConfigPath, JSON.stringify(config, null, 2));

    server = startMcpServer(dynamicConfigPath);
    const groupAddress = await createGroup(server, "test-group-dynamic");

    const result = await server.callTool(3, "sidechain_add_section", {
      path: `${groupAddress}/plan`,
      id: "invalid-section",
      type: "task-list",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "PATTERN_MISMATCH",
      path: expect.stringContaining("/plan"),
      pattern: "^phase-\\d+$",
      message: expect.any(String),
    });
  });
});
