/**
 * Collection content type implementation
 * IR-3: collectionContentType with validate, serialize, deserialize
 * IR-4..6: addCollectionItem, updateCollectionItem, removeCollectionItem
 */

import type { CollectionItem, ContentType } from "../types/content-type.js";
import { hasStructureLine, isCleanSingleLine } from "./safe-text.js";

/**
 * Collection content type for structured item lists
 * Item fields: id (required), title (required), body (optional)
 * Markdown format: ### {id}: {title}\n\n{body}
 * Items are separated by \n\n---\n\n in the serialized string
 */
export const collectionContentType: ContentType = {
  id: "collection",
  description: "Collection of items with optional body content",

  /**
   * Validate content is CollectionItem[]
   * Returns true only if content is an array of valid CollectionItem shapes
   */
  validate(content: unknown): boolean {
    if (!Array.isArray(content)) {
      return false;
    }

    for (const item of content) {
      if (!isValidCollectionItem(item)) {
        return false;
      }
    }

    return true;
  },

  /**
   * Serialize CollectionItem[] to markdown
   * EC-3: Throws TypeError if content is not an array
   * Format: ### {id}: {title}\n\n{body} per item, separated by \n\n---\n\n
   */
  serialize(content: unknown): string {
    if (!Array.isArray(content)) {
      throw new TypeError("Collection content must be an array");
    }

    const items = content as CollectionItem[];

    if (items.length === 0) {
      return "";
    }

    return items.map(serializeCollectionItem).join("\n\n---\n\n");
  },

  /**
   * Deserialize markdown text to CollectionItem[]
   * BC-3: Empty or whitespace body becomes body: undefined
   * BC-5: Body containing ### headings round-trips correctly
   */
  deserialize(text: string): CollectionItem[] {
    if (!text.trim()) {
      return [];
    }

    const blocks = text.split("\n\n---\n\n");
    return blocks.map(parseCollectionItem);
  },
};

/**
 * Validate CollectionItem structure
 * Required: id (string), title (string)
 * Optional: body (string)
 */
function isValidCollectionItem(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  if (typeof item["id"] !== "string" || typeof item["title"] !== "string") {
    return false;
  }

  // The id is delimited by ":" and both id and title live on one heading line
  if (!isCleanSingleLine(item["id"]) || item["id"].includes(":")) {
    return false;
  }
  if (!isCleanSingleLine(item["title"])) {
    return false;
  }

  if (item["body"] !== undefined && typeof item["body"] !== "string") {
    return false;
  }

  if (typeof item["body"] === "string" && hasStructureLine(item["body"])) {
    return false;
  }

  return true;
}

/**
 * Serialize a single CollectionItem to markdown block
 * Format: ### {id}: {title}\n\n{body}
 * Body section is omitted when body is absent; no trailing ---
 */
function serializeCollectionItem(item: CollectionItem): string {
  const heading = `### ${item.id}: ${item.title}`;

  if (item.body !== undefined && item.body !== "") {
    return `${heading}\n\n${item.body}`;
  }

  return heading;
}

/**
 * Parse a single markdown block into a CollectionItem
 * Heading line must match: ### {id}: {title}
 * Remaining lines after heading become body (trimmed; empty → undefined)
 */
function parseCollectionItem(block: string): CollectionItem {
  const trimmedBlock = block.trim();
  const lines = trimmedBlock.split("\n");

  const headingLine = lines[0] ?? "";
  const headingPattern = /^### ([^:]+): (.+)$/;
  const match = headingPattern.exec(headingLine);

  if (!match) {
    throw new TypeError(`Invalid collection item heading: ${headingLine}`);
  }

  const id = match[1]?.trim() ?? "";
  const title = match[2]?.trim() ?? "";

  // Everything after heading line and the blank line separator is body
  const afterHeading = lines.slice(1).join("\n");
  // Remove leading/trailing blank lines only; items no longer end with ---
  const bodyRaw = afterHeading.trim();

  const body = bodyRaw.length > 0 ? bodyRaw : undefined;

  return { id, title, ...(body !== undefined ? { body } : {}) };
}

/**
 * Add item to collection content
 * IR-4: Pure function returning new array
 * EC-2: Throws TypeError for missing id or title
 * EC-4: Throws TypeError for duplicate id
 */
export function addCollectionItem(
  content: CollectionItem[],
  item: CollectionItem,
): CollectionItem[] {
  if (!item.id) {
    throw new TypeError("Collection item must have id");
  }

  if (!item.title) {
    throw new TypeError("Collection item must have title");
  }

  if (content.some((i) => i.id === item.id)) {
    throw new TypeError(`Collection item with id '${item.id}' already exists`);
  }

  return [...content, item];
}

/**
 * Update item in collection content
 * IR-5: Pure function returning new array with updated item
 * EC-5: Throws TypeError if item not found
 */
export function updateCollectionItem(
  content: CollectionItem[],
  id: string,
  data: Partial<CollectionItem>,
): CollectionItem[] {
  const index = content.findIndex((i) => i.id === id);

  if (index === -1) {
    throw new TypeError(`Collection item with id '${id}' not found`);
  }

  const existing = content[index];
  if (!existing) {
    throw new TypeError(`Collection item at index ${index} is undefined`);
  }

  const updated: CollectionItem = { ...existing, ...data };
  const newContent = [...content];
  newContent[index] = updated;

  return newContent;
}

/**
 * Remove item from collection content
 * IR-6: Pure function returning new array without item
 * EC-5: Throws TypeError if item not found
 */
export function removeCollectionItem(content: CollectionItem[], id: string): CollectionItem[] {
  const index = content.findIndex((i) => i.id === id);

  if (index === -1) {
    throw new TypeError(`Collection item with id '${id}' not found`);
  }

  return content.filter((i) => i.id !== id);
}
