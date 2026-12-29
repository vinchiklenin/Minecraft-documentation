(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TransportRouter = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const MODES = {
    rail: "ЖД",
    metro: "Метро",
    tram: "Трамвай",
    transfer: "Пересадка",
  };
  const validSeconds = (value, mode) =>
    Number.isInteger(value) &&
    value >= (mode === "transfer" ? 0 : 1) &&
    value <= 3600;
  const isActive = (item) => !item.status || item.status === "active";
  const normalize = (text) =>
    String(text).toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
  const formatTime = (seconds) => {
    const minutes = Math.floor(seconds / 60),
      remainder = seconds % 60;
    return minutes
      ? `${minutes} мин${remainder ? ` ${remainder} с` : ""}`
      : `${remainder} с`;
  };
  function validate(network) {
    for (const item of [...network.stations, ...network.platforms, ...network.edges])
      if (item.status && !["active", "project", "reconstruction", "superseded"].includes(item.status))
        throw new Error(`Неизвестный статус ${item.id}`);
    const stations = new Set(network.stations.map((s) => s.id));
    const platforms = new Set(network.platforms.map((p) => p.id));
    const lines = new Set(network.lines.map((l) => l.id));
    const edgeIds = new Set();
    if (
      stations.size !== network.stations.length ||
      platforms.size !== network.platforms.length
    )
      throw new Error("Повторяются идентификаторы станций");
    network.platforms.forEach((p) => {
      if (!stations.has(p.station) || !lines.has(p.line))
        throw new Error("Неизвестная платформа");
    });
    network.edges.forEach((e) => {
      if (
        edgeIds.has(e.id) ||
        !platforms.has(e.from) ||
        !platforms.has(e.to) ||
        !validSeconds(e.seconds, e.mode) ||
        e.from === e.to
      )
        throw new Error(`Некорректный перегон ${e.id}`);
      edgeIds.add(e.id);
    });
    return true;
  }
  function sanitizeOverrides(network, supplied) {
    const result = {};
    if (!supplied || typeof supplied !== "object" || Array.isArray(supplied))
      return result;
    for (const edge of network.edges)
      if (
        Object.hasOwn(supplied, edge.id) &&
        validSeconds(supplied[edge.id], edge.mode)
      )
        result[edge.id] = supplied[edge.id];
    return result;
  }
  function findRoute(
    network,
    from,
    to,
    { modes = ["rail", "metro", "tram"], overrides = {} } = {},
  ) {
    const allowed = new Set(modes);
    const stationById = new Map(network.stations.map((s) => [s.id, s]));
    if (!stationById.has(from) || !stationById.has(to)) return null;
    if (!isActive(stationById.get(from)) || !isActive(stationById.get(to))) return null;
    const lineById = new Map(network.lines.map((l) => [l.id, l]));
    // Mode filters apply to rides. Keep active platforms so passengers can
    // walk through an interchange even when that platform's mode is disabled.
    const usable = network.platforms.filter((p) =>
      isActive(p) && isActive(stationById.get(p.station)) &&
      isActive(lineById.get(p.line)),
    );
    if (from === to && usable.some((p) => p.station === from))
      return {
        from,
        to,
        seconds: 0,
        transfers: 0,
        rides: 0,
        steps: [],
        platforms: [],
      };
    const usableIds = new Set(usable.map((p) => p.id));
    const starts = usable.filter((p) => p.station === from),
      ends = new Set(usable.filter((p) => p.station === to).map((p) => p.id));
    if (!starts.length || !ends.size) return null;
    const adjacency = new Map(usable.map((p) => [p.id, []]));
    const times = sanitizeOverrides(network, overrides);
    for (const edge of network.edges) {
      if (
        !isActive(edge) ||
        !usableIds.has(edge.from) ||
        !usableIds.has(edge.to) ||
        (edge.mode !== "transfer" && !allowed.has(edge.mode))
      )
        continue;
      const seconds = times[edge.id] ?? edge.seconds;
      adjacency.get(edge.from).push({ to: edge.to, edge, seconds });
      adjacency.get(edge.to).push({ to: edge.from, edge, seconds });
    }
    const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    const distances = new Map(starts.map((p) => [p.id, [0, 0, 0]])),
      previous = new Map(),
      settled = new Set();
    let finish = null;
    while (true) {
      let current = null;
      for (const [id, score] of distances)
        if (
          !settled.has(id) &&
          (current === null || compare(score, distances.get(current)) < 0)
        )
          current = id;
      if (current === null) break;
      if (ends.has(current)) {
        finish = current;
        break;
      }
      settled.add(current);
      for (const item of adjacency.get(current)) {
        const score = distances.get(current);
        const next = [
          score[0] + item.seconds,
          score[1] + Number(item.edge.mode === "transfer"),
          score[2] + 1,
        ];
        if (
          !distances.has(item.to) ||
          compare(next, distances.get(item.to)) < 0
        ) {
          distances.set(item.to, next);
          previous.set(item.to, {
            from: current,
            edge: item.edge,
            seconds: item.seconds,
          });
        }
      }
    }
    if (finish === null) return null;
    const steps = [],
      platformPath = [finish];
    for (let cursor = finish; previous.has(cursor);) {
      const item = previous.get(cursor);
      steps.push({
        ...item.edge,
        from: item.from,
        to: cursor,
        seconds: item.seconds,
      });
      cursor = item.from;
      platformPath.push(cursor);
    }
    steps.reverse();
    platformPath.reverse();
    return {
      from,
      to,
      seconds: distances.get(finish)[0],
      transfers: distances.get(finish)[1],
      rides: steps.filter((s) => s.mode !== "transfer").length,
      steps,
      platforms: platformPath,
    };
  }
  return {
    MODES,
    isActive,
    normalize,
    formatTime,
    validSeconds,
    validate,
    sanitizeOverrides,
    findRoute,
  };
});
