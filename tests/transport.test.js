const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../docs/_assets/transport/router.js");
const { roundedPath, linePath } = require("../docs/_assets/transport/geometry.js");

test("route corners remain rounded after collinear sampling and in reverse", () => {
  const points = [[0,0],[10,0],[20,0],[30,0],[40,0],[40,10],[40,20],[40,30],[40,40]];
  assert.equal(roundedPath(points), "M 0 0 L 20 0 Q 40 0 40 20 L 40 40");
  assert.equal(roundedPath([...points].reverse()), "M 40 40 L 40 20 Q 40 0 20 0 L 0 0");
  assert.equal(roundedPath([[0,0],[0,0],[10,0]]), "M 0 0 L 10 0");
  assert.equal(roundedPath([]), "");
  assert.equal(linePath([[0,0],[40,0],[40,40]]), "M 0 0 L 40 0 L 40 40");
});
const sourceNetwork = require("../docs/_assets/transport/network.json");
// Routing fixtures use the requested baseline even if the editable CSV changes.
const network = {
  ...sourceNetwork,
  edges: sourceNetwork.edges.map((edge) => ({
    ...edge,
    seconds: sourceNetwork.defaults[edge.mode],
  })),
};

test("the source network contains operating rail, metro and tram services only", () => {
  assert.equal(R.validate(network), true);
  assert.equal(network.stations.length, 60);
  assert.equal(network.lines.length, 10);
  assert.equal(network.edges.length, 104);
  const operating = new Set(network.stations.map((s) => s.nodeId));
  for (const id of network.planned.nodeIds) assert(!operating.has(id));
  assert(
    network.lines.some(
      (l) => l.mode === "tram" && l.stops.includes("chertanovo"),
    ),
  );
  assert(
    !network.edges.some((e) => e.id.includes("peski") && e.id.includes("alpy")),
    "The planned BKL connection must not be invented",
  );
});

test("travel times include both intermodal transfers and prefer faster metro", () => {
  const route = R.findRoute(network, "kariernaya", "zhuzhmy");
  assert.equal(route.seconds, 160);
  assert.equal(route.transfers, 2);
  assert.equal(route.rides, 5);
  assert.equal(
    R.findRoute(network, "kariernaya", "zhuzhmy", { modes: ["rail"] }).seconds,
    420,
  );
  assert.equal(R.findRoute(network, "letnyaya", "snezhnaya").seconds, 180);
  assert.equal(R.findRoute(network, "chertanovo", "novorudnaya").seconds, 120);
  assert.equal(R.findRoute(network, "vermeer", "central").seconds, 30);
  assert.equal(R.findRoute(network, "losiny", "keramicheskaya").seconds, 120);
});

test("line changes within the central station have a transfer cost", () => {
  const route = R.findRoute(network, "mayakovskaya", "letnyaya", {
    modes: ["rail"],
  });
  assert.equal(route.seconds, 150);
  assert.equal(route.transfers, 1);
  assert.equal(route.steps[1].mode, "transfer");
  assert.equal(route.steps[1].seconds, 30);
});

test("unavailable modes, unknown stations and identical endpoints", () => {
  assert.equal(
    R.findRoute(network, "chertanovo", "vermeer", { modes: ["rail", "metro"] }),
    null,
  );
  assert.equal(
    R.findRoute(network, "kariernaya", "zhuzhmy", { modes: [] }),
    null,
  );
  assert.equal(R.findRoute(network, "not-a-station", "vermeer"), null);
  assert.equal(R.findRoute(network, "vermeer", "vermeer").seconds, 0);
  assert.deepEqual(R.findRoute(network, "vermeer", "vermeer").steps, []);
});

test("editing one segment recalculates the path rather than adding a fixed correction", () => {
  const id = "metro-orange:kariernaya-metro:mezhdurechye-metro";
  const route = R.findRoute(network, "kariernaya", "zhuzhmy", {
    overrides: { [id]: 200 },
  });
  assert.equal(route.seconds, 260);
  assert(!route.steps.some((e) => e.id === id));
  const overrides = Object.fromEntries(
    network.edges.filter((e) => e.mode === "metro").map((e) => [e.id, 5]),
  );
  assert.equal(
    R.findRoute(network, "kariernaya", "zhuzhmy", { overrides }).seconds,
    85,
  );
});

test("bad stored values are ignored, and zero-second transfers are safe", () => {
  const ride = network.edges.find((e) => e.mode === "rail"),
    transfer = network.edges.find((e) => e.mode === "transfer");
  assert.deepEqual(
    R.sanitizeOverrides(network, {
      [ride.id]: -1,
      [transfer.id]: 0,
      unknown: 12,
    }),
    { [transfer.id]: 0 },
  );
  assert.deepEqual(
    R.sanitizeOverrides(network, { [ride.id]: 0, [transfer.id]: Infinity }),
    {},
  );
  assert.deepEqual(R.sanitizeOverrides(network, { [ride.id]: 2.5 }), {});
  const overrides = Object.fromEntries(
    network.edges.filter((e) => e.mode === "transfer").map((e) => [e.id, 0]),
  );
  const route = R.findRoute(network, "vermeer", "snezhnaya", { overrides });
  assert(route && Number.isFinite(route.seconds));
  assert(route.steps.length < network.platforms.length);
});

for (const [label, datasetNetwork] of [["baseline", network], ["measured", sourceNetwork]])
test(`all 3600 ${label} station pairs agree with an independent all-pairs time calculation`, () => {
  const network = datasetNetwork;
  const ids = network.platforms.map((p) => p.id),
    index = new Map(ids.map((id, i) => [id, i]));
  const distances = ids.map((_, i) =>
    ids.map((__, j) => (i === j ? 0 : Infinity)),
  );
  for (const edge of network.edges) {
    const a = index.get(edge.from),
      b = index.get(edge.to);
    distances[a][b] = Math.min(distances[a][b], edge.seconds);
    distances[b][a] = distances[a][b];
  }
  for (let k = 0; k < ids.length; k++)
    for (let i = 0; i < ids.length; i++)
      for (let j = 0; j < ids.length; j++)
        distances[i][j] = Math.min(
          distances[i][j],
          distances[i][k] + distances[k][j],
        );
  const platforms = (station) =>
    network.platforms
      .filter((p) => p.station === station)
      .map((p) => index.get(p.id));
  for (const from of network.stations)
    for (const to of network.stations) {
      const expected = Math.min(
        ...platforms(from.id).flatMap((a) =>
          platforms(to.id).map((b) => distances[a][b]),
        ),
      );
      const route = R.findRoute(network, from.id, to.id);
      assert(route, `${from.id} to ${to.id} should be reachable`);
      assert.equal(route.seconds, expected, `${from.id} to ${to.id}`);
      assert.equal(
        route.seconds,
        route.steps.reduce((sum, e) => sum + e.seconds, 0),
      );
      for (let i = 1; i < route.steps.length; i++)
        assert.equal(route.steps[i - 1].to, route.steps[i].from);
    }
});

test("the editable source CSV covers every timed connection", () => {
  const csv = fs
    .readFileSync(path.join(__dirname, "../site/transport/times.csv"), "utf8")
    .trim()
    .split(/\r?\n/);
  assert.equal(csv.length, network.edges.length + 1);
  assert.equal(csv[0], "id;from;to;line;type;seconds");
  const rows = new Map(
    csv.slice(1).map((row) => {
      const parts = row.split(";");
      return [parts[0], Number(parts.at(-1))];
    }),
  );
  for (const edge of sourceNetwork.edges)
    assert.equal(rows.get(edge.id), edge.seconds);
});
