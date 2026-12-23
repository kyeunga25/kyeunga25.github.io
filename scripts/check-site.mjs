import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const htmlFiles = [
  "index.html",
  "zh-hans.html",
  "en.html",
  "archive.html",
  "archive-zh-hans.html",
  "archive-en.html",
  "404.html",
];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function read(relativePath) {
  return readFile(path.join(root, relativePath), "utf8");
}

async function exists(relativePath) {
  try {
    await access(path.join(root, relativePath));
    return true;
  } catch {
    return false;
  }
}

const [indexHtml, notFoundHtml, styles, cname, robots, sitemap] =
  await Promise.all([
    read("index.html"),
    read("404.html"),
    read("styles.css"),
    read("CNAME"),
    read("robots.txt"),
    read("sitemap.xml"),
  ]);

assert(cname.trim() === "k-y.cc", "CNAME must contain only k-y.cc");
assert(
  await exists(".nojekyll"),
  ".nojekyll is required for branch-based static publishing",
);
assert(
  robots.includes("Sitemap: https://k-y.cc/sitemap.xml"),
  "robots.txt must name the sitemap",
);
assert(
  sitemap.includes("<loc>https://k-y.cc/</loc>"),
  "sitemap.xml must contain the canonical homepage",
);

for (const fragment of [
  ":focus-visible",
  "@media (prefers-reduced-motion: reduce)",
  "@media (prefers-contrast: more)",
  "min-width: 320px",
]) {
  assert(
    styles.includes(fragment),
    `styles.css is missing accessibility or responsive rule: ${fragment}`,
  );
}

const requiredIndexFragments = [
  '<html lang="zh-Hant">',
  '<link rel="canonical" href="https://k-y.cc/"',
  '<meta name="referrer" content="strict-origin-when-cross-origin"',
  '"@type": "ProfilePage"',
  "Wallpect",
  "Anisonary",
  "Learning, building, and moving toward the next stage.",
  "已發佈 v0.4.0 · 無需上載",
  "STAGE",
  "765",
  "The stars are shining. The show goes on.",
];

for (const fragment of requiredIndexFragments) {
  assert(
    indexHtml.includes(fragment),
    `index.html is missing required content: ${fragment}`,
  );
}

const forbiddenFragments = [
  "Six public repositories",
  "AislePack",
  "motive-ecommerce-visuals",
  "v0.4.0 · 139 anime",
  "Live · v0.3.0",
  "Public work, verified before it is listed.",
  "v0.2.2 · 74 device profiles",
  "v1.1.0 · 280 titles",
  "Live · v0.6.0",
  'datetime="2026-08-02"',
  'datetime="2026-08-17"',
  "Public sites, protected workspaces",
  'id="current-builds"',
  "http://",
  "<form",
  "<script src=",
];

for (const fragment of forbiddenFragments) {
  assert(
    !indexHtml.includes(fragment),
    `index.html contains stale or out-of-scope content: ${fragment}`,
  );
}

