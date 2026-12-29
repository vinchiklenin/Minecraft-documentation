"use strict";

(async function () {
  const R = window.TransportRouter;
  const $ = (selector) => document.querySelector(selector);
  const svgNS = "http://www.w3.org/2000/svg";
  const result = $("#route-result"),
    svg = $("#transport-map"),
    viewport = $("#map-viewport");
  const inputs = { from: $("#from-station"), to: $("#to-station") };
  const lists = { from: $("#from-options"), to: $("#to-options") };
  const selected = { from: null, to: null };
  const suggestionState = {
    from: { items: [], index: -1 },
    to: { items: [], index: -1 },
  };
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svgElement = (tag, attrs) => {
    const node = document.createElementNS(svgNS, tag);
    Object.entries(attrs).forEach(([key, value]) =>
      node.setAttribute(key, String(value)),
    );
    return node;
  };
  let activeField = "from",
    route = null,
    network;
  try {
    const response = await fetch(
      new URL("../_assets/transport/network.json?v=2.2.1", document.baseURI),
      { cache: "no-cache" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    network = await response.json();
    R.validate(network);
  } catch (error) {
    result.replaceChildren(
      element(
        "p",
        "route-hint route-error",
        "Не удалось загрузить данные схемы. Обнови страницу или открой справочник транспорта.",
      ),
    );
    const link = element("a", "text-link", "О транспорте →");
    link.href = "transport.html";
    result.append(link);
    return;
  }
  const stations = new Map(network.stations.map((s) => [s.id, s]));
  const lines = new Map(network.lines.map((l) => [l.id, l]));
  const platforms = new Map(network.platforms.map((p) => [p.id, p]));
  const edges = new Map(network.edges.map((e) => [e.id, e]));
  const markers = new Map(
    [...document.querySelectorAll("[data-station]")].map((n) => [
      n.dataset.station,
      n,
    ]),
  );
  const modeList = () =>
    [...document.querySelectorAll('input[name="mode"]:checked')].map(
      (n) => n.value,
    );
  const stationModes = (station) => [
    ...new Set(station.lines.map((id) => lines.get(id).mode)),
  ];
  const stationLabel = (station) =>
    `${station.name} · ${stationModes(station)
      .map((m) => R.MODES[m])
      .join(", ")}`;
  const lineLabel = (id) =>
    `${R.MODES[lines.get(id).mode]} · ${lines.get(id).name}`;
  const platformStation = (id) => stations.get(platforms.get(id).station);
  const plural = (n, one, few, many) =>
    `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;
  let view = [...network.viewBox],
    recentDrag = 0;
  function setView(next) {
    view = next;
    svg.setAttribute("viewBox", view.join(" "));
    $("#zoom-value").textContent =
      `${Math.round((network.viewBox[2] / view[2]) * 100)}%`;
  }
  function zoom(factor, client) {
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const rect = svg.getBoundingClientRect();
    const point = new DOMPoint(
      client?.x ?? rect.x + rect.width / 2,
      client?.y ?? rect.y + rect.height / 2,
    ).matrixTransform(matrix.inverse());
    const width = Math.min(
      network.viewBox[2] * 1.2,
      Math.max(network.viewBox[2] / 7, view[2] * factor),
    );
    const ratio = width / view[2];
    setView([
      point.x - (point.x - view[0]) * ratio,
      point.y - (point.y - view[1]) * ratio,
      width,
      view[3] * ratio,
    ]);
  }
  function fitRoute() {
    if (!route?.steps.length) return;
    const points = route.steps.flatMap((step) => edges.get(step.id).geometry);
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const left = Math.min(...xs) - 130,
      top = Math.min(...ys) - 130,
      width = Math.max(620, Math.max(...xs) - left + 130),
      height = Math.max(500, Math.max(...ys) - top + 130);
    setView([
      left - (width - (Math.max(...xs) - left + 130)) / 2,
      top - (height - (Math.max(...ys) - top + 130)) / 2,
      width,
      height,
    ]);
  }
  $("#zoom-in").addEventListener("click", () => zoom(0.75));
  $("#zoom-out").addEventListener("click", () => zoom(1 / 0.75));
  $("#fit-map").addEventListener("click", () => setView([...network.viewBox]));
  viewport.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoom(event.deltaY > 0 ? 1.15 : 1 / 1.15, {
        x: event.clientX,
        y: event.clientY,
      });
    },
    { passive: false },
  );
  const pointers = new Map();
  let dragStart = null,
    pinchDistance = 0;
  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      dragStart = {
        x: event.clientX,
        y: event.clientY,
        view: [...view],
        scale: svg.getScreenCTM()?.a || 1,
        moved: false,
      };
    }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      if (dragStart) dragStart.moved = true;
    }
    if (!event.target.closest("[data-station]"))
      viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()],
        distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDistance && distance)
        zoom(pinchDistance / distance, {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
      pinchDistance = distance;
      recentDrag = Date.now();
      return;
    }
    if (!dragStart) return;
    const dx = event.clientX - dragStart.x,
      dy = event.clientY - dragStart.y;
    if (Math.hypot(dx, dy) > 5) dragStart.moved = true;
    if (dragStart.moved) {
      viewport.classList.add("is-dragging");
      setView([
        dragStart.view[0] - dx / dragStart.scale,
        dragStart.view[1] - dy / dragStart.scale,
        dragStart.view[2],
        dragStart.view[3],
      ]);
      recentDrag = Date.now();
    }
  });
  const endPointer = (event) => {
    pointers.delete(event.pointerId);
    if (dragStart?.moved) recentDrag = Date.now();
    dragStart = null;
    pinchDistance = 0;
    viewport.classList.remove("is-dragging");
  };
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  svg.addEventListener("keydown", (event) => {
    if (event.target !== svg) return;
    const shifts = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (shifts[event.key]) {
      event.preventDefault();
      const [x, y] = shifts[event.key];
      setView([
        view[0] + x * view[2] * 0.1,
        view[1] + y * view[3] * 0.1,
        view[2],
        view[3],
      ]);
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoom(0.75);
    }
    if (event.key === "-") {
      event.preventDefault();
      zoom(1 / 0.75);
    }
    if (event.key === "0") {
      event.preventDefault();
      setView([...network.viewBox]);
    }
  });

  function activate(field) {
    activeField = field;
    document
      .querySelectorAll(".station-field")
      .forEach((n) =>
        n.classList.toggle("is-active", n.dataset.field === field),
      );
    $("#map-instruction").textContent =
      `Выбери на схеме: ${field === "from" ? "откуда ехать" : "куда ехать"}`;
  }
  function closeOptions(field) {
    lists[field].hidden = true;
    inputs[field].setAttribute("aria-expanded", "false");
    inputs[field].removeAttribute("aria-activedescendant");
  }
  function closeAll() {
    closeOptions("from");
    closeOptions("to");
  }
  function refreshMarkers() {
    for (const [id, node] of markers) {
      node.classList.toggle("is-start", selected.from === id);
      node.classList.toggle(
        "is-end",
        selected.to === id && selected.from !== id,
      );
      node.querySelector(".station-letter").textContent =
        selected.from === id ? "А" : selected.to === id ? "Б" : "";
    }
  }
  function updateURL() {
    const url = new URL(location.href);
    for (const key of ["from", "to"]) {
      if (selected[key]) url.searchParams.set(key, selected[key]);
      else url.searchParams.delete(key);
    }
    history.replaceState(null, "", url);
  }
  function selectStation(field, id, { focus = false, fit = true } = {}) {
    const station = stations.get(id);
    if (!station) return;
    if (!R.isActive(station)) {
      $("#map-instruction").textContent = closureLabel(station);
      return;
    }
    selected[field] = id;
    inputs[field].value = stationLabel(station);
    closeAll();
    activate(field === "from" ? "to" : "from");
    if (focus) inputs[field === "from" ? "to" : "from"].focus();
    refreshMarkers();
    updateURL();
    calculate(fit);
  }
  function showOptions(field) {
    const query = R.normalize(inputs[field].value),
      modes = new Set(modeList());
    const rank = (station) => {
      const name = R.normalize(station.name);
      return !query || name === query
        ? 0
        : name.startsWith(query)
          ? 1
          : name.includes(query)
            ? 2
            : 3;
    };
    const options = network.stations
      .filter(
        (s) =>
          !s.hidden && R.isActive(s) &&
          stationModes(s).some((m) => modes.has(m)) &&
          (!query ||
            R.normalize(
              stationLabel(s) +
                " " +
                s.lines.map((id) => lines.get(id).name).join(" "),
            ).includes(query)),
      )
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "ru"))
      .slice(0, 12);
    suggestionState[field] = { items: options, index: -1 };
    lists[field].replaceChildren();
    for (const [index, station] of options.entries()) {
      const button = element("button", "station-option");
      button.type = "button";
      button.role = "option";
      button.id = `${field}-option-${index}`;
      button.dataset.stationOption = station.id;
      button.setAttribute("aria-selected", "false");
      button.append(
        element("span", "", station.name),
        element(
          "small",
          "",
          stationModes(station)
            .map((m) => R.MODES[m])
            .join(", "),
        ),
      );
      button.addEventListener("pointerdown", (e) => e.preventDefault());
      button.addEventListener("click", () => selectStation(field, station.id));
      lists[field].append(button);
    }
    if (!options.length)
      lists[field].append(element("p", "no-matches", "Станция не найдена"));
    lists[field].hidden = false;
    inputs[field].setAttribute("aria-expanded", "true");
    inputs[field].removeAttribute("aria-activedescendant");
  }
  for (const field of ["from", "to"]) {
    inputs[field].disabled = false;
    inputs[field].addEventListener("focus", () => {
      activate(field);
      if (!selected[field]) showOptions(field);
    });
    inputs[field].addEventListener("input", () => {
      selected[field] = null;
      refreshMarkers();
      calculate(false);
      updateURL();
      showOptions(field);
    });
    inputs[field].addEventListener("blur", () =>
      setTimeout(() => closeOptions(field), 150),
    );
    inputs[field].addEventListener("keydown", (event) => {
      const state = suggestionState[field];
      if (event.key === "Escape") {
        closeOptions(field);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (lists[field].hidden) showOptions(field);
        const current = suggestionState[field];
        if (!current.items.length) return;
        current.index =
          (current.index +
            (event.key === "ArrowDown" ? 1 : -1) +
            current.items.length) %
          current.items.length;
        [...lists[field].querySelectorAll("button")].forEach((b, i) =>
          b.setAttribute("aria-selected", String(i === current.index)),
        );
        const option = $(`#${field}-option-${current.index}`);
        inputs[field].setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest" });
      }
      if (event.key === "Enter" && !lists[field].hidden && state.items.length) {
        event.preventDefault();
        selectStation(field, state.items[Math.max(0, state.index)].id);
      }
    });
  }
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".station-field")) closeAll();
  });
  function closureLabel(station) {
    return `${station.name}: ${station.status === "reconstruction" ? "реконструкция" : "проект"}. Движение закрыто.`;
  }
  for (const [id, node] of markers) {
    const station = stations.get(id);
    node.setAttribute("aria-label", R.isActive(station) ? stationLabel(station) : closureLabel(station));
    const choose = () => {
      if (Date.now() - recentDrag < 250) return;
      if (!R.isActive(station)) {
        $("#map-instruction").textContent = closureLabel(station);
        return;
      }
      if (!stationModes(station).some((m) => modeList().includes(m))) {
        $("#map-instruction").textContent =
          "Этот вид транспорта отключён в фильтрах";
        return;
      }
      selectStation(activeField, id);
    };
    node.addEventListener("click", choose);
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose();
      }
    });
    node.addEventListener("pointerenter", () => {
      const tooltip = $("#station-tooltip"),
        rect = node.getBoundingClientRect(),
        box = viewport.getBoundingClientRect();
      tooltip.textContent = R.isActive(station) ? stationLabel(station) : closureLabel(station);
      tooltip.style.left = `${Math.max(8, Math.min(box.width - 240, rect.x - box.x + 12))}px`;
      tooltip.style.top = `${Math.max(45, Math.min(box.height - 80, rect.y - box.y - 25))}px`;
      tooltip.hidden = false;
    });
    node.addEventListener("pointerleave", () => {
      $("#station-tooltip").hidden = true;
    });
  }
  function drawRoute() {
    const overlay = $("#route-overlay");
    overlay.replaceChildren();
    svg.classList.toggle("has-route", Boolean(route?.steps.length));
    if (!route) return;
    const defs = svgElement("defs", {});
    const pattern = svgElement("pattern", { id: "route-stripes", width: 18, height: 18, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
    const motion = svgElement("g", { class: "route-stripes-motion" });
    motion.append(svgElement("path", { d: "M -18 0 V 18 M 0 0 V 18 M 18 0 V 18", stroke: "#ffffff", "stroke-width": 6, opacity: 0.4 }));
    pattern.append(motion);
    defs.append(pattern);
    overlay.append(defs);
    for (const step of route.steps) {
      const edge = edges.get(step.id),
        geometry = (
          edge.from === step.from ? edge.geometry : [...edge.geometry].reverse()
        ),
        // The build samples the rendered SVG, including its authored curves.
        // Applying a second radius here cuts across those curves.
        d = TransportGeometry.linePath(geometry);
      overlay.append(
        svgElement("path", { d, class: `route-path-halo ${step.mode}` }),
      );
      overlay.append(
        svgElement("path", {
          d,
          class: `route-path ${step.mode}`,
          stroke:
            step.mode === "transfer" ? "#e1e2d1" : lines.get(step.line).color,
        }),
      );
      if (step.mode !== "transfer") overlay.append(svgElement("path", { d, class: `route-path route-flow ${step.mode}`, stroke: "url(#route-stripes)" }));
    }
    const ids = new Set(route.platforms.map((id) => platforms.get(id).station));
    for (const id of ids) {
      const s = stations.get(id);
      const a = s.symbol, inset = a.strokeWidth / 2;
      overlay.append(
        svgElement("rect", {
          x: inset,
          y: inset,
          width: a.width - a.strokeWidth,
          height: a.height - a.strokeWidth,
          rx: Math.max(0, a.radius - inset),
          transform: `matrix(${a.matrix.join(" ")})`,
          style: `--station-stroke:${a.strokeWidth}px`,
          class: "route-station",
        }),
      );
    }
  }
  function calculate(fit = false) {
    if (!selected.from || !selected.to) {
      route = null;
      drawRoute();
      result.replaceChildren(
        element(
          "p",
          "route-hint",
          "Выбери две станции в полях или на схеме. Маршрут будет рассчитан по минимальному времени.",
        ),
      );
      return;
    }
    route = R.findRoute(network, selected.from, selected.to, {
      modes: modeList(),
    });
    drawRoute();
    result.replaceChildren();
    if (!route) {
      result.append(
        element(
          "p",
          "route-hint route-error",
          "Нет маршрута выбранными видами транспорта. Включи другие виды или выбери другую станцию.",
        ),
      );
      return;
    }
    const summary = element("div", "route-summary");
    summary.append(
      element("strong", "route-total", R.formatTime(route.seconds)),
      element(
        "span",
        "route-meta",
        `${plural(route.rides, "перегон", "перегона", "перегонов")} · ${plural(route.transfers, "пересадка", "пересадки", "пересадок")}`,
      ),
    );
    result.append(summary);
    result.append(
      element(
        "p",
        "route-direction",
        `${stationLabel(stations.get(selected.from))} → ${stationLabel(stations.get(selected.to))}`,
      ),
    );
    if (!route.steps.length) {
      result.append(
        element("p", "route-hint", "Отправление и прибытие — одна станция."),
      );
      return;
    }
    const groups = [];
    for (const step of route.steps) {
      const last = groups.at(-1);
      if (
        step.mode !== "transfer" &&
        last?.line === step.line &&
        last.mode !== "transfer"
      ) {
        last.steps.push(step);
        last.seconds += step.seconds;
      } else
        groups.push({
          mode: step.mode,
          line: step.line,
          seconds: step.seconds,
          steps: [step],
        });
    }
    const list = element("ol", "route-steps");
    for (const group of groups) {
      const first = group.steps[0],
        last = group.steps.at(-1),
        from = platformStation(first.from),
        to = platformStation(last.to),
        li = element(
          "li",
          `route-step${group.mode === "transfer" ? " route-transfer" : ""}`,
        ),
        head = element("div", "route-step-head");
      head.append(
        element(
          "strong",
          "",
          group.mode === "transfer" ? "Пересадка" : lineLabel(group.line),
        ),
        element("span", "", R.formatTime(group.seconds)),
      );
      li.append(head);
      if (group.mode === "transfer") {
        const a = platforms.get(first.from),
          b = platforms.get(last.to);
        li.append(
          element(
            "p",
            "",
            from.name === to.name ? from.name : `${from.name} → ${to.name}`,
          ),
        );
        li.append(
          element("p", "", `${lineLabel(a.line)} → ${lineLabel(b.line)}`),
        );
      } else {
        li.style.setProperty("--route-color", lines.get(group.line).color);
        li.append(element("p", "", `${from.name} → ${to.name}`));
        const details = element("details"),
          label = element(
            "summary",
            "",
            plural(group.steps.length, "перегон", "перегона", "перегонов"),
          );
        details.append(
          label,
          element(
            "p",
            "",
            [
              from.name,
              ...group.steps.map((s) => platformStation(s.to).name),
            ].join(" → "),
          ),
        );
        li.append(details);
      }
      list.append(li);
    }
    result.append(list);
    if (fit) fitRoute();
  }
  $("#route-form").addEventListener("submit", (event) => {
    event.preventDefault();
    closeAll();
    if (!selected.from || !selected.to) {
      result.replaceChildren(
        element(
          "p",
          "route-hint route-error",
          "Выбери станции из списка или на схеме.",
        ),
      );
      inputs[!selected.from ? "from" : "to"].focus();
      return;
    }
    calculate(true);
  });
  $("#swap-stations").disabled = false;
  $("#swap-stations").addEventListener("click", () => {
    [selected.from, selected.to] = [selected.to, selected.from];
    for (const key of ["from", "to"])
      inputs[key].value = selected[key]
        ? stationLabel(stations.get(selected[key]))
        : "";
    closeAll();
    refreshMarkers();
    updateURL();
    calculate(true);
  });
  document.querySelectorAll('input[name="mode"]').forEach((input) =>
    input.addEventListener("change", () => {
      closeAll();
      calculate(false);
    }),
  );
  $("#build-route").disabled = false;

  network.lines.filter((line) => line.mode === "rail").forEach((line) => {
    const item = element("li"),
      swatch = element("i", "line-swatch");
    swatch.style.setProperty("--line-color", line.color);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, element("span", "", line.name));
    $("#line-key").append(item);
  });
  new ResizeObserver(([entry]) => {
    $(".map-panel").style.setProperty("--map-legend-height", `${entry.target.offsetHeight}px`);
  }).observe($(".map-legend"));
  const params = new URLSearchParams(location.search);
  for (const field of ["from", "to"]) {
    const id = params.get(field);
    if (stations.has(id) && R.isActive(stations.get(id)) && !stations.get(id).hidden) {
      selected[field] = id;
      inputs[field].value = stationLabel(stations.get(id));
    }
  }
  activate(selected.from ? "to" : "from");
  refreshMarkers();
  calculate(Boolean(selected.from && selected.to));
})().catch(() => {
  document.querySelector("#route-result").textContent =
    "Не удалось запустить расчёт маршрута. Обнови страницу.";
});
