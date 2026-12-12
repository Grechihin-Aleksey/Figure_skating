@echo off
chcp 65001 >nul
rem Запуск Калка ФФККР (Windows): двойной щелчок по этому файлу
cd /d "%~dp0"
where node >nul 2>nul || (echo Не найден Node.js. Установите его с сайта nodejs.org ^(версия LTS^) и запустите снова. & start https://nodejs.org & pause & exit /b 1)
if not exist node_modules\electron\dist ( echo Первый запуск: скачиваю компоненты, это займёт 1-3 минуты... & call npm install || (pause & exit /b 1) )
start "" /b cmd /c npm run app
