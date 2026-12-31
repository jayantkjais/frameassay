@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
    python -I -B serve.py --open
) else (
    py -3 -I -B serve.py --open
)
if errorlevel 1 (
    echo FrameAssay needs Python 3 and the full extracted app folder.
    pause
)