for (const [home, archive, lang] of [
  ["index.html", "archive.html", "zh-Hant"],
  ["zh-hans.html", "archive-zh-hans.html", "zh-Hans"],
  ["en.html", "archive-en.html", "en"],
]) {
  const page = await read(home);
  const stories = await read(archive);
  for (const html of [page, stories]) {
    assert(
      html.includes('<html lang="' + lang + '">'),
      home + " has unexpected language",
    );
    assert(
      html.match(/rel="alternate"/g)?.length === 3,
      home + " needs all language alternatives",
    );
    for (const item of forbiddenFragments)
      assert(!html.includes(item), home + " contains outdated content");
  }
  for (const fragment of requiredIndexFragments.slice(2)) {
    assert(
      page.includes(
        fragment === "已發佈 v0.4.0 · 無需上載"
          ? lang === "en"
            ? "Released v0.4.0 · No uploads"
            : lang === "zh-Hans"
              ? "已发布 v0.4.0 · 无需上传"
              : fragment
          : fragment,
      ),
      home + " missing content",
    );
  }
  for (const slug of ["aislestage", "rigstage", "studymix", "personal-space"]) {
    assert(
      page.includes('href="' + archive + "#" + slug + '"'),
      home + " missing project",
    );
    assert(
      stories.includes('id="' + slug + '"'),
      archive + " missing case study",
    );
    const host = slug === "personal-space" ? "space" : slug;
    const demo = "https://" + host + ".k-y.cc/?lang=" + lang;
    const code =
      "https://github.com/kyeunga25/project-showcase/tree/main/sites/" + slug;
    for (const html of [page, stories]) {
      assert(
        html.split('href="' + demo + '"').length === 2,
        home + " expected one demo for " + slug,
      );
      assert(
        html.split('href="' + code + '"').length === 2,
        home + " expected one source for " + slug,
      );
      for (const [, url] of html.matchAll(
        /href="(https?:\/\/(?:space|rigstage|aislestage|studymix|daas)\.k-y\.cc[^"]*)"/gi,
      )) {
        const parsed = new URL(url);
        assert(
          parsed.protocol === "https:" &&
            parsed.hostname !== "daas.k-y.cc" &&
            parsed.pathname === "/" &&
            parsed.search === "?lang=" + lang &&
            !parsed.hash,
          home + " unapproved demo destination",
        );
      }
    }
  }
  assert(
    stories.match(/class="retrospect"/g)?.length === 4,
    archive + " missing retrospectives",
  );
  const projectCards = [
    ...page.matchAll(/<article class="project-card">[\s\S]*?<\/article>/g),
  ].map((match) => match[0]);

  assert(
    projectCards.length === 3,
    `index.html must contain exactly 3 unified project cards; found ${projectCards.length}`,
  );

  for (const card of projectCards) {
    assert(
      card.includes('class="project-media"'),
      "project card is missing media",
    );
    assert(card.includes("<img"), "project card is missing an image");
    assert(
      card.includes('class="project-meta"'),
      "project card is missing status detail",
    );
    assert(
      card.includes('class="project-links"'),
      "project card is missing links",
    );
  }

  const projectStatus = await read("docs/PROJECT_STATUS.md");
  for (const [name, slug, hasSource] of [
    ["Anisonary", "anisonary", true],
    ["Wallpect", "wallpect", true],
    ["搭手 AI", "daap", false],
  ]) {
    const card = projectCards.find((entry) => entry.includes(`>${name}</h3>`));
    assert(card, `Missing ${name} card`);
    const site = `https://${slug}.k-y.cc/`;
    const sources = hasSource ? [`https://github.com/kyeunga25/${slug}`] : [];
    const destinations = [...card.matchAll(/href="([^"]+)"/g)].map(
      (match) => match[1],
    );
    assert(
      JSON.stringify(destinations) === JSON.stringify([site, site, ...sources]),
      `Check ${name} destinations`,
    );
    for (const url of [site, ...sources])
      assert(
        projectStatus.includes(`](${url})`),
        `Missing ${name} project status link`,
      );
  }
}
assert(
  notFoundHtml.includes('<meta name="robots" content="noindex, follow"'),
  "404.html must be noindex",
);
assert(notFoundHtml.includes('href="/"'), "404.html must provide a home link");

let checkedReferences = 0;

for (const relativePath of htmlFiles) {
  const html = await read(relativePath);
  const ids = new Set(
    [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]),
  );

  for (const anchor of html.matchAll(/<a\b[^>]*>/gs)) {
    if (!anchor[0].includes('target="_blank"')) continue;
    assert(
      anchor[0].includes("noopener"),
      `${relativePath} has a target=_blank link without noopener`,
    );
    assert(
      anchor[0].includes("noreferrer"),
      `${relativePath} has a target=_blank link without noreferrer`,
    );
  }

  for (const image of html.matchAll(/<img\b[^>]*>/gs)) {
    assert(
      /\salt="[^"]*"/.test(image[0]),
      `${relativePath} has an image without alt text`,
    );
    assert(
      /\swidth="\d+"/.test(image[0]),
      `${relativePath} has an image without width`,
    );
    assert(
      /\sheight="\d+"/.test(image[0]),
      `${relativePath} has an image without height`,
    );
  }

  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const reference = match[1];
    if (/^(?:https:|mailto:|tel:)/.test(reference)) continue;

    if (reference.startsWith("#")) {
      assert(
        ids.has(reference.slice(1)),
        `${relativePath} links to missing anchor ${reference}`,
      );
      continue;
    }

    if (relativePath === "404.html") {
      assert(
        /^\/(?!\/)/.test(reference),
        `404.html requires a site-root path for ${reference}`,
      );
    }
    if (reference.startsWith("/#")) {
      assert(
        indexHtml.includes(`id="${reference.slice(2)}"`),
        `${relativePath} links to a missing homepage anchor`,
      );
      continue;
    }

    const cleanReference = reference.split(/[?#]/, 1)[0];
    if (!cleanReference || cleanReference === "/") continue;
    const localPath = cleanReference.startsWith("/")
      ? cleanReference.slice(1)
      : path.join(path.dirname(relativePath), cleanReference);
    assert(
      await exists(localPath),
      `${relativePath} references missing local file ${cleanReference}`,
    );
    const fragment = reference.split("#")[1];
    if (fragment && localPath.endsWith(".html")) {
      assert(
        (await read(localPath)).includes(`id="${fragment}"`),
        `Missing anchor: ${reference}`,
      );
    }
    checkedReferences += 1;
  }
}

console.log(
  `Static checks passed for ${htmlFiles.length} HTML pages and ${checkedReferences} local references.`,
);
