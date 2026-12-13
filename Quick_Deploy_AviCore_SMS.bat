@echo off
title AviCore SMS Quick Deploy

cd /d C:\AviCore_SMS_Core

call npm run build

if errorlevel 1 (
 echo BUILD FAILED
 pause
 exit /b
)

firebase deploy --only hosting

echo.
echo https://avicore-sms.web.app

pause
