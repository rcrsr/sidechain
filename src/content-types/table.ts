/**
 * Table content type implementation
 * IR-11: tableContentType with validate, serialize, deserialize
 * IR-12: addRow
 * IR-13: updateRow
 * IR-14: removeRow
 */

import type { ColumnDef, ContentType, Row, TableContent } from "../types/content-type.js";
import { isCleanSingleLine } from "./safe-text.js";

const COLUMN_TYPES = ["string", "number", "boolean", "date"] as const;

/** Header cell `Label (id:type)` */
const LABELED_HEADER = /^(.+) \(([^:()|\s]+):(string|number|boolean|date)\)$/;
/** Header cell `id:type` */
const BARE_HEADER = /^([^:()|\s]+):(string|number|boolean|date)$/;

/** Cell text must stay on one line and must not contain the cell delimiter. */
function isSafeCellText(text: string): boolean {
  return !/[\r\n|]/.test(text);
}

/** Render a cell value to text; undefined/null become empty. */
function cellText(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value as string | number | boolean);
}

function headerCell(col: ColumnDef): string {
  return col.label !== undefined ? `${col.label} (${col.id}:${col.type})` : `${col.id}:${col.type}`;
}

function parseHeaderCell(cell: string): ColumnDef {
  const labeled = LABELED_HEADER.exec(cell);
  if (labeled?.[1] !== undefined && labeled[2] !== undefined && labeled[3] !== undefined) {
    return { id: labeled[2], type: labeled[3] as ColumnDef["type"], label: labeled[1] };
  }
  const bare = BARE_HEADER.exec(cell);
  if (bare?.[1] !== undefined && bare[2] !== undefined) {
    return { id: bare[1], type: bare[2] as ColumnDef["type"] };
  }
  // Legacy plain header cell: the text is the label and a slug of it is the id
  const slug = cell
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const id = slug === "" ? "col" : slug;
  return id === cell ? { id, type: "string" } : { id, type: "string", label: cell };
}

/** Make column ids unique by suffixing -2, -3, ... on repeats. */
function uniqueColumnId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) {
    return id;
  }
  let n = 2;
  while (taken.has(`${id}-${n}`)) {
    n++;
  }
  return `${id}-${n}`;
}

/**
 * Validate a ColumnDef object
 */
function isValidColumnDef(value: unknown): value is ColumnDef {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj["id"] !== "string") {
    return false;
  }
  if (!(COLUMN_TYPES as readonly string[]).includes(obj["type"] as string)) {
    return false;
  }
  if (obj["label"] !== undefined && typeof obj["label"] !== "string") {
    return false;
  }
  // The id is embedded as `id:type` in the header cell, so it cannot contain header delimiters
  if (!isCleanSingleLine(obj["id"]) || !/^[^:()|\s]+$/.test(obj["id"])) {
    return false;
  }
  if (
    typeof obj["label"] === "string" &&
    (!isCleanSingleLine(obj["label"]) || !isSafeCellText(obj["label"]))
  ) {
    return false;
  }
  return true;
}

/**
 * Validate a Row object
 */
function isValidRow(value: unknown): value is Row {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return typeof obj["id"] === "string" && isSafeCellText(obj["id"]);
}

/**
 * Table content type for structured tabular data
 * Markdown format: | col1 | col2 | header, | --- | --- | separator, data rows
 */
