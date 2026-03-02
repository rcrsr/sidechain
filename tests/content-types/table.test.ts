/**
 * Tests for table content type
 * Covers: AC-3, AC-13, AC-21, AC-25, EC-11, EC-12, EC-13, EC-14, EC-15, IC-12
 */

import { describe, expect, it } from 'vitest';

import {
  addRow,
  removeRow,
  tableContentType,
  updateRow,
} from '../../src/content-types/table.js';
import type { TableContent } from '../../src/types/content-type.js';

describe('tableContentType', () => {
  describe('validate', () => {
    it('returns true for valid TableContent', () => {
      const content: TableContent = {
        columns: [{ id: 'name', type: 'string' }],
        rows: [{ id: 'r1', name: 'Alice' }],
      };
      expect(tableContentType.validate(content)).toBe(true);
    });

    it('returns true for empty rows array', () => {
      const content: TableContent = {
        columns: [{ id: 'name', type: 'string' }],
        rows: [],
      };
      expect(tableContentType.validate(content)).toBe(true);
    });

    it('returns true for zero columns and zero rows', () => {
      const content: TableContent = { columns: [], rows: [] };
      expect(tableContentType.validate(content)).toBe(true);
    });

    it('returns false for non-object content', () => {
      expect(tableContentType.validate('not a table')).toBe(false);
      expect(tableContentType.validate(123)).toBe(false);
      expect(tableContentType.validate(null)).toBe(false);
      expect(tableContentType.validate(undefined)).toBe(false);
      expect(tableContentType.validate([])).toBe(false);
    });

    it('returns false for object missing columns', () => {
      expect(tableContentType.validate({ rows: [] })).toBe(false);
    });

    it('returns false for object missing rows', () => {
      expect(tableContentType.validate({ columns: [] })).toBe(false);
    });
  });

  describe('serialize / deserialize round-trip', () => {
    // AC-3: round-trip for valid TableContent with type:'string' and no label
    it('round-trips a table with multiple columns and rows [AC-3]', () => {
      const content: TableContent = {
        columns: [
          { id: 'name', type: 'string' },
          { id: 'role', type: 'string' },
        ],
        rows: [
          { id: 'r1', name: 'Alice', role: 'engineer' },
          { id: 'r2', name: 'Bob', role: 'designer' },
        ],
      };

      const serialized = tableContentType.serialize(content);
      const deserialized = tableContentType.deserialize(serialized);

      expect(deserialized).toEqual(content);
    });

    // AC-21 / BC-2: empty rows (columns only) round-trips
    it('round-trips an empty table (columns present, no rows) [AC-21]', () => {
      const content: TableContent = {
        columns: [
          { id: 'title', type: 'string' },
          { id: 'status', type: 'string' },
        ],
        rows: [],
      };

      const serialized = tableContentType.serialize(content);
      const deserialized = tableContentType.deserialize(serialized);

      expect(deserialized).toEqual(content);
    });

    // AC-25 / BC-6: zero columns and zero rows
    it('serializes and deserializes a zero-column zero-row table without error [AC-25]', () => {
      const content: TableContent = { columns: [], rows: [] };

      const serialized = tableContentType.serialize(content);
      const deserialized = tableContentType.deserialize(serialized);

      expect(deserialized).toEqual(content);
    });

    it('produces header-only markdown for empty rows table [AC-21]', () => {
      const content: TableContent = {
        columns: [{ id: 'name', type: 'string' }],
        rows: [],
      };

      const serialized = tableContentType.serialize(content);
      const lines = serialized.split('\n');

      // Only header and separator lines, no data rows
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain('id');
      expect(lines[0]).toContain('name');
      expect(lines[1]).toMatch(/^\| ?--- ?(\| ?--- ?)*\|$/);
    });
  });

  describe('serialize', () => {
    // EC-13: non-object content throws TypeError
    it('throws TypeError for non-object content [EC-13]', () => {
      expect(() => tableContentType.serialize('not a table')).toThrow(
        TypeError
      );
      expect(() => tableContentType.serialize('not a table')).toThrow(
        'Table content must have columns and rows'
      );
    });

    it('throws TypeError for null [EC-13]', () => {
      expect(() => tableContentType.serialize(null)).toThrow(TypeError);
      expect(() => tableContentType.serialize(null)).toThrow(
        'Table content must have columns and rows'
      );
    });

    it('throws TypeError for number [EC-13]', () => {
      expect(() => tableContentType.serialize(42)).toThrow(TypeError);
    });

    it('throws TypeError for array [EC-13]', () => {
      expect(() => tableContentType.serialize([])).toThrow(TypeError);
    });

    it('produces the | | header for zero columns [AC-25]', () => {
      const serialized = tableContentType.serialize({ columns: [], rows: [] });
      expect(serialized).toBe('| |\n| --- |');
    });
  });
});

