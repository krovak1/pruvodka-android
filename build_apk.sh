#!/bin/bash
# Lokální build APK přes Expo prebuild + Gradle
# Bez registrace, bez cloudu, bez EAS

set -e
cd "$(dirname "$0")"

echo "=== Průvodka zboží – lokální Android APK build ==="
echo ""

# Kontrola Java
if ! command -v java &>/dev/null; then
  echo "❌ Java nenalezena."
  exit 1
fi
JAVA_VER=$(java -version 2>&1 | head -1)
echo "✓ Java: $JAVA_VER"

# Kontrola ANDROID_HOME
if [ -z "$ANDROID_HOME" ]; then
  for candidate in "$HOME/Android/Sdk" "$HOME/.local/lib/android/sdk" "/opt/android-sdk"; do
    if [ -d "$candidate" ]; then
      export ANDROID_HOME="$candidate"
      break
    fi
  done
fi
if [ -z "$ANDROID_HOME" ] || [ ! -d "$ANDROID_HOME" ]; then
  echo "❌ ANDROID_HOME není nastaven."
  exit 1
fi
echo "✓ ANDROID_HOME: $ANDROID_HOME"

# npm install
if [ ! -d "node_modules" ]; then
  echo "→ npm install..."
  npm install
fi

# Expo prebuild
if [ ! -d "android" ]; then
  echo "→ expo prebuild..."
  npx expo prebuild --platform android --no-install
else
  echo "✓ android/ existuje (smaž pro čerstvý prebuild)"
fi

# Přidej Java 25 kompatibilitu do gradle.properties
GRADLE_PROPS="android/gradle.properties"
if ! grep -q "org.gradle.jvmargs" "$GRADLE_PROPS" 2>/dev/null; then
  echo "" >> "$GRADLE_PROPS"
  echo "org.gradle.jvmargs=-Xmx4g --add-opens=java.base/java.io=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.util=ALL-UNNAMED" >> "$GRADLE_PROPS"
else
  # Přidej --add-opens pokud tam ještě nejsou
  if ! grep -q "add-opens" "$GRADLE_PROPS"; then
    sed -i 's/org.gradle.jvmargs=.*/& --add-opens=java.base\/java.io=ALL-UNNAMED --add-opens=java.base\/java.lang=ALL-UNNAMED --add-opens=java.base\/java.util=ALL-UNNAMED/' "$GRADLE_PROPS"
  fi
fi

# Nastav Kotlin toolchain na 17 (kompatibilní s Java 25 přes JVM toolchain)
BUILD_GRADLE="android/build.gradle"
if grep -q "kotlinOptions" "$BUILD_GRADLE" 2>/dev/null; then
  echo "✓ kotlinOptions nalezeny"
fi

echo ""
echo "→ Gradle assembleRelease..."
cd android
chmod +x gradlew

# Spusť s explicitním přidáním Java modulů
GRADLE_OPTS="--add-opens=java.base/java.io=ALL-UNNAMED \
  --add-opens=java.base/java.lang=ALL-UNNAMED \
  --add-opens=java.base/java.util=ALL-UNNAMED \
  --add-opens=java.base/java.lang.reflect=ALL-UNNAMED \
  --add-opens=java.base/sun.nio.ch=ALL-UNNAMED" \
./gradlew assembleRelease \
  -Dfile.encoding=UTF-8 \
  --no-daemon \
  2>&1

cd ..

FINAL_APK=$(find android/app/build/outputs/apk/ -name "*.apk" 2>/dev/null | head -1)
if [ -n "$FINAL_APK" ]; then
  cp "$FINAL_APK" ./pruvodka-zbozi.apk
  echo ""
  echo "✅ APK hotové: $(pwd)/pruvodka-zbozi.apk"
  echo "   Velikost: $(du -sh pruvodka-zbozi.apk | cut -f1)"
  echo ""
  echo "Instalace: adb install pruvodka-zbozi.apk"
  echo "Nebo přenes APK do telefonu a otevři."
else
  echo "❌ APK nenalezeno."
  exit 1
fi
