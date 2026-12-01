@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 知生 CampusCue - 本地文件服务

set "NODE_EXE="
where node >nul 2>nul
if %errorlevel%==0 set "NODE_EXE=node"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"

if not defined NODE_EXE (
  echo [提示] 未找到 Node.js。
  echo 请安装 Node.js 20.19+ 或 22.12+，或使用 Windows 桌面版。
  pause
  exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
  echo [提示] 尚未安装依赖，请先在项目目录运行 npm install。
  pause
  exit /b 1
)

"%NODE_EXE%" -e "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  echo 知生 CampusCue 已经启动。
  start "" "http://127.0.0.1:4173"
  exit /b 0
)

if not exist "dist\index.html" (
  echo 首次启动正在构建页面，请稍候...
  "%NODE_EXE%" "node_modules\typescript\bin\tsc" --build
  if errorlevel 1 (
    echo 页面构建失败，请查看上方错误信息。
    pause
    exit /b 1
  )
  "%NODE_EXE%" "node_modules\vite\bin\vite.js" build
  if errorlevel 1 (
    echo 页面构建失败，请查看上方错误信息。
    pause
    exit /b 1
  )
)

echo.
echo 知生 CampusCue 本地文件服务已启动。
echo 数据保存位置：%~dp0data
echo 关闭此窗口即可停止服务，已保存的数据不会被删除。
echo.

set "CAMPUSCUE_OPEN_BROWSER=1"
"%NODE_EXE%" "server\server.mjs"
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
