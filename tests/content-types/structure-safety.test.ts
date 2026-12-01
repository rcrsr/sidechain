/**
 * Content must not be able to alter document structure, and structured
 * content must round-trip through serialize/deserialize.
 */

import { describe, expect, it } from "vitest";

import { checklistContentType } from "../../src/content-types/checklist.js";
import { collectionContentType } from "../../src/content-types/collection.js";
import { keyValueContentType } from "../../src/content-types/key-value.js";
import { referenceListContentType } from "../../src/content-types/reference-list.js";
import { addRow, tableContentType } from "../../src/content-types/table.js";
import { taskListContentType } from "../../src/content-types/task-list.js";
import { textContentType } from "../../src/content-types/text.js";
import { TOOL_DEFINITIONS } from "../../src/mcp/tools.js";
import type { TableContent } from "../../src/types/content-type.js";

const body = (b: string) => [{ id: "a", title: "T", body: b }];
const table = (cell: string): TableContent => ({
  columns: [{ id: "c", type: "string" }],
  rows: [{ id: "r", c: cell }],
});

describe("structure injection rejection", () => {
  it("rejects text containing a section heading line", () => {
    expect(textContentType.validate("intro\n## Overview\nX")).toBe(false);
    expect(textContentType.validate("intro\n### sub heading\nX")).toBe(true);
  });

  it("rejects collection bodies with section headings, item headings, or separators", () => {
    expect(collectionContentType.validate(body("x\n## Overview\nY"))).toBe(false);
    expect(collectionContentType.validate(body("x\n### b: c"))).toBe(false);
    expect(collectionContentType.validate(body("x\n\n---\n\ny"))).toBe(false);
    expect(collectionContentType.validate(body("plain body"))).toBe(true);
  });

  it("rejects collection ids with colons and fields with newlines", () => {
    expect(collectionContentType.validate([{ id: "a:b", title: "T" }])).toBe(false);
    expect(collectionContentType.validate([{ id: "a", title: "T\n## X" }])).toBe(false);
    expect(collectionContentType.validate([{ id: "a\nb", title: "T" }])).toBe(false);
  });

  it("rejects key-value keys with colons, newlines, and heading lines", () => {
    expect(keyValueContentType.validate([{ key: "a:b", value: "v" }])).toBe(false);
    expect(keyValueContentType.validate([{ key: "a", value: "v\n## X" }])).toBe(false);
    expect(keyValueContentType.validate([{ key: "## a", value: "v" }])).toBe(false);
    expect(keyValueContentType.validate([{ key: "a", value: "" }])).toBe(true);
  });

  it("rejects checklist ids with asterisks and labels with newlines", () => {
    expect(checklistContentType.validate([{ id: "a*", label: "l", checked: false }])).toBe(false);
    expect(checklistContentType.validate([{ id: "a", label: "l\n## X", checked: false }])).toBe(
      false,
    );
  });

  it("rejects reference-list delimiters in ids and heading-like lines", () => {
    expect(referenceListContentType.validate([{ id: "a | b", target: "t" }])).toBe(false);
    expect(referenceListContentType.validate([{ id: "##", target: "t" }])).toBe(false);
    expect(referenceListContentType.validate([{ id: "a", target: "t", label: "x\ny" }])).toBe(
      false,
    );
    expect(referenceListContentType.validate([{ id: "a", relation: "r", target: "t" }])).toBe(true);
  });

  it("rejects table cells containing pipes or newlines", () => {
    expect(tableContentType.validate(table("a|b"))).toBe(false);
    expect(tableContentType.validate(table("a\n## X"))).toBe(false);
    expect(tableContentType.validate(table("ok"))).toBe(true);
  });

  it("rejects a table with rows but zero columns", () => {
    expect(tableContentType.validate({ columns: [], rows: [{ id: "r" }] })).toBe(false);
    expect(tableContentType.validate({ columns: [], rows: [] })).toBe(true);
  });
});

