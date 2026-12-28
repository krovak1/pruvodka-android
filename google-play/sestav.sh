#!/usr/bin/env bash
set -euo pipefail
npm install --no-audit --no-fund; npx expo prebuild --platform android --no-install
cd android
chmod +x gradlew; ./gradlew --no-daemon bundleRelease
cp app/build/outputs/bundle/release/app-release.aab "$GITHUB_WORKSPACE/vystup-play/app.aab"
