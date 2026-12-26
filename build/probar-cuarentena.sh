#!/bin/bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Alevi Peña
# Uso (solo en GitHub Actions, macOS): build/probar-cuarentena.sh Liza-Chess-darwin-arm64.tar.gz
# ¿Le basta «xattr -cr» al paquete generado en macOS? Imita una descarga y sigue los pasos del README.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'Solo se ejecuta en GitHub Actions.'; exit 1; }
tmp=$(mktemp -d)
tar -xzf "$1" -C "$tmp"
app="$tmp/Liza-Chess-darwin-arm64/Liza Chess.app"
sw_vers; spctl --status || true
echo '— Firma tal como sale del paquete'
codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv "$app" 2>&1 | grep -E 'Signature|Identifier'
echo '— Con cuarentena, como si viniera del navegador'
xattr -r -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;" "$app"
spctl --assess --type execute --verbose=2 "$app" || echo '(Gatekeeper la rechaza, como se esperaba)'
echo '— Tras xattr -cr, sin volver a firmar'
xattr -cr "$app"
if xattr -r "$app" | grep -q com.apple.quarantine; then echo 'Queda cuarentena'; exit 1; fi
codesign --verify --deep --strict "$app"
rm -rf "/Applications/Liza Chess.app"
mv "$app" /Applications/
open -n "/Applications/Liza Chess.app" --env LIZA_DATA="$tmp/datos"
for _ in $(seq 30); do [ -f "$tmp/datos/liza.db" ] && break; sleep 1; done
[ -f "$tmp/datos/liza.db" ] || { echo 'No abrió con open'; exit 1; }
sleep 3
pgrep -f "/Applications/Liza Chess.app/Contents/MacOS/Liza Chess" >/dev/null || { echo 'Se cerró sola'; exit 1; }
pkill -f "/Applications/Liza Chess.app/Contents/MacOS/Liza Chess" || true
echo 'Correcto: con xattr -cr basta; abre desde Aplicaciones con open.'