describe("table round-trip", () => {
  it("preserves column id, type, and label", () => {
    const labeled: TableContent = {
      columns: [
        { id: "name", type: "string", label: "Display Name" },
        { id: "count", type: "number" },
        { id: "done", type: "boolean", label: "Done (yes/no)" },
      ],
      rows: [{ id: "r1", name: "x", count: "3", done: "true" }],
    };
    const restored = tableContentType.deserialize(tableContentType.serialize(labeled));
    expect(restored).toEqual(labeled);
  });

  it("reads a plain header cell as a string column id", () => {
    const restored = tableContentType.deserialize("| id | name |\n| --- | --- |\n| r1 | x |");
    expect(restored.columns).toEqual([{ id: "name", type: "string" }]);
    expect(restored.rows).toEqual([{ id: "r1", name: "x" }]);
  });
});

describe("other content type round-trips", () => {
  it("round-trips collections with item-like text in bodies", () => {
    const items = [
      { id: "a", title: "First", body: "line one\nline two" },
      { id: "b", title: "Second" },
    ];
    expect(collectionContentType.deserialize(collectionContentType.serialize(items))).toEqual(
      items,
    );
  });

  it("round-trips key-value pairs including empty values", () => {
    const pairs = [
      { key: "url", value: "https://example.com" },
      { key: "empty", value: "" },
    ];
    expect(keyValueContentType.deserialize(keyValueContentType.serialize(pairs))).toEqual(pairs);
  });
});

describe("tool input schemas", () => {
  it.each([
    "sidechain_write_section",
    "sidechain_append_section",
    "sidechain_set_meta",
    "sidechain_populate",
    "sidechain_item_update",
    "sidechain_item_remove",
  ])("%s declares a string token property", (name) => {
    const tool = TOOL_DEFINITIONS.find((t) => t.name === name);
    expect(tool?.inputSchema["properties"]).toHaveProperty("token.type", "string");
  });
});

const list = (item: Record<string, unknown>): unknown => ({
  title: "T",
  items: [{ id: "1", title: "A", status: "todo", ...item }],
});

describe("task-list injection rejection", () => {
  it("rejects newlines in title, ids, titles, tags, refs, and notes", () => {
    expect(taskListContentType.validate({ title: "T\n## X", items: [] })).toBe(false);
    expect(taskListContentType.validate(list({ id: "1\n2" }))).toBe(false);
    expect(taskListContentType.validate(list({ title: "A\n## X" }))).toBe(false);
    expect(taskListContentType.validate(list({ tags: ["a\nb"] }))).toBe(false);
    expect(taskListContentType.validate(list({ refs: ["a\nb"] }))).toBe(false);
    expect(taskListContentType.validate(list({ notes: "a\nb" }))).toBe(false);
  });

  it("rejects section heading lines in bodies", () => {
    expect(taskListContentType.validate(list({ body: "x\n## Overview" }))).toBe(false);
    expect(taskListContentType.validate(list({ body: "x\ny" }))).toBe(true);
  });
});

describe("legacy table headers", () => {
  const legacy = "| id | Full Name | Age |\n| --- | --- | --- |\n| r1 | Ann | 3 |";

  it("maps plain headers to slug ids with the header as label", () => {
    const parsed = tableContentType.deserialize(legacy);
    expect(parsed.columns).toEqual([
      { id: "full-name", type: "string", label: "Full Name" },
      { id: "age", type: "string", label: "Age" },
    ]);
    expect(tableContentType.validate(parsed)).toBe(true);
    expect(parsed.rows).toEqual([{ id: "r1", "full-name": "Ann", age: "3" }]);
  });

  it("allows adding a row to a legacy table and re-serializing it", () => {
    const parsed = addRow(tableContentType.deserialize(legacy), { id: "r2", "full-name": "Bo" });
    const restored = tableContentType.deserialize(tableContentType.serialize(parsed));
    expect(restored.rows).toHaveLength(2);
    expect(restored.columns[0]?.id).toBe("full-name");
  });

  it("de-duplicates repeated plain headers", () => {
    const parsed = tableContentType.deserialize(
      "| id | Name | name |\n| --- | --- | --- |\n| r | a | b |",
    );
    expect(parsed.columns.map((c) => c.id)).toEqual(["name", "name-2"]);
    expect(tableContentType.validate(parsed)).toBe(true);
  });
});
