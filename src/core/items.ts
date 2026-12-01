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
  removeChecklistItem,
  removeCollectionItem,
  removeKVPair,
  removeRef,
  removeRow,
  removeTaskItem,
  updateChecklistItem,
  updateCollectionItem,
  updateKVPair,
  updateRef,
  updateRow,
} from "../content-types/index.js";
import { getContentType } from "../content-types/registry.js";
import type { TaskListContent } from "../content-types/task-list.js";
import type { Backend, RawNode } from "../types/backend.js";
import type {
  ChecklistItem,
  CollectionItem,
  ContentType,
  KVPair,
  Ref,
  Row,
  TableContent,
} from "../types/content-type.js";
import type {
  ItemAddResult,
  ItemOps,
  ItemRemoveResult,
  ItemResponse,
  ItemUpdateResult,
} from "../types/item.js";
import type { TokenOpts } from "../types/metadata.js";
import type { ContentTypeId, NodeSchema } from "../types/schema.js";
import { NotFoundError, SectionNotFoundError, ValidationError } from "./errors.js";
import { resolveNodePath, resolveSectionType, validateWriteToken } from "./helpers/index.js";
import type { SchemaRegistry } from "./schema.js";
import { generateNodeToken, generateSectionToken } from "./tokens.js";

/**
 * Build the node to write with the changed section pre-trimmed. The backend
 * trims section text on write, so tokens must be computed from the trimmed form
 * to match what later reads return.
 */
