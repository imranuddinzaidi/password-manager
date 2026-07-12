#!/usr/bin/env bash
# Launches the 10-inch tablet emulator (AVD: Tablet_10in_WXGA) and waits until it fully boots.
set -euo pipefail

AVD_NAME="Tablet_10in_WXGA"
PORT="5558"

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

echo "Starting 10-inch tablet emulator: $AVD_NAME (port $PORT)"
"$EMULATOR_BIN" -avd "$AVD_NAME" -port "$PORT" -netdelay none -netspeed full &

echo "Waiting for $SERIAL to come online..."
"$ADB_BIN" -s "$SERIAL" wait-for-device

boot_completed=""
until [ "$boot_completed" = "1" ]; do
  boot_completed="$("$ADB_BIN" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
  sleep 2
done

echo "10-inch tablet emulator '$AVD_NAME' ($SERIAL) is ready."

PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
echo "Launching app on $SERIAL..."
cd "$PROJECT_ROOT"
flutter run -d "$SERIAL"
