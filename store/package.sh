#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
release=$(mktemp -d)
trap 'rm -rf "$release"' EXIT
zip -Xq "$release/almonium-chrome.zip" manifest.json background.js shared.js card.js content.js review.js settings.js popup.html popup.js welcome.html styles.css icons/icon{16,48,128}.png icons/logo-tint.svg icons/google-translate-{color,white}.png icons/toolbar{16,24,32}.png
unzip -tq "$release/almonium-chrome.zip"
mv "$release/almonium-chrome.zip" dist/
zip -Xq "$release/almonium-store-kit.zip" store/{README.md,description.txt,reviewer-instructions.txt,privacy.md} store/images/*.png icons/icon128.png dist/almonium-chrome.zip
unzip -tq "$release/almonium-store-kit.zip"
mv "$release/almonium-store-kit.zip" dist/