function withSection(rawNode: RawNode, sectionId: string, serialized: string): RawNode {
  return {
    metadata: rawNode.metadata,
    sections: { ...rawNode.sections, [sectionId]: serialized.trim() },
  };
}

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
    get: async (path: string, sectionId: string, itemId: string): Promise<ItemResponse> => {
      // AC-8: Use IR-1 (path resolution)
      const { rawNode } = await resolveNodePath(path, backend, resolveGroupPath);

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`,
        );
      }

      // Resolve section type from node schema (IR-27)
      const nodeSchemaId = rawNode.metadata["schema-id"];
      if (typeof nodeSchemaId !== "string") {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }
      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // Deserialize via content type dispatch (IR-27)
      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === "string" ? sectionContent : JSON.stringify(sectionContent);
      const deserialized = contentType.deserialize(rawString);

      // Find item by ID — dispatch on deserialized shape
      let item: unknown;
      if (sectionType === "table") {
        // TableContent: { columns, rows } — find row by id
        const tableContent = deserialized as TableContent;
        item = tableContent.rows.find((r) => r.id === itemId);
      } else if (sectionType === "task-list") {
        // TaskListContent: { title, items } — find item by id
        const taskListContent = deserialized as TaskListContent;
        item = taskListContent.items.find((i) => i.id === itemId);
      } else if (sectionType === "key-value") {
        // KVPair[] — pairs are keyed by `key`, not `id`
        item = (deserialized as KVPair[]).find((p) => p.key === itemId);
      } else if (Array.isArray(deserialized)) {
        // Array-based types: collection, checklist, reference-list
        item = deserialized.find(
          (i: unknown) =>
            typeof i === "object" && i !== null && (i as { id?: string }).id === itemId,
        );
      } else {
        // EC-8: text and other non-structured types cannot contain items
        throw new ValidationError(`${path}/${sectionId}`, `Section content is not an array`);
      }

      // EC-9: Item not found
      if (item === undefined) {
        throw new NotFoundError(
          `${path}/${sectionId}/${itemId}`,
          `Item '${itemId}' not found in section`,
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
      data: Record<string, unknown>,
    ): Promise<ItemAddResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath,
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`,
        );
      }

      // Get node schema to determine section type
      const nodeSchemaId = rawNode.metadata["schema-id"];
      if (typeof nodeSchemaId !== "string") {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }

      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;

      // AC-8: Use IR-2 (section type resolution)
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // EC-28: Text section item add
      if (sectionType === "text") {
        throw new ValidationError(`${path}/${sectionId}`, `Cannot add item to text section`);
      }

      // EC-29: task-list uses dedicated addTaskItem dispatch, not generic item.add
      if (sectionType === "task-list") {
        throw new ValidationError(
          `${path}/${sectionId}`,
          `Content type 'task-list' does not support item operations`,
        );
      }

      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === "string" ? sectionContent : JSON.stringify(sectionContent);

      // Dispatch to the type-specific add function
      const newContent = applySectionOp(
        contentType,
        sectionType,
        rawString,
        `${path}/${sectionId}`,
        (deserialized) => {
          switch (sectionType) {
            case "collection":
              return addCollectionItem(
                deserialized as CollectionItem[],
                data as unknown as CollectionItem,
              );
            case "checklist":
              return addChecklistItem(
                deserialized as ChecklistItem[],
                data as unknown as ChecklistItem,
              );
            case "table":
              return addRow(deserialized as TableContent, data as unknown as Row);
            case "reference-list":
              return addRef(deserialized as Ref[], data as unknown as Ref);
            case "key-value":
              return addKVPair(deserialized as KVPair[], data as unknown as KVPair);
            default:
              // Unsupported content type
              throw new ValidationError(
                `${path}/${sectionId}`,
                `Content type '${sectionType}' does not support item operations`,
              );
          }
        },
      );

      // Serialize result
      const serializedContent = contentType.serialize(newContent);

      // Derive the added item's ID for the response path
      const itemId = resolveAddedItemId(sectionType, newContent, data);

      // Update node
      const updatedNode = withSection(rawNode, sectionId, serializedContent);

      // Write updated node
      await backend.writeNode(resolvedPath, slot, updatedNode);

      // Generate new tokens
      const newSectionToken = generateSectionToken(serializedContent.trim(), tokenSalt);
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
      opts?: TokenOpts,
    ): Promise<ItemUpdateResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath,
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`,
        );
      }

      // AC-8: Use IR-3 (token validation)
      validateWriteToken(rawNode, opts, path, tokenSalt, sectionId);

      // Get node schema to determine section type
      const nodeSchemaId = rawNode.metadata["schema-id"];
      if (typeof nodeSchemaId !== "string") {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }

      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === "string" ? sectionContent : JSON.stringify(sectionContent);

      // Identity fields (id, or key for key-value) are immutable on update
      const identityField = sectionType === "key-value" ? "key" : "id";
      if (identityField in fields && fields[identityField] !== itemId) {
        throw new ValidationError(
          `${path}/${sectionId}/${itemId}`,
          `Cannot change '${identityField}' of an existing item`,
        );
      }

      // Dispatch to the type-specific update function
      let previousItem: unknown;
      const newContent = applySectionOp(
        contentType,
        sectionType,
        rawString,
        `${path}/${sectionId}`,
        (deserialized) => {
          // Capture previous item before update (for return value)
          previousItem = resolvePreviousItem(sectionType, deserialized, itemId);
          switch (sectionType) {
            case "collection":
              return updateCollectionItem(deserialized as CollectionItem[], itemId, fields);
            case "checklist":
              return updateChecklistItem(deserialized as ChecklistItem[], itemId, fields);
            case "table":
              return updateRow(deserialized as TableContent, itemId, fields);
            case "reference-list":
              return updateRef(deserialized as Ref[], itemId, fields);
            case "key-value":
              return updateKVPair(deserialized as KVPair[], itemId, fields);
            default:
              // Unsupported content type (includes task-list and text)
              throw new ValidationError(
                `${path}/${sectionId}`,
                `Content type '${sectionType}' does not support item operations`,
              );
          }
        },
      );

      // Serialize result
      const serializedContent = contentType.serialize(newContent);

      // Update node
      const updatedNode = withSection(rawNode, sectionId, serializedContent);

      // Write updated node
      await backend.writeNode(resolvedPath, slot, updatedNode);

      // Generate new tokens
      const newSectionToken = generateSectionToken(serializedContent.trim(), tokenSalt);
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
      itemId: string,
      opts?: TokenOpts,
    ): Promise<ItemRemoveResult> => {
      // AC-8: Use IR-1 (path resolution)
      const { resolvedPath, slot, rawNode } = await resolveNodePath(
        path,
        backend,
        resolveGroupPath,
      );

      // EC-7: Section not found
      const sectionContent = rawNode.sections[sectionId];
      if (sectionContent === undefined) {
        throw new SectionNotFoundError(
          `${path}/${sectionId}`,
          `Section '${sectionId}' not found in node`,
        );
      }

      // Resolve section type from node schema
      const nodeSchemaId = rawNode.metadata["schema-id"];
      if (typeof nodeSchemaId !== "string") {
        throw new ValidationError(path, `Missing schema-id in node metadata`);
      }
      const nodeSchema = registry.getSchema(nodeSchemaId) as NodeSchema;
      const sectionType = resolveSectionType(nodeSchema, sectionId);

      // Text and other non-structured types cannot contain items
      if (sectionType === "text") {
        throw new ValidationError(`${path}/${sectionId}`, `Section content is not an array`);
      }

      validateWriteToken(rawNode, opts, path, tokenSalt, sectionId);

      const contentType = getContentType(sectionType as ContentTypeId);
      const rawString =
        typeof sectionContent === "string" ? sectionContent : JSON.stringify(sectionContent);

      const newContent = applySectionOp(
        contentType,
        sectionType,
        rawString,
        `${path}/${sectionId}`,
        (deserialized) => {
          // Item not found
          if (resolvePreviousItem(sectionType, deserialized, itemId) === undefined) {
            throw new NotFoundError(
              `${path}/${sectionId}/${itemId}`,
              `Item '${itemId}' not found in section`,
            );
          }
          switch (sectionType) {
            case "collection":
              return removeCollectionItem(deserialized as CollectionItem[], itemId);
            case "checklist":
              return removeChecklistItem(deserialized as ChecklistItem[], itemId);
            case "table":
              return removeRow(deserialized as TableContent, itemId);
            case "reference-list":
              return removeRef(deserialized as Ref[], itemId);
            case "key-value":
              return removeKVPair(deserialized as KVPair[], itemId);
            case "task-list":
              return removeTaskItem(deserialized as TaskListContent, itemId);
            default:
              throw new ValidationError(
                `${path}/${sectionId}`,
                `Content type '${sectionType}' does not support item operations`,
              );
          }
        },
      );

      const serializedContent = contentType.serialize(newContent);
      const updatedNode = withSection(rawNode, sectionId, serializedContent);

      await backend.writeNode(resolvedPath, slot, updatedNode);

      return {
        ok: true,
        path: `${path}/${sectionId}/${itemId}`,
        token: generateSectionToken(serializedContent.trim(), tokenSalt),
        nodeToken: generateNodeToken(updatedNode, tokenSalt),
      };
    },
  };
}

/**
 * Deserialize stored section text, apply an item operation, and validate the
 * result. A TypeError from deserialization or the operation becomes a
 * ValidationError carrying the content type; other errors propagate unchanged.
 */
function applySectionOp(
  contentType: ContentType,
  sectionType: string,
  rawString: string,
  location: string,
  op: (deserialized: unknown) => unknown,
): unknown {
  try {
    const newContent = op(contentType.deserialize(rawString));
    if (!contentType.validate(newContent)) {
      throw new ValidationError(
        location,
        `Content type '${sectionType}': resulting content is invalid`,
      );
    }
    return newContent;
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      throw new ValidationError(location, `Content type '${sectionType}': ${err.message}`);
    }
    throw err;
  }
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
  data: Record<string, unknown>,
): string {
  if (sectionType === "table") {
    const table = newContent as TableContent;
    const lastRow = table.rows[table.rows.length - 1];
    const fallbackId = data["id"];
    return lastRow?.id ?? (typeof fallbackId === "string" ? fallbackId : "");
  }

  if (sectionType === "key-value") {
    const pairs = newContent as KVPair[];
    const lastPair = pairs[pairs.length - 1];
    const fallbackKey = data["key"];
    return lastPair?.key ?? (typeof fallbackKey === "string" ? fallbackKey : "");
  }

  // collection, checklist, reference-list — last element has an id field
  if (Array.isArray(newContent)) {
    const last = newContent[newContent.length - 1] as Record<string, unknown> | undefined;
    if (last !== undefined) {
      const id = last["id"];
      if (typeof id === "string") {
        return id;
      }
    }
  }

  const fallbackId = data["id"];
  return typeof fallbackId === "string" ? fallbackId : "";
}

/**
 * Capture the item as it existed before an update operation.
 * Returns the matching element from the deserialized content, or undefined.
 */
function resolvePreviousItem(sectionType: string, deserialized: unknown, itemId: string): unknown {
  if (sectionType === "table") {
    const table = deserialized as TableContent;
    return table.rows.find((r) => r.id === itemId);
  }

  if (sectionType === "task-list") {
    return (deserialized as TaskListContent).items.find((i) => i.id === itemId);
  }

  if (sectionType === "key-value") {
    const pairs = deserialized as KVPair[];
    return pairs.find((p) => p.key === itemId);
  }

  // collection, checklist, reference-list — items have an id field
  if (Array.isArray(deserialized)) {
    return deserialized.find(
      (i: unknown) =>
        typeof i === "object" && i !== null && (i as Record<string, unknown>)["id"] === itemId,
    );
  }

  return undefined;
}
