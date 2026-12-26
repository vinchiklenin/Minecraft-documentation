(() => {
  "use strict";

  // ССЫЛКА КНОПКИ ЛОГОТИПА: меняй только этот адрес.
  const SITE_URL = "/info";

  const assets = new URL("site-custom/", document.baseURI);
  function mount() {
    if (document.getElementById("server-docs-link")) return;
    const link = document.createElement("a");
    link.id = "server-docs-link";
    link.className = "server-docs-link";
    link.href = SITE_URL;
    link.title = "Сервер Кубиков — сайт и документация";
    link.setAttribute("aria-label", "Открыть сайт и документацию Сервера Кубиков");
    const image = document.createElement("img");
    image.src = new URL("mark.svg", assets).href;
    image.alt = "";
    image.width = 1200;
    image.height = 900;
    link.append(image);
    document.body.append(link);

    let favicon = document.querySelector('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement("link");
      favicon.rel = "icon";
      document.head.append(favicon);
    }
    favicon.type = "image/svg+xml";
    favicon.href = new URL("favicon.svg", assets).href;
    const theme = document.querySelector('meta[name="theme-color"]');
    if (theme) theme.content = "#111510";
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else mount();
})();
