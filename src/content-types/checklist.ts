/**
 * Checklist content type implementation
 * IR-7: checklistContentType with id 'checklist', validate, serialize, deserialize
 * IR-8: addChecklistItem - pure function, validates and appends item
 * IR-9: updateChecklistItem - pure function, merges partial data
 * IR-10: removeChecklistItem - pure function, filters by id
 */

import type { ChecklistItem, ContentType } from "../types/content-type.js";
import { isCleanSingleLine } from "./safe-text.js";

/**
 * Checklist content type for boolean checkbox items
 * Content shape: ChecklistItem[]
 * Markdown format: - [x] **{id}**: {label} or - [ ] **{id}**: {label}
 */
export const checklistContentType: ContentType = {
  id: "checklist",
  description: "Checklist with checked/unchecked boolean items",

  /**
   * Validate content matches ChecklistItem[] shape
   * IR-7: Returns true if content is ChecklistItem[] with valid shapes
   */
  validate(content: unknown): boolean {
    if (!Array.isArray(content)) {
      return false;
    }

    for (const item of content) {
      if (!isValidChecklistItem(item)) {
        return false;
      }
    }

    return true;
  },

  /**
   * Serialize ChecklistItem[] to markdown
   * EC-8: Throws if content is not an array
   * Format: - [x] **{id}**: {label} or - [ ] **{id}**: {label}
   * Empty array produces empty string
   */
  serialize(content: unknown): string {
    if (!Array.isArray(content)) {
      throw new TypeError("Checklist content must be an array");
    }

    const items = content as ChecklistItem[];

    if (items.length === 0) {
      return "";
    }

    return items
      .map((item) => {
        const checkbox = item.checked ? "[x]" : "[ ]";
        return `- ${checkbox} **${item.id}**: ${item.label}`;
      })
      .join("\n");
  },

  /**
   * Deserialize markdown text to ChecklistItem[]
   * Parses - [x] as checked: true, - [ ] as checked: false
   */
  deserialize(text: string): ChecklistItem[] {
    if (text.trim() === "") {
      return [];
    }

    const items: ChecklistItem[] = [];
    const lines = text.split("\n");

    for (const line of lines) {
      const match = /^- \[([x ])\] \*\*([^*]+)\*\*: (.+)$/.exec(line);
      if (match) {
        const checkedChar = match[1];
        const id = match[2];
        const label = match[3];

        if (checkedChar !== undefined && id !== undefined && label !== undefined) {
          items.push({
            id,
            label,
            checked: checkedChar === "x",
          });
        }
      }
    }

    return items;
  },
};

/**
 * Validate ChecklistItem structure
 * Checks id (string), label (string), checked (boolean, explicitly present)
 */
function isValidChecklistItem(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  if (typeof item["id"] !== "string") {
    return false;
  }

  if (typeof item["label"] !== "string") {
    return false;
  }

  // The id is wrapped in ** and the label occupies the rest of one line
  if (!isCleanSingleLine(item["id"]) || item["id"].includes("*")) {
    return false;
  }
  if (!isCleanSingleLine(item["label"])) {
    return false;
  }

  if (typeof item["checked"] !== "boolean") {
    return false;
  }

  return true;
}

/**
 * Validate required fields on a new checklist item before add
 * EC-6: Missing id, label, or checked throws TypeError with field name
 * EC-7: checked not boolean throws TypeError
 */
function validateNewItem(item: Record<string, unknown>): void {
  if (!("id" in item) || item["id"] === undefined || item["id"] === null) {
    throw new TypeError("Checklist item must have id");
  }

  if (!("label" in item) || item["label"] === undefined || item["label"] === null) {
    throw new TypeError("Checklist item must have label");
  }

  if (!("checked" in item) || item["checked"] === undefined || item["checked"] === null) {
    throw new TypeError("Checklist item must have checked");
  }

  if (typeof item["checked"] !== "boolean") {
    throw new TypeError("Checklist item 'checked' must be boolean");
  }
}

/**
 * Add item to checklist content
 * IR-8: Pure function returning new array with item appended
 * EC-6: Missing id, label, or checked throws TypeError
 * EC-7: checked not boolean throws TypeError
 * EC-9: Duplicate id throws TypeError
 */
export function addChecklistItem(content: ChecklistItem[], item: ChecklistItem): ChecklistItem[] {
  validateNewItem(item as unknown as Record<string, unknown>);

  if (content.some((existing) => existing.id === item.id)) {
    throw new TypeError(`Checklist item with id '${item.id}' already exists`);
  }

  return [...content, item];
}

/**
 * Update item in checklist content
 * IR-9: Pure function returning new array with item merged
 * EC-10: Item not found throws TypeError
 */
export function updateChecklistItem(
  content: ChecklistItem[],
  id: string,
  data: Partial<ChecklistItem>,
): ChecklistItem[] {
  const index = content.findIndex((item) => item.id === id);

  if (index === -1) {
    throw new TypeError(`Checklist item with id '${id}' not found`);
  }

  const existing = content[index];
  if (!existing) {
    throw new TypeError(`Checklist item with id '${id}' not found`);
  }

  const updated: ChecklistItem = { ...existing, ...data };
  const newContent = [...content];
  newContent[index] = updated;

  return newContent;
}

/**
 * Remove item from checklist content
 * IR-10: Pure function returning new array without item
 * EC-10: Item not found throws TypeError
 */
export function removeChecklistItem(content: ChecklistItem[], id: string): ChecklistItem[] {
  const index = content.findIndex((item) => item.id === id);

  if (index === -1) {
    throw new TypeError(`Checklist item with id '${id}' not found`);
  }

  return content.filter((item) => item.id !== id);
}
