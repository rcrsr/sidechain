/**
 * Table content type implementation
 * IR-11: tableContentType with validate, serialize, deserialize
 * IR-12: addRow
 * IR-13: updateRow
 * IR-14: removeRow
 */

import type {
  ColumnDef,
  ContentType,
  Row,
  TableContent,
} from '../types/content-type.js';

/**
 * Validate a ColumnDef object
 */
function isValidColumnDef(value: unknown): value is ColumnDef {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj['id'] !== 'string') {
    return false;
  }
  const validTypes = ['string', 'number', 'boolean', 'date'];
  if (!validTypes.includes(obj['type'] as string)) {
    return false;
  }
  if (obj['label'] !== undefined && typeof obj['label'] !== 'string') {
    return false;
  }
  return true;
}

/**
 * Validate a Row object
 */
function isValidRow(value: unknown): value is Row {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return typeof obj['id'] === 'string';
}

/**
 * Table content type for structured tabular data
 * Markdown format: | col1 | col2 | header, | --- | --- | separator, data rows
 */
export const tableContentType: ContentType = {
  id: 'table',
  description: 'Structured table with typed columns and rows',

  /**
   * Validate content matches TableContent shape
   * EC-13: Non-object content → TypeError in serialize; validate returns false
   */
  validate(content: unknown): boolean {
    if (typeof content !== 'object' || content === null) {
      return false;
    }

    const obj = content as Record<string, unknown>;

    if (!Array.isArray(obj['columns'])) {
      return false;
    }

    if (!Array.isArray(obj['rows'])) {
      return false;
    }

    for (const col of obj['columns']) {
      if (!isValidColumnDef(col)) {
        return false;
      }
    }

    for (const row of obj['rows']) {
      if (!isValidRow(row)) {
        return false;
      }
    }

    return true;
  },

  /**
   * Serialize TableContent to markdown table
   * Header: | label ?? id | ... |
   * Separator: | --- | ... |
   * Data rows: | value | ... |
   * BC-2: Empty rows → header + separator only
   * BC-6: 0 columns 0 rows → | | header and | --- | separator
   */
  serialize(content: unknown): string {
    if (!this.validate(content)) {
      throw new TypeError('Table content must have columns and rows');
    }

    const table = content as TableContent;
    const lines: string[] = [];

    if (table.columns.length === 0) {
      // BC-6: zero columns → single empty cell table
      lines.push('| |');
      lines.push('| --- |');
      return lines.join('\n');
    }

    // Header row: 'id' as implicit first column, then label ?? id for each column
    const headerCells = [
      'id',
      ...table.columns.map((col) => col.label ?? col.id),
    ];
    lines.push(`| ${headerCells.join(' | ')} |`);

    // Separator row
    const separatorCells = headerCells.map(() => '---');
    lines.push(`| ${separatorCells.join(' | ')} |`);

    // Data rows: row.id first, then values keyed by column id
    for (const row of table.rows) {
      const cells = [
        row.id,
        ...table.columns.map((col) => {
          const value = row[col.id];
          if (value === undefined || value === null) {
            return '';
          }
          if (typeof value === 'object') {
            return JSON.stringify(value);
          }
          return String(value as string | number | boolean);
        }),
      ];
      lines.push(`| ${cells.join(' | ')} |`);
    }

    return lines.join('\n');
  },

  /**
   * Deserialize markdown table text to TableContent
   * Maps column positions back to column ids (not labels)
   * Column ids are derived from header cell text (treated as ids)
   */
  deserialize(text: string): TableContent {
    const lines = text.split('\n').filter((line) => line.trim() !== '');

    const headerLine = lines[0];
    const separatorLine = lines[1];

    // Parse column ids from the header row
    // The header text is the column id (round-trip: ids are written as labels
    // only when a label differs from id, but deserialization uses position mapping)
    const columns: ColumnDef[] = [];

    if (headerLine) {
      const headerCells = parseTableRow(headerLine);

      // BC-6: single empty cell → 0 columns
      if (headerCells.length === 1 && headerCells[0] === '') {
        return { columns: [], rows: [] };
      }

      // First cell is the implicit 'id' header; remaining cells are column ids
      for (let i = 1; i < headerCells.length; i++) {
        const cell = headerCells[i];
        if (cell !== undefined) {
          columns.push({ id: cell, type: 'string' });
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
      const rowId = cells[0] ?? '';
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
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const withoutTrailing = inner.endsWith('|') ? inner.slice(0, -1) : inner;
  return withoutTrailing.split('|').map((cell) => cell.trim());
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
  if (!('id' in row)) {
    throw new TypeError('Row must have id');
  }

  // EC-14: Check for duplicate id
  if (content.rows.some((r) => r.id === row.id)) {
    throw new TypeError(`Row with id '${row.id}' already exists`);
  }

  // EC-11: Validate all row keys (except id) are valid column ids
  const columnIds = new Set(content.columns.map((c) => c.id));
  for (const key of Object.keys(row)) {
    if (key === 'id') {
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
export function updateRow(
  content: TableContent,
  id: string,
  data: Partial<Row>
): TableContent {
  const index = content.rows.findIndex((r) => r.id === id);

  // EC-15: Row not found
  if (index === -1) {
    throw new TypeError(`Row with id '${id}' not found`);
  }

  // EC-11: Validate all keys in data (except id) are valid column ids
  const columnIds = new Set(content.columns.map((c) => c.id));
  for (const key of Object.keys(data)) {
    if (key === 'id') {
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
