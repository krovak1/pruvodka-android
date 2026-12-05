@echo off
REM Lokální build APK přes Expo prebuild + Gradle
REM Bez registrace, bez cloudu, bez EAS
REM
REM Požadavky:
REM   - Node.js
REM   - Java JDK 17+ (zkontroluj: java -version)
REM   - Android SDK (Android Studio nebo command-line tools)
REM   - Nastav ANDROID_HOME, např.: set ANDROID_HOME=C:\Users\%USERNAME%\AppData\Local\Android\Sdk

cd /d "%~dp0"
echo === Průvodka zboží - lokalni Android APK build ===
echo.

REM Kontrola Java
java -version >nul 2>&1
if errorlevel 1 (
    echo CHYBA: Java nenalezena. Nainstaluj JDK 17 z https://adoptium.net
    pause & exit /b 1
)
echo OK: Java nalezena

REM ANDROID_HOME
if "%ANDROID_HOME%"=="" (
    set ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk
)
if not exist "%ANDROID_HOME%" (
    echo CHYBA: ANDROID_HOME=%ANDROID_HOME% neexistuje
    echo Nastav promennou ANDROID_HOME na cestu k Android SDK
    pause & exit /b 1
)
echo OK: ANDROID_HOME=%ANDROID_HOME%

REM npm install
if not exist "node_modules" (
    echo npm install...
    call npm install
)

REM Expo prebuild
if not exist "android" (
    echo expo prebuild...
    call npx expo prebuild --platform android --no-install
) else (
    echo OK: android/ existuje, preskakuji prebuild
)

REM Gradle build
echo.
echo Gradle assembleRelease...
cd android
call gradlew.bat assembleRelease
cd ..

REM Najdi APK
for /r "android\app\build\outputs\apk" %%f in (*.apk) do (
    copy "%%f" "pruvodka-zbozi.apk" >nul
    echo.
    echo APK hotove: %CD%\pruvodka-zbozi.apk
    echo.
    echo Instalace pres ADB:
    echo   adb install pruvodka-zbozi.apk
    goto :done
)
echo CHYBA: APK nenalezeno
:done
pause
