/**
 * Tests for checklist content type
 * Covers: AC-2, AC-12, AC-20/BC-1, EC-6, EC-7, EC-8, EC-9, EC-10, IC-11
 */

import { describe, expect, it } from 'vitest';

import {
  addChecklistItem,
  checklistContentType,
  removeChecklistItem,
  updateChecklistItem,
} from '../../src/content-types/checklist.js';

import type { ChecklistItem } from '../../src/types/content-type.js';

describe('checklistContentType', () => {
  describe('validate', () => {
    it('returns true for valid ChecklistItem[]', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'Write tests', checked: false },
        { id: 'task-2', label: 'Run tests', checked: true },
      ];

      expect(checklistContentType.validate(items)).toBe(true);
    });

    it('returns true for empty array', () => {
      expect(checklistContentType.validate([])).toBe(true);
    });

    it('returns false for non-array content', () => {
      expect(checklistContentType.validate('string')).toBe(false);
      expect(checklistContentType.validate(42)).toBe(false);
      expect(checklistContentType.validate(null)).toBe(false);
      expect(checklistContentType.validate(undefined)).toBe(false);
      expect(checklistContentType.validate({})).toBe(false);
    });

    it('returns false for array with item missing checked boolean', () => {
      const items = [{ id: 'task-1', label: 'Write tests', checked: 'yes' }];

      expect(checklistContentType.validate(items)).toBe(false);
    });
  });

  describe('serialize', () => {
    // AC-20/BC-1: Empty array serializes to empty string
    it('serializes empty array to empty string', () => {
      expect(checklistContentType.serialize([])).toBe('');
    });

    it('serializes checked item with [x] marker', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'Done task', checked: true },
      ];

      expect(checklistContentType.serialize(items)).toBe(
        '- [x] **task-1**: Done task'
      );
    });

    it('serializes unchecked item with [ ] marker', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'Pending task', checked: false },
      ];

      expect(checklistContentType.serialize(items)).toBe(
        '- [ ] **task-1**: Pending task'
      );
    });

    it('serializes multiple items joined with newline', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'First', checked: true },
        { id: 'task-2', label: 'Second', checked: false },
      ];

      expect(checklistContentType.serialize(items)).toBe(
        '- [x] **task-1**: First\n- [ ] **task-2**: Second'
      );
    });

    // EC-8: Non-array content on serialize throws TypeError
    it('throws TypeError for non-array content', () => {
      expect(() => checklistContentType.serialize('string')).toThrow(TypeError);
      expect(() => checklistContentType.serialize('string')).toThrow(
        'Checklist content must be an array'
      );
    });

    it('throws TypeError for null', () => {
      expect(() => checklistContentType.serialize(null)).toThrow(TypeError);
      expect(() => checklistContentType.serialize(null)).toThrow(
        'Checklist content must be an array'
      );
    });

    it('throws TypeError for object', () => {
      expect(() => checklistContentType.serialize({ id: 'x' })).toThrow(
        TypeError
      );
    });
  });

  describe('deserialize', () => {
    // AC-20/BC-1: Empty string deserializes to []
    it('deserializes empty string to empty array', () => {
      expect(checklistContentType.deserialize('')).toEqual([]);
    });

    it('deserializes whitespace-only string to empty array', () => {
      expect(checklistContentType.deserialize('   \n  ')).toEqual([]);
    });

    it('deserializes checked item line', () => {
      const text = '- [x] **task-1**: Done task';

      expect(checklistContentType.deserialize(text)).toEqual([
        { id: 'task-1', label: 'Done task', checked: true },
      ]);
    });

    it('deserializes unchecked item line', () => {
      const text = '- [ ] **task-2**: Pending task';

      expect(checklistContentType.deserialize(text)).toEqual([
        { id: 'task-2', label: 'Pending task', checked: false },
      ]);
    });

    it('deserializes multiple items', () => {
      const text = '- [x] **task-1**: First\n- [ ] **task-2**: Second';

      expect(checklistContentType.deserialize(text)).toEqual([
        { id: 'task-1', label: 'First', checked: true },
        { id: 'task-2', label: 'Second', checked: false },
      ]);
    });
  });

  describe('round-trip', () => {
    // AC-2: deserialize(serialize(items)) equals items
    it('round-trips a single checked item', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'Write tests', checked: true },
      ];

      const result = checklistContentType.deserialize(
        checklistContentType.serialize(items)
      );

      expect(result).toEqual(items);
    });

    it('round-trips a single unchecked item', () => {
      const items: ChecklistItem[] = [
        { id: 'task-1', label: 'Write tests', checked: false },
      ];

      const result = checklistContentType.deserialize(
        checklistContentType.serialize(items)
      );

      expect(result).toEqual(items);
    });

    it('round-trips both checked and unchecked items', () => {
      const items: ChecklistItem[] = [
        { id: 'step-1', label: 'Plan', checked: true },
        { id: 'step-2', label: 'Implement', checked: false },
        { id: 'step-3', label: 'Review', checked: true },
      ];

      const result = checklistContentType.deserialize(
        checklistContentType.serialize(items)
      );

      expect(result).toEqual(items);
    });

    // AC-20/BC-1: Empty array round-trips to []
    it('round-trips empty array to empty array', () => {
      const result = checklistContentType.deserialize(
        checklistContentType.serialize([])
      );

      expect(result).toEqual([]);
    });
  });

  describe('content type metadata', () => {
    it('has correct id', () => {
      expect(checklistContentType.id).toBe('checklist');
    });

    it('has description', () => {
      expect(typeof checklistContentType.description).toBe('string');
      expect(checklistContentType.description.length).toBeGreaterThan(0);
    });
  });
});

