const assert = require("node:assert/strict");
const test = require("node:test");
const catalog = require("../site/streets/catalog.json");
const { matches, normalize, validateEdits, blueMapLink } = require("../docs/_assets/streets/model.js");

test("the address survey keeps unique objects, bounded geometry and exact sign positions", () => {
  const ids = new Set();
  for (const item of catalog.objects) {
    assert(!ids.has(item.id)); ids.add(item.id);
    for (const [x, z] of item.polygon || item.line) {
      assert(x >= catalog.bounds[0] && x <= catalog.bounds[2]);
      assert(z >= catalog.bounds[1] && z <= catalog.bounds[3]);
    }
    if (item.source.type === "sign") assert.deepEqual(item.position, item.source.position);
    const link = new URL(blueMapLink(item));
    assert.equal(link.hostname, "minecraft.vinchiklenin.ru");
    assert.equal(link.hash.split(":").length, 10);
  }
  const vermeer = catalog.objects.find((item) => item.id === "vermeer");
  assert.deepEqual(vermeer.position, [25, 74, 2]);
  assert.equal(vermeer.address, "ул. Кудринская, 2");
  const post = catalog.objects.find((item) => item.id === "post");
  assert.equal(post.address, "ул. Варварка, 6а");
});

test("search accepts address punctuation, case, aliases and Russian yo", () => {
  const vermeer = catalog.objects.find((item) => item.id === "vermeer");
  assert(matches(vermeer, "КУДРИНСКАЯ, 2"));
  assert(matches(vermeer, "vermeer building"));
  assert(!matches(vermeer, "Кудринская 7"));
  assert.equal(normalize("Ёлка — № 2"), "елка 2");
});

test("imported name corrections cannot replace published geometry or introduce objects", () => {
  const original = JSON.stringify(catalog);
  const input = { schemaVersion: 1, objects: [{ id: "north-4", name: "  Новый дом  ", address: "", note: "Уточнение", polygon: [[999, 999]], source: { type: "sign" } }] };
  assert.deepEqual(validateEdits(input, catalog), [{ id: "north-4", name: "Новый дом", address: "", note: "Уточнение" }]);
  assert.equal(JSON.stringify(catalog), original);
  const invalid = (objects) => assert.throws(() => validateEdits({ schemaVersion: 1, objects }, catalog));
  invalid([{ id: "missing", name: "Дом", address: "", note: "" }]);
  invalid([input.objects[0], input.objects[0]]);
  invalid([{ id: "vermeer", name: "", address: "", note: "" }]);
  invalid([{ id: "vermeer", name: "A".repeat(161), address: "", note: "" }]);
  invalid([{ id: "vermeer", name: {}, address: "", note: "" }]);
  assert.throws(() => validateEdits({ schemaVersion: 2, objects: [] }, catalog));
});
