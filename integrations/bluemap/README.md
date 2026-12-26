# Оформление BlueMap

Дополнение к карте: NT Sakharov, зелёная палитра, тёмные панели, кнопка с пиксельным знаком для перехода на сайт документации. Штатные светлая и контрастная темы сохраняются и используют ту же палитру.

## Где менять ссылку

В файле `site-custom/site.js` измени значение `SITE_URL` в начале файла. На сервере файл находится здесь:

```text
/home/ubuntu/minecraft-server/bluemap/web/site-custom/site.js
```

Текущий адрес: `/info` на домене карты. Он обслуживается конфигурацией из `integrations/nginx/`.

После сохранения обнови карту с очисткой кэша (`Ctrl+F5`). Перезапуск Minecraft не требуется.

## Установка

Скопируй `site-custom` в `/home/ubuntu/minecraft-server/bluemap/web/`. В ту же папку добавь проверенные ресурсы из основного сайта:

- `docs/_assets/brand/mark.svg` → `mark.svg`;
- `docs/_assets/favicon.svg` → `favicon.svg`;
- `docs/_assets/fonts/NTSakharov-Regular.woff2` → `NTSakharov-Regular.woff2`;
- `docs/_assets/fonts/NTSakharov-Medium.ttf` → `NTSakharov-Medium.ttf`.

В `/home/ubuntu/minecraft-server/plugins/BlueMap/webapp.conf` добавь пути в существующие списки `scripts` и `styles`, сохранив другие дополнения:

```text
scripts: ["site-custom/site.js?v=2"]
styles: ["site-custom/site.css?v=1"]
```

Для немедленного применения добавь эти же значения в массивы `scripts` и `styles` файла `/home/ubuntu/minecraft-server/bluemap/web/settings.json`. При следующем запуске BlueMap возьмёт их из `webapp.conf`. Штатные `index.html` и собранные JS/CSS BlueMap не изменяются.

При обновлении оформления увеличивай `v` в обоих файлах конфигурации, чтобы посетители получили новую версию из кэша. Ключи SSH и параметры доступа в это дополнение не входят.
