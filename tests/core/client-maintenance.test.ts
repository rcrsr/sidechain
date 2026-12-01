/**
 * Tests for client implementation: rebuildMappings and deleteGroup
 * Covers: IR-31, IR-32, IR-33
 * EC-3, EC-4, EC-5
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Client } from "../../src/core/client.js";
import { NameNotFoundError } from "../../src/core/errors.js";
import type { Store } from "../../src/types/store.js";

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

  describe("rebuildMappings", () => {
    // AC-14: Rebuild recreates mapping file from _meta.json
    it("rebuilds mappings from _meta.json files", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_addr1", schema: "schema1" },
          { id: "sc_g_addr2", schema: "schema2" },
        ];
      };

      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_addr1") {
          return {
            schema: "schema1",
            name: "group-one",
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          };
        }
        if (address === "sc_g_addr2") {
          return {
            schema: "schema2",
            name: "group-two",
            client: "test-client",
            created: "2026-02-14T11:00:00Z",
          };
        }
        throw new Error("Unknown address");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 2 });
      expect(testClient.resolveAddress("group-one")).toBe("sc_g_addr1");
      expect(testClient.resolveAddress("group-two")).toBe("sc_g_addr2");
    });

    // AC-15: Rebuild skips unnamed groups
    it("skips groups without names", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_named", schema: "schema1" },
          { id: "sc_g_unnamed", schema: "schema2" },
        ];
      };

      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_named") {
          return {
            schema: "schema1",
            name: "has-name",
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          };
        }
        if (address === "sc_g_unnamed") {
          return {
            schema: "schema2",
            name: null,
            client: "test-client",
            created: "2026-02-14T11:00:00Z",
          };
        }
        throw new Error("Unknown address");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 1 });
      expect(testClient.resolveAddress("has-name")).toBe("sc_g_named");
      expect(() => testClient.resolveAddress("unnamed")).toThrow(NameNotFoundError);
    });

    // AC-16: Rebuild returns count of recovered mappings
    it("returns count of recovered mappings", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_addr1", schema: "schema1" },
          { id: "sc_g_addr2", schema: "schema2" },
          { id: "sc_g_addr3", schema: "schema3" },
        ];
      };

      const mockGetGroupMeta = async (address: string) => {
        return {
          schema: "schema1",
          name: `group-${address.slice(-5)}`,
          client: "test-client",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 3 });
    });

    // AC-4: Name persists across mapping deletion via _meta.json
    it("recovers mappings after mapping file deletion", async () => {
      const mockList = async () => {
        return [{ id: "sc_g_persisted", schema: "schema1" }];
      };

      const mockGetGroupMeta = async () => {
        return {
          schema: "schema1",
          name: "persistent-group",
          client: "test-client",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      // Create initial mapping
      testClient.saveMapping("persistent-group", "sc_g_persisted");
      expect(testClient.resolveAddress("persistent-group")).toBe("sc_g_persisted");

      // Delete mapping file
      fs.unlinkSync(mappingPath);

      // Verify mapping is gone
      expect(() => testClient.resolveAddress("persistent-group")).toThrow(NameNotFoundError);

      // Rebuild from _meta.json
      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 1 });
      expect(testClient.resolveAddress("persistent-group")).toBe("sc_g_persisted");
    });

    it("returns zero recovered when no groups exist", async () => {
      const mockList = async () => {
        return [];
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, list: mockList },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 0 });
    });

    it("returns zero recovered when all groups are unnamed", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_unnamed1", schema: "schema1" },
          { id: "sc_g_unnamed2", schema: "schema2" },
        ];
      };

      const mockGetGroupMeta = async () => {
        return {
          schema: "schema1",
          name: null,
          client: "test-client",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 0 });
    });

    it("skips groups with inaccessible metadata", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_accessible", schema: "schema1" },
          { id: "sc_g_inaccessible", schema: "schema2" },
        ];
      };

      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_accessible") {
          return {
            schema: "schema1",
            name: "good-group",
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          };
        }
        throw new Error("Cannot read metadata");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 1 });
      expect(testClient.resolveAddress("good-group")).toBe("sc_g_accessible");
    });

    it("handles existing mappings idempotently", async () => {
      const mockList = async () => {
        return [
          { id: "sc_g_existing", schema: "schema1" },
          { id: "sc_g_new", schema: "schema2" },
        ];
      };

      const mockGetGroupMeta = async (address: string) => {
        if (address === "sc_g_existing") {
          return {
            schema: "schema1",
            name: "existing-group",
            client: "test-client",
            created: "2026-02-14T10:00:00Z",
          };
        }
        if (address === "sc_g_new") {
          return {
            schema: "schema2",
            name: "new-group",
            client: "test-client",
            created: "2026-02-14T11:00:00Z",
          };
        }
        throw new Error("Unknown address");
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      // Create mapping for one group
      testClient.saveMapping("existing-group", "sc_g_existing");

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 2 });
      expect(testClient.resolveAddress("existing-group")).toBe("sc_g_existing");
      expect(testClient.resolveAddress("new-group")).toBe("sc_g_new");
    });

    it("rebuilds from empty mapping file", async () => {
      const mockList = async () => {
        return [{ id: "sc_g_recovered", schema: "schema1" }];
      };

      const mockGetGroupMeta = async () => {
        return {
          schema: "schema1",
          name: "recovered-group",
          client: "test-client",
          created: "2026-02-14T10:00:00Z",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: {
          ...mockStore,
          list: mockList,
          getGroupMeta: mockGetGroupMeta,
        },
      });

      // Create empty mapping file
      fs.writeFileSync(mappingPath, "{}", "utf-8");

      const result = await testClient.rebuildMappings();

      expect(result).toEqual({ recovered: 1 });
      expect(testClient.resolveAddress("recovered-group")).toBe("sc_g_recovered");
    });
  });

  describe("deleteGroup", () => {
    // AC-11: Delete by name removes group and mapping
    it("deletes group by name and removes mapping", async () => {
      const mockDeleteGroup = async (address: string) => {
        expect(address).toBe("sc_g_7f3a9c2e");
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      testClient.saveMapping("user-auth", "sc_g_7f3a9c2e");

      const result = await testClient.deleteGroup("user-auth");

      expect(result).toEqual({ ok: true });

      // Verify mapping was removed
      expect(() => testClient.resolveAddress("user-auth")).toThrow(NameNotFoundError);
    });

    // AC-12: Delete by address removes group
    it("deletes group by address", async () => {
      const mockDeleteGroup = async (address: string) => {
        expect(address).toBe("sc_g_abc123");
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      const result = await testClient.deleteGroup("sc_g_abc123");

      expect(result).toEqual({ ok: true });
    });

    // AC-13, EC-6: Delete unregistered name throws NameNotFoundError
    it("throws NameNotFoundError for unregistered name", async () => {
      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: mockStore,
      });

      await expect(testClient.deleteGroup("unknown")).rejects.toThrow(NameNotFoundError);
      await expect(testClient.deleteGroup("unknown")).rejects.toThrow(
        "Name unknown not found in mappings",
      );
    });

    it("deletes by address and removes mapping if exists", async () => {
      const mockDeleteGroup = async (address: string) => {
        expect(address).toBe("sc_g_mapped");
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      testClient.saveMapping("my-group", "sc_g_mapped");

      const result = await testClient.deleteGroup("sc_g_mapped");

      expect(result).toEqual({ ok: true });

      // Verify mapping was removed
      expect(() => testClient.resolveAddress("my-group")).toThrow(NameNotFoundError);
    });

    it("deletes by address without error if no mapping exists", async () => {
      const mockDeleteGroup = async (address: string) => {
        expect(address).toBe("sc_g_unmapped");
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      // No mapping created
      const result = await testClient.deleteGroup("sc_g_unmapped");

      expect(result).toEqual({ ok: true });
    });

    it("propagates store delete errors", async () => {
      const mockDeleteGroup = async () => {
        return {
          ok: false as const,
          error: "DELETE_ERROR",
          message: "Node is locked",
        };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      testClient.saveMapping("locked-group", "sc_g_locked");

      await expect(testClient.deleteGroup("locked-group")).rejects.toThrow("Node is locked");
    });

    it("deletes multiple groups independently", async () => {
      let deletedAddresses: string[] = [];

      const mockDeleteGroup = async (address: string) => {
        deletedAddresses.push(address);
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      testClient.saveMapping("group1", "sc_g_addr1");
      testClient.saveMapping("group2", "sc_g_addr2");
      testClient.saveMapping("group3", "sc_g_addr3");

      await testClient.deleteGroup("group1");
      await testClient.deleteGroup("sc_g_addr2"); // By address
      await testClient.deleteGroup("group3");

      expect(deletedAddresses).toEqual(["sc_g_addr1", "sc_g_addr2", "sc_g_addr3"]);

      // Verify mappings removed
      expect(() => testClient.resolveAddress("group1")).toThrow(NameNotFoundError);
      expect(() => testClient.resolveAddress("group2")).toThrow(NameNotFoundError);
      expect(() => testClient.resolveAddress("group3")).toThrow(NameNotFoundError);
    });

    it("deletes by name resolves to correct address", async () => {
      let capturedAddress = "";

      const mockDeleteGroup = async (address: string) => {
        capturedAddress = address;
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      testClient.saveMapping("my-project", "sc_g_project_address");

      await testClient.deleteGroup("my-project");

      expect(capturedAddress).toBe("sc_g_project_address");
    });

    it("handles empty mappings file on delete by address", async () => {
      const mockDeleteGroup = async (address: string) => {
        expect(address).toBe("sc_g_addr");
        return { ok: true as const };
      };

      const testClient = new Client({
        clientId: "test-client",
        mappingPath,
        store: { ...mockStore, deleteGroup: mockDeleteGroup },
      });

      // No mappings file exists
      const result = await testClient.deleteGroup("sc_g_addr");

      expect(result).toEqual({ ok: true });
    });
  });
});
