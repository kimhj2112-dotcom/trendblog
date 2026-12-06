@echo off
cd /d "%~dp0"
set TRENDBLOG_MODE=auto
start "" http://localhost:8770
python server.py
