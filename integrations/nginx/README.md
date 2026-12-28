# Адреса карты и справочника

- `https://minecraft.vinchiklenin.ru/` — BlueMap, локальный порт 8100.
- `https://minecraft.vinchiklenin.ru/info` — главная инфосайта.
- `https://minecraft.vinchiklenin.ru/transport` — транспортная карта; параметры `from` и `to` сохраняются.
- `/info/ru/…` — остальные статьи, `/info/_assets/…` и `/info/_bundle/…` — ресурсы инфосайта.

`minecraft.conf` — конфигурация `/etc/nginx/sites-available/default` на машине Minecraft. Инфосайт проксируется с `https://vinchiklenin.ru/Minecraft-documentation/`, где он публикуется GitHub Pages. Отдельный адрес облачного Diplodoc не нужен. Обновления GitHub Pages применяются и на новых адресах.

Для публичного доступа TCP 80 → `192.168.0.2:80`, TCP 443 → `192.168.0.2:443`. Оба порта должны вести на nginx, а не на BlueMap (8100). HTTP также остаётся доступен. Внутри домашней сети адрес `http://192.168.0.2/info` позволяет проверить работу сервера независимо от NAT loopback роутера.

HTTPS использует сертификат Let’s Encrypt в `/etc/letsencrypt/live/minecraft.vinchiklenin.ru/`. Certbot установлен из репозитория Ubuntu. Проверки HTTP-01 обслуживаются из `/var/www/letsencrypt/` через отдельный location `/.well-known/acme-challenge/`. Продление запускается `certbot.timer`; hook `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx` проверяет конфигурацию и перезагружает nginx после продления. Приватный ключ сертификата в репозитории не хранится.

Исходник hook — `reload-nginx` в этой папке. На сервер он установлен с правами `755`. Для повторной установки HTTPS-конфигурации сначала нужен выпущенный сертификат по указанным путям.

Главная получает корректный `base`, а транспортная страница — абсолютные пути к ресурсам и ссылкам. В транспортной странице `base` не добавляется: SVG-заливки `url(#…)` должны ссылаться на текущий документ. Остальные статьи сохраняют базовые пути, сформированные сборкой Diplodoc.

Перед установкой сохраните копию действующего файла. После установки выполните `sudo nginx -t` и только при успешной проверке `sudo systemctl reload nginx`. Для отката восстановите копию и повторите проверку и reload.

Кнопка BlueMap настраивается через `SITE_URL` в `/home/ubuntu/minecraft-server/bluemap/web/site-custom/site.js`; для этого домена адрес равен `/info`.
