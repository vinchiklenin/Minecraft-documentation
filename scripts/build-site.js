const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "docs-html");
// The old CLI does not copy the cut runtime exposed by its bundled transformer.
for (const [source, target] of [
  ["index.js", "cut-extension.js"],
  ["index.css", "cut-extension.css"],
]) {
  fs.copyFileSync(
    path.join(
      root,
      "node_modules/@diplodoc/cut-extension/build/runtime",
      source,
    ),
    path.join(output, "_assets", target),
  );
}
function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(file);
    else if (file.endsWith(".html")) {
      let html = fs.readFileSync(file, "utf8");
      const base = path
        .relative(path.dirname(file), output)
        .split(path.sep)
        .join("/");
      html = html.replace(
        /<base href="[^"]*"\s*\/?>/,
        `<base href="${base ? base + "/" : "./"}" />`,
      );
      // Diplodoc 4 omits the viewer favicon options. The base URL already points
      // to the output root, so the same paths work at every article depth.
      html = html.replace('</head>', '<link rel="icon" href="_assets/favicon.svg?v=2" type="image/svg+xml" /><link rel="icon" href="_assets/favicon-32.png?v=2" type="image/png" sizes="32x32" /><link rel="apple-touch-icon" href="_assets/apple-touch-icon.png?v=2" /></head>');
      // HTML URL paths must use forward slashes on both Windows and Linux builds.
      html = html.replace(/((?:href|src)="[^"]*)\\([^"\n]*")/g, (value) =>
        value.replaceAll("\\", "/"),
      );
      if (file.includes(`${path.sep}ru${path.sep}`)) {
        html = html.replace("g-root_theme_light", "g-root_theme_dark");
      }
      fs.writeFileSync(file, html);
    }
  }
}
visit(output);
// These template files are not part of the public server site.
for (const relative of [
  ".yfm",
  "_assets/images/cover_sample_1.jpg",
  "_assets/style/hi.css",
]) {
  fs.rmSync(path.join(output, relative), { force: true });
}
// Keep the existing Diplodoc URL and navigation, with a standalone panoramic homepage.
fs.copyFileSync(
  path.join(root, "site/index.html"),
  path.join(output, "ru/index.html"),
);
fs.copyFileSync(path.join(root, "index.html"), path.join(output, "index.html"));
fs.copyFileSync(path.join(root, "docs/_assets/favicon.ico"), path.join(output, "favicon.ico"));
console.log("Panoramic homepage added to docs-html/ru/index.html");
require("./build-transport.js");
require("./build-chronology.js").build();
// Add the bridge after all standalone pages have replaced Diplodoc output.
// A fixed HTTPS URL also works on pages with their own <base> element.
function addFrameBridge(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) addFrameBridge(file);
    else if (file.endsWith(".html")) {
      const html = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, html.replace("</head>", '<script defer src="https://vinchiklenin.ru/Minecraft-documentation/_assets/scripts/frame-bridge.js"></script></head>'));
    }
  }
}
addFrameBridge(output);
