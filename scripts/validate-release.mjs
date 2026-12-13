import { readFileSync } from "node:fs";

const tag = process.argv[2];
if (!tag || !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(tag)) {
  console.error("Use a version tag such as v0.1.0 or v0.2.0-rc.1.");
  process.exit(1);
}

const version = tag.slice(1);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const changelog = readFileSync("CHANGELOG.md", "utf8");
if (pkg.version !== version || lock.version !== version || lock.packages?.[""]?.version !== version) {
  console.error(`Set the version in package.json and package-lock.json to ${version} before you tag the release.`);
  process.exit(1);
}
const heading = `## [${version}] - `;
const section = changelog.split("\n").findIndex(line => line.startsWith(heading) && /^\d{4}-\d{2}-\d{2}$/.test(line.slice(heading.length)));
if (section < 0 || !changelog.split("\n").slice(section + 1).join("\n").split(/^## /m)[0].trim()) {
  console.error(`Add a dated section with changes for ${version} in CHANGELOG.md before you tag the release.`);
  process.exit(1);
}
console.log(`The tag ${tag} matches the package files and CHANGELOG.md.`);
