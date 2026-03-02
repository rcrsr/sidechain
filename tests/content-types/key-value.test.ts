/**
 * Tests for key-value content type
 * Covers: AC-5, AC-15, AC-20, AC-23, EC-20, EC-21, EC-22, EC-23, IC-14
 */

import { describe, expect, it } from 'vitest';

import {
  addKVPair,
  keyValueContentType,
  removeKVPair,
  updateKVPair,
} from '../../src/content-types/key-value.js';

import type { KVPair } from '../../src/types/content-type.js';

describe('keyValueContentType', () => {
  describe('validate', () => {
    it('returns true for valid KVPair[]', () => {
      const pairs: KVPair[] = [
        { key: 'host', value: 'localhost' },
        { key: 'port', value: '8080' },
      ];
      expect(keyValueContentType.validate(pairs)).toBe(true);
    });

    it('returns true for empty array', () => {
      expect(keyValueContentType.validate([])).toBe(true);
    });

    it('returns true for KVPair with optional type field', () => {
      const pairs: KVPair[] = [
        { key: 'env', value: 'production', type: 'string' },
      ];
      expect(keyValueContentType.validate(pairs)).toBe(true);
    });

    it('returns false for non-array content', () => {
      expect(keyValueContentType.validate('key: value')).toBe(false);
      expect(keyValueContentType.validate(42)).toBe(false);
      expect(keyValueContentType.validate(null)).toBe(false);
      expect(keyValueContentType.validate(undefined)).toBe(false);
      expect(keyValueContentType.validate({ key: 'k', value: 'v' })).toBe(
        false
      );
    });

    it('returns false for array with invalid items', () => {
      expect(keyValueContentType.validate([{ key: 123, value: 'v' }])).toBe(
        false
      );
      expect(keyValueContentType.validate([{ key: 'k' }])).toBe(false);
      expect(keyValueContentType.validate(['not-an-object'])).toBe(false);
    });
  });

  describe('serialize', () => {
    it('serializes KVPair[] to key: value lines', () => {
      const pairs: KVPair[] = [
        { key: 'host', value: 'localhost' },
        { key: 'port', value: '8080' },
      ];
      expect(keyValueContentType.serialize(pairs)).toBe(
        'host: localhost\nport: 8080'
      );
    });

    // AC-20 / BC-1: Empty array serializes to empty string
    it('serializes empty array to empty string', () => {
      expect(keyValueContentType.serialize([])).toBe('');
    });

    // EC-22: Non-array throws TypeError
    it('throws TypeError for non-array content', () => {
      expect(() => keyValueContentType.serialize('key: value')).toThrow(
        TypeError
      );
      expect(() => keyValueContentType.serialize('key: value')).toThrow(
        'Key-value content must be an array'
      );
    });

    it('throws TypeError for null', () => {
      expect(() => keyValueContentType.serialize(null)).toThrow(TypeError);
    });

    it('throws TypeError for plain object', () => {
      expect(() =>
        keyValueContentType.serialize({ key: 'k', value: 'v' })
      ).toThrow(TypeError);
    });
  });

  describe('deserialize', () => {
    it('parses key: value lines to KVPair[]', () => {
      const text = 'host: localhost\nport: 8080';
      const result = keyValueContentType.deserialize(text) as KVPair[];
      expect(result).toEqual([
        { key: 'host', value: 'localhost' },
        { key: 'port', value: '8080' },
      ]);
    });

    // AC-20 / BC-1: Empty string deserializes to []
    it('deserializes empty string to empty array', () => {
      expect(keyValueContentType.deserialize('')).toEqual([]);
    });

    it('deserializes whitespace-only string to empty array', () => {
      expect(keyValueContentType.deserialize('   ')).toEqual([]);
    });

    it('skips empty lines', () => {
      const text = 'host: localhost\n\nport: 8080\n';
      const result = keyValueContentType.deserialize(text) as KVPair[];
      expect(result).toEqual([
        { key: 'host', value: 'localhost' },
        { key: 'port', value: '8080' },
      ]);
    });

    it('produces KVPairs without type field', () => {
      const text = 'key: value';
      const result = keyValueContentType.deserialize(text) as KVPair[];
      expect(result[0]).not.toHaveProperty('type');
    });
  });

  // AC-5: serialize → deserialize round-trip
  describe('round-trip (AC-5)', () => {
    it('round-trips a single pair', () => {
      const pairs: KVPair[] = [{ key: 'name', value: 'sidechain' }];
      const result = keyValueContentType.deserialize(
        keyValueContentType.serialize(pairs)
      );
      expect(result).toEqual(pairs);
    });

    it('round-trips multiple pairs', () => {
      const pairs: KVPair[] = [
        { key: 'host', value: 'localhost' },
        { key: 'port', value: '8080' },
        { key: 'env', value: 'production' },
      ];
      const result = keyValueContentType.deserialize(
        keyValueContentType.serialize(pairs)
      );
      expect(result).toEqual(pairs);
    });

    // AC-20 / BC-1: Empty array round-trip
    it('round-trips empty array (AC-20)', () => {
      const pairs: KVPair[] = [];
      const result = keyValueContentType.deserialize(
        keyValueContentType.serialize(pairs)
      );
      expect(result).toEqual([]);
    });

    // AC-23 / BC-4: Value with colons round-trips correctly
    it('round-trips value with colon characters (AC-23)', () => {
      const pairs: KVPair[] = [{ key: 'url', value: 'https://example.com' }];
      const result = keyValueContentType.deserialize(
        keyValueContentType.serialize(pairs)
      );
      expect(result).toEqual(pairs);
    });

    it('round-trips value with multiple colons', () => {
      const pairs: KVPair[] = [{ key: 'mapping', value: 'a: b: c' }];
      const result = keyValueContentType.deserialize(
        keyValueContentType.serialize(pairs)
      );
      expect(result).toEqual(pairs);
    });

    it('drops type field in round-trip', () => {
      // type is metadata-only; serialize omits it; deserialize never produces it
      const serialized = keyValueContentType.serialize([
        { key: 'host', value: 'localhost', type: 'string' },
      ]);
      const result = keyValueContentType.deserialize(serialized) as KVPair[];
      expect(result).toEqual([{ key: 'host', value: 'localhost' }]);
    });
  });
});

