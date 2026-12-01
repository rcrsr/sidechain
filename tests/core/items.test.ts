/**
 * Tests for Store item operations
 * Covered: IR-19, IR-20, IR-21, IR-22, EC-7, EC-8, EC-9, EC-10, EC-11, EC-12,
 *          EC-27, EC-28, EC-29, AC-15, AC-30, AC-37, IR-28, IR-29
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  NotFoundError,
  SectionNotFoundError,
  StaleTokenError,
  ValidationError,
} from "../../src/core/errors.js";
import type { Store } from "../../src/types/store.js";
import {
  cleanupTestStore,
  setupTestStoreWithGroup,
  type TestStoreSetup,
} from "../fixtures/index.js";

describe("Item Operations", () => {
  let setup: TestStoreSetup & { groupAddress: string };
  let store: Store;
  let groupAddress: string;

  beforeEach(async () => {
    setup = await setupTestStoreWithGroup((tempDir) => ({
      mounts: {
        main: {
          path: path.join(tempDir, "groups"),
          groupSchema: "test-group",
        },
      },
      groupSchemas: {
        "test-group": {
          "schema-id": "test-group",
          slots: [{ id: "plan", schema: "test-plan" }],
        },
      },
      nodeSchemas: {
        "test-plan": {
          "schema-id": "test-plan",
          metadata: {
            fields: {
              status: {
                type: "enum",
                values: ["draft", "locked"],
                required: true,
                description: "Plan status",
              },
            },
          },
          sections: {
            required: [{ id: "overview", type: "text" }],
            optional: [
              { id: "tasks", type: "task-list" },
              { id: "notes", type: "text" },
              { id: "items", type: "collection" },
              { id: "checks", type: "checklist" },
              { id: "grid", type: "table" },
              { id: "refs", type: "reference-list" },
              { id: "meta", type: "key-value" },
            ],
            dynamic: [{ "id-pattern": "phase-{n}", type: "task-list", min: 1 }],
          },
        },
      },
    }));
    store = setup.store;
    groupAddress = setup.groupAddress;

    // Populate all sections. All typed sections start empty — items are seeded
    // via store.item.add so content is always in the correct serialized format.
    await store.populate(`${groupAddress}/plan`, {
      metadata: { status: "draft" },
      sections: {
        overview: "Initial overview",
        notes: "Some notes",
        "phase-1": { title: "", items: [] },
        "phase-2": { title: "", items: [] },
        tasks: { title: "", items: [] },
        items: [],
        checks: [],
        grid: { columns: [{ id: "name", type: "string" }], rows: [] },
        refs: [],
        meta: [],
      },
    });

    // Seed phase-2 with valid task-list items for item.get tests.
    await store.writeSection(`${groupAddress}/plan`, "phase-2", {
      title: "Phase 2",
      items: [
        { id: "2.1", title: "Task A", status: "todo", body: "Body A" },
        { id: "2.2", title: "Task B", status: "done" },
      ],
    });

    // Seed checks (checklist) with two entries for item.update/token tests.
    await store.item.add(`${groupAddress}/plan`, "checks", {
      id: "chk-1",
      label: "First check",
      checked: false,
    });
    await store.item.add(`${groupAddress}/plan`, "checks", {
      id: "chk-2",
      label: "Second check",
      checked: true,
    });

    // Seed phase-1 with valid task-list content for item.remove tests.
    await store.writeSection(`${groupAddress}/plan`, "phase-1", {
      title: "Phase 1",
      items: [
        { id: "1.1", title: "Task 1", status: "todo" },
        { id: "1.2", title: "Task 2", status: "todo" },
      ],
    });
  });

  afterEach(async () => {
    await cleanupTestStore(setup);
  });

  describe("item.get(path, section, item) - retrieve item", () => {
    // IR-19: item.get returns item from structured section
    it("returns item content and token from structured section", async () => {
      const result = await store.item.get(`${groupAddress}/plan`, "phase-2", "2.1");

      expect(result).toHaveProperty("content");
      expect(result).toHaveProperty("token");
      expect(result.token).toMatch(/^sc_t_sec_/);

      const item = result.content as {
        id: string;
        title: string;
        status: string;
        body?: string;
      };
      expect(item.id).toBe("2.1");
      expect(item.title).toBe("Task A");
      expect(item.status).toBe("todo");
    });

    it("returns second item from structured section", async () => {
      const result = await store.item.get(`${groupAddress}/plan`, "phase-2", "2.2");

      const item = result.content as {
        id: string;
        title: string;
        status: string;
      };
      expect(item.id).toBe("2.2");
      expect(item.title).toBe("Task B");
      expect(item.status).toBe("done");
    });

    // EC-7: Section not found
    it("throws SECTION_NOT_FOUND when section does not exist", async () => {
      await expect(store.item.get(`${groupAddress}/plan`, "nonexistent", "item-1")).rejects.toThrow(
        SectionNotFoundError,
      );

      try {
        await store.item.get(`${groupAddress}/plan`, "nonexistent", "item-1");
      } catch (error) {
        expect(error).toBeInstanceOf(SectionNotFoundError);
        expect((error as SectionNotFoundError).path).toBe(`${groupAddress}/plan/nonexistent`);
        expect((error as SectionNotFoundError).message).toContain(
          "Section 'nonexistent' not found in node",
        );
      }
    });

    // EC-8: Content not array (text section)
    it("throws VALIDATION_ERROR when section content is not an array", async () => {
      await expect(store.item.get(`${groupAddress}/plan`, "notes", "item-1")).rejects.toThrow(
        ValidationError,
      );

      try {
        await store.item.get(`${groupAddress}/plan`, "notes", "item-1");
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toBe("Section content is not an array");
      }
    });

    // EC-9: Item not found
    it("throws NOT_FOUND when item not found in section", async () => {
      await expect(
        store.item.get(`${groupAddress}/plan`, "phase-2", "nonexistent"),
      ).rejects.toThrow(NotFoundError);

      try {
        await store.item.get(`${groupAddress}/plan`, "phase-2", "nonexistent");
      } catch (error) {
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).message).toBe("Item 'nonexistent' not found in section");
      }
    });
  });

  describe("item.add(path, section, data) - add item", () => {
    // IR-28: item.add dispatches to addChecklistItem for checklist sections
    // Uses checklist because its serialize/deserialize round-trips correctly.
    it("dispatches to addChecklistItem and round-trips via item.get", async () => {
      const result = await store.item.add(`${groupAddress}/plan`, "checks", {
        id: "chk-3",
        label: "Third check",
        checked: false,
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("chk-3");
      expect(result.path).toBe(`${groupAddress}/plan/checks/chk-3`);
      expect(result.token).toMatch(/^sc_t_sec_/);
      expect(result.nodeToken).toMatch(/^sc_t_node_/);

      // Round-trip: item.get must find the added item
      const got = await store.item.get(`${groupAddress}/plan`, "checks", "chk-3");
      const item = got.content as {
        id: string;
        label: string;
        checked: boolean;
      };
      expect(item.id).toBe("chk-3");
      expect(item.label).toBe("Third check");
      expect(item.checked).toBe(false);
    });

    // IR-28: item.add dispatches to addCollectionItem for collection sections
    it("dispatches to addCollectionItem for collection sections", async () => {
      // Start from empty items section to avoid collection multi-item round-trip bug
      const result = await store.item.add(`${groupAddress}/plan`, "items", {
        id: "c-1",
        title: "First item",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("c-1");
      expect(result.path).toBe(`${groupAddress}/plan/items/c-1`);
    });

    // IR-28: item.add dispatches to addRow for table sections
    it("dispatches to addRow for table sections", async () => {
      const result = await store.item.add(`${groupAddress}/plan`, "grid", {
        id: "row-1",
        name: "Alice",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("row-1");
    });

    // IR-28: item.add dispatches to addRef for reference-list sections
    it("dispatches to addRef for reference-list sections", async () => {
      const result = await store.item.add(`${groupAddress}/plan`, "refs", {
        id: "ref-1",
        target: "some/path",
        relation: "depends-on",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("ref-1");
    });

    // IR-28: item.add dispatches to addKVPair for key-value sections
    it("dispatches to addKVPair for key-value sections", async () => {
      const result = await store.item.add(`${groupAddress}/plan`, "meta", {
        key: "author",
        value: "Alice",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("author");
      expect(result.path).toBe(`${groupAddress}/plan/meta/author`);
    });

    // AC-37: Auto-generated ID when data.id not provided (addRef auto-generates)
    it("auto-generates ID when none provided (reference-list)", async () => {
      const result = await store.item.add(`${groupAddress}/plan`, "refs", {
        target: "auto/id/test",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBeTruthy();
      expect(result.token).toMatch(/^sc_t_sec_/);
      expect(result.nodeToken).toMatch(/^sc_t_node_/);
    });

    // EC-28: Text section item add
    // AC-30: Item add to text section returns VALIDATION_ERROR
    it("throws VALIDATION_ERROR when adding to text section", async () => {
      await expect(
        store.item.add(`${groupAddress}/plan`, "overview", {
          text: "Some content",
        }),
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/plan`, "overview", {
          text: "Some content",
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toBe("Cannot add item to text section");
      }
    });

    // EC-29: task-list sections reject generic item.add
    it("throws VALIDATION_ERROR when adding to task-list section", async () => {
      await expect(
        store.item.add(`${groupAddress}/plan`, "phase-2", {
          id: "x",
          title: "Task",
          status: "todo",
        }),
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/plan`, "phase-2", {
          id: "x",
          title: "Task",
          status: "todo",
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toBe(
          "Content type 'task-list' does not support item operations",
        );
      }
    });

    // EC-27: TypeError from addChecklistItem wraps as ValidationError
    it("wraps TypeError from content type operation as ValidationError", async () => {
      // addChecklistItem throws TypeError for missing label field
      await expect(
        store.item.add(`${groupAddress}/plan`, "checks", {
          id: "bad-item",
          checked: false,
          // label is required by addChecklistItem but omitted
        }),
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/plan`, "checks", {
          id: "bad-item",
          checked: false,
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toMatch(/^Content type 'checklist': /);
      }
    });

    // EC-11: Duplicate item ID (wrapped as EC-27 ValidationError)
    it("throws VALIDATION_ERROR when adding duplicate ID", async () => {
      await expect(
        store.item.add(`${groupAddress}/plan`, "checks", {
          id: "chk-1",
          label: "Duplicate",
          checked: false,
        }),
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/plan`, "checks", {
          id: "chk-1",
          label: "Duplicate",
          checked: false,
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toMatch(/^Content type 'checklist': /);
        expect((error as ValidationError).message).toContain("'chk-1'");
      }
    });

    it("throws SECTION_NOT_FOUND when section does not exist", async () => {
      await expect(
        store.item.add(`${groupAddress}/plan`, "nonexistent", {
          label: "Item",
          checked: false,
        }),
      ).rejects.toThrow(SectionNotFoundError);
    });
  });

  describe("item.update(path, section, item, fields, opts?) - update item", () => {
    // IR-29: item.update dispatches to updateChecklistItem for checklist sections
    it("updates checklist item and returns previous value", async () => {
      const result = await store.item.update(`${groupAddress}/plan`, "checks", "chk-1", {
        label: "Updated first check",
        checked: true,
      });

      expect(result.ok).toBe(true);
      expect(result.path).toBe(`${groupAddress}/plan/checks/chk-1`);
      expect(result.item).toBe("chk-1");
      expect(result.token).toMatch(/^sc_t_sec_/);
      expect(result.nodeToken).toMatch(/^sc_t_node_/);

      const prev = result.previous as {
        id: string;
        label: string;
        checked: boolean;
      };
      expect(prev.id).toBe("chk-1");
      expect(prev.label).toBe("First check");
      expect(prev.checked).toBe(false);
    });

    // IR-29: Round-trip — update then get confirms persisted value
    it("round-trips update: updated value visible via item.get", async () => {
      await store.item.update(`${groupAddress}/plan`, "checks", "chk-1", {
        checked: true,
      });

      const got = await store.item.get(`${groupAddress}/plan`, "checks", "chk-1");
      const item = got.content as { id: string; checked: boolean };
      expect(item.checked).toBe(true);
    });

    // IR-29: item.update dispatches to updateKVPair for key-value sections
    it("updates key-value pair via updateKVPair dispatch", async () => {
      await store.item.add(`${groupAddress}/plan`, "meta", {
        key: "author",
        value: "Alice",
      });

      const result = await store.item.update(`${groupAddress}/plan`, "meta", "author", {
        value: "Bob",
      });

      expect(result.ok).toBe(true);
      expect(result.item).toBe("author");
    });

    // EC-27: TypeError from updateChecklistItem wraps as ValidationError
    it("wraps TypeError from update operation as ValidationError", async () => {
      // updateChecklistItem throws TypeError when item not found
      await expect(
        store.item.update(`${groupAddress}/plan`, "checks", "nonexistent", {
          checked: true,
        }),
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.update(`${groupAddress}/plan`, "checks", "nonexistent", { checked: true });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).message).toMatch(/^Content type 'checklist': /);
      }
    });

    // EC-12: Stale token on update
    it("throws STALE_TOKEN when section token is stale", async () => {
      const sectionResult = await store.section(`${groupAddress}/plan`, "checks");
      const token = sectionResult.token;

      // Modify checks via item.add to invalidate the token
      await store.item.add(`${groupAddress}/plan`, "checks", {
        id: "chk-stale",
        label: "Stale trigger",
        checked: false,
      });

      await expect(
        store.item.update(
          `${groupAddress}/plan`,
          "checks",
          "chk-1",
          { label: "Stale update" },
          { token },
        ),
      ).rejects.toThrow(StaleTokenError);

      try {
        await store.item.update(
          `${groupAddress}/plan`,
          "checks",
          "chk-1",
          { label: "Stale update" },
          { token },
        );
      } catch (error) {
        expect(error).toBeInstanceOf(StaleTokenError);
        expect((error as StaleTokenError).code).toBe("STALE_TOKEN");
        expect((error as StaleTokenError).current).toHaveProperty("metadata");
        expect((error as StaleTokenError).current).toHaveProperty("sections");
        expect((error as StaleTokenError).token).toMatch(/^sc_t_sec_/);
      }
    });

    it("succeeds with valid section token", async () => {
      const sectionResult = await store.section(`${groupAddress}/plan`, "checks");
      const token = sectionResult.token;

      const result = await store.item.update(
        `${groupAddress}/plan`,
        "checks",
        "chk-1",
        { label: "Updated with token" },
        { token },
      );

      expect(result.ok).toBe(true);
      expect(result.token).not.toBe(token);
    });

    it("succeeds with valid node token", async () => {
      const { token: nodeToken } = await store.get(`${groupAddress}/plan`);

      const result = await store.item.update(
        `${groupAddress}/plan`,
        "checks",
        "chk-1",
        { label: "Updated with node token" },
        { token: nodeToken },
      );

      expect(result.ok).toBe(true);
    });

    it("throws SECTION_NOT_FOUND when section does not exist", async () => {
      await expect(
        store.item.update(`${groupAddress}/plan`, "nonexistent", "chk-1", {
          checked: true,
        }),
      ).rejects.toThrow(SectionNotFoundError);
    });
  });

  describe("item.remove(path, section, item) - remove item", () => {
    // item.remove deserializes and serializes via the content type
    it("removes item from structured section", async () => {
      const result = await store.item.remove(`${groupAddress}/plan`, "phase-1", "1.1");

      expect(result.ok).toBe(true);
      expect(result.path).toBe(`${groupAddress}/plan/phase-1/1.1`);
    });

    it("removes second item from structured section", async () => {
      const result = await store.item.remove(`${groupAddress}/plan`, "phase-1", "1.2");

      expect(result.ok).toBe(true);
    });

    it("throws SECTION_NOT_FOUND when section does not exist", async () => {
      await expect(
        store.item.remove(`${groupAddress}/plan`, "nonexistent", "item-1"),
      ).rejects.toThrow(SectionNotFoundError);
    });

    it("throws error when item not found", async () => {
      await expect(
        store.item.remove(`${groupAddress}/plan`, "phase-1", "nonexistent"),
      ).rejects.toThrow("Item 'nonexistent' not found in section");
    });

    it("removes all items from section successfully", async () => {
      const r1 = await store.item.remove(`${groupAddress}/plan`, "phase-1", "1.1");
      const r2 = await store.item.remove(`${groupAddress}/plan`, "phase-1", "1.2");

      expect(r1.ok).toBe(true);
      expect(r2.ok).toBe(true);
    });

    it("removes the item from stored task-list content and returns tokens", async () => {
      const result = await store.item.remove(`${groupAddress}/plan`, "phase-1", "1.1");

      const section = await store.section(`${groupAddress}/plan`, "phase-1");
      expect((section.content as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([
        "1.2",
      ]);
      expect(result.token).toBe(section.token);
    });

    it("removes a key-value pair by key", async () => {
      await store.item.add(`${groupAddress}/plan`, "meta", { key: "k1", value: "v1" });

      await store.item.remove(`${groupAddress}/plan`, "meta", "k1");

      const section = await store.section(`${groupAddress}/plan`, "meta");
      expect(section.content).toEqual([]);
    });

    it("rejects remove with a stale section token", async () => {
      await expect(
        store.item.remove(`${groupAddress}/plan`, "phase-1", "1.1", { token: "sc_t_sec_stale" }),
      ).rejects.toThrow(StaleTokenError);
    });

    it("rejects remove on a text section", async () => {
      await expect(store.item.remove(`${groupAddress}/plan`, "notes", "x")).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe("key-value, validation and token chaining", () => {
    it("item.get finds a key-value pair by key", async () => {
      await store.item.add(`${groupAddress}/plan`, "meta", { key: "k1", value: "v1" });

      const result = await store.item.get(`${groupAddress}/plan`, "meta", "k1");

      expect(result.content).toEqual({ key: "k1", value: "v1" });
    });

    it("item.update rejects changing an item id", async () => {
      await expect(
        store.item.update(`${groupAddress}/plan`, "checks", "chk-1", { id: "other" }),
      ).rejects.toThrow(ValidationError);
    });

    it("item.add maps malformed stored content to ValidationError", async () => {
      const planFile = path.join(setup.groupsDir, groupAddress, "plan.md");
      const src = await fs.readFile(planFile, "utf-8");
      await fs.writeFile(
        planFile,
        src.replace(/(## Items\n)\n*(?=## |$)/, "$1\nnot a collection item\n\n"),
        "utf-8",
      );

      await expect(
        store.item.add(`${groupAddress}/plan`, "items", { id: "a", title: "A" }),
      ).rejects.toThrow(ValidationError);
    });

    it("item.add token is accepted by the next write", async () => {
      const checks = await store.item.add(`${groupAddress}/plan`, "checks", {
        id: "chk-9",
        label: "L",
        checked: false,
      });

      await expect(
        store.item.update(
          `${groupAddress}/plan`,
          "checks",
          "chk-9",
          { checked: true },
          { token: checks.token },
        ),
      ).resolves.toMatchObject({ ok: true });
    });
  });
});
