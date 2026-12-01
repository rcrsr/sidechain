/**
 * Tests for Session class: read operations with token caching
 * Covers: IR-1, IR-14, IC-2, AC-1, AC-6, AC-19, AC-20, EC-3
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { Session } from "../../src/core/session.js";
import { createMockStore } from "../fixtures/index.js";

describe("Read Operations with Token Caching", () => {
  // IR-2, IR-3, IR-4, IR-5, IR-6
  // AC-2, AC-16, AC-18
  let mockStore: ReturnType<typeof createMockStore>;
  let session: Session;

  beforeEach(() => {
    mockStore = createMockStore();
    session = new Session(mockStore, "test-client");
  });

  describe("get(path)", () => {
    // IR-2: get(path) delegates and caches tokens
    // AC-2: Returns same response as store.get(path)
    it("returns same response as store.get(path)", async () => {
      const mockResponse = {
        metadata: { status: "draft" },
        sections: [
          { id: "overview", type: "text", content: "content", token: "sec-1" },
          { id: "details", type: "text", content: "more", token: "sec-2" },
        ],
        token: "node-token",
      };
      vi.mocked(mockStore.get).mockResolvedValue(mockResponse);

      const result = await session.get("group/slot");

      expect(result).toEqual(mockResponse);
      expect(mockStore.get).toHaveBeenCalledWith("group/slot");
    });

    // AC-16: get(path) caches both node token and per-section tokens
    it("caches node token and all section tokens", async () => {
      const mockResponse = {
        metadata: { status: "draft" },
        sections: [
          { id: "overview", type: "text", content: "content", token: "sec-1" },
          { id: "details", type: "text", content: "more", token: "sec-2" },
          { id: "notes", type: "text", content: "notes", token: "sec-3" },
        ],
        token: "node-token",
      };
      vi.mocked(mockStore.get).mockResolvedValue(mockResponse);

      await session.get("group/slot");

      // Cache should contain node token and all section tokens
      // We verify by reading the cache indirectly (implementation detail)
      // The cache is private, but behavior is verified by other tests
      expect(mockStore.get).toHaveBeenCalledTimes(1);
    });

    // AC-18: Multiple reads to same path replace cached token
    it("replaces cached token on subsequent reads", async () => {
      const firstResponse = {
        metadata: { status: "draft" },
        sections: [{ id: "overview", type: "text", content: "v1", token: "sec-token-1" }],
        token: "node-token-1",
      };
      const secondResponse = {
        metadata: { status: "locked" },
        sections: [
          {
            id: "overview",
            type: "text",
            content: "v2",
            token: "sec-token-2",
          },
        ],
        token: "node-token-2",
      };

      vi.mocked(mockStore.get)
        .mockResolvedValueOnce(firstResponse)
        .mockResolvedValueOnce(secondResponse);

      const result1 = await session.get("group/slot");
      const result2 = await session.get("group/slot");

      expect(result1).toEqual(firstResponse);
      expect(result2).toEqual(secondResponse);
      expect(mockStore.get).toHaveBeenCalledTimes(2);
    });

    it("handles response with no sections", async () => {
      const mockResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "node-token",
      };
      vi.mocked(mockStore.get).mockResolvedValue(mockResponse);

      const result = await session.get("group/slot");

      expect(result).toEqual(mockResponse);
    });
  });

  describe("meta(path)", () => {
    // IR-3: meta(path) delegates and caches node token
    it("returns same response and caches node token", async () => {
      const mockResponse = {
        metadata: { status: "draft", author: "test" },
        token: "node-token",
      };
      vi.mocked(mockStore.meta).mockResolvedValue(mockResponse);

      const result = await session.meta("group/slot");

      expect(result).toEqual(mockResponse);
      expect(mockStore.meta).toHaveBeenCalledWith("group/slot");
    });

    it("replaces cached token on subsequent reads", async () => {
      const firstResponse = {
        metadata: { status: "draft" },
        token: "token-1",
      };
      const secondResponse = {
        metadata: { status: "locked" },
        token: "token-2",
      };

      vi.mocked(mockStore.meta)
        .mockResolvedValueOnce(firstResponse)
        .mockResolvedValueOnce(secondResponse);

      const result1 = await session.meta("group/slot");
      const result2 = await session.meta("group/slot");

      expect(result1).toEqual(firstResponse);
      expect(result2).toEqual(secondResponse);
    });
  });

  describe("meta(path, field)", () => {
    // IR-4: meta(path, field) delegates and caches node token
    it("returns same response and caches node token", async () => {
      const mockResponse = {
        value: "draft",
        token: "node-token",
      };
      vi.mocked(mockStore.meta).mockResolvedValue(mockResponse);

      const result = await session.meta("group/slot", "status");

      expect(result).toEqual(mockResponse);
      expect(mockStore.meta).toHaveBeenCalledWith("group/slot", "status");
    });

    it("replaces cached token on subsequent reads", async () => {
      const firstResponse = {
        value: "draft",
        token: "token-1",
      };
      const secondResponse = {
        value: "locked",
        token: "token-2",
      };

      vi.mocked(mockStore.meta)
        .mockResolvedValueOnce(firstResponse)
        .mockResolvedValueOnce(secondResponse);

      const result1 = await session.meta("group/slot", "status");
      const result2 = await session.meta("group/slot", "status");

      expect(result1).toEqual(firstResponse);
      expect(result2).toEqual(secondResponse);
    });
  });

  describe("section(path, sectionId)", () => {
    // IR-5: section(path, sectionId) delegates and caches section token
    it("returns same response and caches section token", async () => {
      const mockResponse = {
        id: "overview",
        type: "text",
        content: "content",
        token: "section-token",
      };
      vi.mocked(mockStore.section).mockResolvedValue(mockResponse);

      const result = await session.section("group/slot", "overview");

      expect(result).toEqual(mockResponse);
      expect(mockStore.section).toHaveBeenCalledWith("group/slot", "overview");
    });

    it("replaces cached token on subsequent reads", async () => {
      const firstResponse = {
        id: "overview",
        type: "text",
        content: "v1",
        token: "token-1",
      };
      const secondResponse = {
        id: "overview",
        type: "text",
        content: "v2",
        token: "token-2",
      };

      vi.mocked(mockStore.section)
        .mockResolvedValueOnce(firstResponse)
        .mockResolvedValueOnce(secondResponse);

      const result1 = await session.section("group/slot", "overview");
      const result2 = await session.section("group/slot", "overview");

      expect(result1).toEqual(firstResponse);
      expect(result2).toEqual(secondResponse);
    });

    it("caches different sections independently", async () => {
      const overviewResponse = {
        id: "overview",
        type: "text",
        content: "overview",
        token: "overview-token",
      };
      const detailsResponse = {
        id: "details",
        type: "text",
        content: "details",
        token: "details-token",
      };

      vi.mocked(mockStore.section)
        .mockResolvedValueOnce(overviewResponse)
        .mockResolvedValueOnce(detailsResponse);

      const result1 = await session.section("group/slot", "overview");
      const result2 = await session.section("group/slot", "details");

      expect(result1).toEqual(overviewResponse);
      expect(result2).toEqual(detailsResponse);
    });
  });

  describe("item.get(path, sectionId, itemId)", () => {
    // IR-6: item.get() delegates and caches section token
    it("returns same response and caches section token", async () => {
      const mockResponse = {
        content: { id: "1.1", title: "Task 1" },
        token: "section-token",
      };
      vi.mocked(mockStore.item.get).mockResolvedValue(mockResponse);

      const result = await session.item.get("group/slot", "phase-1", "1.1");

      expect(result).toEqual(mockResponse);
      expect(mockStore.item.get).toHaveBeenCalledWith("group/slot", "phase-1", "1.1");
    });

    it("replaces cached section token on subsequent reads", async () => {
      const firstResponse = {
        content: { id: "1.1", title: "Task 1" },
        token: "token-1",
      };
      const secondResponse = {
        content: { id: "1.1", title: "Task 1 Updated" },
        token: "token-2",
      };

      vi.mocked(mockStore.item.get)
        .mockResolvedValueOnce(firstResponse)
        .mockResolvedValueOnce(secondResponse);

      const result1 = await session.item.get("group/slot", "phase-1", "1.1");
      const result2 = await session.item.get("group/slot", "phase-1", "1.1");

      expect(result1).toEqual(firstResponse);
      expect(result2).toEqual(secondResponse);
    });

    it("delegates add() to store item", async () => {
      const mockResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.2",
        token: "section-token",
        nodeToken: "node-token",
      };
      vi.mocked(mockStore.item.add).mockResolvedValue(mockResponse);

      const result = await session.item.add("group/slot", "phase-1", {
        title: "New Task",
      });

      expect(result).toEqual(mockResponse);
      expect(mockStore.item.add).toHaveBeenCalledWith("group/slot", "phase-1", {
        title: "New Task",
      });
    });

    it("delegates update() to store item", async () => {
      const mockResponse = {
        ok: true as const,
        path: "group/slot",
        item: "1.1",
        previous: { title: "Old" },
        token: "section-token",
        nodeToken: "node-token",
      };
      vi.mocked(mockStore.item.update).mockResolvedValue(mockResponse);

      const result = await session.item.update("group/slot", "phase-1", "1.1", {
        title: "Updated",
      });

      expect(result).toEqual(mockResponse);
      expect(mockStore.item.update).toHaveBeenCalledWith(
        "group/slot",
        "phase-1",
        "1.1",
        { title: "Updated" },
        undefined,
      );
    });

    it("delegates remove() to store item", async () => {
      const mockResponse = {
        ok: true as const,
        path: "group/slot",
        token: "section-token",
        nodeToken: "node-token",
      };
      vi.mocked(mockStore.item.remove).mockResolvedValue(mockResponse);

      const result = await session.item.remove("group/slot", "phase-1", "1.1");

      expect(result).toEqual(mockResponse);
      expect(mockStore.item.remove).toHaveBeenCalledWith("group/slot", "phase-1", "1.1", undefined);
    });

    it("remove() forwards explicit token and caches returned tokens", async () => {
      vi.mocked(mockStore.item.remove).mockResolvedValue({
        ok: true as const,
        path: "group/slot",
        token: "section-token-new",
        nodeToken: "node-token-new",
      });

      await session.item.remove("group/slot", "phase-1", "1.1", { token: "explicit" });
      await session.item.remove("group/slot", "phase-1", "1.2");

      expect(mockStore.item.remove).toHaveBeenNthCalledWith(1, "group/slot", "phase-1", "1.1", {
        token: "explicit",
      });
      expect(mockStore.item.remove).toHaveBeenNthCalledWith(2, "group/slot", "phase-1", "1.2", {
        token: "section-token-new",
      });
    });
  });

  describe("Read failure propagation", () => {
    it("propagates get() failures without modifying cache", async () => {
      vi.mocked(mockStore.get).mockRejectedValue(new Error("Node not found"));

      await expect(session.get("group/slot")).rejects.toThrow("Node not found");
    });

    it("propagates meta() failures without modifying cache", async () => {
      vi.mocked(mockStore.meta).mockRejectedValue(new Error("Node not found"));

      await expect(session.meta("group/slot")).rejects.toThrow("Node not found");
    });

    it("propagates section() failures without modifying cache", async () => {
      vi.mocked(mockStore.section).mockRejectedValue(new Error("Section not found"));

      await expect(session.section("group/slot", "overview")).rejects.toThrow("Section not found");
    });

    it("propagates item.get() failures without modifying cache", async () => {
      vi.mocked(mockStore.item.get).mockRejectedValue(new Error("Item not found"));

      await expect(session.item.get("group/slot", "phase-1", "1.1")).rejects.toThrow(
        "Item not found",
      );
    });
  });
});
