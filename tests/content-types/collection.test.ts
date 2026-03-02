/**
 * Tests for collection content type
 * Covers: AC-1, AC-11, AC-18, AC-20, AC-22, AC-24, EC-2, EC-3, EC-4, EC-5
 */

import { describe, expect, it } from 'vitest';

import {
  addCollectionItem,
  collectionContentType,
  removeCollectionItem,
  updateCollectionItem,
} from '../../src/content-types/collection.js';

describe('collectionContentType', () => {
  describe('validate', () => {
    it('returns true for valid CollectionItem[]', () => {
      const items = [
        { id: 'item-1', title: 'First Item' },
        { id: 'item-2', title: 'Second Item', body: 'Some body text' },
      ];

      expect(collectionContentType.validate(items)).toBe(true);
    });

    it('returns true for empty array', () => {
      expect(collectionContentType.validate([])).toBe(true);
    });

    it('returns true for item with optional body', () => {
      const items = [{ id: 'x', title: 'X', body: 'body text' }];

      expect(collectionContentType.validate(items)).toBe(true);
    });

    it('returns false for non-array', () => {
      expect(collectionContentType.validate('string')).toBe(false);
      expect(collectionContentType.validate(123)).toBe(false);
      expect(collectionContentType.validate(null)).toBe(false);
      expect(collectionContentType.validate(undefined)).toBe(false);
      expect(collectionContentType.validate({})).toBe(false);
    });

    it('returns false for array with invalid item (missing id)', () => {
      const items = [{ title: 'No Id' }];

      expect(collectionContentType.validate(items)).toBe(false);
    });

    it('returns false for array with invalid item (missing title)', () => {
      const items = [{ id: 'has-id' }];

      expect(collectionContentType.validate(items)).toBe(false);
    });

    it('returns false for array with item having non-string body', () => {
      const items = [{ id: 'x', title: 'X', body: 123 }];

      expect(collectionContentType.validate(items)).toBe(false);
    });
  });

  describe('serialize', () => {
    // AC-18, EC-3: Non-array input throws TypeError
    it('throws TypeError for non-array content', () => {
      expect(() => collectionContentType.serialize('string')).toThrow(
        TypeError
      );
      expect(() => collectionContentType.serialize('string')).toThrow(
        'Collection content must be an array'
      );
    });

    it('throws TypeError for null', () => {
      expect(() => collectionContentType.serialize(null)).toThrow(TypeError);
      expect(() => collectionContentType.serialize(null)).toThrow(
        'Collection content must be an array'
      );
    });

    it('throws TypeError for object', () => {
      expect(() => collectionContentType.serialize({ id: 'x' })).toThrow(
        TypeError
      );
    });

    // AC-20, BC-1: Empty array serializes to empty string
    it('serializes empty array to empty string', () => {
      expect(collectionContentType.serialize([])).toBe('');
    });

    it('serializes single item without body', () => {
      const items = [{ id: 'item-1', title: 'First Item' }];
      const result = collectionContentType.serialize(items);

      expect(result).toBe('### item-1: First Item');
    });

    it('serializes single item with body', () => {
      const items = [{ id: 'item-1', title: 'First Item', body: 'Body text' }];
      const result = collectionContentType.serialize(items);

      expect(result).toBe('### item-1: First Item\n\nBody text');
    });

    it('serializes multiple items separated by newline-dash-newline', () => {
      const items = [
        { id: 'a', title: 'Alpha' },
        { id: 'b', title: 'Beta' },
      ];
      const result = collectionContentType.serialize(items);

      expect(result).toBe('### a: Alpha\n\n---\n\n### b: Beta');
    });
  });

  describe('deserialize', () => {
    // AC-20, BC-1: Empty string deserializes to []
    it('deserializes empty string to empty array', () => {
      expect(collectionContentType.deserialize('')).toEqual([]);
    });

    it('deserializes whitespace-only string to empty array', () => {
      expect(collectionContentType.deserialize('   \n  ')).toEqual([]);
    });

    it('deserializes single item without body', () => {
      const text = '### item-1: First Item';
      const result = collectionContentType.deserialize(text);

      expect(result).toEqual([{ id: 'item-1', title: 'First Item' }]);
    });

    it('deserializes single item with body', () => {
      const text = '### item-1: First Item\n\nBody text';
      const result = collectionContentType.deserialize(text);

      expect(result).toEqual([
        { id: 'item-1', title: 'First Item', body: 'Body text' },
      ]);
    });
  });

  describe('round-trip', () => {
    // AC-1: serialize then deserialize equals input
    it('round-trips valid CollectionItem[]', () => {
      const items = [
        { id: 'item-1', title: 'First Item', body: 'First body text' },
        { id: 'item-2', title: 'Second Item', body: 'Some body text' },
        { id: 'item-3', title: 'Third Item', body: 'More content here' },
      ];

      const result = collectionContentType.deserialize(
        collectionContentType.serialize(items)
      );

      expect(result).toEqual(items);
    });

    // AC-20, BC-1: Empty array round-trips
    it('round-trips empty array', () => {
      const items: { id: string; title: string }[] = [];

      const result = collectionContentType.deserialize(
        collectionContentType.serialize(items)
      );

      expect(result).toEqual([]);
    });

    // AC-22, BC-3: Empty string body round-trips as body: undefined
    it('round-trips item with empty body as body: undefined', () => {
      const items = [{ id: 'item-1', title: 'Item One', body: '' }];

      const result = collectionContentType.deserialize(
        collectionContentType.serialize(items)
      );

      expect(result).toEqual([{ id: 'item-1', title: 'Item One' }]);
      expect(result[0]).not.toHaveProperty('body');
    });

    // AC-24, BC-5: Body with markdown headings round-trips correctly
    it('round-trips item with body containing markdown headings', () => {
      const body =
        '### Sub-heading\n\nSome content under heading\n\n#### Deeper heading\n\nMore content';
      const items = [{ id: 'item-1', title: 'Item One', body }];

      const result = collectionContentType.deserialize(
        collectionContentType.serialize(items)
      );

      expect(result).toEqual(items);
      expect(result[0]?.body).toBe(body);
    });

    // Multiple items with bodies
    it('round-trips multiple items with bodies', () => {
      const items = [
        { id: 'alpha', title: 'Alpha Item', body: 'Alpha body content' },
        {
          id: 'beta',
          title: 'Beta Item',
          body: 'Beta body content\n\nWith multiple paragraphs',
        },
        { id: 'gamma', title: 'Gamma Item', body: 'Gamma body content' },
      ];

      const result = collectionContentType.deserialize(
        collectionContentType.serialize(items)
      );

      expect(result).toEqual(items);
    });
  });

  describe('content type metadata', () => {
    it('has correct id', () => {
      expect(collectionContentType.id).toBe('collection');
    });

    it('has description', () => {
      expect(collectionContentType.description).toBe(
        'Collection of items with optional body content'
      );
    });
  });
});

