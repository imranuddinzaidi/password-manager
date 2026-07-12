#!/usr/bin/env bash
# Launches the phone emulator (AVD: OGTools_Emulator) and waits until it fully boots.
set -euo pipefail

AVD_NAME="OGTools_Emulator"
PORT="5554"

SDK_DIR="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/c/Users/$USERNAME/AppData/Local/Android/Sdk}}"
EMULATOR_BIN="$SDK_DIR/emulator/emulator.exe"
ADB_BIN="$SDK_DIR/platform-tools/adb.exe"
SERIAL="emulator-$PORT"

if [ ! -x "$EMULATOR_BIN" ]; then
  echo "Error: emulator not found at $EMULATOR_BIN" >&2
  echo "Set ANDROID_SDK_ROOT or ANDROID_HOME to your Android SDK path." >&2
  exit 1
fi

if ! "$EMULATOR_BIN" -list-avds | grep -qx "$AVD_NAME"; then
  echo "Error: AVD '$AVD_NAME' not found. Available AVDs:" >&2
  "$EMULATOR_BIN" -list-avds >&2
  exit 1
fi

echo "Starting phone emulator: $AVD_NAME (port $PORT)"
"$EMULATOR_BIN" -avd "$AVD_NAME" -port "$PORT" -netdelay none -netspeed full &

echo "Waiting for $SERIAL to come online..."
"$ADB_BIN" -s "$SERIAL" wait-for-device

boot_completed=""
until [ "$boot_completed" = "1" ]; do
  boot_completed="$("$ADB_BIN" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
  sleep 2
done

echo "Phone emulator '$AVD_NAME' ($SERIAL) is ready."

PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
echo "Launching app on $SERIAL..."
# sodium's Android build hook forces its compiler temp directory to D:/tmp.
# Keep the hook's source directory on D: as well: it moves the built library
# into this checkout and Windows cannot rename files across drives.
mkdir -p /d/tmp
# Dart's Windows temp-directory lookup needs a Windows path. Sodium converts
# its compiler variables to D:/tmp internally, which is the same directory.
export TEMP='D:\tmp'
export TMP='D:\tmp'
export TMPDIR='D:\tmp'

cd "$PROJECT_ROOT"
flutter run -d "$SERIAL"
