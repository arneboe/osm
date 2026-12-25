@echo off
if not exist "%~dp0app\OpenSoundMeter.exe" echo Start build.cmd first.& pause& exit /b 1
start "" "%~dp0app\OpenSoundMeter.exe"
