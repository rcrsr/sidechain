import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Builds dist/ once so integration tests spawn the current code, never a stale build. */
export default function setup(): void {
  execFileSync("npm", ["run", "build", "--silent"], {
    stdio: "inherit",
    cwd: fileURLToPath(new URL("..", import.meta.url)),
  });
}
