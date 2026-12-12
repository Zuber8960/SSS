@echo off
set ROOT=%~dp0

echo Starting Backend...
cd /d "%ROOT%backend"
pm2 describe backend >nul 2>&1
if %errorlevel% == 0 (
    pm2 restart backend
) else (
    pm2 start server.js --name backend
)

echo Starting Frontend...
cd /d "%ROOT%frontend"
pm2 describe frontend >nul 2>&1
if %errorlevel% == 0 (
    pm2 restart frontend
) else (
    pm2 start ecosystem.config.cjs --name frontend
)

echo.
echo Done. Run "pm2 list" to check status.
pause