describe('addChecklistItem', () => {
  const base: ChecklistItem[] = [
    { id: 'existing-1', label: 'Existing task', checked: false },
  ];

  it('appends new item to array', () => {
    const newItem: ChecklistItem = {
      id: 'new-1',
      label: 'New task',
      checked: false,
    };
    const result = addChecklistItem(base, newItem);

    expect(result).toHaveLength(2);
    expect(result[1]).toEqual(newItem);
  });

  it('does not mutate the original array', () => {
    const original: ChecklistItem[] = [
      { id: 'task-1', label: 'Task', checked: false },
    ];
    const newItem: ChecklistItem = {
      id: 'task-2',
      label: 'Another',
      checked: true,
    };

    addChecklistItem(original, newItem);

    expect(original).toHaveLength(1);
  });

  // EC-6: Missing id throws TypeError
  it('throws TypeError when id is missing', () => {
    const item = { label: 'No id', checked: false } as unknown as ChecklistItem;

    expect(() => addChecklistItem([], item)).toThrow(TypeError);
    expect(() => addChecklistItem([], item)).toThrow(
      'Checklist item must have id'
    );
  });

  // EC-6: Missing label throws TypeError
  it('throws TypeError when label is missing', () => {
    const item = { id: 'task-1', checked: false } as unknown as ChecklistItem;

    expect(() => addChecklistItem([], item)).toThrow(TypeError);
    expect(() => addChecklistItem([], item)).toThrow(
      'Checklist item must have label'
    );
  });

  // AC-12 / EC-6: Missing checked throws TypeError
  it('throws TypeError when checked is missing', () => {
    const item = { id: 'task-1', label: 'A task' } as unknown as ChecklistItem;

    expect(() => addChecklistItem([], item)).toThrow(TypeError);
    expect(() => addChecklistItem([], item)).toThrow(
      'Checklist item must have checked'
    );
  });

  // EC-7: checked not boolean throws TypeError
  it('throws TypeError when checked is a string', () => {
    const item = {
      id: 'task-1',
      label: 'A task',
      checked: 'yes',
    } as unknown as ChecklistItem;

    expect(() => addChecklistItem([], item)).toThrow(TypeError);
    expect(() => addChecklistItem([], item)).toThrow(
      "Checklist item 'checked' must be boolean"
    );
  });

  it('throws TypeError when checked is a number', () => {
    const item = {
      id: 'task-1',
      label: 'A task',
      checked: 1,
    } as unknown as ChecklistItem;

    expect(() => addChecklistItem([], item)).toThrow(TypeError);
    expect(() => addChecklistItem([], item)).toThrow(
      "Checklist item 'checked' must be boolean"
    );
  });

  // EC-9: Duplicate id throws TypeError
  it('throws TypeError when id already exists', () => {
    const existing: ChecklistItem[] = [
      { id: 'task-1', label: 'Original', checked: false },
    ];
    const duplicate: ChecklistItem = {
      id: 'task-1',
      label: 'Duplicate',
      checked: true,
    };

    expect(() => addChecklistItem(existing, duplicate)).toThrow(TypeError);
    expect(() => addChecklistItem(existing, duplicate)).toThrow(
      "Checklist item with id 'task-1' already exists"
    );
  });
});

describe('updateChecklistItem', () => {
  const base: ChecklistItem[] = [
    { id: 'task-1', label: 'Original label', checked: false },
    { id: 'task-2', label: 'Second task', checked: true },
  ];

  it('updates checked status of existing item', () => {
    const result = updateChecklistItem(base, 'task-1', { checked: true });

    expect(result[0]).toEqual({
      id: 'task-1',
      label: 'Original label',
      checked: true,
    });
  });

  it('updates label of existing item', () => {
    const result = updateChecklistItem(base, 'task-1', {
      label: 'Updated label',
    });

    expect(result[0]).toEqual({
      id: 'task-1',
      label: 'Updated label',
      checked: false,
    });
  });

  it('does not mutate the original array', () => {
    updateChecklistItem(base, 'task-1', { checked: true });

    expect(base[0]?.checked).toBe(false);
  });

  it('leaves other items unchanged', () => {
    const result = updateChecklistItem(base, 'task-1', { checked: true });

    expect(result[1]).toEqual(base[1]);
  });

  // EC-10: Item not found throws TypeError
  it('throws TypeError when item id is not found', () => {
    expect(() =>
      updateChecklistItem(base, 'nonexistent', { checked: true })
    ).toThrow(TypeError);
    expect(() =>
      updateChecklistItem(base, 'nonexistent', { checked: true })
    ).toThrow("Checklist item with id 'nonexistent' not found");
  });
});

describe('removeChecklistItem', () => {
  const base: ChecklistItem[] = [
    { id: 'task-1', label: 'First', checked: false },
    { id: 'task-2', label: 'Second', checked: true },
    { id: 'task-3', label: 'Third', checked: false },
  ];

  it('removes item with matching id', () => {
    const result = removeChecklistItem(base, 'task-2');

    expect(result).toHaveLength(2);
    expect(result.find((i) => i.id === 'task-2')).toBeUndefined();
  });

  it('preserves remaining items order', () => {
    const result = removeChecklistItem(base, 'task-2');

    expect(result[0]?.id).toBe('task-1');
    expect(result[1]?.id).toBe('task-3');
  });

  it('does not mutate the original array', () => {
    removeChecklistItem(base, 'task-1');

    expect(base).toHaveLength(3);
  });

  // EC-10: Item not found throws TypeError
  it('throws TypeError when item id is not found', () => {
    expect(() => removeChecklistItem(base, 'nonexistent')).toThrow(TypeError);
    expect(() => removeChecklistItem(base, 'nonexistent')).toThrow(
      "Checklist item with id 'nonexistent' not found"
    );
  });
});
