/**
 * Tests for Session class: construction, lifecycle, delegation, createGroup
 * Covers: IR-1, IR-14, IC-2, AC-1, AC-6, AC-19, AC-20, EC-3
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidechainError, ValidationError } from "../../src/core/errors.js";
import { Session } from "../../src/core/session.js";
import { createMockStore } from "../fixtures/index.js";

describe("Session Construction", () => {
  // IR-2: constructor(store: Store, clientId: string)
  // AC-1: new Session(store, clientId) creates a session with empty cache
  it("creates session with empty cache", () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    expect(session).toBeInstanceOf(Session);
    // Session should be open and operational
    expect(() => session.list()).not.toThrow(SidechainError);
  });

  it("accepts any Store implementation", () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    expect(session).toBeInstanceOf(Session);
  });

  // AC-18: Session with empty clientId - constructor accepts, Store validates on call
  it("accepts empty clientId (AC-18)", () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "");

    expect(session).toBeInstanceOf(Session);
  });

  // AC-7: Two Sessions wrapping same Store operate independently
  it("Two Sessions wrapping same Store operate independently (AC-7)", async () => {
    const mockStore = createMockStore();
    const session1 = new Session(mockStore, "test-client");
    const session2 = new Session(mockStore, "test-client");

    // Setup mock to return different tokens for each call
    vi.mocked(mockStore.get)
      .mockResolvedValueOnce({ metadata: {}, sections: [], token: "token1" })
      .mockResolvedValueOnce({ metadata: {}, sections: [], token: "token2" });

    // Each session should cache independently
    await session1.get("group/slot");
    await session2.get("group/slot");

    // Configure mock to verify independent caches
    vi.mocked(mockStore.setMeta).mockResolvedValue({
      ok: true,
      path: "group/slot",
      value: { field: "value" },
      previous: undefined,
      token: "token3",
    });

    // session1 should use token1, session2 should use token2
    await session1.setMeta("group/slot", "field", "value1");
    await session2.setMeta("group/slot", "field", "value2");

    // Verify that each session used its own cached token
    expect(vi.mocked(mockStore.setMeta)).toHaveBeenCalledTimes(2);
    // First call should have token1
    expect(vi.mocked(mockStore.setMeta).mock.calls[0]?.[3]).toEqual({
      token: "token1",
    });
    // Second call should have token2
    expect(vi.mocked(mockStore.setMeta).mock.calls[1]?.[3]).toEqual({
      token: "token2",
    });
  });
});

describe("Session Close", () => {
  // IR-14: close()
  // AC-6: close() clears all cache entries
  it("clears cache on close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    // Close the session
    session.close();

    // Session should be closed
    // Any subsequent operation should throw SESSION_CLOSED
    await expect(session.list()).rejects.toThrow(SidechainError);
  });

  // AC-19: Idempotent close - second call is no-op
  it("allows multiple close calls without error", () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    // First close
    session.close();

    // Second close should not throw
    expect(() => session.close()).not.toThrow();

    // Third close should also not throw
    expect(() => session.close()).not.toThrow();
  });

  // AC-20: Close empty session (0 cached entries) without error
  it("closes empty session without error", () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    // Close immediately without any operations (cache is empty)
    expect(() => session.close()).not.toThrow();
  });
});

describe("Session Closed Error", () => {
  // EC-3: Operation on closed session throws SESSION_CLOSED
  it("throws SESSION_CLOSED on list() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.list()).rejects.toThrow(SidechainError);
    await expect(session.list()).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on exists() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.exists("group/slot")).rejects.toThrow(SidechainError);
    await expect(session.exists("group/slot")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on get() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.get("group/slot")).rejects.toThrow(SidechainError);
    await expect(session.get("group/slot")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on createGroup() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.createGroup("schema-id")).rejects.toThrow(SidechainError);
    await expect(session.createGroup("schema-id")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on deleteGroup() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.deleteGroup("group-address")).rejects.toThrow(SidechainError);
    await expect(session.deleteGroup("group-address")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on describeGroup() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.describeGroup("group-address")).rejects.toThrow(SidechainError);
    await expect(session.describeGroup("group-address")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on validateGroup() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.validateGroup("group-address")).rejects.toThrow(SidechainError);
    await expect(session.validateGroup("group-address")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on meta() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.meta("group/slot")).rejects.toThrow(SidechainError);
    await expect(session.meta("group/slot")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on setMeta() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.setMeta("group/slot", "field", "value")).rejects.toThrow(SidechainError);
    await expect(session.setMeta("group/slot", "field", "value")).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on sections() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.sections("group/slot")).rejects.toThrow(SidechainError);
    await expect(session.sections("group/slot")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on section() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.section("group/slot", "section-id")).rejects.toThrow(SidechainError);
    await expect(session.section("group/slot", "section-id")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on writeSection() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.writeSection("group/slot", "section-id", "content")).rejects.toThrow(
      SidechainError,
    );
    await expect(session.writeSection("group/slot", "section-id", "content")).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on appendSection() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.appendSection("group/slot", "section-id", "content")).rejects.toThrow(
      SidechainError,
    );
    await expect(session.appendSection("group/slot", "section-id", "content")).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on addSection() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(
      session.addSection("group/slot", { id: "new-section", type: "text" }),
    ).rejects.toThrow(SidechainError);
    await expect(
      session.addSection("group/slot", { id: "new-section", type: "text" }),
    ).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on removeSection() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.removeSection("group/slot", "section-id")).rejects.toThrow(SidechainError);
    await expect(session.removeSection("group/slot", "section-id")).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on populate() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.populate("group/slot", { sections: {} })).rejects.toThrow(SidechainError);
    await expect(session.populate("group/slot", { sections: {} })).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on describe() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.describe("schema-id")).rejects.toThrow(SidechainError);
    await expect(session.describe("schema-id")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on validate() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.validate("group/slot")).rejects.toThrow(SidechainError);
    await expect(session.validate("group/slot")).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on item.get() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.item.get("group/slot", "phase-1", "1.1")).rejects.toThrow(SidechainError);
    await expect(session.item.get("group/slot", "phase-1", "1.1")).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on item.add() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.item.add("group/slot", "phase-1", { title: "New Task" })).rejects.toThrow(
      SidechainError,
    );
    await expect(session.item.add("group/slot", "phase-1", { title: "New Task" })).rejects.toThrow(
      /session is closed/i,
    );
  });

  it("throws SESSION_CLOSED on item.update() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(
      session.item.update("group/slot", "phase-1", "1.1", { title: "Updated" }),
    ).rejects.toThrow(SidechainError);
    await expect(
      session.item.update("group/slot", "phase-1", "1.1", { title: "Updated" }),
    ).rejects.toThrow(/session is closed/i);
  });

  it("throws SESSION_CLOSED on item.remove() after close", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    await expect(session.item.remove("group/slot", "phase-1", "1.1")).rejects.toThrow(
      SidechainError,
    );
    await expect(session.item.remove("group/slot", "phase-1", "1.1")).rejects.toThrow(
      /session is closed/i,
    );
  });

  // AC-10: Verify error code is SESSION_CLOSED
  it("SESSION_CLOSED error has correct code", async () => {
    const mockStore = createMockStore();
    const session = new Session(mockStore, "test-client");

    session.close();

    try {
      await session.get("group/slot");
      expect.fail("Expected get() to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(SidechainError);
      expect((error as SidechainError).code).toBe("SESSION_CLOSED");
      expect((error as SidechainError).message).toBe("Session is closed");
    }
  });
});

describe("Session Store Delegation", () => {
  // IC-2: All Store methods delegate to this.store after ensureOpen()
  let mockStore: ReturnType<typeof createMockStore>;
  let session: Session;

  beforeEach(() => {
    mockStore = createMockStore();
    session = new Session(mockStore, "test-client");
  });

  it("delegates list() to store", async () => {
    vi.mocked(mockStore.list).mockResolvedValue([]);

    await session.list();

    expect(mockStore.list).toHaveBeenCalledTimes(1);
  });

  it("delegates list(group) to store", async () => {
    vi.mocked(mockStore.list).mockResolvedValue([]);

    await session.list("group-address");

    expect(mockStore.list).toHaveBeenCalledWith("group-address");
  });

  it("delegates exists() to store", async () => {
    vi.mocked(mockStore.exists).mockResolvedValue(true);

    await session.exists("group/slot");

    expect(mockStore.exists).toHaveBeenCalledWith("group/slot");
  });

  it("delegates get() to store", async () => {
    vi.mocked(mockStore.get).mockResolvedValue({
      metadata: {},
      sections: [],
      token: "token",
    });

    await session.get("group/slot");

    expect(mockStore.get).toHaveBeenCalledWith("group/slot");
  });

  it("delegates createGroup() and injects clientId", async () => {
    vi.mocked(mockStore.createGroup).mockResolvedValue({
      address: "address",
      schema: "schema",
    });

    await session.createGroup("schema-id");

    expect(mockStore.createGroup).toHaveBeenCalledWith("schema-id", {
      client: "test-client",
    });
  });

  it("delegates deleteGroup() to store", async () => {
    vi.mocked(mockStore.deleteGroup).mockResolvedValue({
      ok: true,
      value: undefined,
    });

    await session.deleteGroup("group-address");

    expect(mockStore.deleteGroup).toHaveBeenCalledWith("group-address");
  });

  it("delegates describeGroup() to store", async () => {
    vi.mocked(mockStore.describeGroup).mockResolvedValue({
      address: "address",
      schema: "schema",
      slots: [],
    });

    await session.describeGroup("group-address");

    expect(mockStore.describeGroup).toHaveBeenCalledWith("group-address");
  });

  it("delegates validateGroup() to store", async () => {
    vi.mocked(mockStore.validateGroup).mockResolvedValue({
      valid: true,
      errors: [],
    });

    await session.validateGroup("group-address");

    expect(mockStore.validateGroup).toHaveBeenCalledWith("group-address");
  });

  it("delegates meta() without field to store", async () => {
    vi.mocked(mockStore.meta).mockResolvedValue({
      metadata: {},
      token: "token",
    });

    await session.meta("group/slot");

    expect(mockStore.meta).toHaveBeenCalledWith("group/slot");
  });

  it("delegates meta(field) to store", async () => {
    vi.mocked(mockStore.meta).mockResolvedValue({
      value: "value",
      token: "token",
    });

    await session.meta("group/slot", "field");

    expect(mockStore.meta).toHaveBeenCalledWith("group/slot", "field");
  });

  it("delegates setMeta(field, value) to store", async () => {
    vi.mocked(mockStore.setMeta).mockResolvedValue({
      ok: true,
      path: "path",
      value: { field: "value" },
      previous: undefined,
      token: "token",
    });

    await session.setMeta("group/slot", "field", "value");

    expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "field", "value", undefined);
  });

  it("delegates setMeta(fields) to store", async () => {
    vi.mocked(mockStore.setMeta).mockResolvedValue({
      ok: true,
      path: "path",
      value: { field1: "value1", field2: "value2" },
      previous: {},
      token: "token",
    });

    await session.setMeta("group/slot", { field1: "value1", field2: "value2" });

    expect(mockStore.setMeta).toHaveBeenCalledWith(
      "group/slot",
      { field1: "value1", field2: "value2" },
      undefined,
    );
  });

  it("delegates sections() to store", async () => {
    vi.mocked(mockStore.sections).mockResolvedValue([]);

    await session.sections("group/slot");

    expect(mockStore.sections).toHaveBeenCalledWith("group/slot");
  });

  it("delegates section() to store", async () => {
    vi.mocked(mockStore.section).mockResolvedValue({
      id: "section-id",
      type: "text",
      content: "content",
      token: "token",
    });

    await session.section("group/slot", "section-id");

    expect(mockStore.section).toHaveBeenCalledWith("group/slot", "section-id");
  });

  it("delegates writeSection() to store", async () => {
    vi.mocked(mockStore.writeSection).mockResolvedValue({
      ok: true,
      path: "path",
      token: "token",
      nodeToken: "nodeToken",
    });

    await session.writeSection("group/slot", "section-id", "content");

    expect(mockStore.writeSection).toHaveBeenCalledWith(
      "group/slot",
      "section-id",
      "content",
      undefined,
    );
  });

  it("delegates appendSection() to store", async () => {
    vi.mocked(mockStore.appendSection).mockResolvedValue({
      ok: true,
      path: "path",
      token: "token",
      nodeToken: "nodeToken",
    });

    await session.appendSection("group/slot", "section-id", "content");

    expect(mockStore.appendSection).toHaveBeenCalledWith(
      "group/slot",
      "section-id",
      "content",
      undefined,
    );
  });

  it("delegates addSection() to store", async () => {
    vi.mocked(mockStore.addSection).mockResolvedValue({
      ok: true,
      path: "path",
    });

    await session.addSection("group/slot", { id: "new-section", type: "text" });

    expect(mockStore.addSection).toHaveBeenCalledWith("group/slot", {
      id: "new-section",
      type: "text",
    });
  });

  it("delegates removeSection() to store", async () => {
    vi.mocked(mockStore.removeSection).mockResolvedValue({
      ok: true,
      path: "path",
    });

    await session.removeSection("group/slot", "section-id");

    expect(mockStore.removeSection).toHaveBeenCalledWith("group/slot", "section-id");
  });

  it("delegates populate() to store", async () => {
    vi.mocked(mockStore.populate).mockResolvedValue({
      ok: true,
      path: "path",
      sections: 1,
      metadata: 1,
      token: "token",
    });

    await session.populate("group/slot", {
      sections: { "section-id": "data" },
    });

    expect(mockStore.populate).toHaveBeenCalledWith(
      "group/slot",
      {
        sections: { "section-id": "data" },
      },
      undefined,
    );
  });

  it("delegates describe() to store", async () => {
    vi.mocked(mockStore.describe).mockResolvedValue({
      "schema-id": "schema-id",
      type: "node",
    });

    await session.describe("schema-id");

    expect(mockStore.describe).toHaveBeenCalledWith("schema-id");
  });

  it("delegates validate() to store", async () => {
    vi.mocked(mockStore.validate).mockResolvedValue({
      valid: true,
      errors: [],
    });

    await session.validate("group/slot");

    expect(mockStore.validate).toHaveBeenCalledWith("group/slot");
  });

  it("delegates item getter to store", () => {
    const item = session.item;

    expect(item).toBeTruthy();
  });
});

describe("Session.createGroup - clientId Injection", () => {
  // IR-3: Session.createGroup(schemaId, opts?)
  // AC-2: session.createGroup('schema') injects clientId and returns result
  // AC-3: session.createGroup('schema', { name: 'grp' }) injects clientId and forwards name
  // EC-6: Closed session throws SESSION_CLOSED
  // EC-7: Store error propagates through Session
  let mockStore: ReturnType<typeof createMockStore>;
  let session: Session;

  beforeEach(() => {
    mockStore = createMockStore();
    session = new Session(mockStore, "test-client-123");
  });

  describe("IR-3, AC-2: createGroup without opts injects clientId", () => {
    it("injects clientId when called without opts", async () => {
      const mockResult = {
        address: "sc_g_abc123",
        schema: "test-schema",
      };
      vi.mocked(mockStore.createGroup).mockResolvedValue(mockResult);

      const result = await session.createGroup("test-schema");

      expect(result).toEqual(mockResult);
      expect(mockStore.createGroup).toHaveBeenCalledWith("test-schema", {
        client: "test-client-123",
      });
    });

    it("returns address and schema from store", async () => {
      const mockResult = {
        address: "sc_g_xyz789",
        schema: "another-schema",
      };
      vi.mocked(mockStore.createGroup).mockResolvedValue(mockResult);

      const result = await session.createGroup("another-schema");

      expect(result.address).toBe("sc_g_xyz789");
      expect(result.schema).toBe("another-schema");
    });
  });

  describe("AC-3: createGroup with name forwards name and injects clientId", () => {
    it("injects clientId and forwards name when provided", async () => {
      const mockResult = {
        address: "sc_g_def456",
        schema: "test-schema",
        name: "my-group",
      };
      vi.mocked(mockStore.createGroup).mockResolvedValue(mockResult);

      const result = await session.createGroup("test-schema", {
        name: "my-group",
      });

      expect(result).toEqual(mockResult);
      expect(mockStore.createGroup).toHaveBeenCalledWith("test-schema", {
        client: "test-client-123",
        name: "my-group",
      });
    });

    it("handles name with special characters", async () => {
      const mockResult = {
        address: "sc_g_special",
        schema: "test-schema",
        name: "group-with-dashes_and_underscores",
      };
      vi.mocked(mockStore.createGroup).mockResolvedValue(mockResult);

      const result = await session.createGroup("test-schema", {
        name: "group-with-dashes_and_underscores",
      });

      expect(result.name).toBe("group-with-dashes_and_underscores");
      expect(mockStore.createGroup).toHaveBeenCalledWith("test-schema", {
        client: "test-client-123",
        name: "group-with-dashes_and_underscores",
      });
    });
  });

  describe("EC-6: Closed session throws SESSION_CLOSED", () => {
    it("throws SESSION_CLOSED when session is closed", async () => {
      session.close();

      await expect(session.createGroup("test-schema")).rejects.toThrow(SidechainError);
      await expect(session.createGroup("test-schema")).rejects.toThrow(/session is closed/i);
    });

    it("throws SESSION_CLOSED with correct error code", async () => {
      session.close();

      try {
        await session.createGroup("test-schema");
        expect.fail("Expected SESSION_CLOSED error to be thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(SidechainError);
        expect((error as SidechainError).code).toBe("SESSION_CLOSED");
        expect((error as SidechainError).message).toBe("Session is closed");
      }
    });

    it("does not call store when session is closed", async () => {
      session.close();

      try {
        await session.createGroup("test-schema");
      } catch {
        // Expected to throw
      }

      expect(mockStore.createGroup).not.toHaveBeenCalled();
    });
  });

  describe("EC-7: Store errors propagate unchanged", () => {
    it("propagates InvalidSchemaError from store", async () => {
      const schemaError = new SidechainError("INVALID_SCHEMA", "Schema test-schema not found");
      vi.mocked(mockStore.createGroup).mockRejectedValue(schemaError);

      try {
        await session.createGroup("test-schema");
        expect.fail("Expected InvalidSchemaError to be thrown");
      } catch (error) {
        expect(error).toBe(schemaError);
        expect((error as SidechainError).code).toBe("INVALID_SCHEMA");
        expect((error as SidechainError).message).toBe("Schema test-schema not found");
      }
    });

    it("propagates ValidationError from store", async () => {
      const validationError = new ValidationError(
        "opts",
        "Invalid client ID format",
        "CreateGroupOptions",
      );
      vi.mocked(mockStore.createGroup).mockRejectedValue(validationError);

      try {
        await session.createGroup("test-schema");
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(validationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).message).toBe("Invalid client ID format");
      }
    });

    it("propagates generic errors from store", async () => {
      const genericError = new Error("Filesystem error");
      vi.mocked(mockStore.createGroup).mockRejectedValue(genericError);

      await expect(session.createGroup("test-schema")).rejects.toThrow("Filesystem error");
    });
  });

  describe("ClientId injection with different session instances", () => {
    it("each session injects its own clientId", async () => {
      const session1 = new Session(mockStore, "client-1");
      const session2 = new Session(mockStore, "client-2");

      const mockResult1 = { address: "sc_g_1", schema: "schema" };
      const mockResult2 = { address: "sc_g_2", schema: "schema" };

      vi.mocked(mockStore.createGroup)
        .mockResolvedValueOnce(mockResult1)
        .mockResolvedValueOnce(mockResult2);

      await session1.createGroup("schema");
      await session2.createGroup("schema");

      expect(mockStore.createGroup).toHaveBeenNthCalledWith(1, "schema", {
        client: "client-1",
      });
      expect(mockStore.createGroup).toHaveBeenNthCalledWith(2, "schema", {
        client: "client-2",
      });
    });

    it("handles empty clientId string", async () => {
      const emptySession = new Session(mockStore, "");
      const mockResult = { address: "sc_g_empty", schema: "schema" };
      vi.mocked(mockStore.createGroup).mockResolvedValue(mockResult);

      await emptySession.createGroup("schema");

      expect(mockStore.createGroup).toHaveBeenCalledWith("schema", {
        client: "",
      });
    });

    // AC-18: Session with empty clientId - constructor accepts, Store validates on call
    it("empty clientId validation deferred to Store (AC-18)", async () => {
      const emptySession = new Session(mockStore, "");

      // Store rejects empty clientId
      const validationError = new ValidationError(
        "opts",
        "client field must be non-empty string",
        "CreateGroupOptions",
      );
      vi.mocked(mockStore.createGroup).mockRejectedValue(validationError);

      // Session should propagate the Store validation error
      try {
        await emptySession.createGroup("schema");
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(validationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).message).toBe("client field must be non-empty string");
      }

      // Verify Store was called (validation happened at Store level)
      expect(mockStore.createGroup).toHaveBeenCalledWith("schema", {
        client: "",
      });
    });
  });
});
