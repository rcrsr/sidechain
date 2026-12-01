/**
 * Tests for CLI command routing and argument validation
 * Covers: IR-11, IR-12, IC-9, EC-27, EC-28, AC-15, AC-16, AC-17, AC-18, AC-30, AC-31
 *
 * Validates:
 * - All 20+ CLI commands route correctly to Store methods
 * - Argument validation helpers (requireArg, parseJsonFlag)
 * - Error handling for missing/invalid arguments
 * - Mock store operations (no filesystem I/O)
 */

import { beforeEach, describe, expect, test, vi } from "vitest";

import type { ControlPlane } from "../../src/types/control-plane.js";
import type { Store } from "../../src/types/store.js";
import { createMockStore, parseJsonFlag, requireArg, routeCommand } from "./harness.js";

describe("CLI Argument Validation Helpers", () => {
  describe("requireArg", () => {
    test("returns argument when present at index", () => {
      const args = ["group-id", "slot-id"];
      const result = requireArg(args, 0, "group");
      expect(result).toBe("group-id");
    });

    test("throws error when argument undefined at index [EC-27]", () => {
      const args = ["group-id"];
      expect(() => requireArg(args, 1, "slot")).toThrow("Missing required argument: slot");
    });

    test("throws error for out-of-bounds index", () => {
      const args = ["group-id"];
      expect(() => requireArg(args, 5, "field")).toThrow("Missing required argument: field");
    });
  });

  describe("parseJsonFlag", () => {
    test("parses valid JSON from flag value", () => {
      const flags = { data: '{"status":"draft"}' };
      const result = parseJsonFlag(flags, "data");
      expect(result).toEqual({ status: "draft" });
    });

    test("throws error for malformed JSON [EC-28]", () => {
      const flags = { data: "{invalid json}" };
      expect(() => parseJsonFlag(flags, "data")).toThrow(/Invalid JSON in --data:/);
    });

    test("throws error when flag missing", () => {
      const flags = {};
      expect(() => parseJsonFlag(flags, "data")).toThrow("Missing required flag: --data");
    });

    test("throws error when flag is boolean", () => {
      const flags = { data: true };
      expect(() => parseJsonFlag(flags, "data")).toThrow("Missing required flag: --data");
    });
  });
});