describe('addKVPair', () => {
  // EC-20: Missing key throws TypeError
  it('throws TypeError when key is missing (EC-20)', () => {
    expect(() => addKVPair([], { key: '', value: 'v' })).toThrow(TypeError);
    expect(() => addKVPair([], { key: '', value: 'v' })).toThrow(
      'KV pair must have key'
    );
  });

  // EC-20: Missing value throws TypeError
  it('throws TypeError when value is missing (EC-20)', () => {
    expect(() => addKVPair([], { key: 'k', value: '' })).toThrow(TypeError);
    expect(() => addKVPair([], { key: 'k', value: '' })).toThrow(
      'KV pair must have value'
    );
  });

  // AC-15 / EC-21: Duplicate key throws TypeError naming the key
  it('throws TypeError for duplicate key (AC-15, EC-21)', () => {
    const existing: KVPair[] = [{ key: 'host', value: 'localhost' }];
    expect(() =>
      addKVPair(existing, { key: 'host', value: '127.0.0.1' })
    ).toThrow(TypeError);
    expect(() =>
      addKVPair(existing, { key: 'host', value: '127.0.0.1' })
    ).toThrow("KV pair with key 'host' already exists");
  });

  it('adds pair to empty array', () => {
    const result = addKVPair([], { key: 'host', value: 'localhost' });
    expect(result).toEqual([{ key: 'host', value: 'localhost' }]);
  });

  it('adds pair to non-empty array', () => {
    const existing: KVPair[] = [{ key: 'host', value: 'localhost' }];
    const result = addKVPair(existing, { key: 'port', value: '8080' });
    expect(result).toEqual([
      { key: 'host', value: 'localhost' },
      { key: 'port', value: '8080' },
    ]);
  });

  it('does not mutate the original array', () => {
    const existing: KVPair[] = [{ key: 'host', value: 'localhost' }];
    addKVPair(existing, { key: 'port', value: '8080' });
    expect(existing).toHaveLength(1);
  });
});

describe('updateKVPair', () => {
  // EC-23: Key not found throws TypeError naming the key
  it('throws TypeError when key not found (EC-23)', () => {
    const pairs: KVPair[] = [{ key: 'host', value: 'localhost' }];
    expect(() => updateKVPair(pairs, 'missing', { value: 'x' })).toThrow(
      TypeError
    );
    expect(() => updateKVPair(pairs, 'missing', { value: 'x' })).toThrow(
      "KV pair with key 'missing' not found"
    );
  });

  it('updates value for existing key', () => {
    const pairs: KVPair[] = [{ key: 'host', value: 'localhost' }];
    const result = updateKVPair(pairs, 'host', { value: '127.0.0.1' });
    expect(result).toEqual([{ key: 'host', value: '127.0.0.1' }]);
  });

  it('does not mutate the original array', () => {
    const pairs: KVPair[] = [{ key: 'host', value: 'localhost' }];
    updateKVPair(pairs, 'host', { value: '127.0.0.1' });
    expect(pairs[0]?.value).toBe('localhost');
  });
});

describe('removeKVPair', () => {
  // EC-23: Key not found throws TypeError naming the key
  it('throws TypeError when key not found (EC-23)', () => {
    const pairs: KVPair[] = [{ key: 'host', value: 'localhost' }];
    expect(() => removeKVPair(pairs, 'missing')).toThrow(TypeError);
    expect(() => removeKVPair(pairs, 'missing')).toThrow(
      "KV pair with key 'missing' not found"
    );
  });

  it('removes pair with matching key', () => {
    const pairs: KVPair[] = [
      { key: 'host', value: 'localhost' },
      { key: 'port', value: '8080' },
    ];
    const result = removeKVPair(pairs, 'host');
    expect(result).toEqual([{ key: 'port', value: '8080' }]);
  });

  it('does not mutate the original array', () => {
    const pairs: KVPair[] = [{ key: 'host', value: 'localhost' }];
    removeKVPair(pairs, 'host');
    expect(pairs).toHaveLength(1);
  });
});
