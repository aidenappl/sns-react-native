#!/usr/bin/env bash
# Compiles the iOS side: the example app (SNSReactNative, autolinked from this
# checkout) and its notification service extension (an SNSNotificationService
# subclass), for generic iOS without signing or a simulator. SNS is
# sns.appleby.cloud; not AWS SNS.
#
# Usage: scripts/ios-check.sh            # static libraries (React Native's default)
#        USE_FRAMEWORKS=static scripts/ios-check.sh
# Needs Xcode, CocoaPods, and `npm ci` at the repo root. Uses React Native's
# prebuilt core, and deletes Pods and the build output afterwards (about 1.6 GB
# while it runs) unless KEEP=1.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
ios="$root/example/ios"
derived=$(mktemp -d)

cleanup() {
  if [ "${KEEP:-}" != 1 ]; then
    rm -rf "$derived" "$ios/Pods" "$ios/build"
  fi
}
trap cleanup EXIT

cd "$ios"
RCT_USE_RN_DEP=1 RCT_USE_PREBUILT_RNCORE=1 pod install
xcodebuild -workspace SNSExample.xcworkspace -scheme SNSExample \
  -destination 'generic/platform=iOS' -derivedDataPath "$derived" \
  CODE_SIGNING_ALLOWED=NO build
test -d "$derived/Build/Products/Debug-iphoneos/SNSExample.app/PlugIns/SNSExampleNotificationService.appex"
echo "iOS check passed: SNSExample.app with SNSExampleNotificationService.appex"