describe('addCollectionItem', () => {
  // AC-11, EC-2: Missing id throws TypeError naming the field
  it('throws TypeError when item is missing id', () => {
    const content = [{ id: 'existing', title: 'Existing' }];
    const item = { id: '', title: 'New Item' };

    expect(() => addCollectionItem(content, item)).toThrow(TypeError);
    expect(() => addCollectionItem(content, item)).toThrow(
      'Collection item must have id'
    );
  });

  // EC-2: Missing title throws TypeError naming the field
  it('throws TypeError when item is missing title', () => {
    const content = [{ id: 'existing', title: 'Existing' }];
    const item = { id: 'new-item', title: '' };

    expect(() => addCollectionItem(content, item)).toThrow(TypeError);
    expect(() => addCollectionItem(content, item)).toThrow(
      'Collection item must have title'
    );
  });

  // EC-4: Duplicate id throws TypeError
  it('throws TypeError when item has duplicate id', () => {
    const content = [{ id: 'item-1', title: 'First' }];
    const item = { id: 'item-1', title: 'Duplicate' };

    expect(() => addCollectionItem(content, item)).toThrow(TypeError);
    expect(() => addCollectionItem(content, item)).toThrow(
      "Collection item with id 'item-1' already exists"
    );
  });

  it('adds item to end of array', () => {
    const content = [{ id: 'item-1', title: 'First' }];
    const item = { id: 'item-2', title: 'Second', body: 'Body text' };

    const result = addCollectionItem(content, item);

    expect(result).toEqual([content[0], item]);
  });

  it('returns new array without mutating input', () => {
    const content = [{ id: 'item-1', title: 'First' }];
    const item = { id: 'item-2', title: 'Second' };

    const result = addCollectionItem(content, item);

    expect(result).not.toBe(content);
    expect(content).toHaveLength(1);
  });

  it('adds item to empty array', () => {
    const item = { id: 'item-1', title: 'First' };

    const result = addCollectionItem([], item);

    expect(result).toEqual([item]);
  });
});