describe("CLI Command Routing", () => {
  let store: Store & ControlPlane;

  beforeEach(() => {
    store = createMockStore();
  });

  describe("list", () => {
    test("routes to store.list() without group argument", async () => {
      vi.mocked(store.list).mockResolvedValue([{ id: "sc_g_123", schema: "initiative" }]);

      const result = await routeCommand(store, "list", [], {});

      expect(store.list).toHaveBeenCalledWith();
      expect(result).toEqual({
        ok: true,
        groups: [{ id: "sc_g_123", schema: "initiative" }],
      });
    });

    test("routes to store.list(group) with group argument", async () => {
      vi.mocked(store.list).mockResolvedValue([
        { id: "spec", schema: "specification", empty: false },
      ]);

      const result = await routeCommand(store, "list", ["sc_g_123"], {});

      expect(store.list).toHaveBeenCalledWith("sc_g_123");
      expect(result).toEqual({
        ok: true,
        slots: [{ id: "spec", schema: "specification", empty: false }],
      });
    });
  });

  describe("get", () => {
    test("routes to store.get(path)", async () => {
      vi.mocked(store.get).mockResolvedValue({
        metadata: { status: "draft" },
        sections: [],
        token: "token_123",
      });

      const result = await routeCommand(store, "get", ["sc_g_123/spec"], {});

      expect(store.get).toHaveBeenCalledWith("sc_g_123/spec");
      expect(result).toEqual({
        ok: true,
        metadata: { status: "draft" },
        sections: [],
        token: "token_123",
      });
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "get", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });
  });

  describe("exists", () => {
    test("routes to store.exists(path)", async () => {
      vi.mocked(store.exists).mockResolvedValue(true);

      const result = await routeCommand(store, "exists", ["sc_g_123/spec"], {});

      expect(store.exists).toHaveBeenCalledWith("sc_g_123/spec");
      expect(result).toEqual({ ok: true, exists: true });
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "exists", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });
  });

  describe("create-group", () => {
    test('routes to store.createGroup(id, { client: "cli" }) by default [IR-4, AC-5]', async () => {
      vi.mocked(store.createGroup).mockResolvedValue({
        address: "sc_g_abc",
        schema: "initiative",
      });

      const result = await routeCommand(store, "create-group", ["initiative"], {});

      expect(store.createGroup).toHaveBeenCalledWith("initiative", {
        client: "cli",
      });
      expect(result).toEqual({
        ok: true,
        address: "sc_g_abc",
        schema: "initiative",
      });
    });

    test("routes to store.createGroup(id, { client }) with --client flag [AC-5]", async () => {
      vi.mocked(store.createGroup).mockResolvedValue({
        address: "sc_g_def",
        schema: "initiative",
      });

      const result = await routeCommand(store, "create-group", ["initiative"], {
        client: "custom-client",
      });

      expect(store.createGroup).toHaveBeenCalledWith("initiative", {
        client: "custom-client",
      });
      expect(result).toEqual({
        ok: true,
        address: "sc_g_def",
        schema: "initiative",
      });
    });

    test("throws error when schema-id missing [EC-8]", async () => {
      await expect(routeCommand(store, "create-group", [], {})).rejects.toThrow(
        "Missing required argument: schema-id",
      );
    });

    test("propagates InvalidSchemaError from store [EC-9]", async () => {
      const error = new Error("Invalid schema: unknown-schema");
      error.name = "InvalidSchemaError";
      vi.mocked(store.createGroup).mockRejectedValue(error);

      await expect(routeCommand(store, "create-group", ["unknown-schema"], {})).rejects.toThrow(
        "Invalid schema: unknown-schema",
      );
    });
  });

  describe("delete-group", () => {
    test("routes to store.deleteGroup(id)", async () => {
      vi.mocked(store.deleteGroup).mockResolvedValue({
        ok: true,
        value: undefined,
      });

      const result = await routeCommand(store, "delete-group", ["sc_g_123"], {});

      expect(store.deleteGroup).toHaveBeenCalledWith("sc_g_123");
      expect(result).toEqual({ ok: true, value: undefined });
    });

    test("throws error when group-address missing", async () => {
      await expect(routeCommand(store, "delete-group", [], {})).rejects.toThrow(
        "Missing required argument: group-address",
      );
    });
  });

  describe("describe-group", () => {
    test("routes to store.describeGroup(group)", async () => {
      vi.mocked(store.describeGroup).mockResolvedValue({
        address: "sc_g_123",
        schema: "initiative",
        slots: [],
      });

      const result = await routeCommand(store, "describe-group", ["sc_g_123"], {});

      expect(store.describeGroup).toHaveBeenCalledWith("sc_g_123");
      expect(result).toEqual({
        ok: true,
        address: "sc_g_123",
        schema: "initiative",
        slots: [],
      });
    });

    test("throws error when group-address missing", async () => {
      await expect(routeCommand(store, "describe-group", [], {})).rejects.toThrow(
        "Missing required argument: group-address",
      );
    });
  });

  describe("validate-group", () => {
    test("routes to store.validateGroup(group)", async () => {
      vi.mocked(store.validateGroup).mockResolvedValue({
        valid: true,
        errors: [],
      });

      const result = await routeCommand(store, "validate-group", ["sc_g_123"], {});

      expect(store.validateGroup).toHaveBeenCalledWith("sc_g_123");
      expect(result).toEqual({ ok: true, valid: true, errors: [] });
    });

    test("throws error when group-address missing", async () => {
      await expect(routeCommand(store, "validate-group", [], {})).rejects.toThrow(
        "Missing required argument: group-address",
      );
    });
  });

  describe("meta", () => {
    test("routes to store.meta(path) without field", async () => {
      vi.mocked(store.meta).mockResolvedValue({
        metadata: { status: "draft" },
        token: "token_123",
      });

      const result = await routeCommand(store, "meta", ["sc_g_123/spec"], {});

      expect(store.meta).toHaveBeenCalledWith("sc_g_123/spec");
      expect(result).toEqual({
        ok: true,
        metadata: { status: "draft" },
        token: "token_123",
      });
    });

    test("routes to store.meta(path, field) with field", async () => {
      vi.mocked(store.meta).mockResolvedValue({
        value: "draft",
        token: "token_123",
      });

      const result = await routeCommand(store, "meta", ["sc_g_123/spec", "status"], {});

      expect(store.meta).toHaveBeenCalledWith("sc_g_123/spec", "status");
      expect(result).toEqual({
        ok: true,
        value: "draft",
        token: "token_123",
      });
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "meta", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });
  });

  describe("set-meta", () => {
    test("routes to store.setMeta(path, field, value)", async () => {
      vi.mocked(store.setMeta).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
      });

      const result = await routeCommand(
        store,
        "set-meta",
        ["sc_g_123/spec", "status", "locked"],
        {},
      );

      expect(store.setMeta).toHaveBeenCalledWith("sc_g_123/spec", "status", "locked");
      expect(result).toEqual({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
      });
    });

    test("throws error when arguments missing", async () => {
      await expect(
        routeCommand(store, "set-meta", ["sc_g_123/spec", "status"], {}),
      ).rejects.toThrow("Missing required arguments: path, field, value");
    });
  });

  describe("sections", () => {
    test("routes to store.sections(path)", async () => {
      vi.mocked(store.sections).mockResolvedValue([{ id: "overview", type: "text" }]);

      const result = await routeCommand(store, "sections", ["sc_g_123/spec"], {});

      expect(store.sections).toHaveBeenCalledWith("sc_g_123/spec");
      expect(result).toEqual({
        ok: true,
        sections: [{ id: "overview", type: "text" }],
      });
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "sections", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });
  });

  describe("section", () => {
    test("routes to store.section(path, section)", async () => {
      vi.mocked(store.section).mockResolvedValue({
        id: "overview",
        type: "text",
        content: "Content here",
        token: "token_123",
      });

      const result = await routeCommand(store, "section", ["sc_g_123/spec", "overview"], {});

      expect(store.section).toHaveBeenCalledWith("sc_g_123/spec", "overview");
      expect(result).toEqual({
        ok: true,
        id: "overview",
        type: "text",
        content: "Content here",
        token: "token_123",
      });
    });

    test("throws error when arguments missing", async () => {
      await expect(routeCommand(store, "section", ["sc_g_123/spec"], {})).rejects.toThrow(
        "Missing required arguments: path, section-id",
      );
    });
  });

  describe("write-section", () => {
    test("routes to store.writeSection(path, section, content)", async () => {
      vi.mocked(store.writeSection).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
        nodeToken: "node_token_123",
      });

      const result = await routeCommand(store, "write-section", ["sc_g_123/spec", "overview"], {
        content: "New content",
      });

      expect(store.writeSection).toHaveBeenCalledWith("sc_g_123/spec", "overview", "New content");
      expect(result).toEqual({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
        nodeToken: "node_token_123",
      });
    });

    test("throws error when arguments missing", async () => {
      await expect(
        routeCommand(store, "write-section", ["sc_g_123/spec", "overview"], {}),
      ).rejects.toThrow("Missing required arguments: path, section-id, --content");
    });
  });

  describe("append-section", () => {
    test("routes to store.appendSection(path, section, content)", async () => {
      vi.mocked(store.appendSection).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
        nodeToken: "node_token_123",
      });

      const result = await routeCommand(store, "append-section", ["sc_g_123/spec", "overview"], {
        content: "Appended text",
      });

      expect(store.appendSection).toHaveBeenCalledWith(
        "sc_g_123/spec",
        "overview",
        "Appended text",
      );
      expect(result).toEqual({
        ok: true,
        path: "sc_g_123/spec",
        token: "token_123",
        nodeToken: "node_token_123",
      });
    });

    test("throws error when arguments missing", async () => {
      await expect(
        routeCommand(store, "append-section", ["sc_g_123/spec", "overview"], {}),
      ).rejects.toThrow("Missing required arguments: path, section-id, --content");
    });
  });

  describe("add-section", () => {
    test("routes to store.addSection(path, def) without after", async () => {
      vi.mocked(store.addSection).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
      });

      const result = await routeCommand(store, "add-section", ["sc_g_123/spec"], {
        id: "notes",
        type: "text",
      });

      expect(store.addSection).toHaveBeenCalledWith("sc_g_123/spec", {
        id: "notes",
        type: "text",
      });
      expect(result).toEqual({ ok: true, path: "sc_g_123/spec" });
    });

    test("routes to store.addSection(path, def) with after", async () => {
      vi.mocked(store.addSection).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
      });

      await routeCommand(store, "add-section", ["sc_g_123/spec"], {
        id: "notes",
        type: "text",
        after: "overview",
      });

      expect(store.addSection).toHaveBeenCalledWith("sc_g_123/spec", {
        id: "notes",
        type: "text",
        after: "overview",
      });
    });

    test("throws error when arguments missing", async () => {
      await expect(
        routeCommand(store, "add-section", ["sc_g_123/spec"], { id: "notes" }),
      ).rejects.toThrow("Missing required arguments: path, --id, --type");
    });
  });

  describe("remove-section", () => {
    test("routes to store.removeSection(path, section)", async () => {
      vi.mocked(store.removeSection).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
      });

      const result = await routeCommand(store, "remove-section", ["sc_g_123/spec", "notes"], {});

      expect(store.removeSection).toHaveBeenCalledWith("sc_g_123/spec", "notes");
      expect(result).toEqual({ ok: true, path: "sc_g_123/spec" });
    });

    test("throws error when arguments missing", async () => {
      await expect(routeCommand(store, "remove-section", ["sc_g_123/spec"], {})).rejects.toThrow(
        "Missing required arguments: path, section-id",
      );
    });
  });

  describe("populate", () => {
    test("routes to store.populate(path, data)", async () => {
      vi.mocked(store.populate).mockResolvedValue({
        ok: true,
        path: "sc_g_123/spec",
        sections: 2,
        metadata: 1,
        token: "token_123",
      });

      const result = await routeCommand(store, "populate", ["sc_g_123/spec"], {
        data: '{"metadata":{"status":"draft"},"sections":{"overview":"Content"}}',
      });

      expect(store.populate).toHaveBeenCalledWith("sc_g_123/spec", {
        metadata: { status: "draft" },
        sections: { overview: "Content" },
      });
      expect(result).toEqual({
        ok: true,
        path: "sc_g_123/spec",
        sections: 2,
        metadata: 1,
        token: "token_123",
      });
    });

    test("throws error for malformed JSON in --data", async () => {
      await expect(
        routeCommand(store, "populate", ["sc_g_123/spec"], {
          data: "{invalid json}",
        }),
      ).rejects.toThrow(/Invalid JSON in --data:/);
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "populate", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });

    test("throws error when --data missing", async () => {
      await expect(routeCommand(store, "populate", ["sc_g_123/spec"], {})).rejects.toThrow(
        "Missing required flag: --data or --file",
      );
    });
  });

  describe("item operations", () => {
    describe("item get", () => {
      test("routes to store.item.get(path, section, item)", async () => {
        vi.mocked(store.item.get).mockResolvedValue({
          content: { id: "1.1", title: "Task 1" },
          token: "token_123",
        });

        const result = await routeCommand(
          store,
          "item",
          ["get", "sc_g_123/plan", "phase-1", "1.1"],
          {},
        );

        expect(store.item.get).toHaveBeenCalledWith("sc_g_123/plan", "phase-1", "1.1");
        expect(result).toEqual({
          ok: true,
          content: { id: "1.1", title: "Task 1" },
          token: "token_123",
        });
      });

      test("throws error when item-id missing", async () => {
        await expect(
          routeCommand(store, "item", ["get", "sc_g_123/plan", "phase-1"], {}),
        ).rejects.toThrow("Missing required argument: item-id");
      });
    });

    describe("item add", () => {
      test("routes to store.item.add(path, section, data)", async () => {
        vi.mocked(store.item.add).mockResolvedValue({
          ok: true,
          path: "sc_g_123/plan",
          item: "1.1",
          token: "token_123",
          nodeToken: "node_token_123",
        });

        const result = await routeCommand(store, "item", ["add", "sc_g_123/plan", "phase-1"], {
          data: '{"title":"New task"}',
        });

        expect(store.item.add).toHaveBeenCalledWith("sc_g_123/plan", "phase-1", {
          title: "New task",
        });
        expect(result).toEqual({
          ok: true,
          path: "sc_g_123/plan",
          item: "1.1",
          token: "token_123",
          nodeToken: "node_token_123",
        });
      });

      test("throws error for malformed JSON in --data", async () => {
        await expect(
          routeCommand(store, "item", ["add", "sc_g_123/plan", "phase-1"], {
            data: "{invalid}",
          }),
        ).rejects.toThrow(/Invalid JSON in --data:/);
      });

      test("throws error when --data missing", async () => {
        await expect(
          routeCommand(store, "item", ["add", "sc_g_123/plan", "phase-1"], {}),
        ).rejects.toThrow("Missing required flag: --data");
      });
    });

    describe("item update", () => {
      test("routes to store.item.update(path, section, item, data)", async () => {
        vi.mocked(store.item.update).mockResolvedValue({
          ok: true,
          path: "sc_g_123/plan",
          item: "1.1",
          previous: { title: "Old title" },
          token: "token_123",
          nodeToken: "node_token_123",
        });

        const result = await routeCommand(
          store,
          "item",
          ["update", "sc_g_123/plan", "phase-1", "1.1"],
          { data: '{"title":"Updated title"}' },
        );

        expect(store.item.update).toHaveBeenCalledWith("sc_g_123/plan", "phase-1", "1.1", {
          title: "Updated title",
        });
        expect(result).toEqual({
          ok: true,
          path: "sc_g_123/plan",
          item: "1.1",
          previous: { title: "Old title" },
          token: "token_123",
          nodeToken: "node_token_123",
        });
      });

      test("throws error when arguments missing", async () => {
        await expect(
          routeCommand(store, "item", ["update", "sc_g_123/plan", "phase-1"], {}),
        ).rejects.toThrow("Missing required arguments: item-id, --data");
      });
    });

    describe("item remove", () => {
      test("routes to store.item.remove(path, section, item)", async () => {
        vi.mocked(store.item.remove).mockResolvedValue({
          ok: true,
          path: "sc_g_123/plan",
        });

        const result = await routeCommand(
          store,
          "item",
          ["remove", "sc_g_123/plan", "phase-1", "1.1"],
          {},
        );

        expect(store.item.remove).toHaveBeenCalledWith("sc_g_123/plan", "phase-1", "1.1");
        expect(result).toEqual({ ok: true, path: "sc_g_123/plan" });
      });

      test("throws error when item-id missing", async () => {
        await expect(
          routeCommand(store, "item", ["remove", "sc_g_123/plan", "phase-1"], {}),
        ).rejects.toThrow("Missing required argument: item-id");
      });
    });

    test("throws error for unknown item operation", async () => {
      await expect(
        routeCommand(store, "item", ["unknown", "sc_g_123/plan", "phase-1"], {}),
      ).rejects.toThrow("Unknown item operation: unknown");
    });

    test("throws error when item arguments missing", async () => {
      await expect(routeCommand(store, "item", ["get", "sc_g_123/plan"], {})).rejects.toThrow(
        "Missing required arguments: operation, path, section-id",
      );
    });
  });

  describe("mounts", () => {
    test("routes to store.mounts()", async () => {
      vi.mocked(store.mounts).mockResolvedValue([{ id: "conduct", path: "/conduct" }]);

      const result = await routeCommand(store, "mounts", [], {});

      expect(store.mounts).toHaveBeenCalledWith();
      expect(result).toEqual({
        ok: true,
        mounts: [{ id: "conduct", path: "/conduct" }],
      });
    });
  });

  describe("info", () => {
    test("routes to store.info()", async () => {
      vi.mocked(store.info).mockResolvedValue({
        version: "1.0.0",
        groups: 5,
      });

      const result = await routeCommand(store, "info", [], {});

      expect(store.info).toHaveBeenCalledWith();
      expect(result).toEqual({
        ok: true,
        version: "1.0.0",
        groups: 5,
      });
    });
  });

  describe("list-schemas", () => {
    test("routes to store.listSchemas()", async () => {
      vi.mocked(store.listSchemas).mockResolvedValue(["initiative", "plan"]);

      const result = await routeCommand(store, "list-schemas", [], {});

      expect(store.listSchemas).toHaveBeenCalledWith();
      expect(result).toEqual({
        ok: true,
        schemas: ["initiative", "plan"],
      });
    });
  });

  describe("get-schema", () => {
    test("routes to store.getSchema(id)", async () => {
      vi.mocked(store.getSchema).mockResolvedValue({
        "schema-id": "initiative",
        slots: [],
      });

      const result = await routeCommand(store, "get-schema", ["initiative"], {});

      expect(store.getSchema).toHaveBeenCalledWith("initiative");
      expect(result).toEqual({
        ok: true,
        schema: { "schema-id": "initiative", slots: [] },
      });
    });

    test("throws error when schema-id missing", async () => {
      await expect(routeCommand(store, "get-schema", [], {})).rejects.toThrow(
        "Missing required argument: schema-id",
      );
    });
  });

  describe("list-content-types", () => {
    test("routes to store.listContentTypes()", async () => {
      vi.mocked(store.listContentTypes).mockResolvedValue(["text", "task-list"]);

      const result = await routeCommand(store, "list-content-types", [], {});

      expect(store.listContentTypes).toHaveBeenCalledWith();
      expect(result).toEqual({
        ok: true,
        contentTypes: ["text", "task-list"],
      });
    });
  });

  describe("describe", () => {
    test("routes to store.describe(schema-or-path)", async () => {
      vi.mocked(store.describe).mockResolvedValue({
        schema: "specification",
        metadata: {},
        sections: [],
      });

      const result = await routeCommand(store, "describe", ["specification"], {});

      expect(store.describe).toHaveBeenCalledWith("specification");
      expect(result).toEqual({
        ok: true,
        schema: "specification",
        metadata: {},
        sections: [],
      });
    });

    test("throws error when schema-or-path missing", async () => {
      await expect(routeCommand(store, "describe", [], {})).rejects.toThrow(
        "Missing required argument: schema-or-path",
      );
    });
  });

  describe("validate", () => {
    test("routes to store.validate(path)", async () => {
      vi.mocked(store.validate).mockResolvedValue({
        valid: true,
        errors: [],
      });

      const result = await routeCommand(store, "validate", ["sc_g_123/spec"], {});

      expect(store.validate).toHaveBeenCalledWith("sc_g_123/spec");
      expect(result).toEqual({ ok: true, valid: true, errors: [] });
    });

    test("throws error when path missing", async () => {
      await expect(routeCommand(store, "validate", [], {})).rejects.toThrow(
        "Missing required argument: path",
      );
    });
  });

  describe("Unknown command", () => {
    test("throws error for unknown command", async () => {
      await expect(routeCommand(store, "unknown-command", [], {})).rejects.toThrow(
        "Unknown command: unknown-command",
      );
    });
  });
});
