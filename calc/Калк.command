#!/bin/bash
# Запуск Калка ФФККР (macOS): двойной щелчок по этому файлу
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Не найден Node.js. Установите его с сайта nodejs.org (версия LTS) и запустите снова."
  open https://nodejs.org; read -p "Нажмите Enter…"; exit 1
fi
if [ ! -d node_modules/electron/dist ]; then
  echo "Первый запуск: скачиваю компоненты, это займёт 1-3 минуты..."
  npm install || { read -p "Ошибка. Нажмите Enter…"; exit 1; }
fi
npm run app
