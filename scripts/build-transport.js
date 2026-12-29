const fs = require("node:fs");
const path = require("node:path");
const {
  validate,
  validSeconds,
} = require("../docs/_assets/transport/router.js");

const root = path.resolve(__dirname, "..");
const read = (file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const source = read("site/transport/network-source.json");
const figma = read("site/transport/figma-source.json");
const nodes = new Map(figma.nodes.map((n) => [n.id, n]));
const round = (value) => Math.round(value * 10) / 10;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

// Export bounds include asymmetric stroke/filter padding. Align the first
// exported centreline point with its Figma point instead of centring the image.
const assetCache = new Map();
function assetInfo(n) {
  const name = figma.assets[n.id];
  if (!name) return null;
  if (assetCache.has(n.id)) return assetCache.get(n.id);
  const content = fs.readFileSync(path.join(root, "docs/_assets/transport/figma", name), "utf8");
  const width = Number(content.match(/\bwidth="([\d.]+)"/)[1]);
  const height = Number(content.match(/\bheight="([\d.]+)"/)[1]);
  const stroked = (content.match(/<path\b[^>]*>/g) || []).find((tag) => /\bstroke="/.test(tag));
  const data = n.paths?.length && n.stroke?.length ? stroked?.match(/\bd="([^"]+)"/)?.[1] : null;
  const first = (d) => d?.match(/M\s*([-\d.e+]+)[ ,]+([-\d.e+]+)/i)?.slice(1).map(Number);
  const exported = first(data), original = first(n.paths?.[0]?.data);
  const padding = [width - n.width, height - n.height];
  const candidate = exported && original ? exported.map((v, i) => v - original[i]) : null;
  // Some exports reverse the path. Its new starting vertex is then not a
  // translation of the Figma start; never mistake the full line for padding.
  const offset = candidate?.every((v, i) => v >= -0.01 && v <= padding[i] + 0.01)
    ? candidate : padding.map((v) => v / 2);
  const info = { width, height, offset, data };
  assetCache.set(n.id, info);
  return info;
}

const stations = source.stations.map(([id, name, nodeId, mode, x, y]) => {
  const n = nodeId ? nodes.get(nodeId) : null;
  if (nodeId && !n) throw new Error(`Figma station ${nodeId} is missing`);
  const box = n?.bounds;
  const t = n?.transform || [[1, 0, x], [0, 1, y]];
  const width = n?.width || 53, height = n?.height || 53;
  const weight = n?.strokeWeight || (mode === "metro" ? 1 : 9);
  return {
    id,
    name,
    nodeId,
    mode,
    status: source.stationStates?.[id] || "active",
    hidden: source.hiddenStations?.includes(id) || false,
    x: x ?? round(box.x + box.width / 2),
    y: y ?? round(box.y + box.height / 2),
    symbol: source.stationSymbols?.[id] || {
      width, height, strokeWidth: weight,
      radius: n?.type === "ELLIPSE" ? width / 2 : n?.cornerRadius ?? width / 2,
      matrix: [t[0][0], t[1][0], t[0][1], t[1][1], t[0][2], t[1][2]],
    },
    lines: [],
  };
});
const stationById = new Map(stations.map((s) => [s.id, s]));
const lines = source.lines;
const platforms = [];
for (const line of lines) {
  const stops = [...new Set([...line.stops, ...(line.branches || []).flat()])];
  for (const id of stops) {
    const station = stationById.get(id);
    if (!station) throw new Error(`Unknown station ${id}`);
    station.lines.push(line.id);
    platforms.push({ id: `${line.id}@${id}`, station: id, line: line.id, status: station.status });
  }
}
const platformById = new Map(platforms.map((p) => [p.id, p]));

// Sample the rendered SVG curves for the route overlay, including exported
// corner radii. Keep the artwork and overlay in the same coordinate system.
function sample(n) {
  const result = [];
  const asset = assetInfo(n);
  const vectors = asset?.data ? [{ data: asset.data }] : n.paths || [];
  const offset = asset?.data ? asset.offset : [0, 0];
  const transform = (p) => [
    n.transform[0][0] * (p[0] - offset[0]) + n.transform[0][1] * (p[1] - offset[1]) + n.transform[0][2],
    n.transform[1][0] * (p[0] - offset[0]) + n.transform[1][1] * (p[1] - offset[1]) + n.transform[1][2],
  ];
  for (const vector of vectors) {
    const tokens =
      vector.data.match(/[MLCHVZ]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi) || [];
    let i = 0,
      current = [0, 0];
    const pair = () => [Number(tokens[i++]), Number(tokens[i++])];
    while (i < tokens.length) {
      const command = tokens[i++];
      if (command === "M") {
        current = pair();
        result.push(transform(current));
      } else if (["L", "H", "V"].includes(command)) {
        const next = command === "H" ? [Number(tokens[i++]), current[1]] : command === "V" ? [current[0], Number(tokens[i++])] : pair(),
          count = Math.max(1, Math.ceil(distance(current, next) / 10));
        for (let j = 1; j <= count; j++)
          result.push(
            transform([
              current[0] + ((next[0] - current[0]) * j) / count,
              current[1] + ((next[1] - current[1]) * j) / count,
            ]),
          );
        current = next;
      } else if (command === "C") {
        const p1 = pair(),
          p2 = pair(),
          p3 = pair();
        const count = Math.max(
          12,
          Math.ceil(
            (distance(current, p1) + distance(p1, p2) + distance(p2, p3)) / 10,
          ),
        );
        for (let j = 1; j <= count; j++) {
          const t = j / count,
            u = 1 - t;
          result.push(
            transform([
              u ** 3 * current[0] +
                3 * u ** 2 * t * p1[0] +
                3 * u * t ** 2 * p2[0] +
                t ** 3 * p3[0],
              u ** 3 * current[1] +
                3 * u ** 2 * t * p1[1] +
                3 * u * t ** 2 * p2[1] +
                t ** 3 * p3[1],
            ]),
          );
        }
        current = p3;
      } else if (command !== "Z")
        throw new Error(`Unsupported Figma path command ${command}`);
    }
  }
  return result;
}
function geometryGraph(line) {
  const points = [],
    groups = [],
    adjacency = [];
  for (const id of line.geometry) {
    const n = nodes.get(id);
    if (!n) throw new Error(`Missing line geometry ${id}`);
    const samples = sample(n),
      ids = [];
    for (const point of samples) {
      ids.push(points.length);
      points.push(point);
      adjacency.push([]);
    }
    groups.push(ids);
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1],
        b = ids[i],
        weight = distance(points[a], points[b]);
      adjacency[a].push([b, weight]);
      adjacency[b].push([a, weight]);
    }
  }
  for (let g = 0; g < groups.length; g++)
    for (let h = g + 1; h < groups.length; h++) {
      for (const a of groups[g])
        for (const b of groups[h]) {
          const weight = distance(points[a], points[b]);
          if (weight <= (line.geometryJoinDistance || 40)) {
            adjacency[a].push([b, weight]);
            adjacency[b].push([a, weight]);
          }
        }
    }
  return { points, adjacency };
}
const geometryGraphs = new Map(lines.map((l) => [l.id, geometryGraph(l)]));
function edgeGeometry(line, from, to) {
  const { points, adjacency } = geometryGraphs.get(line.id);
  const nearest = (station) =>
    points.reduce(
      (best, p, i) =>
        distance(p, [station.x, station.y]) <
        distance(points[best], [station.x, station.y])
          ? i
          : best,
      0,
    );
  const start = nearest(from),
    end = nearest(to),
    scores = new Map([[start, 0]]),
    previous = new Map(),
    done = new Set();
  while (true) {
    let current = null;
    for (const [id, value] of scores)
      if (!done.has(id) && (current === null || value < scores.get(current)))
        current = id;
    if (current === null)
      throw new Error(
        `Disconnected drawing for ${line.id}: ${from.id} — ${to.id}`,
      );
    if (current === end) break;
    done.add(current);
    for (const [next, weight] of adjacency[current])
      if (
        !scores.has(next) ||
        scores.get(current) + weight < scores.get(next)
      ) {
        scores.set(next, scores.get(current) + weight);
        previous.set(next, current);
      }
  }
  const route = [points[end]];
  for (let id = end; previous.has(id);) {
    id = previous.get(id);
    route.push(points[id]);
  }
  return [[from.x, from.y], ...route.reverse(), [to.x, to.y]].map((p) =>
    p.map(round),
  );
}
const edges = [];
for (const line of lines) {
  const pairs = line.stops
    .slice(1)
    .map((id, i) => [line.stops[i], id])
    .concat(line.branches || []);
  for (const [a, b] of pairs)
    edges.push({
      id: `${line.id}:${a}:${b}`,
      from: `${line.id}@${a}`,
      to: `${line.id}@${b}`,
      line: line.id,
      mode: line.mode,
      seconds: source.defaults[line.mode],
      status: source.edgeStates?.[`${line.id}:${a}:${b}`] ||
        [stationById.get(a), stationById.get(b)].find((s) => s.status !== "active")?.status || "active",
      geometry: source.edgeStates?.[`${line.id}:${a}:${b}`] === "superseded"
        ? [[stationById.get(a).x, stationById.get(a).y], [stationById.get(b).x, stationById.get(b).y]]
        : edgeGeometry(line, stationById.get(a), stationById.get(b)),
    });
}
const transferPairs = new Set();
function connectPlatforms(ids) {
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const [from, to] = [ids[i], ids[j]].sort(),
        key = `${from}:${to}`;
      if (transferPairs.has(key)) continue;
      transferPairs.add(key);
      const a = stationById.get(platformById.get(from).station),
        b = stationById.get(platformById.get(to).station);
      edges.push({
        id: `transfer:${key}`,
        from,
        to,
        mode: "transfer",
        status: [a, b].find((s) => s.status !== "active")?.status || "active",
        seconds: source.defaults.transfer,
        geometry: [
          [a.x, a.y],
          [b.x, b.y],
        ],
      });
    }
}
stations.forEach((s) =>
  connectPlatforms(
    platforms.filter((p) => p.station === s.id).map((p) => p.id),
  ),
);
source.transferGroups.forEach((group) =>
  connectPlatforms(
    platforms.filter((p) => group.includes(p.station)).map((p) => p.id),
  ),
);

