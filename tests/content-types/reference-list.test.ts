/**
 * Tests for reference-list content type
 * Covers: AC-4, AC-14, AC-20, BC-1, EC-16, EC-17, EC-18, EC-19, IC-13
 */

import { describe, expect, it } from 'vitest';

import type { Ref } from '../../src/types/content-type.js';
import {
  addRef,
  referenceListContentType,
  removeRef,
  updateRef,
} from '../../src/content-types/reference-list.js';

describe('referenceListContentType', () => {
  describe('content type metadata', () => {
    it('has correct id', () => {
      expect(referenceListContentType.id).toBe('reference-list');
    });

    it('has description', () => {
      expect(referenceListContentType.description).toBe(
        'List of typed references to other nodes or external targets'
      );
    });
  });

  // IC-13: validate method
  describe('validate', () => {
    it('returns true for valid Ref[]', () => {
      const refs = [
        {
          id: 'ref-001',
          target: 'notes/overview',
          relation: 'relates-to',
          label: 'Overview',
        },
        { id: 'ref-002', target: 'notes/intro' },
      ];
      expect(referenceListContentType.validate(refs)).toBe(true);
    });

    it('returns true for empty array', () => {
      expect(referenceListContentType.validate([])).toBe(true);
    });

    it('returns true for ref with only target', () => {
      expect(referenceListContentType.validate([{ target: 'some/path' }])).toBe(
        true
      );
    });

    it('returns false for non-array content', () => {
      expect(referenceListContentType.validate('string')).toBe(false);
      expect(referenceListContentType.validate(42)).toBe(false);
      expect(referenceListContentType.validate(null)).toBe(false);
      expect(referenceListContentType.validate(undefined)).toBe(false);
      expect(referenceListContentType.validate({})).toBe(false);
    });

    it('returns false for array containing item missing target', () => {
      expect(referenceListContentType.validate([{ id: 'ref-001' }])).toBe(
        false
      );
    });
  });

  // AC-4: round-trip serialize → deserialize equals input
  describe('round-trip: serialize → deserialize', () => {
    it('round-trips refs with relation and label [AC-4]', () => {
      const refs = [
        {
          id: 'ref-001',
          target: 'notes/overview',
          relation: 'relates-to',
          label: 'Overview section',
        },
        {
          id: 'ref-002',
          target: 'tasks/phase-1',
          relation: 'depends-on',
          label: 'Phase 1',
        },
      ];

      const serialized = referenceListContentType.serialize(refs);
      const deserialized = referenceListContentType.deserialize(serialized);

      expect(deserialized).toEqual(refs);
    });

    it('round-trips refs with relation only (no label) [AC-4]', () => {
      // Only refs with a relation round-trip cleanly: serializer emits
      // "{relation} -> {target}" which the deserializer matches via " -> ".
      const refs = [
        { id: 'ref-001', target: 'notes/overview', relation: 'relates-to' },
        { id: 'ref-002', target: 'tasks/phase-1', relation: 'depends-on' },
      ];

      const serialized = referenceListContentType.serialize(refs);
      const deserialized = referenceListContentType.deserialize(serialized);

      expect(deserialized).toEqual(refs);
    });

    it('round-trips mixed refs that all have a relation [AC-4]', () => {
      const refs = [
        { id: 'ref-a', target: 'a/b', relation: 'blocks', label: 'Blocker' },
        { id: 'ref-b', target: 'c/d', relation: 'relates-to' },
        { id: 'ref-c', target: 'e/f', relation: 'depends-on' },
      ];

      const serialized = referenceListContentType.serialize(refs);
      const deserialized = referenceListContentType.deserialize(serialized);

      expect(deserialized).toEqual(refs);
    });

    it('round-trips ref without relation [AC-4] — KNOWN BUG: target gets "-> " prefix', () => {
      // serializeRef emits "-> {target}" (no leading space before ->).
      // deserializeRef searches for " -> " (with leading space), returns -1,
      // so fallback treats the entire "-> {target}" as the target string.
      // Bug: deserialized target becomes "-> notes/overview" instead of "notes/overview"
      const refs: Ref[] = [{ id: 'ref-001', target: 'notes/overview' }];
      const serialized = referenceListContentType.serialize(refs);
      // serialized = "ref-001 | -> notes/overview"
      const deserialized = referenceListContentType.deserialize(serialized);
      expect(deserialized).toEqual(refs); // FAILS until deserializeRef is fixed
    });

    // AC-20, BC-1: empty array round-trip
    it('round-trips empty array to [] [AC-20, BC-1]', () => {
      const serialized = referenceListContentType.serialize([]);
      expect(serialized).toBe('');

      const deserialized = referenceListContentType.deserialize(serialized);
      expect(deserialized).toEqual([]);
    });
  });

  // EC-17: serialize non-array throws TypeError
  describe('serialize', () => {
    it('throws TypeError for non-array content [EC-17]', () => {
      expect(() => referenceListContentType.serialize('not-an-array')).toThrow(
        TypeError
      );
      expect(() => referenceListContentType.serialize('not-an-array')).toThrow(
        'Reference list content must be an array'
      );
    });

    it('throws TypeError for null [EC-17]', () => {
      expect(() => referenceListContentType.serialize(null)).toThrow(TypeError);
      expect(() => referenceListContentType.serialize(null)).toThrow(
        'Reference list content must be an array'
      );
    });

    it('throws TypeError for object [EC-17]', () => {
      expect(() => referenceListContentType.serialize({ target: 'x' })).toThrow(
        TypeError
      );
    });

    it('throws TypeError for number [EC-17]', () => {
      expect(() => referenceListContentType.serialize(42)).toThrow(TypeError);
    });
  });

  describe('deserialize', () => {
    it('parses a single ref with relation and label', () => {
      const line = 'ref-001 | relates-to -> notes/overview | Overview section';
      const result = referenceListContentType.deserialize(line);

      expect(result).toEqual([
        {
          id: 'ref-001',
          target: 'notes/overview',
          relation: 'relates-to',
          label: 'Overview section',
        },
      ]);
    });

    it('parses a line with " -> " (space-arrow-space) — relation present', () => {
      // The deserializer searches for " -> " (with leading space).
      // A no-relation line from the serializer starts with "-> " (no leading
      // space), so indexOf(' -> ') returns -1 and the fallback treats the full
      // token as the target. Test the case where the arrow IS found correctly.
      const line = 'ref-001 | relates-to -> notes/intro';
      const result = referenceListContentType.deserialize(line);

      expect(result).toEqual([
        { id: 'ref-001', target: 'notes/intro', relation: 'relates-to' },
      ]);
    });

    it('returns [] for empty string', () => {
      expect(referenceListContentType.deserialize('')).toEqual([]);
    });

    it('returns [] for whitespace-only string', () => {
      expect(referenceListContentType.deserialize('   ')).toEqual([]);
    });
  });
});

