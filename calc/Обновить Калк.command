#!/bin/bash
# Обновление Калка ФФККР с GitHub (macOS): двойной щелчок по этому файлу.
# Соревнования (папка data) не трогаются, копия сезонов и правил — в папке backup.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Не найден Node.js. Установите его с сайта nodejs.org (версия LTS) и запустите снова."
  open https://nodejs.org; read -p "Нажмите Enter…"; exit 1
fi
node tools/update.mjs
echo
read -p "Нажмите Enter, чтобы закрыть окно…"
