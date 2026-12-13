@echo off
title AviCore SMS Enterprise Deploy
cd /d "%~dp0"

call npm install
if errorlevel 1 goto fail

call npm run build
if errorlevel 1 goto fail

call npx firebase-tools use avicore-sms
if errorlevel 1 goto fail

call npx firebase-tools deploy --only hosting
if errorlevel 1 goto fail

echo.
echo DEPLOY COMPLETE
echo https://avicore-sms.web.app
pause
exit /b 0

:fail
echo.
echo DEPLOY FAILED
pause
exit /b 1
