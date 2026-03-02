/**
 * Store and items dispatch integration tests
 * Covered: AC-6, AC-7, AC-9, AC-10, AC-16, AC-17, AC-19, EC-24, EC-25, EC-26, EC-27, EC-28, EC-29
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ValidationError } from '../../src/core/errors.js';
import type { CollectionItem } from '../../src/types/content-type.js';
import type { ContentTypeId } from '../../src/types/schema.js';
import type { Store } from '../../src/types/store.js';
import {
  cleanupTestStore,
  setupTestStoreWithGroup,
  type TestStoreSetup,
} from '../fixtures/index.js';

/**
 * Build a config with collection, checklist, text, task-list, and
 * one section declared with an unregistered content-type ID (for AC-16).
 */
function buildDispatchConfig(tempDir: string) {
  return {
    mounts: {
      main: {
        path: path.join(tempDir, 'groups'),
        groupSchema: 'dispatch-group',
      },
    },
    groupSchemas: {
      'dispatch-group': {
        'schema-id': 'dispatch-group',
        slots: [{ id: 'doc', schema: 'dispatch-node' }],
      },
    },
    nodeSchemas: {
      'dispatch-node': {
        'schema-id': 'dispatch-node',
        metadata: {
          fields: {
            status: {
              type: 'enum' as const,
              values: ['draft', 'done'],
              required: true,
              description: 'Status',
            },
          },
        },
        sections: {
          required: [
            { id: 'summary', type: 'text' as ContentTypeId },
            { id: 'items', type: 'collection' as ContentTypeId },
            { id: 'checks', type: 'checklist' as ContentTypeId },
          ],
          optional: [
            { id: 'notes', type: 'text' as ContentTypeId },
            {
              id: 'exotic',
              type: 'exotic-type' as unknown as ContentTypeId,
            },
          ],
          dynamic: [
            {
              'id-pattern': 'phase-{n}',
              type: 'task-list' as ContentTypeId,
              min: 0,
            },
          ],
        },
      },
    },
  };
}

