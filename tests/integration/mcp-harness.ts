/**
 * Test harness for the MCP server binary.
 * Waits for each JSON-RPC response by id instead of sleeping a fixed time.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import * as path from "node:path";

/** Ceiling for a single response. Only a hung server reaches it. */
const RESPONSE_TIMEOUT_MS = 5000;

const SERVER_PATH = path.resolve(__dirname, "../../dist/mcp/index.js");

export interface JsonRpcResponse {
  jsonrpc: string;
  id: number;
  result?: Record<string, unknown>;
  error?: unknown;
}

export interface ToolEntry {
  name: string;
  description: string;
  inputSchema: unknown;
}

interface Pending {
  resolve: (response: JsonRpcResponse) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export interface McpTestServer {
  /** Sends a JSON-RPC request and resolves with the response carrying the same id. */
  request(id: number, method: string, params?: unknown): Promise<JsonRpcResponse>;
  /** Sends a tools/call request and returns the parsed JSON payload of its text content. */
  callTool(
    id: number,
    name: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** Sends tools/list and returns the tools array. */
  listTools(id: number): Promise<ToolEntry[]>;
  /** Everything the server wrote to stderr. */
  readonly stderr: string[];
  /** Kills the server and waits for it to exit. */
  close(): Promise<void>;
}

export function startMcpServer(configPath: string): McpTestServer {
  const server: ChildProcessWithoutNullStreams = spawn("node", [SERVER_PATH], {
    env: { ...process.env, MCP_CONFIG: configPath },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const pending = new Map<number, Pending>();
  const stderr: string[] = [];
  let buffer = "";

  const failAll = (error: Error): void => {
    for (const [id, p] of pending) {
      clearTimeout(p.timer);
      p.reject(error);
      pending.delete(id);
    }
  };

  server.stdout.on("data", (data: Buffer) => {
    buffer += data.toString();
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
      if (line === "") continue;

      let message: JsonRpcResponse;
      try {
        message = JSON.parse(line) as JsonRpcResponse;
      } catch {
        failAll(new Error(`non-JSON stdout: ${line}`));
        continue;
      }
      const p = pending.get(message.id);
      if (p !== undefined) {
        clearTimeout(p.timer);
        pending.delete(message.id);
        p.resolve(message);
      }
    }
  });

  server.stderr.on("data", (data: Buffer) => {
    stderr.push(data.toString());
  });

  server.on("close", (code, signal) => {
    failAll(
      new Error(
        `MCP server exited (code ${String(code)}, signal ${String(signal)}). stderr: ${stderr.join("")}`,
      ),
    );
  });

  const request = (id: number, method: string, params?: unknown): Promise<JsonRpcResponse> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(
            `No response to ${method} (id ${id}) within ${RESPONSE_TIMEOUT_MS} ms. stderr: ${stderr.join("")}`,
          ),
        );
      }, RESPONSE_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });

      const message =
        params === undefined
          ? { jsonrpc: "2.0", id, method }
          : { jsonrpc: "2.0", id, method, params };
      server.stdin.write(JSON.stringify(message) + "\n");
    });

  const callTool = async (
    id: number,
    name: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const response = await request(id, "tools/call", { name, arguments: args });
    const content = response.result?.["content"] as
      | Array<{ type: string; text: string }>
      | undefined;
    const text = content?.[0]?.text;
    if (text === undefined) {
      throw new Error(`tools/call ${name} returned no text content: ${JSON.stringify(response)}`);
    }
    return JSON.parse(text) as Record<string, unknown>;
  };

  const listTools = async (id: number): Promise<ToolEntry[]> => {
    const response = await request(id, "tools/list");
    const tools = response.result?.["tools"];
    if (!Array.isArray(tools)) {
      throw new Error(`tools/list returned no tools array: ${JSON.stringify(response)}`);
    }
    return tools as ToolEntry[];
  };

  const close = async (): Promise<void> => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = new Promise<void>((resolve) => server.once("close", () => resolve()));
    server.kill();
    await exited;
  };

  return { request, callTool, listTools, stderr, close };
}
