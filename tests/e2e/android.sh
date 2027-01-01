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
# L'écran d'accueil doit être visible dans la version optimisée. Le texte de la WebView peut manquer au premier relevé.
for _ in 1 2 3 4 5 6 7 8; do
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 || true
  ecran=$(adb exec-out cat /sdcard/u.xml 2>/dev/null || true)
  if [[ "$ecran" == *"Créer mon carnet"* || "$ecran" == *"Create my record"* ]]; then
    echo "✓ version publiée : écran d'accueil affiché"
    exit 0
  fi
  sleep 2
done
echo "✗ version publiée : écran d'accueil introuvable"
echo "$ecran" | head -c 3000
exit 1
