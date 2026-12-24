#!/usr/bin/env bash
# Starts an Android emulator without a window on a GitHub runner and waits until it has started: scripts/android-emulator.sh 36
# It uses the SDK that is on the runner and takes only packages whose licence is accepted there already.
set -euo pipefail
api="${1:?which Android version, such as 36}"
image="system-images;android-$api;google_apis;x86_64"
sdk="${ANDROID_HOME:?ANDROID_HOME is not set}"
tools="$sdk/cmdline-tools/latest/bin"
# Both tools below look here; left alone they do not agree on a place.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$ANDROID_AVD_HOME"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules >/dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm
# The newest phones want 7 GB free. A runner that lives for one job can do without the .NET and Haskell it comes with.
if [ "${GITHUB_ACTIONS:-}" = true ]; then sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/.ghcup; fi
"$tools/sdkmanager" "platform-tools" "emulator" "$image" </dev/null | grep -v '%' || true
echo no | "$tools/avdmanager" create avd --force --name check --package "$image" --device pixel_6
# A runner has little free disk: 2 GB for the phone's own data is plenty.
config="$ANDROID_AVD_HOME/check.avd/config.ini"
sed -i '/^disk.dataPartition.size/d' "$config"
echo 'disk.dataPartition.size=2048M' >>"$config"
nohup "$sdk/emulator/emulator" -avd check -no-window -gpu swiftshader_indirect -no-snapshot -no-audio -no-boot-anim -no-metrics -partition-size 2048 -memory 3072 >emulator.log 2>&1 &
emulator=$!
for _ in $(seq 210); do
  kill -0 "$emulator" 2>/dev/null || break
  [ "$("$sdk/platform-tools/adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && started=1 && break
  sleep 2
done
[ "${started:-}" = 1 ] || { echo "the emulator did not start"; tail -40 emulator.log; exit 1; }
for name in window_animation_scale transition_animation_scale animator_duration_scale; do
  "$sdk/platform-tools/adb" shell settings put global "$name" 0
done
"$sdk/platform-tools/adb" shell getprop ro.build.version.release
