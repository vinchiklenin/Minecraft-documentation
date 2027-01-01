(async function () {
  "use strict";
  const assets = new URL(".", document.currentScript.src);
  const M = window.CityMapModel;
  const $ = (id) => document.getElementById(id);
  const svg = $("city-map");
  const ns = "http://www.w3.org/2000/svg";
  const storageKey = "utech-city-map-edits-v1";
  const state = { catalog: null, edits: [], query: "", filter: "all", selected: null, view: [-117, -266, 290, 410] };
  function element(tag, attributes = {}, text) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function html(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function objects() {
    return state.catalog.objects.map((item) => {
      const edit = state.edits.find((draft) => draft.id === item.id);
      return edit ? { ...item, ...edit, localEdit: true } : item;
    });
  }
  function visible(object) {
    return M.matches(object, state.query) && (state.filter === "all" ||
      (state.filter === "unnamed" ? object.needsName && !object.localEdit : object.type === state.filter));
  }
  function current() { return objects().find((item) => item.id === state.selected); }
  function writeEdits() {
    try { localStorage.setItem(storageKey, JSON.stringify({ schemaVersion: 1, objects: state.edits })); return true; }
    catch { return false; }
  }
  function fit(box) {
    const rect = svg.getBoundingClientRect();
    const ratio = rect.width / Math.max(rect.height, 1);
    let [x, z, width, height] = box;
    const cx = x + width / 2, cz = z + height / 2;
    if (width / height < ratio) width = height * ratio;
    else height = width / ratio;
    state.view = [cx - width / 2, cz - height / 2, width, height];
    updateView();
  }
  function updateView() {
    svg.setAttribute("viewBox", state.view.join(" "));
    renderLabels();
    const pxPerBlock = svg.getBoundingClientRect().width / state.view[2];
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200];
    const step = steps.reduce((best, value) => Math.abs(value * pxPerBlock - 85) < Math.abs(best * pxPerBlock - 85) ? value : best, 1);
    $("scale-line").style.width = `${step * pxPerBlock}px`;
    $("scale-label").textContent = `${step} ${step === 1 ? "блок" : step < 5 ? "блока" : "блоков"}`;
  }
  function worldPoint(clientX, clientY) {
    const matrix = svg.getScreenCTM();
    return new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  }
  function zoom(factor, point) {
    const [x, z, width, height] = state.view;
    const w = Math.min(1200, Math.max(38, width * factor));
    const h = height * w / width;
    const anchor = point || { x: x + width / 2, y: z + height / 2 };
    state.view = [anchor.x - (anchor.x - x) * w / width, anchor.y - (anchor.y - z) * h / height, w, h];
    markCustomView();
    updateView();
  }
  function markCustomView() {
    $("view-center").setAttribute("aria-pressed", "false");
    $("view-all").setAttribute("aria-pressed", "false");
  }
  function setArea(area) {
    fit(area === "center" ? state.catalog.centerView : state.catalog.initialView);
    $("view-center").setAttribute("aria-pressed", String(area === "center"));
    $("view-all").setAttribute("aria-pressed", String(area !== "center"));
  }
  function renderGeometry() {
    const streets = $("streets-layer"), buildings = $("buildings-layer");
    streets.replaceChildren(); buildings.replaceChildren();
    for (const object of objects()) {
      const selected = object.id === state.selected ? " selected" : "";
      const filtered = !visible(object) ? " filtered" : "";
      if (object.type === "building") {
        const polygon = element("polygon", {
          points: object.polygon.map((point) => point.join(",")).join(" "),
          class: `building ${object.category}${object.needsName && !object.localEdit ? " unnamed" : ""}${selected}${filtered}`,
          "data-id": object.id, tabindex: visible(object) ? "0" : "-1", role: "button",
          "aria-label": [object.name, object.address].filter(Boolean).join(", "),
          "aria-pressed": String(object.id === state.selected),
        });
        polygon.append(element("title", {}, `${object.name}${object.address ? " · " + object.address : ""}`));
        buildings.append(polygon);
      } else {
        const path = "M" + object.line.map((point) => point.join(",")).join("L");
        const group = element("g", { class: `street-group${selected}${filtered}`, "data-id": object.id,
          tabindex: visible(object) ? "0" : "-1", role: "button", "aria-label": object.name, "aria-pressed": String(object.id === state.selected) });
        group.append(element("path", { d: path, class: "street-casing" }), element("path", { d: path, class: "street-line" }), element("path", { d: path, class: "street-hit" }));
        streets.append(group);
      }
    }
    renderLabels();
  }
  function renderLabels() {
    if (!state.catalog) return;
    const layer = $("labels-layer"); layer.replaceChildren();
    const font = state.view[2] / Math.max(svg.getBoundingClientRect().width, 1) * 11;
    const occupied = [];
    function label(text, x, z, className, angle = 0, size = 1) {
      const node = element("text", { x, y: z, class: `map-label ${className}`, "font-size": font * size,
        "stroke-width": font * .35, ...(angle ? { transform: `rotate(${angle} ${x} ${z})` } : {}) }, text);
      layer.append(node);
      // Keep labels legible at the overview scale instead of piling up on roofs.
      if (className === "house-number") return;
      let placed = false;
      for (const shift of [0, -1.6, 1.6, -3.2, 3.2]) {
        const y = z + shift * font;
        node.setAttribute("y", y);
        if (angle) node.setAttribute("transform", `rotate(${angle} ${x} ${y})`);
        const box = node.getBoundingClientRect();
        const overlaps = occupied.some((other) => box.left < other.right + 4 && box.right > other.left - 4 && box.top < other.bottom + 3 && box.bottom > other.top - 3);
        if (!overlaps) { occupied.push(box); placed = true; break; }
      }
      if (!placed) node.remove();
    }
    const major = new Set(["vermeer", "k3", "deptrans", "administration", "cooper-4", "excursion", "iset"]);
    for (const object of objects()) {
      if (!visible(object)) continue;
      if (object.type === "building" && $("layer-buildings").checked) {
        const xs = object.polygon.map((p) => p[0]), zs = object.polygon.map((p) => p[1]);
        const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
        if (object.id === state.selected) label(object.name, x, Math.min(...zs) - font, "", 0, 1.1);
        else if (major.has(object.id)) label(object.id === "cooper-4" ? "Cooper House" : object.name, x, Math.min(...zs) - font * .8, "", 0, .95);
        else if (state.view[2] < 290) {
          const number = object.address.split(",")[1]?.trim() || object.name.match(/Н-\d+/)?.[0];
          if (number) label(number, x, z + font * .3, "house-number", 0, .85);
        }
      }
      if (object.type === "street" && $("layer-streets").checked) {
        if (state.view[2] > 340 && !["street-kudrinskaya", "street-varvarka", "street-ernst"].includes(object.id)) continue;
        const a = object.line[0], b = object.line[object.line.length - 1];
        let angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        label(object.name, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - font * .6, "street-label", angle, .82);
      }
    }
    if (state.view[2] > 260) {
      label("ЦЕНТРАЛЬНЫЙ", -65, 89, "district-label", 0, .85);
      label("НОВОЦЕНТРАЛЬНЫЙ", -67, -116, "district-label", 0, .85);
      label("СЕВЕРНАЯ ЧАСТЬ", -49, -211, "district-label", 0, .85);
    }
    const selection = $("selection-layer"); selection.replaceChildren();
    const object = current();
    if (object) {
      const [x, , z] = object.position;
      selection.append(element("circle", { cx: x, cy: z, r: font * .9, class: "pin-ring" }), element("circle", { cx: x, cy: z, r: font * .35, class: "map-pin" }));
    }
  }
  function renderList() {
    const list = $("object-list"); list.replaceChildren();
    const results = objects().filter(visible);
    results.sort((a, b) => (a.type === b.type ? 0 : a.type === "building" ? -1 : 1) || a.name.localeCompare(b.name, "ru", { numeric: true }));
    $("result-count").textContent = `${results.length} из ${state.catalog.objects.length} объектов${state.edits.length ? " · есть местные уточнения" : ""}`;
    for (const object of results) {
      const row = html("button", "object-row"); row.type = "button";
      row.setAttribute("aria-pressed", String(object.id === state.selected));
      row.dataset.id = object.id;
      const icon = html("span", `object-symbol ${object.type === "street" ? "street" : object.needsName && !object.localEdit ? "unconfirmed" : ""}`, object.needsName && !object.localEdit ? "?" : "");
      icon.setAttribute("aria-hidden", "true");
      const copy = html("span"); copy.append(html("strong", "", object.name), html("small", "", object.address || (object.type === "street" ? "Улица / переулок" : "Название уточняется")));
      row.append(icon, copy, html("span", "row-arrow", "↗"));
      row.addEventListener("click", () => select(object.id, true));
      list.append(row);
    }
    if (!results.length) list.append(html("p", "empty-results", "Ничего не найдено. Попробуйте название улицы, номер дома или соседнее здание."));
  }
  async function copyText(text) {
    const status = $("detail-status");
    try { await navigator.clipboard.writeText(text); status.textContent = "Скопировано"; }
    catch { status.textContent = text; }
  }
  function renderDetail() {
    const detail = $("object-detail"), object = current(); detail.replaceChildren();
    detail.hidden = !object;
    $("object-list").hidden = Boolean(object);
    if (!object) return;
    const back = html("button", "detail-back", "← Все результаты"); back.type = "button"; back.addEventListener("click", () => select(null));
    const kind = object.type === "street" ? "УЛИЦА / ПЕРЕУЛОК" : ({ public: "ОБЩЕСТВЕННОЕ ЗДАНИЕ", services: "ОРГАНИЗАЦИЯ / СЕРВИС", residential: "ЗДАНИЕ" }[object.category]);
    detail.append(back, html("p", "detail-kind", kind), html("h2", "", object.name));
    if (object.address) detail.append(html("p", "detail-address", object.address));
    if (object.localEdit) detail.append(html("p", "local-badge", "Местное уточнение · ещё не опубликовано"));
    if (object.description) detail.append(html("p", "detail-description", object.description));
    if (object.note) detail.append(html("p", "detail-description", object.note));
    const meta = html("div", "detail-meta");
    meta.append(html("strong", "", `X ${object.position[0]} · Y ${object.position[1]} · Z ${object.position[2]}`));
    meta.append(html("span", "", object.source.type === "sign" ? "Точка таблички · адрес прочитан в мире" : "Точка обзора · рабочее название по BlueMap"));
    if (object.type === "building") meta.append(html("div", "", "Контур показан схематично, не как план помещений."));
    const actions = html("div", "detail-actions");
    const link = html("a", "primary-link", "Посмотреть под углом в BlueMap ↗"); link.href = M.blueMapLink(object); link.target = "_blank"; link.rel = "noopener noreferrer"; actions.append(link);
    for (const [text, callback] of [["Скопировать координаты", () => copyText(`X ${object.position[0]}, Y ${object.position[1]}, Z ${object.position[2]}`)], ["Ссылка на объект", () => copyText(location.href)], ["Уточнить название и адрес", () => openEditor(object.id)]]) {
      const button = html("button", "", text); button.type = "button"; button.addEventListener("click", callback); actions.append(button);
    }
    if (object.id === "vermeer") { const guide = html("a", "", "Помещения Vermeer Building →"); guide.href = "home/about.html"; actions.append(guide); }
    detail.append(meta, actions, html("p", "detail-status", "")); detail.lastChild.id = "detail-status";
  }
  function select(id, focus = false) {
    state.selected = id;
    const url = new URL(location.href);
    if (id) url.searchParams.set("place", id); else url.searchParams.delete("place");
    history.replaceState(null, "", url);
    if (focus && id) {
      const object = current(); const points = object.polygon || object.line;
      const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
      const width = Math.max(90, Math.max(...xs) - Math.min(...xs) + 45), height = Math.max(80, Math.max(...zs) - Math.min(...zs) + 45);
      fit([(Math.min(...xs) + Math.max(...xs) - width) / 2, (Math.min(...zs) + Math.max(...zs) - height) / 2, width, height]);
      markCustomView();
    }
    renderGeometry(); renderList(); renderDetail();
    $("map-hint").textContent = current() ? `${current().name} · точка входа отмечена кружком` : "Выберите здание или улицу";
  }
  function refresh() { renderGeometry(); renderList(); renderDetail(); }
  function fillEditor(id) {
    const object = objects().find((item) => item.id === id);
    $("edit-object").value = id; $("edit-name").value = object.name; $("edit-address").value = object.address; $("edit-note").value = object.note || "";
    $("edit-status").textContent = object.localEdit ? "Есть сохранённое местное уточнение." : "";
  }
  function openEditor(id) {
    const chooser = $("edit-object"); chooser.replaceChildren();
    const items = objects().sort((a, b) => Number(b.needsName) - Number(a.needsName) || a.name.localeCompare(b.name, "ru", { numeric: true }));
    for (const object of items) { const option = html("option", "", [object.name, object.address].filter(Boolean).join(" · ")); option.value = object.id; chooser.append(option); }
    fillEditor(id || state.selected || items.find((item) => item.needsName)?.id || items[0].id);
    $("edit-dialog").showModal();
  }
  function saveForm() {
    if (!$("edit-form").reportValidity()) return false;
    try {
      const edit = M.validateEdits({ schemaVersion: 1, objects: [{ id: $("edit-object").value, name: $("edit-name").value, address: $("edit-address").value, note: $("edit-note").value }] }, state.catalog)[0];
      const original = state.catalog.objects.find((item) => item.id === edit.id);
      state.edits = state.edits.filter((item) => item.id !== edit.id);
      if (edit.name !== original.name || edit.address !== original.address || edit.note) state.edits.push(edit);
      const persisted = writeEdits(); refresh();
      $("edit-status").textContent = persisted ? "Сохранено в этом браузере. Вы можете заполнить следующий объект." : "Сохранено в текущем окне. Скачайте JSON, чтобы не потерять правки.";
      return true;
    } catch (error) { $("edit-status").textContent = error.message; return false; }
  }
  try {
    const response = await fetch(new URL("catalog.json", assets));
    if (!response.ok) throw new Error("Не удалось загрузить справочник.");
    state.catalog = await response.json();
    try { const stored = localStorage.getItem(storageKey); if (stored) state.edits = M.validateEdits(JSON.parse(stored), state.catalog); } catch { state.edits = []; }
    $("edit-open").disabled = false;
    setArea("all"); refresh();
    const place = new URL(location.href).searchParams.get("place");
    if (state.catalog.objects.some((item) => item.id === place)) select(place, true);
    $("city-search").addEventListener("input", (event) => { state.query = event.target.value; if (state.selected) select(null); refresh(); });
    document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      if (state.selected) select(null); refresh();
    }));
    $("view-all").addEventListener("click", () => setArea("all")); $("view-center").addEventListener("click", () => setArea("center"));
    $("zoom-in").addEventListener("click", () => zoom(.74)); $("zoom-out").addEventListener("click", () => zoom(1.35)); $("zoom-reset").addEventListener("click", () => setArea("all"));
    $("layers-toggle").addEventListener("click", () => { const open = $("map-layers").hidden; $("map-layers").hidden = !open; $("layers-toggle").setAttribute("aria-expanded", String(open)); });
    for (const layer of ["buildings", "streets", "labels"]) $("layer-" + layer).addEventListener("change", (event) => { $(layer + "-layer").toggleAttribute("hidden", !event.target.checked); renderLabels(); });
    svg.addEventListener("wheel", (event) => { event.preventDefault(); zoom(Math.exp(Math.max(-.5, Math.min(.5, event.deltaY * .002))), worldPoint(event.clientX, event.clientY)); }, { passive: false });
    const pointers = new Map(); let drag = null, pinch = null;
    svg.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      pointers.set(event.pointerId, [event.clientX, event.clientY]); svg.setPointerCapture(event.pointerId);
      if (pointers.size === 1) drag = { x: event.clientX, y: event.clientY, view: [...state.view], target: event.target.closest("[data-id]"), moved: false };
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]; pinch = { distance: Math.hypot(a[0] - b[0], a[1] - b[1]), view: [...state.view] }; drag = null;
      }
    });
    svg.addEventListener("pointermove", (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()]; const factor = pinch.distance / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
        state.view = [...pinch.view]; zoom(factor); return;
      }
      if (!drag) return;
      const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      if (distance > 4) drag.moved = true;
      if (!drag.moved) return;
      markCustomView();
      const ratio = drag.view[2] / svg.getBoundingClientRect().width;
      state.view = [drag.view[0] - (event.clientX - drag.x) * ratio, drag.view[1] - (event.clientY - drag.y) * ratio, drag.view[2], drag.view[3]]; updateView();
    });
    function endPointer(event) {
      pointers.delete(event.pointerId);
      if (event.type === "pointerup" && drag && !drag.moved && drag.target) select(drag.target.dataset.id);
      drag = null; if (pointers.size < 2) pinch = null;
    }
    svg.addEventListener("pointerup", endPointer); svg.addEventListener("pointercancel", endPointer);
    svg.addEventListener("keydown", (event) => {
      const object = event.target.closest("[data-id]");
      if (object && ["Enter", " "].includes(event.key)) { event.preventDefault(); select(object.dataset.id); svg.focus({ preventScroll: true }); return; }
      const [x, z, w, h] = state.view;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault(); state.view = [x + (event.key === "ArrowLeft" ? -.1 * w : event.key === "ArrowRight" ? .1 * w : 0), z + (event.key === "ArrowUp" ? -.1 * h : event.key === "ArrowDown" ? .1 * h : 0), w, h]; markCustomView(); updateView();
      } else if (["+", "=", "-", "Home", "Escape"].includes(event.key)) {
        event.preventDefault(); if (event.key === "Home") setArea("all"); else if (event.key === "Escape") select(null); else zoom(event.key === "-" ? 1.35 : .74);
      }
    });
    new ResizeObserver(() => fit(state.view)).observe(svg);
    $("edit-open").addEventListener("click", () => openEditor()); $("edit-close").addEventListener("click", () => $("edit-dialog").close());
    $("edit-object").addEventListener("change", (event) => fillEditor(event.target.value));
    $("edit-form").addEventListener("submit", (event) => { event.preventDefault(); saveForm(); });
    $("export-edits").addEventListener("click", () => {
      if (!saveForm()) return;
      const data = { schemaVersion: 1, surveyedAt: state.catalog.surveyedAt, objects: state.edits };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }));
      const link = html("a"); link.href = url; link.download = "central-islands-names.json"; document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000); $("edit-status").textContent = `Файл подготовлен. Уточнений: ${state.edits.length}.`;
    });
    $("import-edits").addEventListener("change", async (event) => {
      const file = event.target.files[0]; if (!file) return;
      try {
        if (file.size > 256 * 1024) throw new Error("Файл должен быть меньше 256 КБ.");
        const edits = M.validateEdits(JSON.parse(await file.text()), state.catalog);
        state.edits = [...state.edits.filter((item) => !edits.some((edit) => edit.id === item.id)), ...edits];
        const persisted = writeEdits(); refresh(); fillEditor($("edit-object").value);
        $("edit-status").textContent = `Загружено уточнений: ${edits.length}.${persisted ? "" : " Скачайте JSON: сохранение в браузере недоступно."}`;
      } catch (error) { $("edit-status").textContent = error.message; }
      event.target.value = "";
    });
    $("reset-edits").addEventListener("click", () => { state.edits = []; writeEdits(); refresh(); fillEditor($("edit-object").value); $("edit-status").textContent = "Восстановлены опубликованные названия."; });
    if (new URL(location.href).searchParams.get("edit") === "1") openEditor();
  } catch (error) {
    $("result-count").textContent = "Справочник не загрузился";
    $("object-list").append(html("p", "empty-results", `${error.message} Обновите страницу или откройте BlueMap по ссылке вверху.`));
  }
})();
