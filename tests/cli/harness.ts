/**
 * Shared mock store and routing replica for CLI tests
 */

import { vi } from "vitest";

import type { ControlPlane } from "../../src/types/control-plane.js";
import type { Store } from "../../src/types/store.js";

/**
 * Mock Store implementation for testing CLI routing
 * Pattern matches tests/mcp/routing.test.ts:20-60
 */
export function createMockStore(): Store & ControlPlane {
  return {
    // Store operations
    list: vi.fn(),
    get: vi.fn(),
    exists: vi.fn(),
    createGroup: vi.fn(),
    deleteGroup: vi.fn(),
    describeGroup: vi.fn(),
    validateGroup: vi.fn(),
    meta: vi.fn(),
    setMeta: vi.fn(),
    sections: vi.fn(),
    section: vi.fn(),
    writeSection: vi.fn(),
    appendSection: vi.fn(),
    addSection: vi.fn(),
    removeSection: vi.fn(),
    populate: vi.fn(),
    describe: vi.fn(),
    validate: vi.fn(),

    // Item operations
    item: {
      get: vi.fn(),
      add: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },

    // ControlPlane operations
    mounts: vi.fn(),
    listSchemas: vi.fn(),
    getSchema: vi.fn(),
    registerSchema: vi.fn(),
    info: vi.fn(),
    listContentTypes: vi.fn(),
  };
}

/**
 * Replicate CLI routing logic for testing
 * This mirrors the routeCommand function in src/cli/index.ts
 * We cannot import the CLI module directly as it executes main() on import
 */
