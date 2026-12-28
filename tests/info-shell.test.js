const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const shell = fs.readFileSync(path.join(__dirname, "../integrations/nginx/info-shell.html"), "utf8");
const script = shell.match(/<script>([\s\S]*?)<\/script>/)[1];
function openShell(url) {
  const frame = { contentWindow: {} };
  const elements = { fallback: { hidden: true }, direct: {} };
  const listeners = {};
  const addresses = [];
  const document = { createElement: () => frame, getElementById: id => elements[id], body: { appendChild() {} } };
  vm.runInNewContext(script, {
    URL, document, location: new URL(url),
    window: { addEventListener: (type, handler) => { listeners[type] = handler; } },
    history: { replaceState: (_, __, address) => addresses.push(address) },
    setTimeout: () => 1, clearTimeout() {},
  });
  return { frame, document, elements, addresses, message: listeners.message };
}

test("deep articles and transport parameters load directly from Pages", () => {
  for (const [route, expected] of [
    ["/info", "ru/index.html"],
    ["/info/ru/history.html#event-2024", "ru/history.html#event-2024"],
    ["/info/ru/projects/active/bkl.html", "ru/projects/active/bkl.html"],
    ["/transport?from=central&to=vermeer", "ru/transport-map.html?from=central&to=vermeer"],
  ]) {
    const browser = openShell("https://minecraft.vinchiklenin.ru" + route);
    assert.equal(browser.frame.src, "https://vinchiklenin.ru/Minecraft-documentation/" + expected);
  }
  assert(Buffer.byteLength(shell) < 6000, "shell must stay well below the stalled response threshold");
});

test("only the owned frame at the exact Pages origin can update the public URL", () => {
  const browser = openShell("https://minecraft.vinchiklenin.ru/info");
  const valid = {
    origin: "https://vinchiklenin.ru", source: browser.frame.contentWindow,
    data: { type: "minecraft-info:location", href: "https://vinchiklenin.ru/Minecraft-documentation/ru/history.html#event", title: "Хронология" },
  };
  for (const message of [
    { ...valid, origin: "https://attacker.test" },
    { ...valid, source: {} },
    { ...valid, data: { ...valid.data, href: "https://attacker.test/" } },
    { ...valid, data: { ...valid.data, href: "https://vinchiklenin.ru/other-site/" } },
    { ...valid, data: { ...valid.data, href: "javascript:alert(1)" } },
  ]) browser.message(message);
  assert.deepEqual(browser.addresses, []);
  browser.message(valid);
  assert.deepEqual(browser.addresses, ["/info/ru/history.html#event"]);
  assert.equal(browser.document.title, "Хронология");
  browser.message({ ...valid, data: { ...valid.data, href: "https://vinchiklenin.ru/Minecraft-documentation/ru/transport-map.html?from=a&to=b" } });
  assert.equal(browser.addresses.at(-1), "/transport?from=a&to=b");
});
