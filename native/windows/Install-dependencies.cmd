@echo off
setlocal
where winget.exe >nul 2>&1
if errorlevel 1 goto no_winget
py -3 -c "import sys; sys.exit(sys.version_info < (3,9))" >nul 2>&1
if not errorlevel 1 goto media
python -c "import sys; sys.exit(sys.version_info < (3,9))" >nul 2>&1
if not errorlevel 1 goto media
winget install --exact --id Python.Python.3.13 --source winget
if errorlevel 1 goto install_error
:media
if exist "%~dp0bin\ffmpeg.exe" if exist "%~dp0bin\ffprobe.exe" goto done
where ffmpeg.exe >nul 2>&1
if errorlevel 1 goto install_media
where ffprobe.exe >nul 2>&1
if not errorlevel 1 goto done
:install_media
winget install --exact --id Gyan.FFmpeg --source winget
if errorlevel 1 goto install_error
:done
echo Setup complete. Close this window, then launch Framecut.exe from Explorer.
pause
exit /b 0
:no_winget
echo Install Python 3.9+ from python.org and FFmpeg with ffprobe from ffmpeg.org.
echo Put ffmpeg.exe and ffprobe.exe in the bin folder beside Framecut.exe or on PATH.
goto failed
:install_error
echo WinGet could not complete installation. Read the message above and the Windows guide.
:failed
pause
exit /b 1
