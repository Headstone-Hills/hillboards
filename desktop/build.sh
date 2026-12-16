#!/bin/sh
# Builds release/HillBoards.app and release/HillBoards.dmg (needs Xcode's command line tools).
set -eu
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
npm run build
rm -rf release && mkdir -p release/tmp
APP=release/HillBoards.app
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp -R dist/. "$APP/Contents/Resources/web/"
rm -f "$APP/Contents/Resources/web/sw.js" "$APP/Contents/Resources/web/_headers"
cp LICENSE "$APP/Contents/Resources/"
for arch in arm64 x86_64; do
  swiftc -O -target "$arch-apple-macos14.0" desktop/main.swift -o "release/tmp/$arch"
done
lipo -create release/tmp/arm64 release/tmp/x86_64 -output "$APP/Contents/MacOS/HillBoards"

ICONS=release/tmp/icon.iconset && mkdir "$ICONS"
for s in 16 32 128 256 512; do
  sips -z $s $s public/icon-512.png --out "$ICONS/icon_${s}x$s.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) public/icon-512.png --out "$ICONS/icon_${s}x$s@2x.png" >/dev/null
done
iconutil -c icns "$ICONS" -o "$APP/Contents/Resources/icon.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>HillBoards</string>
  <key>CFBundleIdentifier</key><string>io.github.headstone-hills.hillboards</string>
  <key>CFBundleExecutable</key><string>HillBoards</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>© 2026 HillBoards contributors. MIT licence.</string>
</dict></plist>
PLIST
# Signed on this machine only; a Developer ID and notarization would be needed to open without a warning.
codesign --force --sign - "$APP"

mkdir release/tmp/dmg && cp -R "$APP" release/tmp/dmg/ && ln -s /Applications release/tmp/dmg/Applications
hdiutil create -volname HillBoards -srcfolder release/tmp/dmg -ov -format UDZO release/HillBoards.dmg >/dev/null
rm -rf release/tmp
echo "Built release/HillBoards.dmg"