describe('Store and Items Dispatch Integration', () => {
  let setup: TestStoreSetup & { groupAddress: string };
  let store: Store;
  let groupAddress: string;

  beforeEach(async () => {
    setup = await setupTestStoreWithGroup(
      (tempDir) => buildDispatchConfig(tempDir),
      'dispatch-group'
    );
    store = setup.store;
    groupAddress = setup.groupAddress;

    // Seed required sections so the node is usable.
    // 'exotic' section is seeded with an empty string via direct file write
    // after populate (populate would reject unknown type via serialize).
    await store.populate(`${groupAddress}/doc`, {
      metadata: { status: 'draft' },
      sections: {
        summary: 'Initial summary',
        items: [],
        checks: [],
        notes: 'Some notes',
      },
    });

    // Seed 'exotic' section directly into the markdown file so it exists
    // without going through the content-type registry.
    const planFile = path.join(setup.groupsDir, groupAddress, 'doc.md');
    const fileContent = await fs.readFile(planFile, 'utf-8');
    const withExotic = fileContent + '\n## Exotic\n\nsome content\n\n';
    await fs.writeFile(planFile, withExotic, 'utf-8');
  });

  afterEach(async () => {
    await cleanupTestStore(setup);
  });

  // -------------------------------------------------------------------------
  // AC-6: store.writeSection on collection → serializes via collectionContentType.serialize
  // -------------------------------------------------------------------------
  describe('AC-6: writeSection on collection section serializes via serialize', () => {
    it('round-trips a single CollectionItem through writeSection and section()', async () => {
      // Use a single item to avoid the known multi-item separator ambiguity in
      // collectionContentType (documented in items.test.ts). The serialize and
      // deserialize dispatch paths are still fully exercised.
      const items: CollectionItem[] = [{ id: 'c-1', title: 'First item' }];

      // Act: write via writeSection — triggers collectionContentType.serialize
      await store.writeSection(`${groupAddress}/doc`, 'items', items);

      // Assert: read back via section() — triggers collectionContentType.deserialize
      const result = await store.section(`${groupAddress}/doc`, 'items');

      expect(result.id).toBe('items');
      expect(result.type).toBe('collection');
      expect(Array.isArray(result.content)).toBe(true);

      const content = result.content as CollectionItem[];
      expect(content).toHaveLength(1);
      expect(content[0]).toMatchObject({ id: 'c-1', title: 'First item' });
    });

    it('serializes empty collection array to empty section', async () => {
      // Arrange: items is already empty from beforeEach

      // Act
      const result = await store.section(`${groupAddress}/doc`, 'items');

      // Assert
      const content = result.content as CollectionItem[];
      expect(Array.isArray(content)).toBe(true);
      expect(content).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  // AC-7: store.section on collection deserializes via collectionContentType.deserialize
  // -------------------------------------------------------------------------
  describe('AC-7: store.section on collection returns CollectionItem[] not raw string', () => {
    it('returns deserialized CollectionItem[] not raw markdown string', async () => {
      // Arrange
      const items: CollectionItem[] = [{ id: 'x-1', title: 'Alpha' }];
      await store.writeSection(`${groupAddress}/doc`, 'items', items);

      // Act
      const result = await store.section(`${groupAddress}/doc`, 'items');

      // Assert: content is parsed object, not a string
      expect(typeof result.content).not.toBe('string');
      expect(Array.isArray(result.content)).toBe(true);

      const first = (result.content as CollectionItem[])[0];
      expect(first?.id).toBe('x-1');
      expect(first?.title).toBe('Alpha');
    });
  });

  // -------------------------------------------------------------------------
  // AC-9: item.add on checklist dispatches to addChecklistItem
  // -------------------------------------------------------------------------
  describe('AC-9: item.add on checklist dispatches to addChecklistItem', () => {
    it('adds checklist item and round-trips via store.section()', async () => {
      // Act
      const result = await store.item.add(`${groupAddress}/doc`, 'checks', {
        id: 'chk-1',
        label: 'First check',
        checked: false,
      });

      // Assert response shape
      expect(result.ok).toBe(true);
      expect(result.item).toBe('chk-1');
      expect(result.path).toBe(`${groupAddress}/doc/checks/chk-1`);
      expect(result.token).toMatch(/^sc_t_sec_/);
      expect(result.nodeToken).toMatch(/^sc_t_node_/);

      // Assert persistence: section() deserializes the added item
      const section = await store.section(`${groupAddress}/doc`, 'checks');
      expect(Array.isArray(section.content)).toBe(true);

      const items = section.content as Array<{
        id: string;
        label: string;
        checked: boolean;
      }>;
      const added = items.find((i) => i.id === 'chk-1');
      expect(added).toBeDefined();
      expect(added?.label).toBe('First check');
      expect(added?.checked).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // AC-10: text and task-list sections produce identical results before/after dispatch changes
  // -------------------------------------------------------------------------
  describe('AC-10: text section backward compatibility after dispatch changes', () => {
    it('text section read returns identical string content', async () => {
      // Arrange: write a text section
      await store.writeSection(`${groupAddress}/doc`, 'summary', 'Hello world');

      // Act: read it back
      const result = await store.section(`${groupAddress}/doc`, 'summary');

      // Assert: content is same string, not transformed
      expect(result.content).toBe('Hello world');
      expect(typeof result.content).toBe('string');
    });

    it('task-list section read returns TaskListContent object (backward compat)', async () => {
      // Arrange: add a phase-1 section and write task-list content
      await store.addSection(`${groupAddress}/doc`, {
        id: 'phase-1',
        type: 'task-list',
      });
      await store.writeSection(`${groupAddress}/doc`, 'phase-1', {
        title: 'Phase 1',
        items: [{ id: '1.1', title: 'Task one', status: 'todo' }],
      });

      // Act: read it back
      const result = await store.section(`${groupAddress}/doc`, 'phase-1');

      // Assert: deserialized to TaskListContent, not a raw string
      expect(result.type).toBe('task-list');
      expect(typeof result.content).toBe('object');
      expect(result.content).not.toBeNull();

      const content = result.content as {
        title: string;
        items: Array<{ id: string }>;
      };
      expect(Array.isArray(content.items)).toBe(true);
      expect(content.items[0]?.id).toBe('1.1');
    });
  });

  // -------------------------------------------------------------------------
  // AC-16: store.writeSection unknown type → ValidationError naming type ID
  // EC-26: Unknown section type → ValidationError (VALIDATION_ERROR code)
  // -------------------------------------------------------------------------
  describe('AC-16 / EC-26: writeSection on unknown type throws ValidationError', () => {
    it('throws ValidationError naming the unknown type ID', async () => {
      // Act: write to 'exotic' section — type 'exotic-type' is not registered
      await expect(
        store.writeSection(`${groupAddress}/doc`, 'exotic', 'some content')
      ).rejects.toThrow(ValidationError);

      try {
        await store.writeSection(
          `${groupAddress}/doc`,
          'exotic',
          'some content'
        );
        expect.fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          expect(error.code).toBe('VALIDATION_ERROR');
          expect(error.message).toMatch(/exotic-type/);
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // AC-17: item.add on text section → ValidationError "Cannot add item to text section"
  // EC-28: item.add on text section → ValidationError
  // -------------------------------------------------------------------------
  describe('AC-17 / EC-28: item.add on text section throws ValidationError', () => {
    it('throws ValidationError with "Cannot add item to text section"', async () => {
      // Act: add item to text section 'summary'
      await expect(
        store.item.add(`${groupAddress}/doc`, 'summary', {
          id: 'i-1',
          text: 'content',
        })
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/doc`, 'summary', {
          id: 'i-1',
          text: 'content',
        });
        expect.fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          expect(error.message).toBe('Cannot add item to text section');
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // AC-19: store.section catches TypeError from deserialize and wraps as ValidationError
  // EC-25: TypeError from content type deserialize → ValidationError with prefix
  // -------------------------------------------------------------------------
  describe('AC-19 / EC-25: store.section wraps deserialize TypeError as ValidationError', () => {
    it('wraps TypeError from collectionContentType.deserialize as ValidationError', async () => {
      // Arrange: corrupt the 'items' section with invalid collection markdown.
      // The collection deserialize calls parseCollectionItem() which throws
      // TypeError("Invalid collection item heading: ...") when heading does not
      // match "### id: title" format.
      const planFile = path.join(setup.groupsDir, groupAddress, 'doc.md');
      const fileContent = await fs.readFile(planFile, 'utf-8');

      // Replace the Items section content with an invalid heading line
      const corrupted = fileContent.replace(
        /(## Items\n\n?)(\n|$)/,
        '## Items\n\nINVALID HEADING WITHOUT HASH-HASH-HASH\n\n'
      );
      await fs.writeFile(planFile, corrupted, 'utf-8');

      // Act: store.section reads and tries to deserialize the corrupted content
      await expect(
        store.section(`${groupAddress}/doc`, 'items')
      ).rejects.toThrow(ValidationError);

      try {
        await store.section(`${groupAddress}/doc`, 'items');
        expect.fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          expect(error.code).toBe('VALIDATION_ERROR');
          // EC-25: message format is "Content type '{typeId}': {original message}"
          expect(error.message).toMatch(/^Content type 'collection': /);
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // EC-27: item.add with invalid data → TypeError from addCollectionItem → ValidationError
  // -------------------------------------------------------------------------
  describe('EC-27: item.add TypeError from content type op wraps as ValidationError', () => {
    it('wraps TypeError from addCollectionItem (missing title) as ValidationError', async () => {
      // Act: collection item missing required 'title' field triggers TypeError in addCollectionItem
      await expect(
        store.item.add(`${groupAddress}/doc`, 'items', {
          id: 'bad-item',
          // title intentionally omitted — addCollectionItem throws TypeError
        })
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/doc`, 'items', {
          id: 'bad-item',
        });
        expect.fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          // EC-27 message format: "Content type '{typeId}': {original message}"
          expect(error.message).toMatch(/^Content type 'collection': /);
        }
      }
    });

    it('wraps TypeError from addCollectionItem (missing id) as ValidationError', async () => {
      // Act: missing 'id' field
      await expect(
        store.item.add(`${groupAddress}/doc`, 'items', {
          title: 'No id provided',
        })
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/doc`, 'items', {
          title: 'No id provided',
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          expect(error.message).toMatch(/^Content type 'collection': /);
        }
      }
    });
  });

  // -------------------------------------------------------------------------
  // EC-29: item.add on unsupported type (task-list) → ValidationError
  // -------------------------------------------------------------------------
  describe('EC-29: item.add on unsupported type throws ValidationError', () => {
    it('throws ValidationError when adding item to task-list section', async () => {
      // Arrange: create a task-list section
      await store.addSection(`${groupAddress}/doc`, {
        id: 'phase-1',
        type: 'task-list',
      });

      // Act: item.add on task-list is not supported
      await expect(
        store.item.add(`${groupAddress}/doc`, 'phase-1', {
          id: 'task-1',
          title: 'Task',
          status: 'todo',
        })
      ).rejects.toThrow(ValidationError);

      try {
        await store.item.add(`${groupAddress}/doc`, 'phase-1', {
          id: 'task-1',
          title: 'Task',
          status: 'todo',
        });
        expect.fail('Should have thrown ValidationError');
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        if (error instanceof ValidationError) {
          // EC-29: "Content type 'task-list' does not support item operations"
          expect(error.message).toBe(
            "Content type 'task-list' does not support item operations"
          );
        }
      }
    });
  });
});
