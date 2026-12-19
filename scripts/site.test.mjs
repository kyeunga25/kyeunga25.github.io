import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { probeLink } from "./link-probe.mjs";

test("nested 404 routes load the root stylesheet, icon and home fragments", async () => {
  const html = await readFile(new URL("../404.html", import.meta.url), "utf8");
  const homepage = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  const base = "https://example.org/deep/missing/page";
  for (const [rel, pathname] of [
    ["stylesheet", "/styles.css"],
    ["icon", "/assets/favicon.svg"],
  ]) {
    const reference = html.match(
      new RegExp(`<link rel="${rel}" href="([^"]+)"`),
    )?.[1];
    assert.ok(reference);
    const url = new URL(reference, base);
    assert.equal(url.origin, new URL(base).origin);
    assert.equal(url.pathname, pathname);
  }
  assert.match(html, /href="\/#projects"/);
  assert.match(homepage, /id="projects"/);
});

const reset = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
async function simulate(...outcomes) {
  const methods = [];
  const result = await probeLink(
    "https://example.org/",
    async (_, options) => {
      methods.push(options.method);
      const next = outcomes.shift();
      if (next instanceof Error) throw next;
      assert.ok(next);
      return new Response(null, { status: next });
    },
    async () => {},
  );
  assert.deepEqual(
    methods,
    ["HEAD", "GET", "GET"].slice(0, result.attempts.length),
  );
  assert.equal(outcomes.length, 0);
  return result;
}
test("accepts only confirmed success, falls back to GET and retries transient failures", async () => {
  assert.ok((await simulate(200)).ok);
  assert.ok((await simulate(405, 200)).ok);
  assert.ok((await simulate(reset, 503, 200)).ok);
  assert.equal((await simulate(404, 404)).ok, false);
  assert.equal((await simulate(429)).ok, false);
  assert.equal((await simulate(503, 503, 503)).ok, false);
});
test("reports persistent resets and does not retry certificate errors", async () => {
  assert.deepEqual(await simulate(reset, reset, reset), {
    ok: false,
    attempts: ["HEAD ECONNRESET", "GET ECONNRESET", "GET ECONNRESET"],
  });
  const error = new TypeError("fetch failed", {
    cause: { code: "CERT_HAS_EXPIRED" },
  });
  assert.deepEqual(await simulate(error), {
    ok: false,
    attempts: ["HEAD CERT_HAS_EXPIRED"],
  });
});

test("only current projects appear in public pages", async () => {
  const [html, status] = await Promise.all(
    ["index.html", "docs/PROJECT_STATUS.md"].map((path) =>
      readFile(new URL("../" + path, import.meta.url), "utf8"),
    ),
  );
  assert.doesNotMatch(
    html + status,
    /personal[ -]space|space\.k-y\.cc|aislestage|rigstage|studymix/i,
  );
  assert.deepEqual(
    [
      ...html
        .slice(
          html.indexOf('id="projects"'),
          html.indexOf('class="panel tools-panel"'),
        )
        .matchAll(/<h3>(.*?)<\/h3>/g),
    ].map((match) => match[1]),
    ["Anisonary", "Wallpect"],
  );
});
