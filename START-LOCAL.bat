@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 goto use_py
where python >nul 2>nul
if %errorlevel%==0 goto use_python
echo Python is required for this local preview.
echo Install Python or use another static HTTP server, then open http://127.0.0.1:8000/
pause
exit /b 1

:use_py
start "Blyns Airlines Preview" cmd /c "timeout /t 2 /nobreak ^>nul ^& start http://127.0.0.1:8000/"
py -m http.server 8000 --bind 127.0.0.1
exit /b %errorlevel%

:use_python
start "Blyns Airlines Preview" cmd /c "timeout /t 2 /nobreak ^>nul ^& start http://127.0.0.1:8000/"
python -m http.server 8000 --bind 127.0.0.1
exit /b %errorlevel%
