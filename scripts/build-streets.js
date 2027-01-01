const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { blueMapLink } = require("../docs/_assets/streets/model.js");
const root = path.resolve(__dirname, "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "site/streets/catalog.json"), "utf8"));
assert.equal(catalog.schemaVersion, 1);
const ids = new Set();
for (const object of catalog.objects) {
  assert(/^[a-z0-9а-я-]+$/i.test(object.id) && !ids.has(object.id), `Invalid or duplicate id: ${object.id}`);
  ids.add(object.id);
  assert(object.name && ["building", "street"].includes(object.type));
  assert(object.position.length === 3 && object.position.every(Number.isFinite));
  const points = object.type === "building" ? object.polygon : object.line;
  assert(points.length >= (object.type === "building" ? 3 : 2));
  for (const point of points) assert(point.length === 2 && point.every(Number.isFinite));
}
const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const directory = `<section class="static-directory"><h2>Улицы и здания</h2><p>Для поиска и выбора объектов включите JavaScript. Список адресов доступен ниже.</p><ul>${catalog.objects.map((object) => `<li><a href="${escape(blueMapLink(object))}">${escape(object.name)}</a>${object.address ? ` — ${escape(object.address)}` : ""}</li>`).join("")}</ul></section>`;
const html = fs.readFileSync(path.join(root, "site/streets/index.html"), "utf8").replace("<!--STATIC_DIRECTORY-->", directory);
fs.writeFileSync(path.join(root, "docs-html/ru/street-map.html"), html);
fs.writeFileSync(path.join(root, "docs-html/_assets/streets/catalog.json"), JSON.stringify(catalog));
console.log(`Street map: ${catalog.objects.filter((item) => item.type === "building").length} buildings, ${catalog.objects.filter((item) => item.type === "street").length} streets; static directory included.`);
