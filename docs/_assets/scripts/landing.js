"use strict";

document.documentElement.classList.add("js-enabled");

const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#primary-nav");
menuButton.hidden = false;
const closeMenu = () => {
  menuButton.setAttribute("aria-expanded", "false");
  navigation.classList.remove("is-open");
};
menuButton.addEventListener("click", () => {
  const open = menuButton.getAttribute("aria-expanded") !== "true";
  menuButton.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("is-open", open);
});
navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    menuButton.getAttribute("aria-expanded") === "true"
  ) {
    closeMenu();
    menuButton.focus();
  }
});

const scenes = [
  {
    image: "celebration.webp",
    label: "01 / НОЧЬ НА НАБЕРЕЖНОЙ",
    alt: "Фейерверки над освещёнными башнями и набережной сервера",
  },
  {
    image: "avenue.webp",
    label: "02 / УЛИЦЫ НА ЗАКАТЕ",
    alt: "Залитая закатным светом улица между стеклянным и медным зданиями",
  },
  {
    image: "archipelago.webp",
    label: "03 / АРХИПЕЛАГ С ВЫСОТЫ",
    alt: "Панорама Центрального архипелага и построек у воды",
  },
];
const heroImage = document.querySelector("#hero-image");
const sceneLabel = document.querySelector("#scene-label");
const sceneButtons = [...document.querySelectorAll("[data-scene]")];
let sceneRequest = 0;
document.querySelector(".scene-picker").hidden = false;
sceneButtons.forEach((button) =>
  button.addEventListener("click", async () => {
    const request = ++sceneRequest;
    const scene = scenes[Number(button.dataset.scene)];
    const source = new URL(
      `../_assets/images/world/${scene.image}`,
      document.baseURI,
    ).href;
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      return;
    }
    if (request !== sceneRequest) return;
    heroImage.src = source;
    heroImage.alt = scene.alt;
    sceneLabel.textContent = scene.label;
    sceneButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  }),
);

const copyButton = document.querySelector("[data-copy-address]");
const copyStatus = document.querySelector("#copy-status");
if (navigator.clipboard && window.isSecureContext) {
  copyButton.hidden = false;
  copyButton.setAttribute(
    "aria-label",
    "Скопировать адрес сервера minecraft.vinchiklenin.ru",
  );
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(copyButton.dataset.copyAddress);
      copyStatus.textContent = "Адрес сервера скопирован";
    } catch {
      copyStatus.textContent = "Скопируй адрес: minecraft.vinchiklenin.ru";
    }
  });
}
