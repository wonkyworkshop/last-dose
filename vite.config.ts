import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
const builtAt = new Date().toISOString();
function sourceCommit() {
  if (process.env.VITE_SOURCE_COMMIT) return process.env.VITE_SOURCE_COMMIT;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}
const commit = sourceCommit();
const buildHash = createHash("sha256").update(`${pkg.version}:${commit}:${builtAt}`).digest("hex");

export default defineConfig({
  base: "./",
  plugins: [react()],
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(pkg.version),
    "import.meta.env.VITE_SOURCE_COMMIT": JSON.stringify(commit),
    "import.meta.env.VITE_BUILD_HASH": JSON.stringify(buildHash),
    "import.meta.env.VITE_BUILT_AT": JSON.stringify(builtAt),
  },
  test: { environment: "jsdom", setupFiles: ["./src/test-setup.ts"], include: ["src/**/*.test.{ts,tsx}"] },
});
