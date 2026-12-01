/**
 * Key-value content type implementation
 * IR-19: keyValueContentType with id 'key-value', validate, serialize, deserialize
 * IR-20: addKVPair - adds a KVPair to content array
 * IR-21: updateKVPair - updates a KVPair by key
 * IR-22: removeKVPair - removes a KVPair by key
 */

import type { ContentType, KVPair } from "../types/content-type.js";
import { hasSectionHeadingLine, isCleanSingleLine } from "./safe-text.js";

/**
 * Key-value content type for storing key-value pairs
 * Serialization format: one `{key}: {value}` line per pair
 * BC-4: values containing colons round-trip correctly (split on first `:` only)
 */
export const keyValueContentType: ContentType = {
  id: "key-value",
  description: "Key-value pairs for structured metadata and configuration",

  /**
   * Validate content matches KVPair[] shape
   * IR-19: Returns true if content is KVPair[] with valid shapes
   */
  validate(content: unknown): boolean {
    if (!Array.isArray(content)) {
      return false;
    }

    for (const item of content) {
      if (!isValidKVPair(item)) {
        return false;
      }
    }

    return true;
  },

  /**
   * Serialize KVPair[] to text
   * IR-19: Produces one `{key}: {value}` line per item
   * EC-22: Non-array content throws TypeError
   */
  serialize(content: unknown): string {
    if (!Array.isArray(content)) {
      throw new TypeError("Key-value content must be an array");
    }

    const pairs = content as KVPair[];

    if (pairs.length === 0) {
      return "";
    }

    return pairs.map((pair) => `${pair.key}: ${pair.value}`).join("\n");
  },

  /**
   * Deserialize text to KVPair[]
   * IR-19: Parses key-value lines back to KVPair[] (split on first `:` only)
   * BC-4: Values with colons (e.g. `url: https://example.com`) round-trip correctly
   */
  deserialize(text: string): KVPair[] {
    const lines = text.split("\n");
    const pairs: KVPair[] = [];

    for (const line of lines) {
      if (line.trim() === "") {
        continue;
      }

      const colonIndex = line.indexOf(":");

      if (colonIndex === -1) {
        continue;
      }

      const key = line.slice(0, colonIndex).trim();
      const value = line.slice(colonIndex + 1).trim();

      if (key) {
        pairs.push({ key, value });
      }
    }

    return pairs;
  },
};

/**
 * Validate KVPair structure
 */
function isValidKVPair(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  if (typeof item["key"] !== "string" || typeof item["value"] !== "string") {
    return false;
  }

  if (item["type"] !== undefined && typeof item["type"] !== "string") {
    return false;
  }

  // The key ends at the first ":" and each pair occupies exactly one line
  if (!isCleanSingleLine(item["key"]) || item["key"].includes(":")) {
    return false;
  }
  if (/[\r\n]/.test(item["value"]) || item["value"] !== item["value"].trim()) {
    return false;
  }
  if (hasSectionHeadingLine(`${item["key"]}: ${item["value"]}`)) {
    return false;
  }

  return true;
}

/**
 * Add a KVPair to content
 * IR-20: addKVPair(content, pair) returns new KVPair[]
 * EC-20: Missing key or value throws TypeError with field name
 * EC-21: Duplicate key throws TypeError
 */
export function addKVPair(content: KVPair[], pair: KVPair): KVPair[] {
  if (!pair.key) {
    throw new TypeError("KV pair must have key");
  }

  if (pair.value === undefined) {
    throw new TypeError("KV pair must have value");
  }

  if (content.some((p) => p.key === pair.key)) {
    throw new TypeError(`KV pair with key '${pair.key}' already exists`);
  }

  return [...content, pair];
}

/**
 * Update a KVPair in content by key
 * IR-21: updateKVPair(content, key, data) returns new KVPair[]
 * EC-23: Key not found throws TypeError
 */
export function updateKVPair(content: KVPair[], key: string, data: Partial<KVPair>): KVPair[] {
  const index = content.findIndex((p) => p.key === key);

  if (index === -1) {
    throw new TypeError(`KV pair with key '${key}' not found`);
  }

  const existingPair = content[index];
  if (!existingPair) {
    throw new TypeError(`KV pair with key '${key}' not found`);
  }

  const updatedPair: KVPair = { ...existingPair, ...data };
  const newContent = [...content];
  newContent[index] = updatedPair;

  return newContent;
}

/**
 * Remove a KVPair from content by key
 * IR-22: removeKVPair(content, key) returns new KVPair[]
 * EC-23: Key not found throws TypeError
 */
export function removeKVPair(content: KVPair[], key: string): KVPair[] {
  const index = content.findIndex((p) => p.key === key);

  if (index === -1) {
    throw new TypeError(`KV pair with key '${key}' not found`);
  }

  return content.filter((p) => p.key !== key);
}
