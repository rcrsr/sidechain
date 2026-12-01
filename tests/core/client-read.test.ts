/**
 * Tests for client implementation: get and list
 * Covers: IR-31, IR-32, IR-33
 * EC-3, EC-4, EC-5
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Client } from "../../src/core/client.js";
import { NameNotFoundError } from "../../src/core/errors.js";
import type { NodeResponse, Store } from "../../src/types/store.js";

// Minimal mock Store for Client unit tests
const mockStore: Store = {} as Store;

describe("Client", () => {
  let tempDir: string;
  let mappingPath: string;

  beforeEach(() => {
    // Create temp directory for each test
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "client-test-"));
    mappingPath = path.join(tempDir, "mappings.json");
  });

  afterEach(() => {
    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("get", () => {
    // AC-5: Get by name resolves and returns data
    it("gets node by name with resolution", async () => {
      const mockNodeResponse: NodeResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "test_token",
      };

      const mockGet = async (path: string): Promise<NodeResponse> => {
        expect(path).toBe("sc_g_7f3a9c2e/document");
        return mockNodeResponse;
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("hello-world", "sc_g_7f3a9c2e");

      const result = await testClient.get("hello-world/document");

      expect(result).toEqual(mockNodeResponse);
    });

    // AC-6: Get by address returns data
    it("gets node by address with passthrough", async () => {
      const mockNodeResponse: NodeResponse = {
        metadata: { status: "locked" },
        sections: [{ id: "overview", type: "prose", token: "sec_token" }],
        token: "test_token",
      };

      const mockGet = async (path: string): Promise<NodeResponse> => {
        expect(path).toBe("sc_g_abc123/document");
        return mockNodeResponse;
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      const result = await testClient.get("sc_g_abc123/document");

      expect(result).toEqual(mockNodeResponse);
    });

    // AC-7: Unregistered name error
    // EC-5: Name not in mappings, not valid address
    it("throws NameNotFoundError for unregistered name", async () => {
      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: mockStore,
      });

      await expect(testClient.get("unknown/document")).rejects.toThrow(NameNotFoundError);
      await expect(testClient.get("unknown/document")).rejects.toThrow(
        "Name unknown not found in mappings",
      );
    });

    // AC-24: Address passthrough works regardless of name resolution state
    it("uses address passthrough regardless of mapping state", async () => {
      const mockNodeResponse: NodeResponse = {
        metadata: {},
        sections: [],
        token: "test_token",
      };

      const mockGet = async (path: string): Promise<NodeResponse> => {
        expect(path).toBe("sc_g_xyz789/slot");
        return mockNodeResponse;
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      // No mapping for this address - should still work via passthrough
      const result = await testClient.get("sc_g_xyz789/slot");

      expect(result).toEqual(mockNodeResponse);
    });

    // IR-5: Resolves name to address and reconstructs path
    it("resolves name and reconstructs full path with slot", async () => {
      let capturedPath = "";

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPath = path;
        return {
          metadata: {},
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("my-group", "sc_g_resolved");

      await testClient.get("my-group/requirements");

      expect(capturedPath).toBe("sc_g_resolved/requirements");
    });

    it("handles path with multiple slashes correctly", async () => {
      let capturedPath = "";

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPath = path;
        return {
          metadata: {},
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("my-group", "sc_g_resolved");

      // Path with section and item
      await testClient.get("my-group/slot/section");

      expect(capturedPath).toBe("sc_g_resolved/slot/section");
    });

    it("handles deep paths with name resolution", async () => {
      let capturedPath = "";

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPath = path;
        return {
          metadata: {},
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("project", "sc_g_project_addr");

      await testClient.get("project/plan/phase-1/task-1");

      expect(capturedPath).toBe("sc_g_project_addr/plan/phase-1/task-1");
    });

    it("throws error for path without slot", async () => {
      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: mockStore,
      });

      await expect(testClient.get("group-only")).rejects.toThrow(
        "Path must include slot: group/slot",
      );
    });

    it("handles metadata paths with name resolution", async () => {
      let capturedPath = "";

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPath = path;
        return {
          metadata: { status: "draft" },
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("docs", "sc_g_docs_addr");

      await testClient.get("docs/spec/@meta/status");

      expect(capturedPath).toBe("sc_g_docs_addr/spec/@meta/status");
    });

    it("handles address passthrough with metadata paths", async () => {
      let capturedPath = "";

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPath = path;
        return {
          metadata: { status: "locked" },
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      await testClient.get("sc_g_direct_addr/spec/@meta");

      expect(capturedPath).toBe("sc_g_direct_addr/spec/@meta");
    });

    it("propagates store errors", async () => {
      const mockGet = async (): Promise<NodeResponse> => {
        throw new Error("Store error: node not found");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("test-group", "sc_g_test_addr");

      await expect(testClient.get("test-group/missing")).rejects.toThrow(
        "Store error: node not found",
      );
    });

    it("resolves different names to different addresses", async () => {
      const capturedPaths: string[] = [];

      const mockGet = async (path: string): Promise<NodeResponse> => {
        capturedPaths.push(path);
        return {
          metadata: {},
          sections: [],
          token: "test_token",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, get: mockGet },
      });

      testClient.saveMapping("group-a", "sc_g_addr_a");
      testClient.saveMapping("group-b", "sc_g_addr_b");

      await testClient.get("group-a/slot");
      await testClient.get("group-b/slot");

      expect(capturedPaths).toEqual(["sc_g_addr_a/slot", "sc_g_addr_b/slot"]);
    });
  });

  describe("list", () => {
    // AC-8: List returns name, address, schema, client
    it("returns list with name, address, schema, and client fields", async () => {
      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_7f3a9c2e") {
          return {
            schema: "initiative",
            name: null,
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          };
        }
        throw new Error("Unknown address");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      testClient.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const result = await testClient.list();

      expect(result).toEqual([
        {
          name: "user-auth",
          address: "sc_g_7f3a9c2e",
          schema: "initiative",
          client: "test-client",
        },
      ]);
    });

    // AC-9, AC-22: List returns empty array when no groups
    it("returns empty array when no mappings exist", async () => {
      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: mockStore,
      });

      const result = await testClient.list();

      expect(result).toEqual([]);
    });

    // AC-10: Multiple clients see only their own groups
    it("returns only groups in client mappings", async () => {
      const mockGetGroupMeta = async (address: string) => {
        const metas: Record<string, unknown> = {
          sc_g_addr1: {
            schema: "schema1",
            name: null,
            client: "client-a",
            created: "2026-02-14T10:00:00Z",
          },
          sc_g_addr2: {
            schema: "schema2",
            name: null,
            client: "client-a",
            created: "2026-02-14T11:00:00Z",
          },
        };
        return metas[address] as {
          schema: string;
          name: string | null;
          client: string;
          created: string;
        };
      };

      const clientA = new Client({
        clientId: "client-a",
        mappingPath: path.join(tempDir, "client-a-mappings.json"),
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      const clientB = new Client({
        clientId: "client-b",
        mappingPath: path.join(tempDir, "client-b-mappings.json"),
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      // Client A has two groups
      clientA.saveMapping("group1", "sc_g_addr1");
      clientA.saveMapping("group2", "sc_g_addr2");

      // Client B has no groups
      const resultA = await clientA.list();
      const resultB = await clientB.list();

      expect(resultA).toHaveLength(2);
      expect(resultB).toHaveLength(0);
    });

    // AC-19: List includes client field
    it("includes client field in each result", async () => {
      const mockGetGroupMeta = async (address: string) => {
        const clients: Record<string, string> = {
          sc_g_addr1: "client-alpha",
          sc_g_addr2: "client-beta",
        };
        return {
          schema: "test-schema",
          name: null,
          client: clients[address] ?? "unknown",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      testClient.saveMapping("group1", "sc_g_addr1");
      testClient.saveMapping("group2", "sc_g_addr2");

      const result = await testClient.list();

      expect(result[0]?.client).toBe("client-alpha");
      expect(result[1]?.client).toBe("client-beta");
    });

    it("returns multiple groups with metadata", async () => {
      const mockGetGroupMeta = async (address: string) => {
        const metas: Record<string, unknown> = {
          sc_g_addr1: {
            schema: "initiative",
            name: null,
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          },
          sc_g_addr2: {
            schema: "task",
            name: null,
            client: "test-client",
            created: "2026-02-14T11:00:00Z",
          },
          sc_g_addr3: {
            schema: "document",
            name: null,
            client: "test-client",
            created: "2026-02-14T12:00:00Z",
          },
        };
        return metas[address] as {
          schema: string;
          name: string | null;
          client: string;
          created: string;
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      testClient.saveMapping("user-auth", "sc_g_addr1");
      testClient.saveMapping("payment", "sc_g_addr2");
      testClient.saveMapping("inventory", "sc_g_addr3");

      const result = await testClient.list();

      expect(result).toHaveLength(3);
      expect(result).toEqual([
        {
          name: "user-auth",
          address: "sc_g_addr1",
          schema: "initiative",
          client: "test-client",
        },
        {
          name: "payment",
          address: "sc_g_addr2",
          schema: "task",
          client: "test-client",
        },
        {
          name: "inventory",
          address: "sc_g_addr3",
          schema: "document",
          client: "test-client",
        },
      ]);
    });

    it("skips groups that no longer exist", async () => {
      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_deleted") {
          throw new Error("Group not found");
        }
        return {
          schema: "initiative",
          name: null,
          client: "test-client",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, getGroupMeta: mockGetGroupMeta },
      });

      testClient.saveMapping("existing", "sc_g_exists");
      testClient.saveMapping("deleted", "sc_g_deleted");

      const result = await testClient.list();

      expect(result).toHaveLength(1);
      expect(result[0]?.name).toBe("existing");
    });
  });
});
