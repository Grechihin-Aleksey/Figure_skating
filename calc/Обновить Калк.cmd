@echo off
chcp 65001 >nul
rem Обновление Калка ФФККР с GitHub (Windows): двойной щелчок по этому файлу.
rem Соревнования (папка data) не трогаются, копия сезонов и правил - в папке backup.
cd /d "%~dp0"
where node >nul 2>nul || (echo Не найден Node.js. Установите его с сайта nodejs.org ^(версия LTS^) и запустите снова. & start https://nodejs.org & pause & exit /b 1)
node tools\update.mjs
echo.
pause
