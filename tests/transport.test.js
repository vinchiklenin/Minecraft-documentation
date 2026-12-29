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
test("route geometry follows the authored 90-unit green bend rather than a sharp Figma vertex", () => {
  const edge = sourceNetwork.edges.find((e) => e.id === "rail-green:beregovaya:zhuzhikovskaya");
  const distanceFromRawCorner = Math.min(...edge.geometry.map(([x, y]) => Math.hypot(x - 1031, y - 643.5)));
  assert(distanceFromRawCorner > 36 && distanceFromRawCorner < 39);
  const orange = sourceNetwork.edges.find((e) => e.id === "metro-orange:uralskaya-metro:isetskaya-metro");
  assert(orange.geometry.every(([x, y]) => x > 1900 && y > 1800), "Reversed SVG exports must keep their actual placement");
});

test("station symbols retain original sizes, rotated interchange shapes and central circles", () => {
  const symbol = (id) => sourceNetwork.stations.find((s) => s.id === id).symbol;
  assert.equal(symbol("okrainnaya").width, 76);
  assert.equal(symbol("okrainnaya").height, 53);
  assert(Math.abs(symbol("okrainnaya").matrix[0] + Math.SQRT1_2) < 0.00001);
  assert.equal(symbol("central").radius, 56.5);
  assert.equal(symbol("central").width, 113);
  assert.equal(symbol("chertanovo").width, 27);
  assert.equal(symbol("zhuzhikovskaya").width, 53);
  for (const station of sourceNetwork.stations) {
    const a = station.symbol;
    assert(a.width > a.strokeWidth && a.height > a.strokeWidth, station.id);
    assert(a.matrix.every(Number.isFinite), station.id);
  }
});
// Routing fixtures use the requested baseline even if the editable CSV changes.
const network = {
  ...sourceNetwork,
  edges: sourceNetwork.edges.map((edge) => ({
    ...edge,
    seconds: sourceNetwork.defaults[edge.mode],
  })),
};

test("the updated scheme retains closed connections and classifies MKL as rail", () => {
  assert.equal(R.validate(network), true);
  assert.equal(network.version, "figma-2.2-2026-11-27");
  assert.equal(network.stations.length, 78);
  assert.equal(network.lines.length, 10);
  assert.equal(network.edges.length, 128);
  const mkl = network.lines.find((l) => l.id === "tram-purple");
  assert.equal(mkl.mode, "rail");
  assert.equal(mkl.name, "МКЛ");
  assert.equal(mkl.color, "#e65199");
  assert(network.edges.some((e) => e.id === "rail-green:okeaniya:losiny" && e.status === "superseded"));
});

test("new measured connections and the Peski interchange use supplied times", () => {
  const edge = (id) => sourceNetwork.edges.find((e) => e.id === id);
  for (const [id, seconds] of Object.entries({
    "rail-red:alpy:yogo":28,"rail-red:yogo:trilesye":39,
    "rail-red:trilesye:op-1610":38,"rail-red:op-1610:op-1930":35,
    "rail-red:op-1930:pelikan":48,"rail-red:pelikan:peski":58,
    "rail-green:dalekie:oazis":34,"rail-green:oazis:korallovaya":26,
    "transfer:rail-green@peski:rail-red@peski":14,
    "tram-purple:okrainnaya:novorudnaya":34,
    "tram-purple:novorudnaya:ozerki":25,"tram-purple:ozerki:chertanovo":28,
  })) assert.equal(edge(id).seconds, seconds, id);
  assert.equal(R.findRoute(sourceNetwork, "alpy", "peski", {modes:["rail"]}).seconds, 246);
  const route = R.findRoute(sourceNetwork, "pelikan", "trostnikovaya", {modes:["rail"]});
  assert(route.steps.some((e) => e.id === "transfer:rail-green@peski:rail-red@peski" && e.seconds === 14));
  const oasis = R.findRoute(sourceNetwork, "dalekie", "korallovaya", {modes:["rail"]});
  assert.equal(oasis.seconds, 60);
  assert.equal(oasis.rides, 2);
});

test("project and reconstruction block endpoints and intermediate travel, not adjacent metro", () => {
  for (const station of network.stations.filter((s) => s.status !== "active")) {
    assert.equal(R.findRoute(network, station.id, "central"), null, station.id);
    assert.equal(R.findRoute(network, "central", station.id), null, station.id);
    assert.equal(R.findRoute(network, station.id, station.id), null, station.id);
  }
  assert(R.findRoute(network, "central-metro", "keramicheskaya-metro"));
  assert(R.findRoute(network, "central-metro", "okeaniya-metro"));
  assert(R.findRoute(network, "okeaniya", "beregovaya"));
  const closed = network.edges.filter((e) => e.status !== "active");
  assert(closed.length > 0);
  assert(closed.every((e) => Number.isInteger(e.seconds)));
  const synthetic = { ...network, edges: network.edges.map((e) => ({ ...e, status: "project" })) };
  assert.equal(R.findRoute(synthetic, "central", "letnyaya"), null);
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
  assert.equal(R.findRoute(network, "vermeer", "central"), null);
  assert.equal(R.findRoute(network, "losiny", "keramicheskaya"), null);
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

test("mode filters exclude rides but preserve walking transfers from and to other modes", () => {
  const metro = R.findRoute(network, "kariernaya", "zhuzhmy", { modes: ["metro"] });
  assert(metro);
  assert.equal(metro.seconds, 160);
  assert.equal(metro.steps[0].mode, "transfer");
  assert.equal(metro.steps.at(-1).mode, "transfer");
  assert(metro.steps.every((e) => ["transfer", "metro"].includes(e.mode)));
  const rail = R.findRoute(network, "kariernaya-metro", "zhuzhmy-metro", { modes: ["rail"] });
  assert(rail);
  assert.equal(rail.seconds, 480);
  assert(rail.steps.every((e) => ["transfer", "rail"].includes(e.mode)));
  assert.equal(R.findRoute(network, "karier", "zhuzhmy", { modes: ["metro"] }), null);
  assert.equal(R.findRoute(network, "chertanovo", "okrainnaya", { modes: ["metro"] }), null);
  assert.equal(R.findRoute(network, "keramicheskaya", "zhuzhmy", { modes: ["metro"] }), null);
  const reverse = R.findRoute(network, "zhuzhmy", "kariernaya", { modes: ["metro"] });
  assert.equal(reverse.seconds, metro.seconds);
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
  assert.equal(R.findRoute(network, "central", "central").seconds, 0);
  assert.deepEqual(R.findRoute(network, "central", "central").steps, []);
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
  const route = R.findRoute(network, "central", "snezhnaya", { overrides });
  assert(route && Number.isFinite(route.seconds));
  assert(route.steps.length < network.platforms.length);
});

for (const [label, datasetNetwork] of [["baseline", network], ["measured", sourceNetwork]])
test(`all ${label} station pairs agree with an independent all-pairs time calculation`, () => {
  const network = datasetNetwork;
  const activePlatforms = network.platforms.filter((p) => p.status === "active"),
    ids = activePlatforms.map((p) => p.id),
    index = new Map(ids.map((id, i) => [id, i]));
  const distances = ids.map((_, i) =>
    ids.map((__, j) => (i === j ? 0 : Infinity)),
  );
  for (const edge of network.edges) {
    if (edge.status !== "active" || !index.has(edge.from) || !index.has(edge.to)) continue;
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
    activePlatforms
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
      if (!Number.isFinite(expected)) {
        assert.equal(route, null, `${from.id} to ${to.id} must be closed`);
        continue;
      }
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
