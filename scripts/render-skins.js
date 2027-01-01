const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");

// Offline asset preparation only. The published Diplodoc page uses plain images.
const root = path.resolve(__dirname, "..");
const players = require("../site/players/skins.json");
const assets = path.join(root, "docs/_assets/images/players");
const bundle = path.join(root, "node_modules/skinview3d/bundles/skinview3d.bundle.js");

async function main() {
  const server = http.createServer((request, response) => {
    const name = new URL(request.url, "http://localhost").pathname;
    if (name === "/") {
      response.setHeader("Content-Type", "text/html");
      response.end('<!doctype html><style>body{margin:0;background:transparent}</style><canvas id="skin"></canvas><script src="/viewer.js"></script>');
    } else if (name === "/viewer.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(fs.readFileSync(bundle));
    } else {
      const player = players.find((item) => name === `/${item.name}.png`);
      if (!player) { response.writeHead(404); response.end(); return; }
      response.setHeader("Content-Type", "image/png");
      response.end(fs.readFileSync(path.join(assets, `${player.name}.png`)));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({
      ...(process.env.SKIN_RENDER_BROWSER ? { executablePath: process.env.SKIN_RENDER_BROWSER } : {}),
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({ viewport: { width: 360, height: 480 }, deviceScaleFactor: 1 });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    for (const player of players) {
      const data = await page.evaluate(async ({ name, model }) => {
        const viewer = new skinview3d.SkinViewer({
          canvas: document.querySelector("canvas"), width: 360, height: 480,
          preserveDrawingBuffer: true, renderPaused: true,
        });
        await viewer.loadSkin(`/${name}.png`, { model });
        viewer.controls.enabled = false;
        viewer.camera.position.set(26, 12, 58);
        viewer.camera.lookAt(0, 0, 0);
        viewer.playerObject.skin.leftArm.rotation.z = -0.06;
        viewer.playerObject.skin.rightArm.rotation.z = 0.06;
        viewer.render();
        const image = viewer.canvas.toDataURL("image/png");
        viewer.dispose();
        return image.split(",")[1];
      }, player);
      fs.writeFileSync(path.join(assets, `${player.name}-render.png`), Buffer.from(data, "base64"));
      console.log(`Rendered ${player.name} (${player.model})`);
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