const csvFile = path.join(root, "site/transport/times.csv");
function parseCSV(text) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ";" && !quoted) {
      row.push(field);
      field = "";
    } else if (c === "\n" && !quoted) {
      row.push(field.replace(/\r$/, ""));
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Unclosed quote in timing CSV");
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    if (row.some(Boolean)) rows.push(row);
  }
  return rows;
}
if (fs.existsSync(csvFile)) {
  const text = fs.readFileSync(csvFile, "utf8").replace(/^\uFEFF/, "");
  const parsed = parseCSV(text),
    rows = parsed.slice(1),
    seen = new Set();
  if (parsed[0]?.join(";") !== "id;from;to;line;type;seconds")
    throw new Error("Invalid timing table header");
  const edgeMap = new Map(edges.map((e) => [e.id, e]));
  for (const columns of rows) {
    const edge = edgeMap.get(columns[0]),
      seconds = Number(columns.at(-1));
    if (columns.length !== 6 || !columns.at(-1).trim() || !edge || seen.has(edge.id) || !validSeconds(seconds, edge.mode))
      throw new Error(`Invalid timing table row: ${columns[0]}`);
    edge.seconds = seconds;
    seen.add(edge.id);
  }
  if (seen.size !== edges.length && !process.argv.includes("--sync-times"))
    throw new Error("Timing table must contain every edge exactly once");
}
const label = (platformId) => {
  const platform = platformById.get(platformId),
    station = stationById.get(platform.station),
    line = lines.find((l) => l.id === platform.line);
  return `${station.name} (${line.name}, ${line.mode})`;
};
const csv =
  [
    "id;from;to;line;type;seconds",
    ...edges.map((e) =>
      [
        e.id,
        label(e.from),
        label(e.to),
        e.line || "Переход",
        e.mode,
        e.seconds,
      ].join(";"),
    ),
  ].join("\n") + "\n";
