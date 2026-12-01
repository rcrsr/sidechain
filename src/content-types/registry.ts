/**
 * Content type registry
 * IR-1: O(1) lookup via static Map populated at module load
 * IR-2: listContentTypes returns all entries sorted alphabetically by id
 */

import { ValidationError } from "../core/errors.js";
import type { ContentType } from "../types/content-type.js";
import type { ContentTypeEntry } from "../types/control-plane.js";
import type { ContentTypeId } from "../types/schema.js";
import { checklistContentType } from "./checklist.js";
import { collectionContentType } from "./collection.js";
import { keyValueContentType } from "./key-value.js";
import { referenceListContentType } from "./reference-list.js";
import { tableContentType } from "./table.js";
import { taskListContentType } from "./task-list.js";
import { textContentType } from "./text.js";

const REGISTRY = new Map<ContentTypeId, ContentType>([
  ["checklist", checklistContentType],
  ["collection", collectionContentType],
  ["key-value", keyValueContentType],
  ["reference-list", referenceListContentType],
  ["table", tableContentType],
  ["task-list", taskListContentType],
  ["text", textContentType],
]);

/**
 * Returns the ContentType for the given ID.
 * EC-1: Throws ValidationError with code VALIDATION_ERROR for unknown IDs.
 */
export function getContentType(id: ContentTypeId): ContentType {
  const contentType = REGISTRY.get(id);
  if (contentType === undefined) {
    throw new ValidationError(id, `Unknown content type: '${id}'`);
  }
  return contentType;
}

/**
 * Returns all registered content type entries sorted alphabetically by id.
 * IR-2: Returns exactly 7 entries.
 */
export function listContentTypes(): ContentTypeEntry[] {
  return Array.from(REGISTRY.values())
    .map((ct) => ({ id: ct.id, description: ct.description }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