export const tableContentType: ContentType = {
  id: "table",
  description: "Structured table with typed columns and rows",

  /**
   * Validate content matches TableContent shape
   * EC-13: Non-object content → TypeError in serialize; validate returns false
   */
  validate(content: unknown): boolean {
    if (typeof content !== "object" || content === null) {
      return false;
    }

    const obj = content as Record<string, unknown>;

    if (!Array.isArray(obj["columns"])) {
      return false;
    }

    if (!Array.isArray(obj["rows"])) {
      return false;
    }

    for (const col of obj["columns"]) {
      if (!isValidColumnDef(col)) {
        return false;
      }
    }

    const columns = obj["columns"] as ColumnDef[];
    if (columns.length === 0 && obj["rows"].length > 0) {
      return false;
    }
    if (new Set(columns.map((col) => col.id)).size !== columns.length) {
      return false;
    }

    for (const row of obj["rows"]) {
      if (!isValidRow(row)) {
        return false;
      }
      for (const col of columns) {
        if (!isSafeCellText(cellText(row[col.id]))) {
          return false;
        }
      }
    }

    return true;
  },

  /**
   * Serialize TableContent to markdown table
   * Header: | id | Label (colId:type) or colId:type | ... |
   * Separator: | --- | ... |
   * Data rows: | value | ... |
   * BC-2: Empty rows → header + separator only
   * BC-6: 0 columns 0 rows → | | header and | --- | separator
   */
  serialize(content: unknown): string {
    if (!this.validate(content)) {
      throw new TypeError("Table content must have columns and rows");
    }

    const table = content as TableContent;
    const lines: string[] = [];

    if (table.columns.length === 0) {
      // BC-6: zero columns → single empty cell table
      lines.push("| |");
      lines.push("| --- |");
      return lines.join("\n");
    }

    // Header row: 'id' as implicit first column, then label ?? id for each column
    const headerCells = ["id", ...table.columns.map(headerCell)];
    lines.push(`| ${headerCells.join(" | ")} |`);

    // Separator row
    const separatorCells = headerCells.map(() => "---");
    lines.push(`| ${separatorCells.join(" | ")} |`);

    // Data rows: row.id first, then values keyed by column id
    for (const row of table.rows) {
      const cells = [row.id, ...table.columns.map((col) => cellText(row[col.id]))];
      lines.push(`| ${cells.join(" | ")} |`);
    }

    return lines.join("\n");
  },

  /**
   * Deserialize markdown table text to TableContent
   * Header cells `Label (id:type)` and `id:type` restore id, type and label;
   * a legacy plain header cell becomes a string column with the cell as
   * label and a slugified, de-duplicated id
   */
  deserialize(text: string): TableContent {
    const lines = text.split("\n").filter((line) => line.trim() !== "");

    const headerLine = lines[0];
    const separatorLine = lines[1];

    // Parse column definitions from the header row
    const columns: ColumnDef[] = [];

    if (headerLine) {
      const headerCells = parseTableRow(headerLine);

      // BC-6: single empty cell → 0 columns
      if (headerCells.length === 1 && headerCells[0] === "") {
        return { columns: [], rows: [] };
      }

      // First cell is the implicit 'id' header; remaining cells are column ids
      for (let i = 1; i < headerCells.length; i++) {
        const cell = headerCells[i];
        if (cell !== undefined) {
          const parsed = parseHeaderCell(cell);
          const id = uniqueColumnId(parsed.id, new Set(columns.map((c) => c.id)));
          columns.push({ ...parsed, id });
        }
      }
    }

    // Validate separator exists
    if (!separatorLine || !isSeparatorRow(separatorLine)) {
      return { columns, rows: [] };
    }

    // Parse data rows (skip header at index 0 and separator at index 1)
    // First cell of each data row is always the row id
    const rows: Row[] = [];
    for (let i = 2; i < lines.length; i++) {
      const line = lines[i];
      if (!line) {
        continue;
      }
      const cells = parseTableRow(line);
      const rowId = cells[0] ?? "";
      const row: Row = { id: rowId };
      for (let j = 0; j < columns.length; j++) {
        const col = columns[j];
        const cell = cells[j + 1];
        if (col && cell !== undefined) {
          row[col.id] = cell;
        }
      }
      rows.push(row);
    }

    return { columns, rows };
  },
};

/**
 * Parse a markdown table row into cell values
 * Input: "| cell1 | cell2 |"
 * Output: ["cell1", "cell2"]
 */
function parseTableRow(line: string): string[] {
  const trimmed = line.trim();
  // Remove leading and trailing pipes
  const inner = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed;
  const withoutTrailing = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  return withoutTrailing.split("|").map((cell) => cell.trim());
}

/**
 * Check if a line is a markdown table separator row
 * Pattern: | --- | --- |
 */
function isSeparatorRow(line: string): boolean {
  const cells = parseTableRow(line);
  return cells.every((cell) => /^-+$/.test(cell));
}

/**
 * Add a row to table content
 * IR-12: Pure function returning new TableContent
 * EC-11: Row key not in columns → TypeError
 * EC-12: Missing id on row → TypeError
 * EC-14: Duplicate row id → TypeError
 */
export function addRow(content: TableContent, row: Row): TableContent {
  // EC-12: Validate id present
  if (!("id" in row)) {
    throw new TypeError("Row must have id");
  }

  // EC-14: Check for duplicate id
  if (content.rows.some((r) => r.id === row.id)) {
    throw new TypeError(`Row with id '${row.id}' already exists`);
  }

  // EC-11: Validate all row keys (except id) are valid column ids
  const columnIds = new Set(content.columns.map((c) => c.id));
  for (const key of Object.keys(row)) {
    if (key === "id") {
      continue;
    }
    if (!columnIds.has(key)) {
      throw new TypeError(`Row key '${key}' not in columns`);
    }
  }

  return {
    ...content,
    rows: [...content.rows, row],
  };
}

/**
 * Update a row in table content
 * IR-13: Pure function returning new TableContent
 * EC-11: Row key not in columns → TypeError
 * EC-15: Row not found → TypeError
 */
export function updateRow(content: TableContent, id: string, data: Partial<Row>): TableContent {
  const index = content.rows.findIndex((r) => r.id === id);

  // EC-15: Row not found
  if (index === -1) {
    throw new TypeError(`Row with id '${id}' not found`);
  }

  // EC-11: Validate all keys in data (except id) are valid column ids
  const columnIds = new Set(content.columns.map((c) => c.id));
  for (const key of Object.keys(data)) {
    if (key === "id") {
      continue;
    }
    if (!columnIds.has(key)) {
      throw new TypeError(`Row key '${key}' not in columns`);
    }
  }

  const existingRow = content.rows[index];
  if (!existingRow) {
    throw new TypeError(`Row with id '${id}' not found`);
  }

  const updatedRow: Row = { ...existingRow, ...data };

  const newRows = [...content.rows];
  newRows[index] = updatedRow;

  return {
    ...content,
    rows: newRows,
  };
}

/**
 * Remove a row from table content
 * IR-14: Pure function returning new TableContent
 * EC-15: Row not found → TypeError
 */
export function removeRow(content: TableContent, id: string): TableContent {
  const index = content.rows.findIndex((r) => r.id === id);

  // EC-15: Row not found
  if (index === -1) {
    throw new TypeError(`Row with id '${id}' not found`);
  }

  return {
    ...content,
    rows: content.rows.filter((r) => r.id !== id),
  };
}
