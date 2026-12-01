/**
 * Section content helpers: validated serialization, wrapped deserialization,
 * and item counting shared by store operations.
 */

import { getContentType } from "../../content-types/registry.js";
import type { ContentTypeId } from "../../types/schema.js";
import { ValidationError } from "../errors.js";

/**
 * Validate content against its content type, then serialize it.
 *
 * @throws ValidationError when validation fails or serialization raises TypeError
 */
export function serializeSectionContent(
  sectionType: string,
  content: unknown,
  path: string,
): string {
  const contentType = getContentType(sectionType as ContentTypeId);
  if (!contentType.validate(content)) {
    throw new ValidationError(path, `Content does not match content type '${sectionType}'`);
  }
  try {
    return contentType.serialize(content);
  } catch (err) {
    if (err instanceof TypeError) {
      throw new ValidationError(path, `Content type '${sectionType}': ${err.message}`);
    }
    throw err;
  }
}

/**
 * Deserialize stored section text via its content type.
 *
 * @throws ValidationError when deserialization raises TypeError
 */
export function deserializeSectionContent(
  sectionType: string,
  text: string,
  path: string,
): unknown {
  try {
    return getContentType(sectionType as ContentTypeId).deserialize(text);
  } catch (err) {
    if (err instanceof TypeError) {
      throw new ValidationError(path, `Content type '${sectionType}': ${err.message}`);
    }
    throw err;
  }
}

/**
 * Item count for list-shaped content (arrays, table rows, task-list items);
 * undefined for content without items such as text.
 */
export function countItems(deserialized: unknown): number | undefined {
  if (Array.isArray(deserialized)) {
    return deserialized.length;
  }
  if (typeof deserialized === "object" && deserialized !== null) {
    const record = deserialized as { rows?: unknown; items?: unknown };
    if (Array.isArray(record.rows)) {
      return record.rows.length;
    }
    if (Array.isArray(record.items)) {
      return record.items.length;
    }
  }
  return undefined;
}
