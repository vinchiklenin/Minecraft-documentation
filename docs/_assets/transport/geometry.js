(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TransportGeometry = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Figma exposes sharp vertex paths even when the rendered vector has rounded
  // corners. Remove collinear samples before rounding those vertices.
  function roundedPath(input, radius = 40) {
    const points = [];
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (const point of input) {
      if (points.length && distance(points.at(-1), point) < 0.15) continue;
      while (points.length >= 2) {
        const a = points.at(-2), b = points.at(-1);
        const length = distance(a, point);
        const offset = Math.abs((b[0]-a[0])*(point[1]-a[1])-(b[1]-a[1])*(point[0]-a[0])) / (length || 1);
        const forward = (b[0]-a[0])*(point[0]-b[0])+(b[1]-a[1])*(point[1]-b[1]);
        if (offset > 0.15 || forward < 0) break;
        points.pop();
      }
      points.push(point);
    }
    if (!points.length) return "";
    const pair = p => p.map(value => Number(value.toFixed(3))).join(" ");
    let d = `M ${pair(points[0])}`;
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i-1], b = points[i], c = points[i+1];
      const before = distance(a,b), after = distance(b,c);
      const cosine = ((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])) / (before*after);
      if (cosine > 0.995 || cosine < -0.995) { d += ` L ${pair(b)}`; continue; }
      const cut = Math.min(radius, before/2, after/2);
      const start = b.map((value,j) => value + (a[j]-value)*cut/before);
      const end = b.map((value,j) => value + (c[j]-value)*cut/after);
      d += ` L ${pair(start)} Q ${pair(b)} ${pair(end)}`;
    }
    if (points.length > 1) d += ` L ${pair(points.at(-1))}`;
    return d;
  }
  function linePath(points) {
    return points.map((point, index) => `${index ? "L" : "M"} ${point.join(" ")}`).join(" ");
  }
  return { roundedPath, linePath };
});
