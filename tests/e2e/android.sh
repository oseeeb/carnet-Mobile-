#!/usr/bin/env bash
# Installe les deux versions : parcours complet sur la version de débogage, démarrage seul sur celle publiée.
set -euo pipefail
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
timeout -k 10 600 node tests/e2e/android.mjs
APK=android/app/build/outputs/apk/release/app-release.apk
adb install -r "$APK"
adb logcat -c
adb shell am start -W -n com.carnetsante.mobile.test/com.carnetsante.mobile.MainActivity
sleep 8
adb exec-out screencap -p > captures-android/7-version-publiee.png
adb shell pidof com.carnetsante.mobile.test
# L'écran d'accueil doit être visible dans la version optimisée.
adb shell uiautomator dump /sdcard/u.xml >/dev/null
adb exec-out cat /sdcard/u.xml | grep -Eq "Créer mon carnet|Create my record" && echo "✓ version publiée : écran d'accueil affiché"
