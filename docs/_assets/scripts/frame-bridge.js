(() => {
  if (window.parent === window) return;
  let parentOrigin = "https://minecraft.vinchiklenin.ru";
  if (document.referrer) {
    const referrer = new URL(document.referrer);
    if (![parentOrigin, "http://minecraft.vinchiklenin.ru"].includes(referrer.origin)) return;
    parentOrigin = referrer.origin;
  }
  function reportLocation() {
    window.parent.postMessage({
      type: "minecraft-info:location",
      href: window.location.href,
      title: document.title,
    }, parentOrigin);
  }
  window.addEventListener("pageshow", reportLocation);
  window.addEventListener("hashchange", reportLocation);
  window.addEventListener("popstate", reportLocation);
  // The transport application updates its query string without a page load.
  for (const method of ["pushState", "replaceState"]) {
    const original = history[method];
    history[method] = function (...args) {
      const result = original.apply(this, args);
      reportLocation();
      return result;
    };
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    const url = new URL(link.href, window.location.href);
    // BlueMap and other external destinations should occupy the whole tab.
    if (url.origin !== window.location.origin && !link.target) link.target = "_top";
  });
  reportLocation();
})();
