import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { probeLink } from "./link-probe.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFiles = [
  "index.html",
  "archive.html",
  "zh-hans.html",
  "en.html",
  "archive-zh-hans.html",
  "archive-en.html",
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
const preview = process.argv
  .find((arg) => arg.startsWith("--preview-port="))
  ?.split("=")[1];
if (
  preview !== undefined &&
  (!/^[1-9]\d{0,4}$/.test(preview) || Number(preview) > 65535)
) {
  throw new Error("Expected a local preview port");
}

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
  const target = new URL(url);
  if (preview && target.origin === "https://k-y.cc") {
    target.protocol = "http:";
    target.hostname = "127.0.0.1";
    target.port = preview;
  }
  const { ok, attempts } = await probeLink(target.href);
  const result = attempts.join(" → ");
  if (ok) console.log(`${result} ${target.href}`);
  else failures.push(`${url} (${[...urls.get(url)].join(", ")}) — ${result}`);
}

if (failures.length > 0) {
  throw new Error(`External link check failed:\n${failures.join("\n")}`);
}

console.log(
  `${preview ? "Preview and external" : "External"} link checks passed for ${urls.size} URLs across ${sourceFiles.length} source files.`,
);
