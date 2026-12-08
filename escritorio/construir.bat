@echo off
rem ============================================================================
rem  Arma la version de escritorio (portable) de Planner de Cortes para Windows.
rem  1) Descarga electron-v45.5.0-win32-x64.zip desde
rem     https://github.com/electron/electron/releases  y descomprimelo en
rem     escritorio\runtime
rem  2) Ejecuta este archivo. El programa queda en escritorio\PlannerDeCortes
rem  La interfaz es la misma de la web (..\index.html). No borra "datos".
rem ============================================================================
setlocal
set "HERE=%~dp0"
set "RT=%HERE%runtime"
set "OUT=%HERE%PlannerDeCortes"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

if not exist "%RT%\electron.exe" goto :noruntime
if not exist "%HERE%..\index.html" goto :nosrc

if not exist "%OUT%" mkdir "%OUT%"
robocopy "%RT%" "%OUT%" /E /XD datos /XF electron.exe default_app.asar /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto :errcopy
copy /y "%RT%\electron.exe" "%OUT%\PlannerDeCortes.exe" >nul
if errorlevel 1 goto :errcopy

"%CSC%" /nologo /out:"%TEMP%\IconPatcher.exe" "%HERE%IconPatcher.cs"
if not errorlevel 1 "%TEMP%\IconPatcher.exe" "%OUT%\PlannerDeCortes.exe" "%HERE%icon.ico"
del /q "%TEMP%\IconPatcher.exe" 2>nul

if not exist "%OUT%\resources\app" mkdir "%OUT%\resources\app"
for %%F in (main.js preload.js package.json icon.ico) do copy /y "%HERE%%%F" "%OUT%\resources\app\%%F" >nul
copy /y "%HERE%..\index.html" "%OUT%\resources\app\app.html" >nul
echo.
echo Listo: %OUT%\PlannerDeCortes.exe
exit /b 0

:noruntime
echo ERROR: falta "%RT%\electron.exe" (lee las instrucciones al inicio de este archivo)
exit /b 1
:nosrc
echo ERROR: falta index.html en la carpeta de arriba
exit /b 1
:errcopy
echo ERROR copiando archivos (cierra el programa si esta abierto)
exit /b 1
