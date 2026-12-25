const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("parse5");

const output = path.resolve(__dirname, "../docs-html");
const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(name);
    else files.push(name);
  }
}
assert(fs.existsSync(output), "Run npm run build:docs first");
walk(output);
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const failures = [];
let localLinks = 0;
let fragments = 0;
const documents = new Map();
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const nodes = [];
  const visit = (node) => {
    nodes.push(node);
    (node.childNodes || []).forEach(visit);
  };
  visit(parse(html));
  const pageURL = new URL(
    path.relative(output, file).split(path.sep).join("/"),
    "https://site.test/",
  );
  const base = nodes.find((node) => node.tagName === "base");
  const baseHref = base?.attrs.find((attr) => attr.name === "href")?.value;
  const baseURL = baseHref ? new URL(baseHref, pageURL) : pageURL;
  documents.set(file, {
    html,
    nodes,
    baseURL,
    ids: new Set(
      nodes.flatMap((node) =>
        (node.attrs || [])
          .filter((attr) => attr.name === "id")
          .map((attr) => attr.value),
      ),
    ),
  });
}
for (const [file, document] of documents) {
  for (const node of document.nodes) {
    for (const attr of node.attrs || []) {
      if (!["href", "src", "poster"].includes(attr.name)) continue;
      const url = attr.value;
      if (/^(?:[a-z]+:|\/\/)/i.test(url) || !url) continue;
      const resolvedURL = new URL(url.replaceAll("\\", "/"), document.baseURL);
      const hash = resolvedURL.hash.slice(1);
      const target = path.join(
        output,
        decodeURIComponent(resolvedURL.pathname),
      );
      const resolved =
        fs.existsSync(target) && fs.statSync(target).isDirectory()
          ? path.join(target, "index.html")
          : target;
      localLinks++;
      if (!fs.existsSync(resolved)) {
        failures.push(`${path.relative(output, file)}: missing ${url}`);
      } else if (hash && documents.has(resolved)) {
        fragments++;
        if (!documents.get(resolved).ids.has(decodeURIComponent(hash)))
          failures.push(
            `${path.relative(output, file)}: missing fragment ${url}`,
          );
      }
    }
  }
}
// Check first-party output; third-party bundles contain unrelated library authors.
const privatePatterns = [
  {
    name: "email address",
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
  {
    name: "phone number",
    regex: /(?:\+7|\+380|\+375)[\s(-]*\d[\d\s()-]{8,}\d/,
  },
  {
    name: "real-life context",
    regex:
      /\bЕГЭ\b|после экзамен|школ[аеуы]\s|дата рождения|паспорт|Позовите\s/iu,
  },
  {
    name: "personal Telegram link",
    regex: /https?:\/\/t\.me\/(?!minecraft_of_the_spring\b)[a-z0-9_]+/i,
  },
];
for (const file of files.filter(
  (file) =>
    /\.(html|json|js)$/.test(file) &&
    !file.includes(`${path.sep}_bundle${path.sep}`),
)) {
  const text = fs.readFileSync(file, "utf8");
  for (const pattern of privatePatterns) {
    if (pattern.regex.test(text))
      failures.push(
        `${path.relative(output, file)}: possible ${pattern.name}; review privately`,
      );
  }
}
const sourceFiles = [];
function sourceWalk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) sourceWalk(file);
    else if (/\.(md|yaml|html|js|json|csv)$/.test(file)) sourceFiles.push(file);
  }
}
sourceWalk(path.resolve(__dirname, "../docs"));
sourceWalk(path.resolve(__dirname, "../site"));
for (const file of sourceFiles) {
  const text = fs.readFileSync(file, "utf8");
  assert(
    !text.includes("\uFFFD"),
    `${path.relative(output, file)}: invalid text encoding`,
  );
  for (const pattern of privatePatterns) {
    if (pattern.regex.test(text))
      failures.push(
        `${path.relative(path.dirname(output), file)}: possible ${pattern.name}; review privately`,
      );
  }
}
const home = fs.readFileSync(path.join(output, "ru/index.html"), "utf8");
assert(
  home.includes("site-header") && home.includes("hero-image"),
  "Panoramic homepage is missing",
);
assert(
  home.includes("http://minecraft.vinchiklenin.ru/"),
  "Map button is missing",
);
assert(home.includes('lang="ru"'), "Homepage language must be Russian");
const photos = files.filter((file) => file.endsWith(".webp"));
assert.equal(photos.length, 6, "Expected six reviewed screenshots");
assert(
  photos.reduce((size, file) => size + fs.statSync(file).size, 0) < 1024 * 1024,
  "Screenshot budget exceeded",
);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else
  console.log(
    `Checked ${htmlFiles.length} pages, ${localLinks} local URLs, ${fragments} anchors, six screenshots and first-party output privacy patterns.`,
  );
