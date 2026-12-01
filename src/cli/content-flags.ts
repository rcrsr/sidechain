/**
 * Flag parsing helpers for section write commands.
 */

/**
 * Read the required string value of --content; a bare flag is rejected.
 */
export function requireContentFlag(flags: Record<string, string | boolean>): string {
  const content = flags["content"];
  if (typeof content !== "string") {
    throw new Error("Missing required arguments: path, section-id, --content <value>");
  }
  return content;
}

/**
 * Structured content (arrays, objects) arrives as JSON text; anything else,
 * including plain prose, is passed through as the raw string.
 */
export function parseContentFlag(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : raw;
  } catch {
    return raw;
  }
}

/** Build write options from the optional --token flag. */
export function tokenOptions(
  flags: Record<string, string | boolean>,
): { token: string } | undefined {
  const token = flags["token"];
  if (token === true) {
    throw new Error("--token requires a value");
  }
  return typeof token === "string" ? { token } : undefined;
}
