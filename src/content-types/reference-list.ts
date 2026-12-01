/**
 * Reference-list content type implementation
 * IR-15: referenceListContentType validates, serializes, and deserializes Ref[]
 * IR-16: addRef adds a reference with optional auto-generated id
 * IR-17: updateRef updates a reference by id
 * IR-18: removeRef removes a reference by id
 */

import type { ContentType, Ref } from "../types/content-type.js";
import { hasSectionHeadingLine } from "./safe-text.js";

/**
 * Serialization format per line:
 *   {id} | {relation} -> {target} | {label}
 *
 * Rules:
 * - Fields are separated by " | "
 * - The target field uses " -> " to separate relation from target
 * - If relation is absent, the target is written as "-> {target}"
 * - The label field is omitted when undefined
 * - The id field is always present (auto-generated if absent on add)
 *
 * Examples:
 *   ref-1234-abc | relates-to -> notes/overview | Overview section
 *   ref-1234-def | -> notes/intro
 *   ref-1234-ghi | depends-on -> tasks/phase-1
 */

/**
 * Reference-list content type
 * IR-15: id = 'reference-list', validate/serialize/deserialize Ref[]
 */
export const referenceListContentType: ContentType = {
  id: "reference-list",
  description: "List of typed references to other nodes or external targets",

  /**
   * Validate content is a Ref[] with valid shapes
   * IR-15: Returns true if content is Ref[] with valid shapes
   */
  validate(content: unknown): boolean {
    if (!Array.isArray(content)) {
      return false;
    }

    for (const item of content) {
      if (!isValidRef(item)) {
        return false;
      }
    }

    return true;
  },

  /**
   * Serialize Ref[] to one formatted reference line per item
   * EC-17: Throws TypeError if content is not an array
   */
  serialize(content: unknown): string {
    if (!Array.isArray(content)) {
      throw new TypeError("Reference list content must be an array");
    }

    const refs = content as Ref[];

    if (refs.length === 0) {
      return "";
    }

    return refs.map(serializeRef).join("\n");
  },

  /**
   * Deserialize reference lines back to Ref[]
   */
  deserialize(text: string): Ref[] {
    if (text.trim() === "") {
      return [];
    }

    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map(deserializeRef);
  },
};

/**
 * Validate a single Ref structure
 */
function isValidRef(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const obj = value as Record<string, unknown>;

  // target is required
  if (typeof obj["target"] !== "string" || obj["target"] === "") {
    return false;
  }

  // id is optional but must be string if present
  if (obj["id"] !== undefined && typeof obj["id"] !== "string") {
    return false;
  }

  // relation is optional but must be string if present
  if (obj["relation"] !== undefined && typeof obj["relation"] !== "string") {
    return false;
  }

  // label is optional but must be string if present
  if (obj["label"] !== undefined && typeof obj["label"] !== "string") {
    return false;
  }

  // One line per ref; " | " and " -> " are field delimiters
  for (const field of ["id", "relation", "target"] as const) {
    const text = obj[field];
    if (typeof text === "string" && (/[\r\n|]/.test(text) || text !== text.trim())) {
      return false;
    }
  }
  if (typeof obj["relation"] === "string" && obj["relation"].includes(" -> ")) {
    return false;
  }
  if (typeof obj["label"] === "string" && /[\r\n]/.test(obj["label"])) {
    return false;
  }
  if (hasSectionHeadingLine(serializeRef(value as Ref))) {
    return false;
  }

  return true;
}

/**
 * Serialize a single Ref to a line string
 * Format: {id} | {relation} -> {target} | {label}
 * The label segment is omitted when undefined.
 */
function serializeRef(ref: Ref): string {
  const id = ref.id ?? "";
  const relationTarget =
    ref.relation !== undefined ? `${ref.relation} -> ${ref.target}` : ` -> ${ref.target}`;

  const base = `${id} | ${relationTarget}`;

  return ref.label !== undefined ? `${base} | ${ref.label}` : base;
}

/**
 * Deserialize a single line to a Ref
 * Format: {id} | {relation} -> {target} | {label}
 */
function deserializeRef(line: string): Ref {
  // Split on " | " to get [idPart, relationTargetPart, ...labelParts]
  const segments = line.split(" | ");

  const idPart = segments[0] ?? "";
  const relationTargetPart = segments[1] ?? "";
  const labelPart = segments.slice(2).join(" | ");

  // Parse relation and target from "{relation} -> {target}" or "-> {target}"
  const arrowIndex = relationTargetPart.indexOf(" -> ");
  let relation: string | undefined;
  let target: string;

  if (arrowIndex === -1) {
    // Fallback: treat entire part as target
    target = relationTargetPart.trim();
  } else {
    const beforeArrow = relationTargetPart.slice(0, arrowIndex).trim();
    target = relationTargetPart.slice(arrowIndex + 4).trim();
    relation = beforeArrow !== "" ? beforeArrow : undefined;
  }

  const ref: Ref = { target };

  if (idPart.trim() !== "") {
    ref.id = idPart.trim();
  }

  if (relation !== undefined) {
    ref.relation = relation;
  }

  if (labelPart !== "") {
    ref.label = labelPart;
  }

  return ref;
}

/**
 * Add a reference to a Ref[]
 * IR-16: addRef(content, ref) → Ref[]
 * EC-16: Missing target → TypeError "Reference must have target"
 * EC-18: Duplicate id → TypeError "Reference with id '{id}' already exists"
 * Auto-generates id using pattern ref-{timestamp}-{random} if absent
 */
export function addRef(content: Ref[], ref: Ref): Ref[] {
  // EC-16: target is required
  if (!ref.target) {
    throw new TypeError("Reference must have target");
  }

  // Auto-generate id if absent
  const id = ref.id ?? `ref-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  // EC-18: Duplicate id check
  if (content.some((r) => r.id === id)) {
    throw new TypeError(`Reference with id '${id}' already exists`);
  }

  const newRef: Ref = { ...ref, id };

  return [...content, newRef];
}

/**
 * Update a reference in a Ref[] by id
 * IR-17: updateRef(content, id, data) → Ref[]
 * EC-19: Ref not found → TypeError "Reference with id '{id}' not found"
 */
export function updateRef(content: Ref[], id: string, data: Partial<Ref>): Ref[] {
  const index = content.findIndex((r) => r.id === id);

  if (index === -1) {
    throw new TypeError(`Reference with id '${id}' not found`);
  }

  const existing = content[index];

  if (!existing) {
    throw new TypeError(`Reference with id '${id}' not found`);
  }

  const updated: Ref = { ...existing, ...data };
  const newContent = [...content];
  newContent[index] = updated;

  return newContent;
}

/**
 * Remove a reference from a Ref[] by id
 * IR-18: removeRef(content, id) → Ref[]
 * EC-19: Ref not found → TypeError "Reference with id '{id}' not found"
 */
export function removeRef(content: Ref[], id: string): Ref[] {
  const index = content.findIndex((r) => r.id === id);

  if (index === -1) {
    throw new TypeError(`Reference with id '${id}' not found`);
  }

  return content.filter((r) => r.id !== id);
}