describe('updateCollectionItem', () => {
  // EC-5: Item not found throws TypeError
  it('throws TypeError when item id not found', () => {
    const content = [{ id: 'item-1', title: 'First' }];

    expect(() =>
      updateCollectionItem(content, 'missing-id', { title: 'Updated' })
    ).toThrow(TypeError);
    expect(() =>
      updateCollectionItem(content, 'missing-id', { title: 'Updated' })
    ).toThrow("Collection item with id 'missing-id' not found");
  });

  it('updates item fields and returns new array', () => {
    const content = [
      { id: 'item-1', title: 'First' },
      { id: 'item-2', title: 'Second' },
    ];

    const result = updateCollectionItem(content, 'item-1', {
      title: 'Updated First',
    });

    expect(result[0]).toEqual({ id: 'item-1', title: 'Updated First' });
    expect(result[1]).toEqual(content[1]);
  });

  it('returns new array without mutating input', () => {
    const content = [{ id: 'item-1', title: 'First' }];

    const result = updateCollectionItem(content, 'item-1', {
      title: 'Updated',
    });

    expect(result).not.toBe(content);
    expect(content[0]?.title).toBe('First');
  });

  it('merges partial data with existing item', () => {
    const content = [{ id: 'item-1', title: 'First', body: 'Original body' }];

    const result = updateCollectionItem(content, 'item-1', {
      body: 'Updated body',
    });

    expect(result[0]).toEqual({
      id: 'item-1',
      title: 'First',
      body: 'Updated body',
    });
  });
});

describe('removeCollectionItem', () => {
  // EC-5: Item not found throws TypeError
  it('throws TypeError when item id not found', () => {
    const content = [{ id: 'item-1', title: 'First' }];

    expect(() => removeCollectionItem(content, 'missing-id')).toThrow(
      TypeError
    );
    expect(() => removeCollectionItem(content, 'missing-id')).toThrow(
      "Collection item with id 'missing-id' not found"
    );
  });

  it('removes item and returns new array', () => {
    const content = [
      { id: 'item-1', title: 'First' },
      { id: 'item-2', title: 'Second' },
    ];

    const result = removeCollectionItem(content, 'item-1');

    expect(result).toEqual([{ id: 'item-2', title: 'Second' }]);
  });

  it('returns new array without mutating input', () => {
    const content = [
      { id: 'item-1', title: 'First' },
      { id: 'item-2', title: 'Second' },
    ];

    const result = removeCollectionItem(content, 'item-1');

    expect(result).not.toBe(content);
    expect(content).toHaveLength(2);
  });

  it('removes correct item when multiple exist with similar ids', () => {
    const content = [
      { id: 'item-1', title: 'First' },
      { id: 'item-10', title: 'Tenth' },
      { id: 'item-2', title: 'Second' },
    ];

    const result = removeCollectionItem(content, 'item-1');

    expect(result).toHaveLength(2);
    expect(result.find((i) => i.id === 'item-1')).toBeUndefined();
    expect(result.find((i) => i.id === 'item-10')).toBeDefined();
  });
});
