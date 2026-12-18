# sns-react-native

> **SNS here is [sns.appleby.cloud](https://sns.appleby.cloud), appleby.cloud's push notification service. It is not AWS SNS.**

The React Native SDK for SNS. On iOS it runs [sns-swift](https://github.com/aidenappl/sns-swift),
which registers the app's install with SNS and hands it the push token. sns-swift also keeps SNS
up to date on the device and the notification permission, and records sessions, opens and outcomes.
This package puts a platform-neutral JS API over it.

| Platform | Status |
| --- | --- |
| iOS 15.1+ | Supported, through sns-swift. |
| Android | A stub. It builds, and every call resolves without doing anything: `isSupported()` is false, permission reads `"unsupported"`, the token is `null`, and no events arrive. An FCM implementation can replace it later without changing the JS API. |

- sns-swift 0.1 (`v0.1.0`) underneath.
- React Native 0.80 or later, on the New Architecture (a TurboModule). Tested on 0.83.
- Tags are not supported yet. They will be added to the API, without breaking it, with APL-628 (SNS doesn't store tags yet).
- MIT licensed.

## Install

The package is not on npm yet. Install it from a git tag:

```sh
npm install github:aidenappl/sns-react-native#v0.1.0
```

The package ships TypeScript source (`src/`), which Metro compiles like the app's own code. If
the app's Jest config has `transformIgnorePatterns`, add `sns-react-native` to its list.

## iOS setup

### Podfile

sns-swift and its Connect-Swift dependency come from git: neither is on CocoaPods trunk at the
versions SNS needs. Declaring them outside the targets makes them apply to both the app and the
notification service extension:

```ruby
pod 'SNS', :git => 'https://github.com/aidenappl/sns-swift.git', :tag => 'v0.1.0'
pod 'Connect-Swift', :git => 'https://github.com/connectrpc/connect-swift.git', :tag => '1.2.3'

target 'MyApp' do
  config = use_native_modules!   # autolinks SNSReactNative
  # … use_react_native!, post_install …
end

target 'MyAppNotificationService' do
end
```

Xcode 27 won't build a pod below iOS 15, and Connect-Swift declares 12 and SwiftProtobuf 11.
Raise them in `post_install`; React Native apps often do already:

```ruby
installer.pods_project.targets.each do |target|
  target.build_configurations.each do |config|
    current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
    if current.nil? || current.to_f < 15.1
      config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
    end
  end
end
```

Static libraries (React Native's default) and `use_frameworks!` (static or dynamic) both work.
Then run `pod install`.

### AppDelegate

```swift
import SNSReactNative

func application(_ application: UIApplication,
                 didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
  // Before React Native starts.
  SNSRN.setUp(appId: "<your SNS app id>", appGroup: "group.com.example.app")
  // … RCTReactNativeFactory, startReactNative …
  return true
}

func application(_ application: UIApplication,
                 didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
  SNSRN.didRegisterForRemoteNotifications(deviceToken: deviceToken)
}
```

`setUp` must run before `didFinishLaunching` returns, for two reasons:

- It installs SNS's notification delegate. If the app already set its own, that delegate still
  gets every call. Installed later, the delegate misses a notification that launched the app.
- It holds notification events until JS adds its first listener, so the open that launched the
  app still reaches JS.

`setUp` with an `appId` also configures SNS, which records that open and the first session.
`setUp()` with no app id only installs the delegate and leaves configuring to JS.

Optional parameters:

- `apiURL:` points at another SNS (staging, local).
- `keychainAccessGroup:` shares the install with the extension through a Keychain group.

### Capabilities

- In the app target's Signing & Capabilities, add **Push Notifications**.
- Add one **App Group** to both the app and the extension, and pass it to `setUp` and to the
  extension (below). Without it, the extension can't send receipts or increment the badge.
- `aps-environment` comes from the provisioning profile: development for debug builds,
  production for TestFlight and the App Store.

### Notification service extension

It handles rich media, buttons, badges, communication notifications and delivery receipts for
SNS's notifications. Add a Notification Service Extension target (iOS 15.1+), give it the App
Group, and replace its `NotificationService.swift`:

```swift
import SNS

final class NotificationService: SNSNotificationService {
  override var appGroup: String? { "group.com.example.app" }
}
```

The extension runs only for notifications with `mutable-content`. SNS sets that on every
SNS-format alert. See sns-swift's README, "Notification service extension", for what each step
does. [`example/`](example) is a minimal app with an extension.

## Use

```ts
import SNS from 'sns-react-native';

// Once, early. A no-op when the AppDelegate's SNSRN.setUp already configured SNS with the same
// options; on its own it works too, but then an open that launched the app isn't recorded.
await SNS.configure({appId: '<your SNS app id>', appGroup: 'group.com.example.app'});

// Listen at startup. The notification that launched the app goes to the first listener.
const sub = SNS.addOpenedListener(event => {
  // event.type: 'opened' | 'action' | 'text_reply'
  // event.url: SNS's deep link (the button's url, else the message's)
  // event.actionId, event.text (a reply), event.payload (the whole push payload)
  if (event.url) {
    Linking.openURL(event.url);
  }
});

const status = await SNS.requestPermission(); // 'authorized', 'denied', …

// After sign-in: your backend signs an identity token for the user. Its `sub` must be the
// externalId.
await SNS.login(user.id, externalId => api.snsIdentityToken(externalId));

// At sign-out.
await SNS.logout();
```

| Call | What it does |
| --- | --- |
| `configure({appId, apiUrl?, appGroup?, keychainAccessGroup?})` | Starts SNS. Configure once: calling it again with different options is an error. |
| `isSupported()` | `true` on iOS, `false` on Android for now. |
| `getPermissionStatus()` | `not_determined`, `denied`, `authorized`, `provisional`, `ephemeral`, or `unsupported`. |
| `requestPermission({provisional?})` | Asks for permission, and registers for push once it's granted. `provisional` asks quietly: no prompt, and notifications go to the notification center only. |
| `login(externalId, getIdentityToken)` | Links the install to your user. `getIdentityToken(externalId)` returns a short-lived, single-use ES256 JWT from your backend (go-sns's `IdentityToken`), whose `sub` must be `externalId`. If SNS refuses the token, login asks for a fresh one and retries once. |
| `logout()` | Unlinks the install from the user. The device stays registered for push. |
| `optIn()` / `optOut()` / `isOptedIn()` | Your in-app notifications switch, separate from the OS permission. While opted out, SNS sends nothing to the install. `isOptedIn()` is `null` if it was never set (which means opted in). |
| `resetBadge()` | Clears the app icon's badge and SNS's badge counter. |
| `getToken()` | `{provider: 'apns', token, token_kind: 'apns_device'}` once iOS has handed over the token in this launch; `null` before that. |
| `getInstallId()` | SNS's id for this app on this device. |
| `trackOutcome(name, value?, {messageId?})` | Records a conversion (a purchase, a sign-up) and credits it to the notifications that led to it. `name` is 1–128 characters. |
| `flush()` | Sends queued events now. They also go out on their own. |
| `addNotificationListener(fn)` | Receives every event: `opened`, `action`, `text_reply`, `dismissed` and `presented_foreground`. Returns `{remove()}`. |
| `addOpenedListener(fn)` | Receives `opened`, `action` and `text_reply` only. |

### Notification events

```ts
type NotificationEvent = {
  type: 'opened' | 'action' | 'text_reply' | 'dismissed' | 'presented_foreground';
  notificationId: string;
  actionId?: string;    // the button (action, text_reply)
  text?: string;        // the reply (stays on the device; SNS records only that there was one)
  url?: string;         // SNS's deep link
  messageId?: string;   // SNS's ids, for SNS's payloads
  deliveryId?: string;
  isSNS: boolean;       // the payload has SNS's `sns` block
  payload: Record<string, unknown>; // the whole payload
};
```

Notifications that aren't in SNS's format arrive too, with `isSNS: false`. Read their keys
from `payload`.

### Errors

The promises reject with an `SNSError`, whose `code` is one of the following:

| Code | Meaning |
| --- | --- |
| `ERR_SNS_NOT_CONFIGURED` | A call came before `configure` (or before `SNSRN.setUp` with an app id). |
| `ERR_SNS_MISUSE` | A bad argument, or a second `configure` with different options. |
| `ERR_SNS_IDENTITY_MISMATCH` | The identity token's `sub` isn't the `externalId` passed to `login`. |
| `ERR_SNS_UNAUTHENTICATED` | SNS refused the credentials. Retry later. |
| `ERR_SNS_KEYCHAIN_UNAVAILABLE` | The Keychain is locked, as it is before the device's first unlock. The SDK retries on the next foreground. |
| `ERR_SNS_UNKNOWN_APP` | SNS doesn't know the app id. |
| `ERR_SNS_REJECTED` | SNS refused the request itself. Sending the same request again won't help. |
| `ERR_SNS_UNAVAILABLE` | Network trouble, a timeout, or SNS overloaded. Retry later. |
| `ERR_SNS` | Anything else. |

On `ERR_SNS_UNAUTHENTICATED`, `error.reason` carries SNS's refusal reason when SNS sent one:
`IDENTITY_TOKEN_REFUSED`, `INSTALL_TOKEN_INVALID`, `APP_MISMATCH`, and so on (sns-proto's
`SdkErrorReason`). SNS only adds reasons, so treat an unknown one like no reason. `login` doesn't
retry `APP_UNKNOWN`, `APP_MISMATCH` or `ORIGIN_REFUSED`: a fresh token can't fix those.

Messages never contain ids or tokens.

## Develop

```sh
npm ci --ignore-scripts
npm test                 # jest: the JS layer against a fake native module
npm run typecheck
scripts/ios-check.sh     # compiles the example app and its extension for iOS (needs Xcode, CocoaPods)
```

- `src/NativeSNS.ts` is the codegen spec. After changing it, run `npm run codegen` to check that
  it generates, then update `ios/RNSNSModule.mm` and the Android `SNSModule.kt`.
- See [AGENTS.md](AGENTS.md) for the rules.
