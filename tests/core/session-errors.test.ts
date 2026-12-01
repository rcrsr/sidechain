/**
 * Tests for Session class: store error propagation
 * Covers: IR-1, IR-14, IC-2, AC-1, AC-6, AC-19, AC-20, EC-3
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotFoundError, ValidationError } from "../../src/core/errors.js";
import { Session } from "../../src/core/session.js";
import { createMockStore } from "../fixtures/index.js";

describe("Store Error Propagation", () => {
  // EC-4, EC-5, AC-11, AC-12
  // Session never catches or transforms Store errors except to update (or not update) its cache
  // All errors propagate to the caller with original type and properties
  let mockStore: ReturnType<typeof createMockStore>;
  let session: Session;

  beforeEach(() => {
    mockStore = createMockStore();
    session = new Session(mockStore, "test-client");
  });

  describe("NotFoundError propagation (EC-4, AC-11)", () => {
    // AC-11: Store-level NotFoundError propagates through session unchanged
    it("propagates NotFoundError from get() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Node not found at path");
      vi.mocked(mockStore.get).mockRejectedValue(originalError);

      try {
        await session.get("group/slot");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        // Verify error is the same instance
        expect(error).toBe(originalError);
        // Verify error type unchanged
        expect(error).toBeInstanceOf(NotFoundError);
        // Verify error properties unchanged
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Node not found at path");
      }
    });

    it("propagates NotFoundError from meta() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Node does not exist");
      vi.mocked(mockStore.meta).mockRejectedValue(originalError);

      try {
        await session.meta("group/slot");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Node does not exist");
      }
    });

    it("propagates NotFoundError from section() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Section parent node not found");
      vi.mocked(mockStore.section).mockRejectedValue(originalError);

      try {
        await session.section("group/slot", "overview");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Section parent node not found");
      }
    });

    it("propagates NotFoundError from setMeta() unchanged", async () => {
      const originalError = new NotFoundError(
        "group/slot",
        "Cannot set metadata on non-existent node",
      );
      vi.mocked(mockStore.setMeta).mockRejectedValue(originalError);

      try {
        await session.setMeta("group/slot", "field", "value");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Cannot set metadata on non-existent node");
      }
    });

    it("propagates NotFoundError from writeSection() unchanged", async () => {
      const originalError = new NotFoundError(
        "group/slot",
        "Cannot write section to non-existent node",
      );
      vi.mocked(mockStore.writeSection).mockRejectedValue(originalError);

      try {
        await session.writeSection("group/slot", "overview", "content");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Cannot write section to non-existent node");
      }
    });

    it("propagates NotFoundError from populate() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Cannot populate non-existent node");
      vi.mocked(mockStore.populate).mockRejectedValue(originalError);

      try {
        await session.populate("group/slot", { sections: {} });
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Cannot populate non-existent node");
      }
    });

    it("propagates NotFoundError from item.get() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Item parent node not found");
      vi.mocked(mockStore.item.get).mockRejectedValue(originalError);

      try {
        await session.item.get("group/slot", "phase-1", "1.1");
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Item parent node not found");
      }
    });

    it("propagates NotFoundError from item.update() unchanged", async () => {
      const originalError = new NotFoundError("group/slot", "Item parent node not found");
      vi.mocked(mockStore.item.update).mockRejectedValue(originalError);

      try {
        await session.item.update("group/slot", "phase-1", "1.1", {
          title: "Updated",
        });
        expect.fail("Expected NotFoundError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(NotFoundError);
        expect((error as NotFoundError).code).toBe("NOT_FOUND");
        expect((error as NotFoundError).path).toBe("group/slot");
        expect((error as NotFoundError).message).toBe("Item parent node not found");
      }
    });
  });

  describe("ValidationError propagation (EC-5, AC-12)", () => {
    // AC-12: Store-level ValidationError propagates through session unchanged
    it("propagates ValidationError from setMeta() unchanged", async () => {
      const originalError = new ValidationError(
        "group/slot",
        "Field value fails schema constraint",
        "node-schema",
      );
      vi.mocked(mockStore.setMeta).mockRejectedValue(originalError);

      try {
        await session.setMeta("group/slot", "status", "invalid-value");
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        // Verify error is the same instance
        expect(error).toBe(originalError);
        // Verify error type unchanged
        expect(error).toBeInstanceOf(ValidationError);
        // Verify error properties unchanged
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe("Field value fails schema constraint");
        expect((error as ValidationError).schema).toBe("node-schema");
      }
    });

    it("propagates ValidationError from writeSection() unchanged", async () => {
      const originalError = new ValidationError(
        "group/slot",
        "Section content fails type validation",
        "task-list",
      );
      vi.mocked(mockStore.writeSection).mockRejectedValue(originalError);

      try {
        await session.writeSection("group/slot", "overview", "invalid-content");
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe("Section content fails type validation");
        expect((error as ValidationError).schema).toBe("task-list");
      }
    });

    it("propagates ValidationError from populate() unchanged", async () => {
      const originalError = new ValidationError(
        "group/slot",
        "Metadata field missing required constraint",
        "node-schema",
      );
      vi.mocked(mockStore.populate).mockRejectedValue(originalError);

      try {
        await session.populate("group/slot", {
          metadata: { invalid: "data" },
          sections: {},
        });
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe(
          "Metadata field missing required constraint",
        );
        expect((error as ValidationError).schema).toBe("node-schema");
      }
    });

    it("propagates ValidationError from item.add() unchanged", async () => {
      const originalError = new ValidationError(
        "group/slot",
        "Item data fails schema validation",
        "task-list",
      );
      vi.mocked(mockStore.item.add).mockRejectedValue(originalError);

      try {
        await session.item.add("group/slot", "phase-1", {
          invalid: "fields",
        });
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe("Item data fails schema validation");
        expect((error as ValidationError).schema).toBe("task-list");
      }
    });

    it("propagates ValidationError from item.update() unchanged", async () => {
      const originalError = new ValidationError(
        "group/slot",
        "Item field update fails validation",
        "task-list",
      );
      vi.mocked(mockStore.item.update).mockRejectedValue(originalError);

      try {
        await session.item.update("group/slot", "phase-1", "1.1", {
          status: "invalid-status",
        });
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe("Item field update fails validation");
        expect((error as ValidationError).schema).toBe("task-list");
      }
    });

    it("propagates ValidationError without schema property", async () => {
      const originalError = new ValidationError("group/slot", "Generic validation error");
      vi.mocked(mockStore.setMeta).mockRejectedValue(originalError);

      try {
        await session.setMeta("group/slot", "field", "value");
        expect.fail("Expected ValidationError to be thrown");
      } catch (error) {
        expect(error).toBe(originalError);
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).code).toBe("VALIDATION_ERROR");
        expect((error as ValidationError).path).toBe("group/slot");
        expect((error as ValidationError).message).toBe("Generic validation error");
        expect((error as ValidationError).schema).toBeUndefined();
      }
    });
  });

  describe("Error propagation does not update cache", () => {
    it("NotFoundError does not update cache", async () => {
      const getResponse = {
        metadata: { status: "draft" },
        sections: [],
        token: "cached-token",
      };
      const notFoundError = new NotFoundError("group/slot", "Node no longer exists");
      const successResponse = {
        ok: true,
        path: "group/slot",
        value: { status: "locked" },
        previous: { status: "draft" },
        token: "new-token",
      };

      vi.mocked(mockStore.get).mockResolvedValue(getResponse);
      vi.mocked(mockStore.setMeta)
        .mockRejectedValueOnce(notFoundError)
        .mockResolvedValueOnce(successResponse);

      // Read to populate cache
      await session.get("group/slot");

      // Write fails with NotFoundError
      await expect(session.setMeta("group/slot", "status", "locked")).rejects.toThrow(
        NotFoundError,
      );

      // Subsequent write should use original cached token
      await session.setMeta("group/slot", "status", "locked");

      expect(mockStore.setMeta).toHaveBeenLastCalledWith("group/slot", "status", "locked", {
        token: "cached-token",
      });
    });

    it("ValidationError does not update cache", async () => {
      const sectionResponse = {
        id: "overview",
        type: "text",
        content: "content",
        token: "cached-section-token",
      };
      const validationError = new ValidationError("group/slot", "Content fails validation", "text");
      const successResponse = {
        ok: true as const,
        path: "group/slot",
        token: "new-section-token",
        nodeToken: "new-node-token",
      };

      vi.mocked(mockStore.section).mockResolvedValue(sectionResponse);
      vi.mocked(mockStore.writeSection)
        .mockRejectedValueOnce(validationError)
        .mockResolvedValueOnce(successResponse);

      // Read section to populate cache
      await session.section("group/slot", "overview");

      // Write fails with ValidationError
      await expect(
        session.writeSection("group/slot", "overview", "invalid-content"),
      ).rejects.toThrow(ValidationError);

      // Subsequent write should use original cached token
      await session.writeSection("group/slot", "overview", "valid-content");

      expect(mockStore.writeSection).toHaveBeenLastCalledWith(
        "group/slot",
        "overview",
        "valid-content",
        { token: "cached-section-token" },
      );
    });
  });
});
