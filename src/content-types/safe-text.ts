/**
 * Shared checks that keep serialized content from altering document
 * structure (new sections, split items) when it is written to a backend.
 */

const SECTION_HEADING = /^## /m;
const BODY_STRUCTURE_LINE = /^(## |### |---\s*$)/m;

/** True when the string is non-empty, has no line breaks, and has no surrounding whitespace. */
export function isCleanSingleLine(value: string): boolean {
  return value !== "" && !/[\r\n]/.test(value) && value === value.trim();
}

/** True when any line of the text would start a new section (`## `). */
export function hasSectionHeadingLine(text: string): boolean {
  return SECTION_HEADING.test(text);
}

/**
 * True when a multi-line body contains a line that would start a section,
 * start a collection item heading, or act as an item separator.
 */
export function hasStructureLine(text: string): boolean {
  return BODY_STRUCTURE_LINE.test(text);
}
