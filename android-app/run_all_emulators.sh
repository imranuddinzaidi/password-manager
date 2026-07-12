#!/usr/bin/env bash
# Launches phone, 7-inch tablet, and 10-inch tablet emulators together
# (each on its own port) and waits until all three fully boot.
set -euo pipefail

SDK_DIR="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/c/Users/$USERNAME/AppData/Local/Android/Sdk}}"
EMULATOR_BIN="$SDK_DIR/emulator/emulator.exe"
ADB_BIN="$SDK_DIR/platform-tools/adb.exe"

if [ ! -x "$EMULATOR_BIN" ]; then
  echo "Error: emulator not found at $EMULATOR_BIN" >&2
  echo "Set ANDROID_SDK_ROOT or ANDROID_HOME to your Android SDK path." >&2
  exit 1
fi

# name:avd:port
DEVICES=(
  "Phone:OGTools_Emulator:5554"
  "7-inch Tablet:Tablet_7in_WSVGA:5556"
  "10-inch Tablet:Tablet_10in_WXGA:5558"
)

AVAILABLE_AVDS="$("$EMULATOR_BIN" -list-avds)"
PIDS=()
SERIALS=()

for entry in "${DEVICES[@]}"; do
  IFS=":" read -r LABEL AVD_NAME PORT <<< "$entry"

  if ! grep -qx "$AVD_NAME" <<< "$AVAILABLE_AVDS"; then
    echo "Error: AVD '$AVD_NAME' not found. Available AVDs:" >&2
    echo "$AVAILABLE_AVDS" >&2
    exit 1
  fi

  echo "Starting $LABEL emulator: $AVD_NAME (port $PORT)"
  "$EMULATOR_BIN" -avd "$AVD_NAME" -port "$PORT" -netdelay none -netspeed full &
  PIDS+=("$!")
  SERIALS+=("emulator-$PORT")
done

echo "Waiting for all devices to come online..."
for SERIAL in "${SERIALS[@]}"; do
  "$ADB_BIN" -s "$SERIAL" wait-for-device
done

for SERIAL in "${SERIALS[@]}"; do
  boot_completed=""
  until [ "$boot_completed" = "1" ]; do
    boot_completed="$("$ADB_BIN" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
    sleep 2
  done
  echo "$SERIAL is ready."
done

echo "All emulators are up and running:"
"$ADB_BIN" devices
echo "PIDs: ${PIDS[*]}"

PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
DEVICE_LIST="$(IFS=,; echo "${SERIALS[*]}")"
echo "Launching app on all devices: $DEVICE_LIST"
cd "$PROJECT_ROOT"
flutter run -d "$DEVICE_LIST"
