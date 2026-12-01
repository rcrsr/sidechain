/**
 * Tests for section write validation, token chaining, append typing, and item counts
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ValidationError } from "../../src/core/errors.js";
import type { Store } from "../../src/types/store.js";
import {
  cleanupTestStore,
  createTestConfigWithPlan,
  setupTestStoreWithGroup,
  type TestStoreSetup,
} from "../fixtures/index.js";

describe("Section write semantics", () => {
  let setup: TestStoreSetup & { groupAddress: string };
  let store: Store;
  let plan: string;

  beforeEach(async () => {
    setup = await setupTestStoreWithGroup((tempDir) => createTestConfigWithPlan(tempDir));
    store = setup.store;
    plan = `${setup.groupAddress}/plan`;
    await store.populate(plan, {
      metadata: { status: "draft" },
      sections: {
        overview: "Initial overview",
        "phase-1": {
          title: "",
          items: [
            { id: "1.1", title: "Task 1", status: "todo" },
            { id: "1.2", title: "Task 2", status: "todo" },
          ],
        },
      },
    });
  });

  afterEach(async () => {
    await cleanupTestStore(setup);
  });

  it("writeSection rejects content that fails content type validation", async () => {
    await expect(
      store.writeSection(plan, "phase-1", { title: "x", items: "nope" }),
    ).rejects.toThrow(ValidationError);
  });

  it("populate rejects content that fails content type validation", async () => {
    await expect(
      store.populate(plan, { sections: { overview: 42 as unknown as string } }),
    ).rejects.toThrow(ValidationError);
  });

  it("writeSection token for a task-list is accepted by the next write", async () => {
    const first = await store.writeSection(plan, "phase-1", {
      title: "T",
      items: [{ id: "1.1", title: "A", status: "todo" }],
    });

    await expect(
      store.writeSection(
        plan,
        "phase-1",
        { title: "T", items: [{ id: "1.1", title: "B", status: "done" }] },
        { token: first.token },
      ),
    ).resolves.toMatchObject({ ok: true });
  });

  it("writeSection token for text with trailing newline is accepted by the next write", async () => {
    const first = await store.writeSection(plan, "overview", "Body with newline\n\n");

    const read = await store.section(plan, "overview");
    expect(first.token).toBe(read.token);
    await expect(
      store.writeSection(plan, "overview", "Next", { token: first.token }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("appendSection rejects non-text sections", async () => {
    await expect(store.appendSection(plan, "phase-1", "more")).rejects.toThrow(ValidationError);
  });

  it("appendSection rejects content that would introduce a section heading", async () => {
    await expect(store.appendSection(plan, "overview", "\n## Injected\nX")).rejects.toThrow(
      ValidationError,
    );
  });

  it("appendSection token is accepted by the next write", async () => {
    const first = await store.appendSection(plan, "overview", "tail\n");

    await expect(
      store.appendSection(plan, "overview", "again", { token: first.token }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("sections reports itemCount for task-list and omits it for text", async () => {
    const summaries = await store.sections(plan);

    expect(summaries.find((s) => s.id === "phase-1")?.itemCount).toBe(2);
    expect(summaries.find((s) => s.id === "overview")?.itemCount).toBeUndefined();
  });
});
