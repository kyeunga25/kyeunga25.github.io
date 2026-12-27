import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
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

test("archive links only to demos and keeps active products separate", async () => {
  const [html, status] = await Promise.all(
    ["index.html", "docs/PROJECT_STATUS.md"].map((path) =>
      readFile(new URL("../" + path, import.meta.url), "utf8"),
    ),
  );
  assert.doesNotMatch(
    html + status,
    /https?:\/\/(?:daas\.k-y\.cc|(?:space|aislestage|rigstage|studymix)\.k-y\.cc(?!\/\?lang=zh-Hant[")]))/i,
  );
  const archive = html.slice(
    html.indexOf('id="archive"'),
    html.indexOf("</main>"),
  );
  for (const title of [
    "Personal Space",
    "RigStage",
    "AisleStage",
    "StudyMix AI",
  ])
    assert.ok(archive.includes(`<h3>${title}</h3>`));
  assert.doesNotMatch(archive, /is-live/);
  const selected = html.slice(
    html.indexOf('id="projects"'),
    html.indexOf('class="panel tools-panel"'),
  );
  assert.deepEqual(
    [...selected.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((match) => match[1]),
    ["Anisonary", "Wallpect", "搭手 AI"],
  );
  assert.ok(selected.includes('src="assets/project-daap.jpg"'));
  assert.equal(html.match(/href="https:\/\/daap\.k-y\.cc\/"/g)?.length, 2);
  assert.doesNotMatch(html, /class="panel business"/);
});

test("case studies have local screenshots, distinct anchors and public references", async () => {
  const [home, archive, map] = await Promise.all(
    ["index.html", "archive.html", "sitemap.xml"].map((file) =>
      readFile(new URL("../" + file, import.meta.url), "utf8"),
    ),
  );
  assert.ok(map.includes("<loc>https://k-y.cc/archive.html</loc>"));
  assert.doesNotMatch(
    archive,
    /https?:\/\/(?:space|aislestage|rigstage|studymix)\.k-y\.cc(?!\/\?lang=zh-Hant")/i,
  );
  for (const slug of ["aislestage", "rigstage", "studymix", "personal-space"]) {
    assert.ok(home.includes(`href="archive.html#${slug}"`));
    assert.equal(archive.split(`id="${slug}"`).length, 2);
    const section = archive.split(`id="${slug}"`)[1].split("</article>")[0];
    assert.match(section, /<img\s[^>]*src="assets\//);
    assert.ok(section.includes('class="retrospect"'));
    for (const locale of ["en", "zh-hans"])
      assert.ok(
        section.includes('href="archive-' + locale + ".html#" + slug + '"'),
      );
  }
  assert.ok(
    archive.includes('href="https://github.com/kyeunga25/personal-space"'),
  );
});

test("all pages restrict resources before loading and retain static metadata", async () => {
  const root = new URL("../", import.meta.url);
  const pages = (await readdir(root)).filter((file) => file.endsWith(".html"));
  assert.ok(pages.includes("404.html"));
  for (const file of pages) {
    const html = await readFile(new URL(file, root), "utf8");
    assert.equal(
      html.match(/http-equiv="Content-Security-Policy"/gi)?.length,
      1,
      file,
    );
    const policy = html.match(
      /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i,
    );
    assert.ok(policy, file);
    assert.match(
      html.slice(0, policy.index),
      /<head>\s*<meta charset="UTF-8"\s*\/?>\s*$/i,
      file,
    );
    assert.deepEqual(
      policy[1].split(/;\s*/).sort(),
      [
        "base-uri 'none'",
        "default-src 'none'",
        "form-action 'none'",
        "img-src 'self'",
        "style-src 'self'",
      ],
      file,
    );
    assert.doesNotMatch(
      html,
      /<(?:base|form|iframe|object|embed|style)\b|\s(?:style|on\w+)=/i,
      file,
    );
    for (const [, source] of html.matchAll(
      /<(?:img|source)\b[^>]*?\bsrc="([^"]+)"/gi,
    )) {
      const base = new URL("https://example.org/");
      assert.equal(new URL(source, base).origin, base.origin, file);
    }
    for (const [, attrs, data] of html.matchAll(
      /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    )) {
      assert.equal(attrs.trim(), 'type="application/ld+json"', file);
      assert.equal(JSON.parse(data)["@type"], "ProfilePage", file);
    }
  }
});
