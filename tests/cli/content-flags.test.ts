/**
 * Tests for CLI section write flag helpers
 */

import { describe, expect, it } from "vitest";

import { parseContentFlag, requireContentFlag, tokenOptions } from "../../src/cli/content-flags.js";

describe("requireContentFlag", () => {
  it("returns the string value", () => {
    expect(requireContentFlag({ content: "hello" })).toBe("hello");
  });

  it("rejects a bare --content", () => {
    expect(() => requireContentFlag({ content: true })).toThrow("--content");
  });

  it("rejects a missing --content", () => {
    expect(() => requireContentFlag({})).toThrow("--content");
  });
});

describe("parseContentFlag", () => {
  it("parses JSON arrays and objects", () => {
    expect(parseContentFlag('[{"id":"a"}]')).toEqual([{ id: "a" }]);
    expect(parseContentFlag('{"columns":[],"rows":[]}')).toEqual({ columns: [], rows: [] });
  });

  it("keeps prose and JSON primitives as raw strings", () => {
    expect(parseContentFlag("plain prose")).toBe("plain prose");
    expect(parseContentFlag("123")).toBe("123");
    expect(parseContentFlag('"quoted"')).toBe('"quoted"');
    expect(parseContentFlag("null")).toBe("null");
  });
});

describe("tokenOptions", () => {
  it("returns undefined without --token", () => {
    expect(tokenOptions({})).toBeUndefined();
  });

  it("forwards the token value", () => {
    expect(tokenOptions({ token: "abc" })).toEqual({ token: "abc" });
  });

  it("rejects a bare --token", () => {
    expect(() => tokenOptions({ token: true })).toThrow("--token");
  });
});
