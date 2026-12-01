/**
 * Tests for client implementation: mappings and createGroup
 * Covers: IR-31, IR-32, IR-33
 * EC-3, EC-4, EC-5
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Client } from "../../src/core/client.js";
import { MappingError, NameNotFoundError } from "../../src/core/errors.js";
import type { GroupResult, Store } from "../../src/types/store.js";

// Minimal mock Store for Client unit tests
const mockStore: Store = {} as Store;

describe("Client", () => {
  let tempDir: string;
  let mappingPath: string;
  let client: Client;

  beforeEach(() => {
    // Create temp directory for each test
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "client-test-"));
    mappingPath = path.join(tempDir, "mappings.json");
    client = new Client({
      clientId: "test-client",
      mappingPath,
      store: mockStore,
    });
  });

  afterEach(() => {
    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("Constructor", () => {
    // IR-4: Client constructor accepts ClientOptions with clientId, mappingPath, store
    it("accepts ClientOptions with clientId, mappingPath, and store", () => {
      const testClient = new Client({
        clientId: "my-client",
        mappingPath: path.join(tempDir, "test-mappings.json"),
        store: mockStore,
      });

      expect(testClient).toBeInstanceOf(Client);
      expect(testClient.getClientId()).toBe("my-client");
      expect(testClient.getStore()).toBe(mockStore);
    });

    // IC-5: Client constructor compiles with new signature
    it("stores clientId and store fields", () => {
      const clientId = "test-id-123";
      const testClient = new Client({
        clientId,
        mappingPath: path.join(tempDir, "mappings.json"),
        store: mockStore,
      });

      expect(testClient.getClientId()).toBe(clientId);
      expect(testClient.getStore()).toBe(mockStore);
    });
  });

  describe("resolveAddress", () => {
    // IR-31: resolveAddress returns cryptographic address for known name
    it("resolves known name to address", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const address = client.resolveAddress("user-auth");

      expect(address).toBe("sc_g_7f3a9c2e");
    });

    // IR-31: resolveAddress handles multiple mappings
    it("resolves multiple names independently", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("payment", "sc_g_abc12345");

      const addr1 = client.resolveAddress("user-auth");
      const addr2 = client.resolveAddress("payment");

      expect(addr1).toBe("sc_g_7f3a9c2e");
      expect(addr2).toBe("sc_g_abc12345");
    });

    // EC-3: NAME_NOT_FOUND when name not in mappings
    it("throws NAME_NOT_FOUND for unknown name", () => {
      expect(() => client.resolveAddress("unknown")).toThrow(NameNotFoundError);
    });

    // EC-3: NAME_NOT_FOUND includes name in message
    it("includes name in error message", () => {
      expect(() => client.resolveAddress("unknown")).toThrow("Name unknown not found in mappings");
    });

    // EC-3: NAME_NOT_FOUND has correct error code
    it("uses NAME_NOT_FOUND error code", () => {
      try {
        client.resolveAddress("unknown");
        throw new Error("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(NameNotFoundError);
        expect((error as NameNotFoundError).code).toBe("NAME_NOT_FOUND");
      }
    });

    it("resolves name after restart (persistence)", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      // Create new client instance
      const client2 = new Client({
        clientId: "test-client-2",
        mappingPath,
        store: mockStore,
      });
      const address = client2.resolveAddress("user-auth");

      expect(address).toBe("sc_g_7f3a9c2e");
    });
  });

  describe("saveMapping", () => {
    // IR-32: saveMapping persists name-address pair to file
    it("saves name-address mapping to file", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const address = client.resolveAddress("user-auth");
      expect(address).toBe("sc_g_7f3a9c2e");
    });

    // IR-32: saveMapping creates file if missing
    it("creates mapping file if it does not exist", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const exists = fs.existsSync(mappingPath);
      expect(exists).toBe(true);
    });

    // IR-32: saveMapping creates directory if missing
    it("creates parent directory if missing", () => {
      const deepPath = path.join(tempDir, "nested", "deep", "mappings.json");
      const deepClient = new Client({
        clientId: "deep-client",
        mappingPath: deepPath,
        store: mockStore,
      });

      deepClient.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const exists = fs.existsSync(deepPath);
      expect(exists).toBe(true);
    });

    // IR-32: saveMapping with duplicate name + same address is idempotent
    it("is idempotent for same name and address", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const address = client.resolveAddress("user-auth");
      expect(address).toBe("sc_g_7f3a9c2e");
    });

    // EC-4: MAPPING_ERROR when name already mapped to different address
    it("throws MAPPING_ERROR for name conflict", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      expect(() => client.saveMapping("user-auth", "sc_g_different")).toThrow(MappingError);
    });

    // EC-4: MAPPING_ERROR includes name in conflict message
    it("includes name in conflict error message", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      expect(() => client.saveMapping("user-auth", "sc_g_different")).toThrow(
        "Name user-auth already mapped to different address",
      );
    });

    // EC-4: MAPPING_ERROR has correct error code
    it("uses MAPPING_ERROR error code for conflict", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      try {
        client.saveMapping("user-auth", "sc_g_different");
        throw new Error("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(MappingError);
        expect((error as MappingError).code).toBe("MAPPING_ERROR");
      }
    });

    // IR-32: saveMapping stores created timestamp
    it("stores created timestamp with mapping", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const mappings = client.loadMappings();
      expect(mappings["user-auth"]?.created).toBeDefined();
      expect(mappings["user-auth"]?.created).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    // EC-4: MAPPING_ERROR when file unwritable
    it("throws MAPPING_ERROR when file unwritable", () => {
      // Detect WSL or Windows where chmod may not be honored
      const isWslOrWindows =
        process.platform === "win32" ||
        (process.platform === "linux" &&
          fs.existsSync("/proc/version") &&
          fs.readFileSync("/proc/version", "utf-8").toLowerCase().includes("microsoft"));

      if (isWslOrWindows) {
        // Skip on platforms without permission enforcement
        return;
      }

      // Write initial file
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      // Make file read-only
      fs.chmodSync(mappingPath, 0o444);

      try {
        expect(() => client.saveMapping("payment", "sc_g_abc123")).toThrow(MappingError);
      } finally {
        // Restore permissions for cleanup
        fs.chmodSync(mappingPath, 0o644);
      }
    });

    it("uses atomic write with temp file", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      // Verify no temp files left behind
      const files = fs.readdirSync(tempDir);
      expect(files.filter((f) => f.endsWith(".tmp"))).toHaveLength(0);
    });

    it("saves multiple mappings", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("payment", "sc_g_abc123");
      client.saveMapping("inventory", "sc_g_def456");

      const mappings = client.loadMappings();
      expect(Object.keys(mappings)).toHaveLength(3);
      expect(mappings["user-auth"]?.address).toBe("sc_g_7f3a9c2e");
      expect(mappings["payment"]?.address).toBe("sc_g_abc123");
      expect(mappings["inventory"]?.address).toBe("sc_g_def456");
    });
  });

  describe("loadMappings", () => {
    // IR-33: loadMappings returns all stored mappings
    it("returns all stored mappings", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("payment", "sc_g_abc123");

      const mappings = client.loadMappings();

      expect(mappings).toEqual({
        "user-auth": {
          address: "sc_g_7f3a9c2e",
          created: expect.any(String),
        },
        payment: {
          address: "sc_g_abc123",
          created: expect.any(String),
        },
      });
    });

    // IR-33: loadMappings returns Record<string, MappingEntry>
    it("returns correct structure with address and created", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const mappings = client.loadMappings();

      expect(mappings["user-auth"]).toHaveProperty("address");
      expect(mappings["user-auth"]).toHaveProperty("created");
      expect(typeof mappings["user-auth"]?.address).toBe("string");
      expect(typeof mappings["user-auth"]?.created).toBe("string");
    });

    // EC-5: MAPPING_ERROR when mapping file missing
    it("throws MAPPING_ERROR when file does not exist", () => {
      expect(() => client.loadMappings()).toThrow(MappingError);
      expect(() => client.loadMappings()).toThrow("Mapping file not found");
    });

    // EC-5: MAPPING_ERROR has correct error code for missing file
    it("uses MAPPING_ERROR error code for missing file", () => {
      try {
        client.loadMappings();
        throw new Error("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(MappingError);
        expect((error as MappingError).code).toBe("MAPPING_ERROR");
      }
    });

    // EC-5: MAPPING_ERROR when file unreadable
    it("throws MAPPING_ERROR when file unreadable", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      fs.chmodSync(mappingPath, 0o000);

      try {
        expect(() => client.loadMappings()).toThrow(MappingError);
        expect(() => client.loadMappings()).toThrow("Cannot read mapping file");
      } finally {
        // Restore permissions for cleanup
        fs.chmodSync(mappingPath, 0o644);
      }
    });

    // EC-5: MAPPING_ERROR when JSON malformed
    it("throws MAPPING_ERROR for malformed JSON", () => {
      fs.writeFileSync(mappingPath, "{ invalid json }", "utf-8");

      expect(() => client.loadMappings()).toThrow(MappingError);
      expect(() => client.loadMappings()).toThrow("Invalid JSON in mapping file");
    });

    // EC-5: MAPPING_ERROR has correct error code for malformed JSON
    it("uses MAPPING_ERROR error code for malformed JSON", () => {
      fs.writeFileSync(mappingPath, "{ invalid json }", "utf-8");

      try {
        client.loadMappings();
        throw new Error("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(MappingError);
        expect((error as MappingError).code).toBe("MAPPING_ERROR");
      }
    });

    it("returns empty object for empty mappings file", () => {
      fs.writeFileSync(mappingPath, "{}", "utf-8");

      const mappings = client.loadMappings();

      expect(mappings).toEqual({});
    });

    it("handles file with whitespace and formatting", () => {
      const formatted = JSON.stringify(
        {
          "user-auth": {
            address: "sc_g_7f3a9c2e",
            created: "2026-02-05T10:00:00Z",
          },
        },
        null,
        2,
      );
      fs.writeFileSync(mappingPath, formatted, "utf-8");

      const mappings = client.loadMappings();

      expect(mappings["user-auth"]?.address).toBe("sc_g_7f3a9c2e");
    });
  });

  describe("Integration Scenarios", () => {
    it("supports complete workflow: save, resolve, load", () => {
      // Save mappings
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("payment", "sc_g_abc123");

      // Resolve individual names
      expect(client.resolveAddress("user-auth")).toBe("sc_g_7f3a9c2e");
      expect(client.resolveAddress("payment")).toBe("sc_g_abc123");

      // Load all mappings
      const all = client.loadMappings();
      expect(Object.keys(all)).toHaveLength(2);
    });

    it("handles multiple clients with same mapping file", () => {
      const client1 = new Client({
        clientId: "client-1",
        mappingPath,
        store: mockStore,
      });
      const client2 = new Client({
        clientId: "client-2",
        mappingPath,
        store: mockStore,
      });

      client1.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client2.saveMapping("payment", "sc_g_abc123");

      // Both clients see both mappings
      expect(client1.resolveAddress("payment")).toBe("sc_g_abc123");
      expect(client2.resolveAddress("user-auth")).toBe("sc_g_7f3a9c2e");
    });

    it("preserves mappings across client restart", () => {
      client.saveMapping("user-auth", "sc_g_7f3a9c2e");
      client.saveMapping("payment", "sc_g_abc123");

      // Create new client instance
      const client2 = new Client({
        clientId: "client-restart",
        mappingPath,
        store: mockStore,
      });

      const mappings = client2.loadMappings();
      expect(Object.keys(mappings)).toHaveLength(2);
      expect(client2.resolveAddress("user-auth")).toBe("sc_g_7f3a9c2e");
    });

    it("supports capability-based access pattern", () => {
      // Store returns address, client saves mapping
      const address = "sc_g_7f3a9c2e";
      client.saveMapping("user-auth", address);

      // LLM uses friendly name, client resolves to address
      const resolved = client.resolveAddress("user-auth");

      // Store operations use address (capability token)
      expect(resolved).toBe(address);
    });
  });

  describe("Edge Cases", () => {
    it("handles mapping file with no parent directory", () => {
      const rootPath = path.join(tempDir, "mappings.json");
      const rootClient = new Client({
        clientId: "root-client",
        mappingPath: rootPath,
        store: mockStore,
      });

      rootClient.saveMapping("user-auth", "sc_g_7f3a9c2e");

      expect(rootClient.resolveAddress("user-auth")).toBe("sc_g_7f3a9c2e");
    });

    it("handles names with special characters", () => {
      client.saveMapping("user-auth-v2", "sc_g_7f3a9c2e");
      client.saveMapping("payment_system", "sc_g_abc123");
      client.saveMapping("inventory.old", "sc_g_def456");

      expect(client.resolveAddress("user-auth-v2")).toBe("sc_g_7f3a9c2e");
      expect(client.resolveAddress("payment_system")).toBe("sc_g_abc123");
      expect(client.resolveAddress("inventory.old")).toBe("sc_g_def456");
    });

    it("handles addresses with different formats", () => {
      client.saveMapping("group1", "sc_g_abc123");
      client.saveMapping("group2", "sc_g_0000000000000001");
      client.saveMapping("group3", "sc_g_ffffffffffffffff");

      expect(client.resolveAddress("group1")).toBe("sc_g_abc123");
      expect(client.resolveAddress("group2")).toBe("sc_g_0000000000000001");
      expect(client.resolveAddress("group3")).toBe("sc_g_ffffffffffffffff");
    });

    it("resolves mapping path to absolute path", () => {
      const relativeClient = new Client({
        clientId: "relative-client",
        mappingPath: "./relative/path/mappings.json",
        store: mockStore,
      });

      // Should work with relative path (converted to absolute internally)
      relativeClient.saveMapping("test", "sc_g_abc123");

      const resolved = relativeClient.resolveAddress("test");
      expect(resolved).toBe("sc_g_abc123");
    });

    it("handles empty name", () => {
      client.saveMapping("", "sc_g_empty");

      expect(client.resolveAddress("")).toBe("sc_g_empty");
    });

    it("handles empty address", () => {
      client.saveMapping("empty-addr", "");

      expect(client.resolveAddress("empty-addr")).toBe("");
    });
  });

  describe("createGroup", () => {
    // AC-1: Create named group returns { address, schema, name }
    it("creates named group with schema and name", async () => {
      const mockCreateGroup = async (
        schemaId: string,
        opts?: { client: string; name?: string },
      ): Promise<GroupResult> => {
        expect(schemaId).toBe("test-schema");
        expect(opts?.client).toBe("test-client");
        expect(opts?.name).toBe("my-group");
        return { address: "sc_g_7f3a9c2e", schema: "test-schema" };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      const result = await testClient.createGroup("test-schema", {
        name: "my-group",
      });

      expect(result).toEqual({
        address: "sc_g_7f3a9c2e",
        schema: "test-schema",
        name: "my-group",
      });

      // Verify mapping was saved
      expect(testClient.resolveAddress("my-group")).toBe("sc_g_7f3a9c2e");
    });

    // AC-2: Create unnamed group returns { address, schema }
    it("creates unnamed group with schema only", async () => {
      const mockCreateGroup = async (
        schemaId: string,
        opts?: { client: string; name?: string },
      ): Promise<GroupResult> => {
        expect(schemaId).toBe("test-schema");
        expect(opts?.client).toBe("test-client");
        expect(opts?.name).toBeUndefined();
        return { address: "sc_g_abc12345", schema: "test-schema" };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      const result = await testClient.createGroup("test-schema");

      expect(result).toEqual({
        address: "sc_g_abc12345",
        schema: "test-schema",
      });
      expect(result).not.toHaveProperty("name");

      // Verify no mapping was saved
      expect(() => testClient.resolveAddress("test-schema")).toThrow(NameNotFoundError);
    });

    // AC-3: Duplicate name raises MappingError
    // EC-4: Name already mapped to different address raises MappingError
    it("throws MappingError when creating group with duplicate name", async () => {
      let callCount = 0;
      const mockCreateGroup = async (
        schemaId: string,
        _opts?: { client: string; name?: string },
      ): Promise<GroupResult> => {
        // Return different addresses for successive calls
        callCount++;
        return {
          address: callCount === 1 ? "sc_g_first_addr" : "sc_g_second_addr",
          schema: schemaId,
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      // Create first group with name
      await testClient.createGroup("test-schema", { name: "existing-group" });

      // Try to create second group with same name but different address
      await expect(
        testClient.createGroup("test-schema", { name: "existing-group" }),
      ).rejects.toThrow(MappingError);
      await expect(
        testClient.createGroup("test-schema", { name: "existing-group" }),
      ).rejects.toThrow("Name existing-group already mapped to different address");
    });

    // IR-4: createGroup calls store.createGroup with clientId
    it("passes clientId to store.createGroup", async () => {
      let capturedOpts: { client: string; name?: string } | undefined;

      const mockCreateGroup = async (
        schemaId: string,
        opts?: { client: string; name?: string },
      ): Promise<GroupResult> => {
        capturedOpts = opts;
        return { address: "sc_g_test", schema: schemaId };
      };

      const testClient = new Client({
        clientId: "my-special-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      await testClient.createGroup("test-schema", { name: "test-group" });

      expect(capturedOpts?.client).toBe("my-special-client");
      expect(capturedOpts?.name).toBe("test-group");
    });

    it("creates multiple groups with different names", async () => {
      let addressCounter = 0;
      const mockCreateGroup = async (schemaId: string): Promise<GroupResult> => {
        addressCounter++;
        return {
          address: `sc_g_addr${addressCounter}`,
          schema: schemaId,
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      const result1 = await testClient.createGroup("schema1", {
        name: "group1",
      });
      const result2 = await testClient.createGroup("schema2", {
        name: "group2",
      });

      expect(result1).toEqual({
        address: "sc_g_addr1",
        schema: "schema1",
        name: "group1",
      });
      expect(result2).toEqual({
        address: "sc_g_addr2",
        schema: "schema2",
        name: "group2",
      });

      // Both mappings should be saved
      expect(testClient.resolveAddress("group1")).toBe("sc_g_addr1");
      expect(testClient.resolveAddress("group2")).toBe("sc_g_addr2");
    });

    it("allows same name if address matches (idempotent)", async () => {
      const mockCreateGroup = async (schemaId: string): Promise<GroupResult> => {
        return { address: "sc_g_same_addr", schema: schemaId };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      // Create first group
      const result1 = await testClient.createGroup("test-schema", {
        name: "idempotent-group",
      });

      // Create second group with same name and same address (idempotent)
      const result2 = await testClient.createGroup("test-schema", {
        name: "idempotent-group",
      });

      expect(result1.address).toBe("sc_g_same_addr");
      expect(result2.address).toBe("sc_g_same_addr");
      expect(testClient.resolveAddress("idempotent-group")).toBe("sc_g_same_addr");
    });

    it("creates unnamed group without saving mapping", async () => {
      const mockCreateGroup = async (schemaId: string): Promise<GroupResult> => {
        return { address: "sc_g_unnamed", schema: schemaId };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      await testClient.createGroup("test-schema");

      // Load mappings to verify nothing was saved
      expect(() => testClient.loadMappings()).toThrow(MappingError);
      expect(() => testClient.loadMappings()).toThrow("Mapping file not found");
    });

    it("propagates store errors", async () => {
      const mockCreateGroup = async (): Promise<GroupResult> => {
        throw new Error("Store error: invalid schema");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, createGroup: mockCreateGroup },
      });

      await expect(testClient.createGroup("invalid-schema")).rejects.toThrow(
        "Store error: invalid schema",
      );
    });
  });
});
