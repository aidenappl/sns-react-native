# AGENTS.md: sns-react-native

> **SNS here is sns.appleby.cloud, appleby.cloud's push notification service. It is not AWS SNS.**

The React Native SDK for SNS: a TurboModule (New Architecture only) with a platform-neutral JS API.

- **iOS** wraps sns-swift (`aidenappl/sns-swift`, through its `SNS.podspec`).
- **Android** is a stub until SNS has an Android SDK.
- **License:** public, MIT.
- **Tracking:** Nexus APL-619 (namespace `appleby`, see `.nexus.toml`).
- **First consumer:** trailblaze-mobile, a bare React Native 0.83 app.

## Layout

| Path | What |
| --- | --- |
| `src/index.ts` | The public API: `configure`, permission, `login`/`logout`, opt-in, badge, `getToken`, `trackOutcome`, listeners; `SNSError`. Validation, the identity-token check and retry, and event decoding live here, so jest covers them. |
| `src/NativeSNS.ts` | The codegen spec (`RNSNSSpec`, module `SNSReactNative`). Flat and codegen-friendly: absent values are `null`, `NaN` or `""`, events carry the payload as JSON. |
| `src/__tests__/` | jest against a fake native module. |
| `ios/SNSRN.swift` | The Swift side: `SNSRN` (for the app's AppDelegate: `setUp`, the APNs token) and `SNSRNBridge` (for the module). `Hub` holds the configuration, the token and the events waiting for JS. |
| `ios/RNSNSModule.mm` | The TurboModule class (`codegenConfig.ios.modulesProvider`). Only adapts the protocol to `SNSRNBridge`. |
| `SNSReactNative.podspec` | iOS 15.1; depends on `SNS ~> 0.1`. Apps pin SNS and Connect-Swift from git (README "Podfile"). |
| `android/` | The stub: `SNSModule.kt` (every call resolves, `isSupported()` false) and `SNSPackage.kt`. |
| `react-native.config.js` | Autolinking for the Android package. |
| `example/` | A minimal app and notification service extension (`SNSNotificationService`), autolinking this checkout. Its dependencies resolve from the root's `node_modules`. The Xcode project was generated, then integrated by `pod install`; the Podfile pins sns-swift at `v0.1.0`. |
| `scripts/ios-check.sh` | `pod install` (prebuilt React Native core) and a generic-iOS `xcodebuild` of the example, then deletes Pods and the build output. |

## Rules

- **The JS API is platform-neutral, and it only grows.** It ships inside app binaries.
  - Add calls or optional fields. Never rename or remove one, and never change what a call
    resolves to.
  - Every call must exist on every platform. A platform without support resolves to a neutral
    value (`unsupported`, `null`, nothing); it never throws, so apps don't need platform checks.
- **Tags: not yet.** SNS doesn't store tags, and its device API has no call for them. They
  arrive with APL-628 as new calls (`setTags`/`removeTags`), an additive change. Don't add a
  call that always rejects.
- **The logic belongs in sns-swift.**
  - The Swift bridge only adapts: threads, the errors mapped to codes, the event dictionary.
  - Recording, retries, the install and the badge are sns-swift's. If the bridge needs more
    from sns-swift, change sns-swift.
- **Never log ids, tokens, or a reply's text.** That covers the install id, the APNs token, the
  identity token and the user id: not in `console`, `NSLog`, error messages or test output.
  Fake values look like `sns_test_xxx`.
- **Launch order matters (iOS).**
  - `SNSRN.setUp` installs SNS's `UNUserNotificationCenter` delegate before `didFinishLaunching`
    returns, so a launch from a notification is seen.
  - `Hub` holds up to 32 events until JS's first listener calls `startEvents`, and holds them
    again across a reload (`invalidate`).
  - When JS configures after launch, the bridge starts the session itself, because
    `didBecomeActive` has already fired.
- **Configure once.** The same options again are a no-op; different ones reject with
  `ERR_SNS_MISUSE`.
- **Error codes are API.** Native rejections use the `ERR_SNS_*` codes in `src/index.ts`
  (`SNSErrorCode`). A new code needs JS's `KNOWN_CODES`, the README table, and a mapping in
  `BridgeError`. SNS's refusal reason (sns-swift's `RefusalReason`) is not a code: it travels
  as the native error's `userInfo.reason` and becomes `SNSError.reason`, an open string,
  because SNS adds reasons.
- **Changing the spec** (`src/NativeSNS.ts`):
  1. Run `npm run codegen` (iOS output goes to a temp dir).
  2. Update `RNSNSModule.mm`, `SNSRN.swift` and `SNSModule.kt` together.
  3. Run `scripts/ios-check.sh`.
- **iOS 15.1 is the floor** (React Native 0.83's, and sns-swift is iOS 15).

## Verification

Before a PR:

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
scripts/ios-check.sh                       # static libraries
USE_FRAMEWORKS=static scripts/ios-check.sh # when touching the podspec or the Swift/ObjC++ glue
```

- `ios-check.sh` builds for `generic/platform=iOS` without signing; no simulator is needed. It
  needs about 1.6 GB while it runs and deletes it afterwards.
- No Android toolchain is assumed locally. The stub is built in CI once that workflow lands;
  it is proposed separately and Aiden approves it.

## Releases

- Consumers install from a git tag (`v0.1.0`, …). Tagging and any npm release are the owner's call.
- Bump `version` in `package.json` first; the podspec reads it.
- When sns-swift releases a new tag, update the README's and the example Podfile's `:tag`.
