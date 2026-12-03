#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
app="Framecut.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
swiftc -target "$(uname -m)-apple-macos13" -O -module-cache-path "${TMPDIR:-/tmp}/framecut-swift-cache" native/App.swift -o "$app/MacOS/Framecut"
cp native/Info.plist "$app/Info.plist"
cp runtime.py engine.py service.py mcp.py publish.py platforms.py "$app/Resources/"
cp -R ui "$app/Resources/"
if [ -f native/AppIcon.icns ]; then cp native/AppIcon.icns "$app/Resources/"; fi
codesign --force --sign - "Framecut.app"
