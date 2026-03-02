/**
 * Item operations module
 * Covers: IR-4, IR-5, IR-6, IR-7
 * AC-6: Item operations exist in a separate module under src/core/
 * AC-7: StoreImpl.item delegates all 4 operations to extracted module
 * AC-8: Item module uses path resolution, section type, and token validation helpers
 */

import {
  addChecklistItem,
  addCollectionItem,
  addKVPair,
  addRef,
  addRow,
  updateChecklistItem,
  updateCollectionItem,
  updateKVPair,
  updateRef,
  updateRow,
} from '../content-types/index.js';
import { getContentType } from '../content-types/registry.js';
import type { TaskListContent } from '../content-types/task-list.js';
import type { Backend, RawNode } from '../types/backend.js';
import type {
  ChecklistItem,
  CollectionItem,
  KVPair,
  Ref,
  Row,
  TableContent,
} from '../types/content-type.js';
import type {
  ItemAddResult,
  ItemOps,
  ItemRemoveResult,
  ItemResponse,
  ItemUpdateResult,
} from '../types/item.js';
import type { TokenOpts } from '../types/metadata.js';
import type { ContentTypeId, NodeSchema } from '../types/schema.js';
import {
  NotFoundError,
  SectionNotFoundError,
  ValidationError,
} from './errors.js';
import {
  resolveNodePath,
  resolveSectionType,
  validateWriteToken,
} from './helpers/index.js';
import type { SchemaRegistry } from './schema.js';
import { generateNodeToken, generateSectionToken } from './tokens.js';

/**
 * Dependencies for item operations
 */
export interface ItemOperationsDeps {
  backend: Backend;
  registry: SchemaRegistry;
  tokenSalt: string;
  resolveGroupPath: (group: string) => Promise<string>;
}

/**
 * Create item operations implementation
 *
 * @param deps - Dependencies for item operations
 * @returns Object containing all 4 item operations
 */
