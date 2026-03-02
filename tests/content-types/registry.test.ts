/**
 * Tests for content type registry
 * Covers: AC-8, AC-16, AC-26 (BC-7), EC-1, IC-15
 */

import { describe, expect, it } from 'vitest';

import { checklistContentType } from '../../src/content-types/checklist.js';
import { collectionContentType } from '../../src/content-types/collection.js';
import { keyValueContentType } from '../../src/content-types/key-value.js';
import { referenceListContentType } from '../../src/content-types/reference-list.js';
import { tableContentType } from '../../src/content-types/table.js';
import { taskListContentType } from '../../src/content-types/task-list.js';
import { textContentType } from '../../src/content-types/text.js';
import {
  getContentType,
  listContentTypes,
} from '../../src/content-types/registry.js';
import type { ContentTypeId } from '../../src/types/schema.js';
import { ValidationError } from '../../src/core/errors.js';

describe('getContentType', () => {
  // AC-26 (BC-7): All 7 content types present at first access
  it('returns collectionContentType for id "collection"', () => {
    expect(getContentType('collection')).toBe(collectionContentType);
  });

  it('returns checklistContentType for id "checklist"', () => {
    expect(getContentType('checklist')).toBe(checklistContentType);
  });

  it('returns tableContentType for id "table"', () => {
    expect(getContentType('table')).toBe(tableContentType);
  });

  it('returns referenceListContentType for id "reference-list"', () => {
    expect(getContentType('reference-list')).toBe(referenceListContentType);
  });

  it('returns keyValueContentType for id "key-value"', () => {
    expect(getContentType('key-value')).toBe(keyValueContentType);
  });

  it('returns taskListContentType for id "task-list"', () => {
    expect(getContentType('task-list')).toBe(taskListContentType);
  });

  it('returns textContentType for id "text"', () => {
    expect(getContentType('text')).toBe(textContentType);
  });

  // AC-16, EC-1: Unknown type ID throws ValidationError
  it('throws ValidationError for an unknown content type id', () => {
    expect(() => getContentType('unknown' as ContentTypeId)).toThrow(
      ValidationError
    );
  });

  it('throws error with code VALIDATION_ERROR for unknown id', () => {
    try {
      getContentType('unknown' as ContentTypeId);
      expect.fail('Expected ValidationError to be thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).code).toBe('VALIDATION_ERROR');
    }
  });

  it('throws error with message containing the unknown id', () => {
    const unknownId = 'no-such-type';
    try {
      getContentType(unknownId as ContentTypeId);
      expect.fail('Expected ValidationError to be thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).message).toContain(unknownId);
    }
  });
});

describe('listContentTypes', () => {
  // AC-8: Returns exactly 7 entries
  it('returns exactly 7 entries', () => {
    expect(listContentTypes()).toHaveLength(7);
  });

  // AC-8: Entries sorted alphabetically by id
  it('returns entries sorted alphabetically by id', () => {
    const entries = listContentTypes();
    const ids = entries.map((e) => e.id);
    const sorted = [...ids].sort((a, b) => a.localeCompare(b));
    expect(ids).toEqual(sorted);
  });

  it('each entry has id and description properties', () => {
    const entries = listContentTypes();
    for (const entry of entries) {
      expect(typeof entry.id).toBe('string');
      expect(typeof entry.description).toBe('string');
    }
  });

  // AC-26 (BC-7): All 7 content type IDs present
  it('contains all 7 registered content type ids', () => {
    const ids = listContentTypes().map((e) => e.id);
    expect(ids).toContain('checklist');
    expect(ids).toContain('collection');
    expect(ids).toContain('key-value');
    expect(ids).toContain('reference-list');
    expect(ids).toContain('table');
    expect(ids).toContain('task-list');
    expect(ids).toContain('text');
  });
});
