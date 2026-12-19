import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { probeLink } from "./link-probe.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFiles = [
  "index.html",
  "README.md",
  "docs/DEPLOYMENT.md",
  "docs/PROJECT_STATUS.md",
  "docs/SECURITY_AND_PRIVACY.md",
  "docs/SELF_HOSTING.md",
  "docs/TECHNOLOGY.md",
];

const sources = await Promise.all(
  sourceFiles.map(async (relativePath) => ({
    relativePath,
    contents: await readFile(path.join(root, relativePath), "utf8"),
  })),
);

const urls = new Map();
function addUrl(url, source) {
  if (!urls.has(url)) urls.set(url, new Set());
  urls.get(url).add(source);
}
const failures = [];

for (const source of sources) {
  for (const match of source.contents.matchAll(/href="(https:[^"]+)"/g)) {
    addUrl(match[1], source.relativePath);
  }

  for (const match of source.contents.matchAll(/\]\((https:[^)]+)\)/g)) {
    addUrl(match[1], source.relativePath);
  }

  if (!source.relativePath.endsWith(".md")) continue;

  for (const match of source.contents.matchAll(
    /\]\((?!https?:|mailto:|#)([^)#?]+)(?:[?#][^)]*)?\)/g,
  )) {
    const target = path.resolve(
      root,
      path.dirname(source.relativePath),
      match[1],
    );

    try {
      await access(target);
    } catch {
      failures.push(`${source.relativePath} links to missing ${match[1]}`);
    }
  }
}

for (const url of [...urls.keys()].sort()) {
  const { ok, attempts } = await probeLink(url);
  const result = attempts.join(" → ");
  if (ok) console.log(`${result} ${url}`);
  else failures.push(`${url} (${[...urls.get(url)].join(", ")}) — ${result}`);
}

if (failures.length > 0) {
  throw new Error(`External link check failed:\n${failures.join("\n")}`);
}

console.log(
  `External link checks passed for ${urls.size} URLs across ${sourceFiles.length} source files.`,
);