export function createItemOperations(deps: ItemOperationsDeps): ItemOps {
  const { backend, registry, tokenSalt, resolveGroupPath } = deps;

  return {
    /**
     * Get a single item from a structured section
     * IR-4: item.get(path, section, item)
     * EC-7: Section not found
     * EC-8: Content not array
     * EC-9: Item not found
     */
    get: async (
      path: string,
      sectionId: string,
      itemId: string
    ): Promise<ItemResponse> => {
      // AC-8: Use IR-1 (path resolution)
      const { rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`
        );
      }

      // Resolve section type from node schema (IR-27)
      const nodeSchemaId = rawNode.metadata['schema-id'];
      if (typeof nodeSchemaId !== 'string') {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }
      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // Deserialize via content type dispatch (IR-27)
      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === 'string'
          ? sectionContent
          : JSON.stringify(sectionContent);
      const deserialized = contentType.deserialize(rawString);

      // Find item by ID — dispatch on deserialized shape
      let item: unknown;
      if (sectionType === 'table') {
        // TableContent: { columns, rows } — find row by id
        const tableContent = deserialized as TableContent;
        item = tableContent.rows.find((r) => r.id === itemId);
      } else if (sectionType === 'task-list') {
        // TaskListContent: { title, items } — find item by id
        const taskListContent = deserialized as TaskListContent;
        item = taskListContent.items.find((i) => i.id === itemId);
      } else if (Array.isArray(deserialized)) {
        // Array-based types: collection, checklist, reference-list, key-value
        item = deserialized.find(
          (i: unknown) =>
            typeof i === 'object' &&
            i !== null &&
            (i as { id?: string }).id === itemId
        );
      } else {
        // EC-8: text and other non-structured types cannot contain items
        throw new ValidationError(
          `${path}/${sectionId}`,
          `Section content is not an array`
        );
      }

      // EC-9: Item not found
      if (item === undefined) {
        throw new NotFoundError(
          `${path}/${sectionId}/${itemId}`,
          `Item '${itemId}' not found in section`
        );
      }

      // Generate section token
      const sectionToken = generateSectionToken(sectionContent, tokenSalt);

      return {
        content: item,
        token: sectionToken,
      };
    },

    /**
     * Add a new item to a structured section
     * IR-28: Deserialize via content type, dispatch to type-specific add function
     * EC-7: Section not found
     * EC-27: TypeError from item op → ValidationError with content type prefix
     * EC-28: Text section item add → ValidationError
     * EC-29: Unsupported type (task-list) → ValidationError
     */
    add: async (
      path: string,
      sectionId: string,
      data: Record<string, unknown>
    ): Promise<ItemAddResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`
        );
      }

      // Get node schema to determine section type
      const nodeSchemaId = rawNode.metadata['schema-id'];
      if (typeof nodeSchemaId !== 'string') {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }

      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;

      // AC-8: Use IR-2 (section type resolution)
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // EC-28: Text section item add
      if (sectionType === 'text') {
        throw new ValidationError(
          `${path}/${sectionId}`,
          `Cannot add item to text section`
        );
      }

      // EC-29: task-list uses dedicated addTaskItem dispatch, not generic item.add
      if (sectionType === 'task-list') {
        throw new ValidationError(
          `${path}/${sectionId}`,
          `Content type 'task-list' does not support item operations`
        );
      }

      // Deserialize via content type (IR-28)
      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === 'string'
          ? sectionContent
          : JSON.stringify(sectionContent);
      const deserialized = contentType.deserialize(rawString);

      // Dispatch to type-specific add function (IR-28); wrap TypeError as EC-27
      let newContent: unknown;
      try {
        switch (sectionType) {
          case 'collection':
            newContent = addCollectionItem(
              deserialized as CollectionItem[],
              data as unknown as CollectionItem
            );
            break;
          case 'checklist':
            newContent = addChecklistItem(
              deserialized as ChecklistItem[],
              data as unknown as ChecklistItem
            );
            break;
          case 'table':
            newContent = addRow(
              deserialized as TableContent,
              data as unknown as Row
            );
            break;
          case 'reference-list':
            newContent = addRef(deserialized as Ref[], data as unknown as Ref);
            break;
          case 'key-value':
            newContent = addKVPair(
              deserialized as KVPair[],
              data as unknown as KVPair
            );
            break;
          default:
            // EC-29: Unsupported content type
            throw new ValidationError(
              `${path}/${sectionId}`,
              `Content type '${sectionType}' does not support item operations`
            );
        }
      } catch (err: unknown) {
        if (err instanceof TypeError) {
          throw new ValidationError(
            `${path}/${sectionId}`,
            `Content type '${sectionType}': ${err.message}`
          );
        }
        throw err;
      }

      // Serialize result (IR-28)
      const serializedContent = contentType.serialize(newContent);

      // Derive the added item's ID for the response path
      const itemId = resolveAddedItemId(sectionType, newContent, data);

      // Update node
      const updatedNode: RawNode = {
        metadata: rawNode.metadata,
        sections: {
          ...rawNode.sections,
          [sectionId]: serializedContent,
        },
      };

      // Write updated node
      await backend.writeNode(resolvedPath, slot, updatedNode);

      // Generate new tokens
      const newSectionToken = generateSectionToken(
        serializedContent,
        tokenSalt
      );
      const newNodeToken = generateNodeToken(updatedNode, tokenSalt);

      return {
        ok: true,
        path: `${path}/${sectionId}/${itemId}`,
        item: itemId,
        token: newSectionToken,
        nodeToken: newNodeToken,
      };
    },

    /**
     * Update an existing item in a structured section
     * IR-29: Deserialize via content type, dispatch to type-specific update function
     * EC-7: Section not found
     * EC-12: Stale token on update
     * EC-27: TypeError from item op → ValidationError with content type prefix
     * EC-29: Unsupported type → ValidationError
     */
    update: async (
      path: string,
      sectionId: string,
      itemId: string,
      fields: Record<string, unknown>,
      opts?: TokenOpts
    ): Promise<ItemUpdateResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`
        );
      }

      // AC-8: Use IR-3 (token validation)
      validateWriteToken(rawNode, opts, path, tokenSalt, sectionId);

      // Get node schema to determine section type
      const nodeSchemaId = rawNode.metadata['schema-id'];
      if (typeof nodeSchemaId !== 'string') {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }

      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // Deserialize via content type (IR-29)
      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === 'string'
          ? sectionContent
          : JSON.stringify(sectionContent);
      const deserialized = contentType.deserialize(rawString);

      // Capture previous item before update (for return value)
      const previousItem = resolvePreviousItem(
        sectionType,
        deserialized,
        itemId
      );

      // Dispatch to type-specific update function (IR-29); wrap TypeError as EC-27
      let newContent: unknown;
      try {
        switch (sectionType) {
          case 'collection':
            newContent = updateCollectionItem(
              deserialized as CollectionItem[],
              itemId,
              fields as Partial<CollectionItem>
            );
            break;
          case 'checklist':
            newContent = updateChecklistItem(
              deserialized as ChecklistItem[],
              itemId,
              fields as Partial<ChecklistItem>
            );
            break;
          case 'table':
            newContent = updateRow(
              deserialized as TableContent,
              itemId,
              fields as Partial<Row>
            );
            break;
          case 'reference-list':
            newContent = updateRef(
              deserialized as Ref[],
              itemId,
              fields as Partial<Ref>
            );
            break;
          case 'key-value':
            newContent = updateKVPair(
              deserialized as KVPair[],
              itemId,
              fields as Partial<KVPair>
            );
            break;
          default:
            // EC-29: Unsupported content type (includes task-list and text)
            throw new ValidationError(
              `${path}/${sectionId}`,
              `Content type '${sectionType}' does not support item operations`
            );
        }
      } catch (err: unknown) {
        if (err instanceof TypeError) {
          throw new ValidationError(
            `${path}/${sectionId}`,
            `Content type '${sectionType}': ${err.message}`
          );
        }
        throw err;
      }

      // Serialize result (IR-29)
      const serializedContent = contentType.serialize(newContent);

      // Update node
      const updatedNode: RawNode = {
        metadata: rawNode.metadata,
        sections: {
          ...rawNode.sections,
          [sectionId]: serializedContent,
        },
      };

      // Write updated node
      await backend.writeNode(resolvedPath, slot, updatedNode);

      // Generate new tokens
      const newSectionToken = generateSectionToken(
        serializedContent,
        tokenSalt
      );
      const newNodeToken = generateNodeToken(updatedNode, tokenSalt);

      return {
        ok: true,
        path: `${path}/${sectionId}/${itemId}`,
        item: itemId,
        previous: previousItem,
        token: newSectionToken,
        nodeToken: newNodeToken,
      };
    },

    /**
     * Remove an item from a structured section
     * IR-7: item.remove(path, section, item)
     * EC-7: Section not found
     * EC-8: Content not array
     * EC-9: Item not found
     */
    remove: async (
      path: string,
      sectionId: string,
      itemId: string
    ): Promise<ItemRemoveResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`
        );
      }

      // Parse existing content
      const existingContent: unknown =
        typeof sectionContent === 'string'
          ? JSON.parse(sectionContent)
          : sectionContent;

      // EC-8: Content not array
      if (!Array.isArray(existingContent)) {
        throw new ValidationError(
          `${path}/${sectionId}`,
          `Section content is not an array`
        );
      }

      // Find item index
      const itemIndex = existingContent.findIndex(
        (i: unknown) =>
          typeof i === 'object' &&
          i !== null &&
          (i as { id?: string }).id === itemId
      );

      // EC-9: Item not found
      if (itemIndex === -1) {
        throw new NotFoundError(
          `${path}/${sectionId}/${itemId}`,
          `Item '${itemId}' not found in section`
        );
      }

      // Remove item
      const newContent = existingContent.filter(
        (i: unknown) =>
          typeof i === 'object' &&
          i !== null &&
          (i as { id?: string }).id !== itemId
      );

      // Serialize content
      const serializedContent = JSON.stringify(newContent);

      // Update node
      const updatedNode: RawNode = {
        metadata: rawNode.metadata,
        sections: {
          ...rawNode.sections,
          [sectionId]: serializedContent,
        },
      };

      // Write updated node
      await backend.writeNode(resolvedPath, slot, updatedNode);

      return {
        ok: true,
        path: `${path}/${sectionId}/${itemId}`,
      };
    },
  };
}

