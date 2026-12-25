# Управление сервером на Ubuntu

Памятка для технической администрации. Игрокам для подключения нужна [отдельная инструкция](connection.md).

## Доступ к машине

Запроси у администраторов файл `ssh-key` и имя пользователя для входа. Подключись к консоли по адресу `minecraft.vinchiklenin.ru` — это тот же адрес, который используется для карты:

```bash
ssh -i ./ssh-key ИМЯ_ПОЛЬЗОВАТЕЛЯ@minecraft.vinchiklenin.ru
```

Вместо `ИМЯ_ПОЛЬЗОВАТЕЛЯ` подставь выданное имя. Если ключ находится в другой папке, укажи путь к нему вместо `./ssh-key`.

## Консоль сервера

Для просмотра доступных screen-сессий:

```bash
screen -ls
```

Если сервер уже работает, подключись к его сессии:

```bash
screen -r ИМЯ_СЕССИИ
```

Имя сессии возьми из вывода `screen -ls`. Не запускай второй экземпляр поверх работающего сервера.

## Запуск сервера

Выполни последовательно:

```bash
cd minecraft-spigot
```

```bash
screen
```

В открывшейся screen-сессии запусти сервер:

```bash
java -Xms6500M -Xmx6500M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Dusing.aikars.flags=https://mcflags.emc.gs -Daikars.new.flags=true -jar server.jar nogui
```

Чтобы выйти из screen, оставив сервер работающим, нажми `Ctrl+A`, затем `D`. Для возвращения используй `screen -r ИМЯ_СЕССИИ`.

## Штатная остановка

В консоли Minecraft выполни последовательно:

```text
save-all
stop
```

Дождись завершения процесса перед выключением ВМ или обслуживанием файлов мира.
