/**
 * Tests for Session class: write operations with token injection
 * Covers: IR-1, IR-14, IC-2, AC-1, AC-6, AC-19, AC-20, EC-3
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidechainError, StaleTokenError } from "../../src/core/errors.js";
import { Session } from "../../src/core/session.js";
import { createMockStore } from "../fixtures/index.js";

describe("Write Operations with Token Injection", () => {
  // IR-7, IR-8, IR-9, IR-10, IR-11, IR-12
  // AC-3, AC-4, AC-5, AC-13, AC-14, AC-15, AC-17
  // EC-1, EC-2
  let mockStore: ReturnType<typeof createMockStore>;
  let session: Session;

  beforeEach(() => {
    mockStore = createMockStore();
    session = new Session(mockStore, "test-client");
  });

  describe("setMeta(path, field, value, opts?)", () => {
    // IR-7: setMeta(path, field, value, opts?) with token injection
    // AC-3: After get(path), setMeta uses cached node token
    it("injects cached node token from prior get()", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "node-token-1",
      };
      const setMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "node-token-2",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta).mockResolvedValue(setMetaResponse);

      // Read to populate cache
      await session.get("group/slot");

      // Write should inject cached token
      await session.setMeta("group/slot", "status", "locked");

      expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "status", "locked", {
        token: "node-token-1",
      });
    });

    // AC-5: After successful write, cache updates to fresh token
    it("updates cache with fresh token after successful write", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "node-token-1",
      };
      const setMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "node-token-2",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta).mockResolvedValue(setMetaResponse);

      // Read to populate cache
      await session.get("group/slot");

      // Write should update cache
      await session.setMeta("group/slot", "status", "locked");

      // Second write should use fresh token from first write
      await session.setMeta("group/slot", "author", "alice");

      expect(mockStore.setMeta).toHaveBeenNthCalledWith(2, "group/slot", "author", "alice", {
        token: "node-token-2",
      });
    });

    // AC-13: Failed writes do not update cache (cache retains pre-write token)
    it("retains pre-write token in cache after StaleTokenError (AC-13)", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "node-token-1",
      };
      const currentState = { metadata: { status: "locked" }, sections: [] };
      const freshToken = "node-token-2";
      const staleError = new StaleTokenError(
        "group/slot",
        "Content changed",
        currentState,
        freshToken,
      );
      const successResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "node-token-3",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta)
        .mockRejectedValueOnce(staleError)
        .mockResolvedValueOnce(successResponse);

      // Read to populate cache with node-token-1
      await session.get("group/slot");

      // First write fails with StaleTokenError
      await expect(session.setMeta("group/slot", "status", "locked")).rejects.toThrow(
        StaleTokenError,
      );

      // AC-13: Cache should still contain node-token-1 (pre-write token)
      // Subsequent write should use original cached token, not the fresh token from error
      await session.setMeta("group/slot", "status", "locked");

      expect(mockStore.setMeta).toHaveBeenLastCalledWith("group/slot", "status", "locked", {
        token: "node-token-1",
      });
    });

    // AC-14: Write to path never read proceeds without token
    it("writes without token when path never read (Store permissive mode)", async () => {
      const setMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: undefined,
        token: "node-token-1",
      };

      vi.mocked(mockStore.setMeta).mockResolvedValue(setMetaResponse);

      // Write without prior read
      await session.setMeta("group/slot", "status", "locked");

      expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "status", "locked", undefined);
    });

    // AC-17: Explicit opts.token overrides cached token; cache updates on success
    it("uses explicit token and updates cache on success", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "cached-token",
      };
      const setMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "explicit-result-token",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta).mockResolvedValue(setMetaResponse);

      // Read to populate cache
      await session.get("group/slot");

      // Write with explicit token
      await session.setMeta("group/slot", "status", "locked", {
        token: "explicit-token",
      });

      // Should use explicit token, not cached token
      expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "status", "locked", {
        token: "explicit-token",
      });

      // Cache should update to fresh token from response
      await session.setMeta("group/slot", "author", "alice");

      expect(mockStore.setMeta).toHaveBeenLastCalledWith("group/slot", "author", "alice", {
        token: "explicit-result-token",
      });
    });

    // EC-1, AC-8: StaleTokenError from cached token propagates with current and token fields
    it("propagates StaleTokenError with current and token fields (EC-1, AC-8)", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "stale-token",
      };
      const currentState = { metadata: { status: "locked" }, sections: [] };
      const freshToken = "fresh-token-abc123";
      const staleError = new StaleTokenError(
        "group/slot",
        "Content changed between read and write",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta).mockRejectedValue(staleError);

      // Read to populate cache
      await session.get("group/slot");

      // Write should fail with StaleTokenError
      // AC-8: Error includes current state and fresh token for retry
      try {
        await session.setMeta("group/slot", "status", "closed");
        expect.fail("Expected StaleTokenError to be thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(StaleTokenError);
        const staleErr = error as StaleTokenError;
        expect(staleErr.code).toBe("STALE_TOKEN");
        expect(staleErr.path).toBe("group/slot");
        expect(staleErr.message).toBe("Content changed between read and write");
        expect(staleErr.current).toEqual(currentState);
        expect(staleErr.token).toBe(freshToken);
      }
    });

    // EC-2, AC-9: StaleTokenError from explicit token propagates unchanged
    it("propagates StaleTokenError from explicit token unchanged (EC-2, AC-9)", async () => {
      const currentState = { metadata: { status: "locked" }, sections: [] };
      const freshToken = "fresh-token-xyz789";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.setMeta).mockRejectedValue(staleError);

      // Write with explicit stale token should fail
      // AC-9: Session does not intercept or transform the error
      try {
        await session.setMeta("group/slot", "status", "closed", {
          token: "explicit-stale-token",
        });
        expect.fail("Expected StaleTokenError to be thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(StaleTokenError);
        const staleErr = error as StaleTokenError;
        expect(staleErr.code).toBe("STALE_TOKEN");
        expect(staleErr.path).toBe("group/slot");
        expect(staleErr.message).toBe("Explicit token is stale");
        expect(staleErr.current).toEqual(currentState);
        expect(staleErr.token).toBe(freshToken);
      }

      // Verify explicit token was passed to store (not cached token)
      expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "status", "closed", {
        token: "explicit-stale-token",
      });
    });

    // AC-9: Explicit stale token overrides cached token
    it("uses explicit stale token even when cached token exists (AC-9)", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "cached-token-good",
      };
      const currentState = { metadata: { status: "locked" }, sections: [] };
      const freshToken = "fresh-token-abc123";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta).mockRejectedValue(staleError);

      // Read to populate cache with cached-token-good
      await session.get("group/slot");

      // Write with explicit stale token should use explicit token, not cached token
      await expect(
        session.setMeta("group/slot", "status", "closed", {
          token: "explicit-stale-token",
        }),
      ).rejects.toThrow(StaleTokenError);

      // Verify explicit token was used (not cached token)
      expect(mockStore.setMeta).toHaveBeenCalledWith("group/slot", "status", "closed", {
        token: "explicit-stale-token",
      });
    });
  });

  describe("setMeta(path, fields, opts?)", () => {
    // IR-8: setMeta(path, fields, opts?) with token injection
    it("injects cached node token from prior read", async () => {
      const metaResponse = {
        metadata: { status: "draft" },
        token: "node-token-1",
      };
      const setMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked", author: "alice" },
        previous: { status: "draft" },
        token: "node-token-2",
      };

      vi.mocked(mockStore.meta).mockResolvedValue(metaResponse);
      vi.mocked(mockStore.setMeta).mockResolvedValue(setMetaResponse);

      // Read metadata to populate cache
      await session.meta("group/slot");

      // Write multiple fields should inject cached token
      await session.setMeta("group/slot", {
        status: "locked",
        author: "alice",
      });

      expect(mockStore.setMeta).toHaveBeenCalledWith(
        "group/slot",
        { status: "locked", author: "alice" },
        { token: "node-token-1" },
      );
    });

    it("updates cache with fresh token after successful write", async () => {
      const metaResponse = {
        metadata: { status: "draft" },
        token: "node-token-1",
      };
      const firstSetMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "node-token-2",
      };
      const secondSetMetaResponse = {
        ok: true,
        path: "group/slot",
        value: { author: "bob" },
        previous: {},
        token: "node-token-3",
      };

      vi.mocked(mockStore.meta).mockResolvedValue(metaResponse);
      vi.mocked(mockStore.setMeta)
        .mockResolvedValueOnce(firstSetMetaResponse)
        .mockResolvedValueOnce(secondSetMetaResponse);

      // Read to populate cache
      await session.meta("group/slot");

      // First write
      await session.setMeta("group/slot", { status: "locked" });

      // Second write should use updated token
      await session.setMeta("group/slot", { author: "bob" });

      expect(mockStore.setMeta).toHaveBeenNthCalledWith(
        2,
        "group/slot",
        { author: "bob" },
        { token: "node-token-2" },
      );
    });
  });

  describe("writeSection(path, sectionId, content, opts?)", () => {
    // IR-9: writeSection with token injection
    // AC-4: After section(path, sectionId), writeSection uses cached section token
    it("injects cached section token from prior section read", async () => {
      const sectionResponse = {
        id: "overview",
        type: "text",
        content: "old content",
        token: "section-token-1",
      };
      const writeSectionResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.writeSection).mockResolvedValue(writeSectionResponse);

      // Read section to populate cache
      await session.section("group/slot", "overview");

      // Write should inject cached section token
      await session.writeSection("group/slot", "overview", "new content");

      expect(mockStore.writeSection).toHaveBeenCalledWith("group/slot", "overview", "new content", {
        token: "section-token-1",
      });
    });

    // AC-5: After successful write, cache updates both tokens
    it("updates both section and node tokens after successful write", async () => {
      const sectionResponse = {
        id: "overview",
        type: "text",
        content: "old content",
        token: "section-token-1",
      };
      const writeSectionResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.writeSection).mockResolvedValue(writeSectionResponse);

      // Read section
      await session.section("group/slot", "overview");

      // Write section
      await session.writeSection("group/slot", "overview", "new content");

      // Second write should use updated section token
      await session.writeSection("group/slot", "overview", "newer content");

      expect(mockStore.writeSection).toHaveBeenLastCalledWith(
        "group/slot",
        "overview",
        "newer content",
        { token: "section-token-2" },
      );
    });

    // AC-15: Read section A, write section B: write to B has no cached token
    it("writes without token when different section read", async () => {
      const sectionResponse = {
        id: "overview",
        type: "text",
        content: "content",
        token: "overview-token",
      };
      const writeSectionResponse = {
        ok: true as const,
        path: "group/slot",
        token: "details-token-1",
        nodeToken: "node-token-1",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.writeSection).mockResolvedValue(writeSectionResponse);

      // Read overview section
      await session.section("group/slot", "overview");

      // Write to different section (details) should not use cached token
      await session.writeSection("group/slot", "details", "details content");

      expect(mockStore.writeSection).toHaveBeenCalledWith(
        "group/slot",
        "details",
        "details content",
        undefined,
      );
    });

    it("does not update cache when write fails", async () => {
      const sectionResponse = {
        id: "overview",
        type: "text",
        content: "content",
        token: "section-token-1",
      };
      const successResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.writeSection)
        .mockRejectedValueOnce(new SidechainError("STALE_TOKEN", "Token is stale"))
        .mockResolvedValueOnce(successResponse);

      // Read section
      await session.section("group/slot", "overview");

      // Write fails
      await expect(session.writeSection("group/slot", "overview", "new content")).rejects.toThrow(
        "Token is stale",
      );

      // Second write should still use original cached token
      await session.writeSection("group/slot", "overview", "new content");

      expect(mockStore.writeSection).toHaveBeenLastCalledWith(
        "group/slot",
        "overview",
        "new content",
        { token: "section-token-1" },
      );
    });

    // EC-2: StaleTokenError from explicit token propagates unchanged
    it("propagates StaleTokenError from explicit token (EC-2)", async () => {
      const currentState = { metadata: {}, sections: [] };
      const freshToken = "fresh-section-token";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit section token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.writeSection).mockRejectedValue(staleError);

      // Write with explicit stale token
      await expect(
        session.writeSection("group/slot", "overview", "content", {
          token: "explicit-stale-section-token",
        }),
      ).rejects.toThrow(StaleTokenError);

      // Verify explicit token was passed to store
      expect(mockStore.writeSection).toHaveBeenCalledWith("group/slot", "overview", "content", {
        token: "explicit-stale-section-token",
      });
    });
  });

  describe("appendSection(path, sectionId, content, opts?)", () => {
    // IR-10: appendSection with token injection
    it("injects cached section token from prior section read", async () => {
      const sectionResponse = {
        id: "notes",
        type: "text",
        content: "old notes",
        token: "section-token-1",
      };
      const appendSectionResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.appendSection).mockResolvedValue(appendSectionResponse);

      // Read section
      await session.section("group/slot", "notes");

      // Append should inject cached section token
      await session.appendSection("group/slot", "notes", "\nNew note");

      expect(mockStore.appendSection).toHaveBeenCalledWith("group/slot", "notes", "\nNew note", {
        token: "section-token-1",
      });
    });

    it("updates both section and node tokens after successful append", async () => {
      const sectionResponse = {
        id: "notes",
        type: "text",
        content: "old notes",
        token: "section-token-1",
      };
      const appendSectionResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.appendSection).mockResolvedValue(appendSectionResponse);

      // Read section
      await session.section("group/slot", "notes");

      // Append
      await session.appendSection("group/slot", "notes", "\nNote 1");

      // Second append should use updated token
      await session.appendSection("group/slot", "notes", "\nNote 2");

      expect(mockStore.appendSection).toHaveBeenLastCalledWith("group/slot", "notes", "\nNote 2", {
        token: "section-token-2",
      });
    });

    // EC-2: StaleTokenError from explicit token propagates unchanged
    it("propagates StaleTokenError from explicit token (EC-2)", async () => {
      const currentState = { metadata: {}, sections: [] };
      const freshToken = "fresh-append-token";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit append token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.appendSection).mockRejectedValue(staleError);

      // Append with explicit stale token
      await expect(
        session.appendSection("group/slot", "notes", "\nNew note", {
          token: "explicit-stale-append-token",
        }),
      ).rejects.toThrow(StaleTokenError);

      // Verify explicit token was passed to store
      expect(mockStore.appendSection).toHaveBeenCalledWith("group/slot", "notes", "\nNew note", {
        token: "explicit-stale-append-token",
      });
    });
  });

  describe("populate(path, data, opts?)", () => {
    // IR-11: populate with token injection
    it("injects cached node token from prior read", async () => {
      const getResponse = {
        metadata: {},
        sections: [],
        token: "node-token-1",
      };
      const populateResponse = {
        ok: true as const,
        path: "group/slot",
        sections: 2,
        metadata: 1,
        token: "node-token-2",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.populate).mockResolvedValue(populateResponse);

      // Read to populate cache
      await session.get("group/slot");

      // Populate should inject cached node token
      await session.populate("group/slot", {
        metadata: { status: "draft" },
        sections: { overview: "content", details: "more content" },
      });

      expect(mockStore.populate).toHaveBeenCalledWith(
        "group/slot",
        {
          metadata: { status: "draft" },
          sections: { overview: "content", details: "more content" },
        },
        { token: "node-token-1" },
      );
    });

    it("updates node token after successful populate", async () => {
      const getResponse = {
        metadata: {},
        sections: [],
        token: "node-token-1",
      };
      const populateResponse = {
        ok: true as const,
        path: "group/slot",
        sections: 1,
        metadata: 1,
        token: "node-token-2",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.populate).mockResolvedValue(populateResponse);

      // Read
      await session.get("group/slot");

      // Populate
      await session.populate("group/slot", {
        sections: { overview: "content" },
      });

      // Second populate should use updated token
      await session.populate("group/slot", {
        sections: { details: "more" },
      });

      expect(mockStore.populate).toHaveBeenLastCalledWith(
        "group/slot",
        { sections: { details: "more" } },
        { token: "node-token-2" },
      );
    });

    // EC-2: StaleTokenError from explicit token propagates unchanged
    it("propagates StaleTokenError from explicit token (EC-2)", async () => {
      const currentState = { metadata: {}, sections: [] };
      const freshToken = "fresh-populate-token";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit populate token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.populate).mockRejectedValue(staleError);

      // Populate with explicit stale token
      await expect(
        session.populate(
          "group/slot",
          { sections: { overview: "content" } },
          { token: "explicit-stale-populate-token" },
        ),
      ).rejects.toThrow(StaleTokenError);

      // Verify explicit token was passed to store
      expect(mockStore.populate).toHaveBeenCalledWith(
        "group/slot",
        { sections: { overview: "content" } },
        { token: "explicit-stale-populate-token" },
      );
    });
  });

  describe("item.add(path, sectionId, data)", () => {
    // IR-13: item.add with token caching
    it("caches both section token and node token", async () => {
      const addResponse = {
        ok: true as const,
        path: "group/slot/phase-1/1.2",
        item: "1.2",
        token: "section-token-1",
        nodeToken: "node-token-1",
      };

      vi.mocked(mockStore.item.add).mockResolvedValue(addResponse);

      const result = await session.item.add("group/slot", "phase-1", {
        title: "New Task",
      });

      expect(result).toEqual(addResponse);
      expect(mockStore.item.add).toHaveBeenCalledWith("group/slot", "phase-1", {
        title: "New Task",
      });
    });

    it("enables subsequent item.update to use cached section token", async () => {
      const addResponse = {
        ok: true as const,
        path: "group/slot/phase-1/1.2",
        item: "1.2",
        token: "section-token-1",
        nodeToken: "node-token-1",
      };
      const updateResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.2",
        previous: { title: "New Task" },
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.item.add).mockResolvedValue(addResponse);
      vi.mocked(mockStore.item.update).mockResolvedValue(updateResponse);

      // Add item to populate cache
      await session.item.add("group/slot", "phase-1", { title: "New Task" });

      // Update should inject cached section token
      await session.item.update("group/slot", "phase-1", "1.2", {
        title: "Updated Task",
      });

      expect(mockStore.item.update).toHaveBeenCalledWith(
        "group/slot",
        "phase-1",
        "1.2",
        { title: "Updated Task" },
        { token: "section-token-1" },
      );
    });

    it("propagates NotFoundError unchanged", async () => {
      const error = new SidechainError("NOT_FOUND", "Section not found");
      vi.mocked(mockStore.item.add).mockRejectedValue(error);

      await expect(
        session.item.add("group/slot", "phase-1", { title: "New Task" }),
      ).rejects.toThrow(error);
    });

    it("propagates ValidationError unchanged", async () => {
      const error = new SidechainError("VALIDATION_ERROR", "Invalid item data");
      vi.mocked(mockStore.item.add).mockRejectedValue(error);

      await expect(
        session.item.add("group/slot", "phase-1", { title: "New Task" }),
      ).rejects.toThrow(error);
    });
  });

  describe("item.update(path, sectionId, itemId, fields, opts?)", () => {
    // IR-12: item.update with token injection
    it("injects cached section token from prior item.get", async () => {
      const getResponse = {
        content: { id: "1.1", title: "Task 1" },
        token: "section-token-1",
      };
      const updateResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.1",
        previous: { title: "Task 1" },
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.item.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.item.update).mockResolvedValue(updateResponse);

      // Read item to populate section token cache
      await session.item.get("group/slot", "phase-1", "1.1");

      // Update should inject cached section token
      await session.item.update("group/slot", "phase-1", "1.1", {
        title: "Updated Task 1",
      });

      expect(mockStore.item.update).toHaveBeenCalledWith(
        "group/slot",
        "phase-1",
        "1.1",
        { title: "Updated Task 1" },
        { token: "section-token-1" },
      );
    });

    it("updates both section and node tokens after successful update", async () => {
      const getResponse = {
        content: { id: "1.1", title: "Task 1" },
        token: "section-token-1",
      };
      const updateResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.1",
        previous: { title: "Task 1" },
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.item.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.item.update).mockResolvedValue(updateResponse);

      // Read item
      await session.item.get("group/slot", "phase-1", "1.1");

      // Update
      await session.item.update("group/slot", "phase-1", "1.1", {
        title: "Updated",
      });

      // Second update should use fresh section token
      await session.item.update("group/slot", "phase-1", "1.1", {
        status: "done",
      });

      expect(mockStore.item.update).toHaveBeenLastCalledWith(
        "group/slot",
        "phase-1",
        "1.1",
        { status: "done" },
        { token: "section-token-2" },
      );
    });

    it("does not update cache when update fails", async () => {
      const getResponse = {
        content: { id: "1.1", title: "Task 1" },
        token: "section-token-1",
      };
      const successResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.1",
        previous: { title: "Task 1" },
        token: "section-token-2",
        nodeToken: "node-token-2",
      };

      vi.mocked(mockStore.item.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.item.update)
        .mockRejectedValueOnce(new SidechainError("STALE_TOKEN", "Token is stale"))
        .mockResolvedValueOnce(successResponse);

      // Read item
      await session.item.get("group/slot", "phase-1", "1.1");

      // Update fails
      await expect(
        session.item.update("group/slot", "phase-1", "1.1", { title: "New" }),
      ).rejects.toThrow("Token is stale");

      // Second update should still use original cached token
      await session.item.update("group/slot", "phase-1", "1.1", {
        title: "New",
      });

      expect(mockStore.item.update).toHaveBeenLastCalledWith(
        "group/slot",
        "phase-1",
        "1.1",
        { title: "New" },
        { token: "section-token-1" },
      );
    });

    // EC-2: StaleTokenError from explicit token propagates unchanged
    it("propagates StaleTokenError from explicit token (EC-2)", async () => {
      const currentState = { metadata: {}, sections: [] };
      const freshToken = "fresh-item-token";
      const staleError = new StaleTokenError(
        "group/slot",
        "Explicit item token is stale",
        currentState,
        freshToken,
      );

      vi.mocked(mockStore.item.update).mockRejectedValue(staleError);

      // Update with explicit stale token
      await expect(
        session.item.update(
          "group/slot",
          "phase-1",
          "1.1",
          { title: "Updated" },
          { token: "explicit-stale-item-token" },
        ),
      ).rejects.toThrow(StaleTokenError);

      // Verify explicit token was passed to store
      expect(mockStore.item.update).toHaveBeenCalledWith(
        "group/slot",
        "phase-1",
        "1.1",
        { title: "Updated" },
        { token: "explicit-stale-item-token" },
      );
    });
  });
});
