# Průvodka zboží – Android

Mobilní verze aplikace Průvodka zboží pro Android.

## Funkce

- 📦 **Správa zboží** – přidávání, editace, mazání, vyhledávání, kategorie
- 📋 **Objednávky / průvodky** – tvorba, editace, stavy (otevřená / dokončená / zrušená)
- 🖨️ **Tisk přes síť** – IPP (port 631) nebo RAW TCP (port 9100)
- 💾 **Import / Export** – JSON kompatibilní s desktopovou verzí
- ⚙️ **Nastavení** – název firmy, tiskárna, kategorie

## Instalace APK

### Varianta 1: EAS Build (doporučeno, cloud build zdarma)

1. Nainstalujte Node.js
2. Přihlaste se na [expo.dev](https://expo.dev) (zdarma)
3. V adresáři projektu:
   ```bash
   npm install
   npx eas-cli@latest login
   npx eas-cli@latest init
   ./build_apk.sh        # Linux/Mac
   build_apk.bat         # Windows
   ```
4. Po dokončení buildu stáhněte APK z odkazu na expo.dev

### Varianta 2: Lokální build (potřeba Android Studio)

```bash
npm install
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

## Tisk

Aplikace podporuje dvě metody tisku:

| Metoda | Port | Vhodné pro |
|--------|------|------------|
| IPP    | 631  | Epson, HP, Brother síťové tiskárny |
| RAW TCP | 9100 | Termální/pokladní tiskárny |

Nastavení IP adresy tiskárny v **Nastavení → Síťová tiskárna**.

## Import / Export

- Export: záloha jako JSON soubor → sdílení přes e-mail, cloud apod.
- Import: načtení JSON ze souboru (kompatibilní s desktopovou verzí)
- Desktopová verze ukládá data v `database.json` – lze přímo importovat

## Kompatibilita

- Android 7.0+ (API 24)
- Síťová tiskárna musí být dostupná na stejné Wi-Fi síti