describe('addRow', () => {
  const base: TableContent = {
    columns: [
      { id: 'name', type: 'string' },
      { id: 'score', type: 'number' },
    ],
    rows: [],
  };

  // EC-12: missing id on row
  it('throws TypeError when row has no id [EC-12]', () => {
    expect(() =>
      addRow(base, { name: 'Alice' } as unknown as { id: string })
    ).toThrow(TypeError);
    expect(() =>
      addRow(base, { name: 'Alice' } as unknown as { id: string })
    ).toThrow('Row must have id');
  });

  // AC-13 / EC-11: key not in column definitions
  it('throws TypeError when row key is not in columns [AC-13, EC-11]', () => {
    expect(() => addRow(base, { id: 'r1', unknown_key: 'value' })).toThrow(
      TypeError
    );
    expect(() => addRow(base, { id: 'r1', unknown_key: 'value' })).toThrow(
      "Row key 'unknown_key' not in columns"
    );
  });

  // EC-14: duplicate row id
  it('throws TypeError for duplicate row id [EC-14]', () => {
    const withRow: TableContent = {
      ...base,
      rows: [{ id: 'r1', name: 'Alice', score: 10 }],
    };
    expect(() => addRow(withRow, { id: 'r1', name: 'Bob', score: 20 })).toThrow(
      TypeError
    );
    expect(() => addRow(withRow, { id: 'r1', name: 'Bob', score: 20 })).toThrow(
      "Row with id 'r1' already exists"
    );
  });

  it('returns new TableContent with the row appended', () => {
    const result = addRow(base, { id: 'r1', name: 'Alice', score: 42 });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toEqual({ id: 'r1', name: 'Alice', score: 42 });
  });

  it('does not mutate the original content', () => {
    addRow(base, { id: 'r1', name: 'Alice', score: 1 });
    expect(base.rows).toHaveLength(0);
  });
});

describe('updateRow', () => {
  const base: TableContent = {
    columns: [
      { id: 'name', type: 'string' },
      { id: 'score', type: 'number' },
    ],
    rows: [{ id: 'r1', name: 'Alice', score: 10 }],
  };

  // EC-15: row not found
  it('throws TypeError when row id is not found [EC-15]', () => {
    expect(() => updateRow(base, 'nonexistent', { name: 'Bob' })).toThrow(
      TypeError
    );
    expect(() => updateRow(base, 'nonexistent', { name: 'Bob' })).toThrow(
      "Row with id 'nonexistent' not found"
    );
  });

  // EC-11: key not in column definitions
  it('throws TypeError when update key is not in columns [EC-11]', () => {
    expect(() => updateRow(base, 'r1', { unknown_key: 'value' })).toThrow(
      TypeError
    );
    expect(() => updateRow(base, 'r1', { unknown_key: 'value' })).toThrow(
      "Row key 'unknown_key' not in columns"
    );
  });

  it('returns new TableContent with the row updated', () => {
    const result = updateRow(base, 'r1', { name: 'Bob', score: 99 });
    expect(result.rows[0]).toEqual({ id: 'r1', name: 'Bob', score: 99 });
  });

  it('does not mutate the original content', () => {
    updateRow(base, 'r1', { score: 999 });
    expect(base.rows[0]).toEqual({ id: 'r1', name: 'Alice', score: 10 });
  });
});

describe('removeRow', () => {
  const base: TableContent = {
    columns: [{ id: 'name', type: 'string' }],
    rows: [
      { id: 'r1', name: 'Alice' },
      { id: 'r2', name: 'Bob' },
    ],
  };

  // EC-15: row not found
  it('throws TypeError when row id is not found [EC-15]', () => {
    expect(() => removeRow(base, 'nonexistent')).toThrow(TypeError);
    expect(() => removeRow(base, 'nonexistent')).toThrow(
      "Row with id 'nonexistent' not found"
    );
  });

  it('returns new TableContent without the removed row', () => {
    const result = removeRow(base, 'r1');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toEqual({ id: 'r2', name: 'Bob' });
  });

  it('does not mutate the original content', () => {
    removeRow(base, 'r1');
    expect(base.rows).toHaveLength(2);
  });
});
