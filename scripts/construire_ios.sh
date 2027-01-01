#!/usr/bin/env bash
# Usage : construire_ios.sh simulateur | ipa   (macOS avec Xcode)
set -euo pipefail
cd "$(dirname "$0")/../ios/App"
commun=(-project App.xcodeproj -scheme App -configuration Release -derivedDataPath build CODE_SIGNING_ALLOWED=NO
  MARKETING_VERSION="${VERSION_APP:-1.0.0}" CURRENT_PROJECT_VERSION="${VERSION_CODE:-1}")
if [ "$1" = simulateur ]; then
  xcodebuild "${commun[@]}" -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build 2>&1 | tee build.log | grep -E "error:|warning: .*carnet|BUILD" || { tail -40 build.log; exit 1; }
  app=build/Build/Products/Release-iphonesimulator/App.app
  ditto -c -k --keepParent "$app" "../../carnet-sante-ios-simulateur.zip"
else
  xcodebuild "${commun[@]}" -sdk iphoneos -destination 'generic/platform=iOS' build 2>&1 | tee build.log | grep -E "error:|BUILD" || { tail -40 build.log; exit 1; }
  rm -rf build/ipa && mkdir -p build/ipa/Payload
  cp -R build/Build/Products/Release-iphoneos/App.app build/ipa/Payload/
  (cd build/ipa && zip -qry ../../../../carnet-sante-ios-non-signe.ipa Payload)
fi
grep -q "BUILD SUCCEEDED" build.log
