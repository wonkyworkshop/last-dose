import { readFileSync } from "node:fs";

const [tag, server, repository, image] = process.argv.slice(2);
if (!tag || !server || !repository || !image) {
  console.error("Use: node scripts/generate-release-notes.mjs <tag> <server> <repository> <image>");
  process.exit(1);
}
const version = tag.slice(1);
const changelog = readFileSync("CHANGELOG.md", "utf8");
const heading = `## [${version}] - `;
const start = changelog.split("\n").findIndex(line => line.startsWith(heading));
if (start < 0) {
  console.error(`Add a section for ${version} in CHANGELOG.md.`);
  process.exit(1);
}
const changes = changelog.split("\n").slice(start + 1).join("\n").split(/^## /m)[0].trim();
const prerelease = version.includes("-");
const source = new URL(server).hostname === "github.com"
  ? `${server}/${repository}/tree/${tag}`
  : `${server}/${repository}/src/tag/${tag}`;
const lines = [
  `# Last Dose ${tag}`,
  "",
  changes,
  "",
  "## Docker image",
  "",
  "```sh",
  `docker pull ${image}:${version}`,
  `docker run --rm -p 127.0.0.1:18080:8080 ${image}:${version}`,
  "```",
  "",
  prerelease
    ? "This test release has only an exact version tag."
    : `You can also use \`${image}:latest\`.`,
  "",
  "Open http://localhost:18080. The app saves data in your browser, not in the container. Save a JSON copy before you change the site address or browser.",
  "",
  `Source: ${source}`,
  "",
];
process.stdout.write(lines.join("\n"));
