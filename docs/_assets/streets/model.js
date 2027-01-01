(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CityMapModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  function normalize(value) {
    return String(value).toLocaleLowerCase("ru").replaceAll("ё", "е").replace(/[^а-яa-z0-9]+/g, " ").trim();
  }
  function matches(object, query) {
    const text = normalize([object.name, object.address, ...(object.aliases || [])].join(" "));
    return normalize(query).split(" ").every((word) => text.includes(word));
  }
  function validateEdits(input, catalog) {
    if (!input || input.schemaVersion !== 1 || !Array.isArray(input.objects)) throw new Error("Нужен файл уточнений версии 1.");
    if (input.objects.length > catalog.objects.length) throw new Error("В файле слишком много объектов.");
    const known = new Set(catalog.objects.map((item) => item.id));
    const seen = new Set();
    return input.objects.map((item) => {
      if (!item || !known.has(item.id) || seen.has(item.id)) throw new Error("Неизвестный или повторяющийся объект.");
      seen.add(item.id);
      const result = { id: item.id };
      for (const [key, limit] of [["name", 160], ["address", 200], ["note", 600]]) {
        if (typeof item[key] !== "string" || item[key].length > limit) throw new Error("Проверьте название, адрес и примечание.");
        result[key] = item[key].trim();
      }
      if (!result.name) throw new Error("Название не должно быть пустым.");
      return result;
    });
  }
  function blueMapLink(object) {
    const [x, y, z] = object.position;
    return `https://minecraft.vinchiklenin.ru/#world:${x}:${y}:${z}:100:0.5:0.8:0:0:perspective`;
  }
  return { normalize, matches, validateEdits, blueMapLink };
});