// AC-14, EC-16: addRef missing target throws TypeError
describe('addRef', () => {
  it('throws TypeError when target is missing [AC-14, EC-16]', () => {
    expect(() =>
      addRef([], { target: '' } as unknown as Parameters<typeof addRef>[1])
    ).toThrow(TypeError);
    expect(() =>
      addRef([], { target: '' } as unknown as Parameters<typeof addRef>[1])
    ).toThrow('Reference must have target');
  });

  it('throws TypeError when target is absent [EC-16]', () => {
    expect(() =>
      addRef([], {} as unknown as Parameters<typeof addRef>[1])
    ).toThrow(TypeError);
    expect(() =>
      addRef([], {} as unknown as Parameters<typeof addRef>[1])
    ).toThrow('Reference must have target');
  });

  // EC-18: duplicate id throws TypeError
  it('throws TypeError for duplicate id [EC-18]', () => {
    const existing = [{ id: 'ref-dupe', target: 'some/path' }];
    const newRef = { id: 'ref-dupe', target: 'other/path' };

    expect(() => addRef(existing, newRef)).toThrow(TypeError);
    expect(() => addRef(existing, newRef)).toThrow(
      "Reference with id 'ref-dupe' already exists"
    );
  });

  it('auto-generates id when absent', () => {
    const result = addRef([], { target: 'notes/overview' });

    expect(result).toHaveLength(1);
    const ref = result[0];
    expect(ref).toBeDefined();
    expect(ref!.id).toBeDefined();
    expect(typeof ref!.id).toBe('string');
    expect(ref!.id).toMatch(/^ref-\d+-[a-z0-9]+$/);
    expect(ref!.target).toBe('notes/overview');
  });

  it('appends ref to existing list', () => {
    const existing = [{ id: 'ref-001', target: 'a/b' }];
    const result = addRef(existing, { id: 'ref-002', target: 'c/d' });

    expect(result).toHaveLength(2);
    expect(result[1]).toEqual({ id: 'ref-002', target: 'c/d' });
  });

  it('does not mutate the original array', () => {
    const original = [{ id: 'ref-001', target: 'a/b' }];
    addRef(original, { id: 'ref-002', target: 'c/d' });

    expect(original).toHaveLength(1);
  });
});

// EC-19: updateRef ref not found throws TypeError
describe('updateRef', () => {
  it('throws TypeError when ref not found [EC-19]', () => {
    expect(() => updateRef([], 'missing-id', { label: 'New label' })).toThrow(
      TypeError
    );
    expect(() => updateRef([], 'missing-id', { label: 'New label' })).toThrow(
      "Reference with id 'missing-id' not found"
    );
  });

  it('merges partial data into existing ref', () => {
    const content = [{ id: 'ref-001', target: 'a/b', relation: 'relates-to' }];
    const result = updateRef(content, 'ref-001', { label: 'Added label' });

    expect(result[0]).toEqual({
      id: 'ref-001',
      target: 'a/b',
      relation: 'relates-to',
      label: 'Added label',
    });
  });

  it('does not mutate the original array', () => {
    const original = [{ id: 'ref-001', target: 'a/b' }];
    updateRef(original, 'ref-001', { label: 'x' });

    expect(original[0]).not.toHaveProperty('label');
  });
});

// EC-19: removeRef ref not found throws TypeError
describe('removeRef', () => {
  it('throws TypeError when ref not found [EC-19]', () => {
    expect(() => removeRef([], 'missing-id')).toThrow(TypeError);
    expect(() => removeRef([], 'missing-id')).toThrow(
      "Reference with id 'missing-id' not found"
    );
  });

  it('removes the ref with the given id', () => {
    const content = [
      { id: 'ref-001', target: 'a/b' },
      { id: 'ref-002', target: 'c/d' },
    ];
    const result = removeRef(content, 'ref-001');

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ id: 'ref-002', target: 'c/d' });
  });

  it('does not mutate the original array', () => {
    const original = [{ id: 'ref-001', target: 'a/b' }];
    removeRef(original, 'ref-001');

    expect(original).toHaveLength(1);
  });
});
