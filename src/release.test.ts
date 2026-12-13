import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const version = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const tag = `v${version}`;
const run = (script: string, ...args: string[]) =>
  execFileSync("node", [`scripts/${script}.mjs`, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

describe("first release", () => {
  it("accepts the package version and dated changelog entry", () => {
    expect(run("validate-release", tag)).toContain("matches the package files");
  });

  it("rejects a tag with a different version or invalid format", () => {
    expect(() => run("validate-release", "v999.0.0")).toThrow();
    expect(() => run("validate-release", "first-release")).toThrow();
  });

  it("writes release notes with the image and source location", () => {
    const github = run("generate-release-notes", tag,
      "https://github.com", "wonkyworkshop/last-dose", "ghcr.io/wonkyworkshop/last-dose");
    expect(github).toContain(`docker pull ghcr.io/wonkyworkshop/last-dose:${version}`);
    expect(github).toContain(`https://github.com/wonkyworkshop/last-dose/tree/${tag}`);
    const forgejo = run("generate-release-notes", tag,
      "https://forgejo.spudlab.xyz", "wonkyworkshop/last-dose", "forgejo.spudlab.xyz/wonkyworkshop/last-dose");
    expect(forgejo).toContain(`https://forgejo.spudlab.xyz/wonkyworkshop/last-dose/src/tag/${tag}`);
  });
});