/**
 * Derive the ID of the newly added item from the updated content array.
 * For table, the last row's id is used. For key-value, the pair's key.
 * For all other array types, the last element's id field.
 * Falls back to data.id or a generated placeholder.
 */
function resolveAddedItemId(
  sectionType: string,
  newContent: unknown,
  data: Record<string, unknown>
): string {
  if (sectionType === 'table') {
    const table = newContent as TableContent;
    const lastRow = table.rows[table.rows.length - 1];
    const fallbackId = data['id'];
    return lastRow?.id ?? (typeof fallbackId === 'string' ? fallbackId : '');
  }

  if (sectionType === 'key-value') {
    const pairs = newContent as KVPair[];
    const lastPair = pairs[pairs.length - 1];
    const fallbackKey = data['key'];
    return (
      lastPair?.key ?? (typeof fallbackKey === 'string' ? fallbackKey : '')
    );
  }

  // collection, checklist, reference-list — last element has an id field
  if (Array.isArray(newContent)) {
    const last = newContent[newContent.length - 1] as
      | Record<string, unknown>
      | undefined;
    if (last !== undefined) {
      const id = last['id'];
      if (typeof id === 'string') {
        return id;
      }
    }
  }

  const fallbackId = data['id'];
  return typeof fallbackId === 'string' ? fallbackId : '';
}

/**
 * Capture the item as it existed before an update operation.
 * Returns the matching element from the deserialized content, or undefined.
 */
function resolvePreviousItem(
  sectionType: string,
  deserialized: unknown,
  itemId: string
): unknown {
  if (sectionType === 'table') {
    const table = deserialized as TableContent;
    return table.rows.find((r) => r.id === itemId);
  }

  if (sectionType === 'key-value') {
    const pairs = deserialized as KVPair[];
    return pairs.find((p) => p.key === itemId);
  }

  // collection, checklist, reference-list — items have an id field
  if (Array.isArray(deserialized)) {
    return deserialized.find(
      (i: unknown) =>
        typeof i === 'object' &&
        i !== null &&
        (i as Record<string, unknown>)['id'] === itemId
    );
  }

  return undefined;
}