if (!fs.existsSync(csvFile) || process.argv.includes("--sync-times")) fs.writeFileSync(csvFile, csv);
const network = {
  version: source.version,
  source: source.source,
  date: source.date,
  defaults: source.defaults,
  viewBox: figma.viewBox,
  stations,
  platforms,
  lines: lines.map(({ geometry, ...line }) => line),
  edges,
  notes: source.notes,
  planned: source.planned,
};
validate(network);
const target = path.join(root, "docs/_assets/transport");
fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, "network.json"), JSON.stringify(network));
fs.writeFileSync(path.join(target, "times.csv"), "\uFEFF" + csv);

function renderNode(n) {
  const id = `figma-${n.id.replace(":", "-")}`,
    asset = figma.assets[n.id];
  if (asset) {
    const { width, height, offset } = assetInfo(n);
    if (!width || !height) throw new Error(`Empty SVG asset ${asset}`);
    const t = n.transform,
      matrix = `${t[0][0]} ${t[1][0]} ${t[0][1]} ${t[1][1]} ${t[0][2]} ${t[1][2]}`;
    return `<image id="${id}" data-figma-node="${n.id}" transform="matrix(${matrix})" x="${-offset[0]}" y="${-offset[1]}" width="${width}" height="${height}" href="../_assets/transport/figma/${asset}"/>`;
  }
  if (n.type === "TEXT") {
    const anchor =
        n.align === "CENTER" ? "middle" : n.align === "RIGHT" ? "end" : "start",
      x =
        anchor === "middle"
          ? n.x + n.width / 2
          : anchor === "end"
            ? n.x + n.width
            : n.x;
    const localX = x - n.x,
      t = n.transform,
      matrix = `${t[0][0]} ${t[1][0]} ${t[0][1]} ${t[1][1]} ${t[0][2]} ${t[1][2]}`;
    return `<text id="${id}" transform="matrix(${matrix})" x="${localX}" y="3" dominant-baseline="hanging" text-anchor="${anchor}" fill="${n.fill[0] || "#fff"}" font-size="${n.fontSize}" font-weight="500">${n.text
      .toLocaleUpperCase("ru")
      .split("\n")
      .map(
        (s, i) =>
          `<tspan x="${localX}" dy="${i ? n.fontSize * 1.2 : 0}">${escape(s)}</tspan>`,
      )
      .join("")}</text>`;
  }
  if (n.type === "RECTANGLE" || n.type === "ELLIPSE") {
    const weight = n.stroke.length ? n.strokeWeight || 0 : 0,
      inset = weight / 2;
    return `<rect id="${id}" x="${n.x + inset}" y="${n.y + inset}" width="${Math.max(0, n.width - weight)}" height="${Math.max(0, n.height - weight)}" rx="${Math.max(0, (n.type === "ELLIPSE" ? n.width / 2 : n.cornerRadius || 0) - inset)}" fill="${n.fill[0] || "none"}" stroke="${n.stroke[0] || "none"}" stroke-width="${weight}"/>`;
  }
  throw new Error(`Map layer ${n.id} has no asset or renderer`);
}
const art = figma.nodes.map(renderNode).join("\n");
const markers = stations
  .filter((s) => !s.hidden)
  .map((s) => {
    const a = s.symbol, selectionStroke = 2, inset = selectionStroke / 2;
    const scale = Math.min(a.width, a.height) < 35 && (s.mode === "metro" || s.lines.includes("tram-purple")) ? 1.4 : 1;
    const m = [...a.matrix]; m[4] -= s.x; m[5] -= s.y;
    const cx = m[0] * a.width / 2 + m[2] * a.height / 2 + m[4];
    const cy = m[1] * a.width / 2 + m[3] * a.height / 2 + m[5];
    const selectionTransform = `matrix(${m.join(" ")}) translate(${a.width / 2} ${a.height / 2}) scale(${scale}) translate(${-a.width / 2} ${-a.height / 2})`;
    return `<g class="station-hit${scale > 1 ? " small-endpoint" : ""}${s.status !== "active" ? " is-inactive" : ""}" data-station="${s.id}" tabindex="0" role="button" aria-label="${escape(s.name + " — " + { rail: "ЖД", metro: "метро", tram: "трамвай" }[s.mode])}" transform="translate(${s.x} ${s.y})"><title>${escape(s.name)}</title><circle class="station-target" r="${s.mode === "metro" || s.id.endsWith("-mkl") ? 14 : 26}"/><rect class="station-selection" transform="${selectionTransform}" x="${inset}" y="${inset}" width="${a.width - selectionStroke}" height="${a.height - selectionStroke}" rx="${Math.max(0, a.radius - inset)}" style="--station-stroke:${selectionStroke}px"/><text class="station-letter" x="${cx}" y="${cy}" style="font-size:${Math.min(a.width, a.height) * 0.48 * scale}px" text-anchor="middle" dominant-baseline="central"></text></g>`;
  })
  .join("\n");
const svg = `<svg id="transport-map" viewBox="${figma.viewBox.join(" ")}" xmlns="http://www.w3.org/2000/svg" aria-label="Транспортная схема сервера" tabindex="0"><g id="map-art" aria-hidden="true">${art}</g><g id="route-overlay" aria-hidden="true"></g><g id="station-markers">${markers}</g></svg>`;
const template = fs.readFileSync(
  path.join(root, "site/transport/index.html"),
  "utf8",
);
if (!template.includes("<!-- TRANSPORT_MAP -->"))
  throw new Error("Missing transport map slot");
const output = path.join(root, "docs-html/ru/transport-map.html");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, template.replace("<!-- TRANSPORT_MAP -->", svg));
for (const file of ["network.json", "times.csv"])
  fs.copyFileSync(
    path.join(target, file),
    path.join(root, "docs-html/_assets/transport", file),
  );
console.log(
  `Transport: ${stations.length} stations, ${lines.length} services, ${edges.length} timed connections, original Figma SVG layers.`,
);