export async function routeCommand(
  store: Store & ControlPlane,
  command: string,
  args: string[],
  flags: Record<string, string | boolean>,
): Promise<unknown> {
  switch (command) {
    case "list": {
      const group = args[0];
      if (group !== undefined) {
        const slots = await store.list(group);
        return { ok: true, slots };
      } else {
        const groups = await store.list();
        return { ok: true, groups };
      }
    }

    case "exists": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: path");
      }
      const exists = await store.exists(arg);
      return { ok: true, exists };
    }

    case "get": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: path");
      }
      const node = await store.get(arg);
      return { ok: true, ...node };
    }

    case "create-group": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: schema-id");
      }
      const client = typeof flags["client"] === "string" ? flags["client"] : "cli";
      const result = await store.createGroup(arg, { client });
      return { ok: true, ...result };
    }

    case "delete-group": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: group-address");
      }
      const result = await store.deleteGroup(arg);
      return result;
    }

    case "describe-group": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: group-address");
      }
      const result = await store.describeGroup(arg);
      return { ok: true, ...result };
    }

    case "validate-group": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: group-address");
      }
      const result = await store.validateGroup(arg);
      return { ok: true, ...result };
    }

    case "meta": {
      const nodePath = args[0];
      if (nodePath === undefined) {
        throw new Error("Missing required argument: path");
      }
      const field = args[1];
      if (field !== undefined) {
        const result = await store.meta(nodePath, field);
        return { ok: true, ...result };
      } else {
        const result = await store.meta(nodePath);
        return { ok: true, ...result };
      }
    }

    case "set-meta": {
      const nodePath = args[0];
      const field = args[1];
      const value = args[2];
      if (nodePath === undefined || field === undefined || value === undefined) {
        throw new Error("Missing required arguments: path, field, value");
      }
      let parsedValue: unknown = value;
      try {
        parsedValue = JSON.parse(value);
      } catch {
        parsedValue = value;
      }
      const result = await store.setMeta(nodePath, field, parsedValue);
      return result;
    }

    case "sections": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: path");
      }
      const result = await store.sections(arg);
      return { ok: true, sections: result };
    }

    case "section": {
      const nodePath = args[0];
      const sectionId = args[1];
      if (nodePath === undefined || sectionId === undefined) {
        throw new Error("Missing required arguments: path, section-id");
      }
      const result = await store.section(nodePath, sectionId);
      return { ok: true, ...result };
    }

    case "write-section": {
      const nodePath = args[0];
      const sectionId = args[1];
      const content = flags["content"];
      if (nodePath === undefined || sectionId === undefined || content === undefined) {
        throw new Error("Missing required arguments: path, section-id, --content");
      }
      const result = await store.writeSection(nodePath, sectionId, content);
      return result;
    }

    case "append-section": {
      const nodePath = args[0];
      const sectionId = args[1];
      const content = flags["content"];
      if (nodePath === undefined || sectionId === undefined || content === undefined) {
        throw new Error("Missing required arguments: path, section-id, --content");
      }
      const result = await store.appendSection(nodePath, sectionId, content as string);
      return result;
    }

    case "add-section": {
      const nodePath = args[0];
      const id = flags["id"];
      const type = flags["type"];
      const after = flags["after"];
      if (nodePath === undefined || id === undefined || type === undefined) {
        throw new Error("Missing required arguments: path, --id, --type");
      }
      const def: { id: string; type: string; after?: string } = {
        id: id as string,
        type: type as string,
      };
      if (typeof after === "string") {
        def.after = after;
      }
      const result = await store.addSection(nodePath, def);
      return result;
    }

    case "remove-section": {
      const nodePath = args[0];
      const sectionId = args[1];
      if (nodePath === undefined || sectionId === undefined) {
        throw new Error("Missing required arguments: path, section-id");
      }
      const result = await store.removeSection(nodePath, sectionId);
      return result;
    }

    case "populate": {
      const nodePath = args[0];
      if (nodePath === undefined) {
        throw new Error("Missing required argument: path");
      }

      let populateData: unknown;
      if (flags["data"] !== undefined) {
        try {
          populateData = JSON.parse(flags["data"] as string);
        } catch (error) {
          throw new Error(
            `Invalid JSON in --data: ${error instanceof Error ? error.message : "unknown error"}`,
            { cause: error },
          );
        }
      } else {
        throw new Error("Missing required flag: --data or --file");
      }

      const result = await store.populate(
        nodePath,
        populateData as {
          metadata?: Record<string, unknown>;
          sections: Record<string, unknown>;
        },
      );
      return result;
    }

    case "item": {
      const operation = args[0];
      const nodePath = args[1];
      const sectionId = args[2];

      if (operation === undefined || nodePath === undefined || sectionId === undefined) {
        throw new Error("Missing required arguments: operation, path, section-id");
      }

      switch (operation) {
        case "get": {
          const itemId = args[3];
          if (itemId === undefined) {
            throw new Error("Missing required argument: item-id");
          }
          const result = await store.item.get(nodePath, sectionId, itemId);
          return { ok: true, ...result };
        }

        case "add": {
          const data = flags["data"];
          if (data === undefined) {
            throw new Error("Missing required flag: --data");
          }
          let parsedData: Record<string, unknown>;
          try {
            parsedData = JSON.parse(data as string) as Record<string, unknown>;
          } catch (error) {
            throw new Error(
              `Invalid JSON in --data: ${error instanceof Error ? error.message : "unknown error"}`,
              { cause: error },
            );
          }
          const result = await store.item.add(nodePath, sectionId, parsedData);
          return result;
        }

        case "update": {
          const itemId = args[3];
          const data = flags["data"];
          if (itemId === undefined || data === undefined) {
            throw new Error("Missing required arguments: item-id, --data");
          }
          let parsedData: Record<string, unknown>;
          try {
            parsedData = JSON.parse(data as string) as Record<string, unknown>;
          } catch (error) {
            throw new Error(
              `Invalid JSON in --data: ${error instanceof Error ? error.message : "unknown error"}`,
              { cause: error },
            );
          }
          const result = await store.item.update(nodePath, sectionId, itemId, parsedData);
          return result;
        }

        case "remove": {
          const itemId = args[3];
          if (itemId === undefined) {
            throw new Error("Missing required argument: item-id");
          }
          const result = await store.item.remove(nodePath, sectionId, itemId);
          return result;
        }

        default:
          throw new Error(`Unknown item operation: ${operation}`);
      }
    }

    case "mounts": {
      const result = await store.mounts();
      return { ok: true, mounts: result };
    }

    case "info": {
      const result = await store.info();
      return { ok: true, ...result };
    }

    case "list-schemas": {
      const result = await store.listSchemas();
      return { ok: true, schemas: result };
    }

    case "get-schema": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: schema-id");
      }
      const result = await store.getSchema(arg);
      return { ok: true, schema: result };
    }

    case "list-content-types": {
      const result = await store.listContentTypes();
      return { ok: true, contentTypes: result };
    }

    case "describe": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: schema-or-path");
      }
      const result = await store.describe(arg);
      return { ok: true, ...result };
    }

    case "validate": {
      const arg = args[0];
      if (arg === undefined) {
        throw new Error("Missing required argument: path");
      }
      const result = await store.validate(arg);
      return { ok: true, ...result };
    }

    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

/**
 * Helper: requireArg throws for undefined argument
 * Covers: EC-27, AC-30
 */
export function requireArg(args: string[], index: number, name: string): string {
  const arg = args[index];
  if (arg === undefined) {
    throw new Error(`Missing required argument: ${name}`);
  }
  return arg;
}

/**
 * Helper: parseJsonFlag throws for malformed JSON
 * Covers: EC-28, AC-31
 */
export function parseJsonFlag(
  flags: Record<string, string | boolean>,
  flagName: string,
): Record<string, unknown> {
  const value = flags[flagName];
  if (typeof value !== "string") {
    throw new Error(`Missing required flag: --${flagName}`);
  }

  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `Invalid JSON in --${flagName}: ${error instanceof Error ? error.message : "unknown error"}`,
      { cause: error },
    );
  }
}
