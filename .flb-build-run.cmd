@echo off
set "NODE_OPTIONS=--openssl-legacy-provider"
set "ELECTRON_BUILDER_CACHE=C:\Users\Nicl\AppData\Local\electron-builder\Cache"
call npm run build -- --skipElectronBuild
if errorlevel 1 exit /b 1
call node .flb-build-run.cjs
if errorlevel 1 exit /b 1
set "JAVA_HOME=C:\Users\Nicl\AppData\Local\Temp\jdk21\jdk-21.0.13.1+2"
set "ANDROID_HOME=C:\Users\Nicl\AppData\Local\Android\Sdk"
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
call npm run android:apk
if errorlevel 1 exit /b 1
copy /Y "android\app\build\outputs\apk\debug\app-debug.apk" "dist_electron\FLB Music 2.8.0.apk"
