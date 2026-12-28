#!/usr/bin/env bash
# Fedora – spusť jednou pod svým běžným účtem. Nikdy tento adresář neukládej do gitu.
set -euo pipefail
umask 077
for cmd in gh keytool openssl; do
  command -v "$cmd" >/dev/null || { echo "Doinstaluj nástroje příkazem sudo dnf install gh java-21-openjdk-headless openssl"; exit 1; }
done
gh auth status --hostname github.com >/dev/null 2>&1 || gh auth login -h github.com -w -p https
[[ "$(gh api user -q .login)" = krovak1 ]] || { echo 'Přihlas se jako krovak1.'; exit 1; }
root="$HOME/.local/share/krovak1-podpisy"
mkdir -p "$root"
chmod 700 "$root"
cd "$root"
for app in mujdoom farma-zvirat pruvodka-android; do
  repo="krovak1/$app"
  if [[ -f "$app/spusteno" ]]; then echo "$app už zpracováno"; continue; fi
  names=$(gh secret list -R "$repo" --json name --jq '.[].name')
  if grep -Eq '^PODPIS_(P12|HESLO)$' <<< "$names" && [[ ! -e "$app/rozpracovano" ]]; then
    echo "$repo už má klíč nebo heslo, nic nepřepisuji."; continue
  fi
  mkdir -p "$app"
  if [[ ! -e "$app/klic.p12" ]]; then
    openssl rand -hex 32 > "$app/heslo"
    keytool -genkeypair -storetype PKCS12 -alias "$app" -keyalg RSA -keysize 4096 -validity 12000 \
      -keystore "$app/klic.p12" -storepass:file "$app/heslo" -dname "CN=krovak1, OU=$app" </dev/null
  fi
  keytool -exportcert -alias "$app" -keystore "$app/klic.p12" -storepass:file "$app/heslo" > "$app/cert.der"
  fp=$(sha256sum "$app/cert.der" | cut -d' ' -f1)
  echo "$repo SHA-256 $fp"
  touch "$app/rozpracovano"
  base64 -w0 "$app/klic.p12" | gh secret set PODPIS_P12 -R "$repo"
  gh secret set PODPIS_HESLO -R "$repo" < "$app/heslo"
  gh variable set ANDROID_CERT_SHA256 -R "$repo" --body "$fp"
  gh workflow run vydat-android.yml -R "$repo" --ref main -f cil=github
  mv "$app/rozpracovano" "$app/spusteno"
done
echo "Ulož bezpečnou offline zálohu celé složky $root včetně hesel. Nikomu ji neposílej."
