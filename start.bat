@echo off
title BO Scanner Server
cd /d C:\BOScanner
start http://localhost:3002
node --watch-path=server\index.js --watch-path=server\db.js --watch-path=server\utils server\index.js
pause
