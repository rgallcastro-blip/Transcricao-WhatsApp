@echo off
chcp 65001 >nul
title Bot WhatsApp - Dashboard

echo ========================================
echo   Bot WhatsApp - Iniciando...
echo ========================================
echo.

cd /d "%~dp0"

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo ERRO: Node.js nao encontrado. Instale em https://nodejs.org/
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Instalando dependencias do Node.js...
    npm install
    if %errorlevel% neq 0 (
        echo.
        echo ERRO: falha ao instalar dependencias.
        pause
        exit /b 1
    )
)

echo.
echo Iniciando o bot WhatsApp...
echo Acesse o dashboard em: http://localhost:3000
echo.
echo Pressione CTRL+C para encerrar o bot.
echo.
npm start

if %errorlevel% neq 0 (
    echo.
    echo O bot encerrou com erro (codigo %errorlevel%).
)
pause
