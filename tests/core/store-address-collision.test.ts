import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as addressing from "../../src/core/addressing.js";
import { cleanupTestStore, setupTestStore, type TestStoreSetup } from "../fixtures/index.js";

describe("createGroup address collision", () => {
  let setup: TestStoreSetup;

  beforeEach(async () => {
    setup = await setupTestStore();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanupTestStore(setup);
  });

  it("regenerates the address instead of returning an existing group", async () => {
    const first = await setup.store.createGroup("test-group", { client: "test" });
    const spy = vi
      .spyOn(addressing, "generateGroupAddress")
      .mockReturnValueOnce(first.address)
      .mockReturnValueOnce(`sc_g_${"b".repeat(64)}`);

    const second = await setup.store.createGroup("test-group", { client: "test" });

    expect(second.address).not.toBe(first.address);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
