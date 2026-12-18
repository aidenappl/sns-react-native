// sns-react-native's native side over sns-swift. SNS is sns.appleby.cloud,
// appleby.cloud's push notification service; it is not AWS SNS.
//
// Two classes:
// - `SNSRN`: what the app's AppDelegate calls (`setUp`, and the APNs token).
// - `SNSRNBridge`: what the TurboModule (RNSNSModule.mm) calls. Apps don't.
//
// Nothing here logs a token, an id or a reply's text.

import Foundation
import SNS
import UIKit
import UserNotifications

/// The app's side of sns-react-native, for its AppDelegate.
///
/// ```swift
/// import SNSReactNative
///
/// func application(_ application: UIApplication,
///                  didFinishLaunchingWithOptions launchOptions: ...) -> Bool {
///     SNSRN.setUp(appId: "<your SNS app id>", appGroup: "group.com.example.app")
///     // … start React Native …
/// }
///
/// func application(_ application: UIApplication,
///                  didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
///     SNSRN.didRegisterForRemoteNotifications(deviceToken: deviceToken)
/// }
/// ```
@objc(SNSRN)
public final class SNSRN: NSObject {
    /// Installs SNS's notification delegate and starts holding notification
    /// events for JS, so a launch from a notification is seen. With an app
    /// id it also configures SNS now, which records that open and the first
    /// session; without one, JS's `configure` does it later. Call it in
    /// `didFinishLaunchingWithOptions`, on the main thread.
    @objc(setUpWithAppId:apiURL:appGroup:keychainAccessGroup:)
    public static func setUp(appId: String? = nil, apiURL: String? = nil, appGroup: String? = nil,
                             keychainAccessGroup: String? = nil) {
        dispatchPrecondition(condition: .onQueue(.main))
        Hub.shared.installDelegate()
        guard let appId else { return }
        if case .failure(let error) = Hub.shared.configure(
            Configuration(appId: appId, apiURL: apiURL, appGroup: appGroup, keychainAccessGroup: keychainAccessGroup)) {
            NSLog("[SNS] setUp: %@", error.message)
        }
    }

    /// Hands SNS the APNs token. Call it from
    /// `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`.
    @objc(didRegisterForRemoteNotificationsWithDeviceToken:)
    public static func didRegisterForRemoteNotifications(deviceToken: Data) {
        Hub.shared.pushToken(deviceToken)
    }
}

/// The TurboModule's calls. Not for apps: use the JS API.
@objc(SNSRNBridge)
public final class SNSRNBridge: NSObject {
    public typealias Resolve = (Any?) -> Void
    /// A code (`ERR_SNS_*`), a message, and SNS's refusal reason when it sent one.
    public typealias Reject = (String, String, String?) -> Void

    @objc(configureWithAppId:apiURL:appGroup:keychainAccessGroup:resolve:reject:)
    public static func configure(appId: String, apiURL: String?, appGroup: String?, keychainAccessGroup: String?,
                                 resolve: @escaping Resolve, reject: @escaping Reject) {
        DispatchQueue.main.async {
            Hub.shared.installDelegate()
            let config = Configuration(appId: appId, apiURL: apiURL, appGroup: appGroup,
                                       keychainAccessGroup: keychainAccessGroup)
            switch Hub.shared.configure(config) {
            case .success(let configuredNow):
                // Configured after launch: the app is likely already active,
                // and SNS only sees the next didBecomeActive. Start the session.
                if configuredNow, UIApplication.shared.applicationState == .active {
                    Task { try? await SNS.foreground() }
                }
                resolve(nil)
            case .failure(let error):
                reject(error.code, error.message, error.reason)
            }
        }
    }

    /// Sends notification events to `sink` from now on, the held ones first.
    @objc(startEvents:)
    public static func startEvents(_ sink: @escaping (NSDictionary) -> Void) {
        DispatchQueue.main.async { Hub.shared.startEvents(sink) }
    }

    /// The module went away (a reload): hold events again.
    @objc public static func stopEvents() {
        DispatchQueue.main.async { Hub.shared.stopEvents() }
    }

    @objc(getPermissionStatus:)
    public static func getPermissionStatus(_ resolve: @escaping Resolve) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            resolve(PermissionName.of(settings.authorizationStatus))
        }
    }

    @objc(requestPermission:resolve:reject:)
    public static func requestPermission(provisional: Bool, resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { PermissionName.of(try await SNS.requestPermission(provisional: provisional).status) }
    }

    @objc(identify:resolve:reject:)
    public static func identify(identityToken: String, resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.identify(identityToken: identityToken) }
    }

    @objc(logout:reject:)
    public static func logout(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.logout() }
    }

    @objc(setOptIn:resolve:reject:)
    public static func setOptIn(_ optedIn: Bool, resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { optedIn ? try await SNS.optIn() : try await SNS.optOut() }
    }

    @objc(isOptedIn:reject:)
    public static func isOptedIn(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.isOptedIn.map { NSNumber(value: $0) } }
    }

    @objc(resetBadge:reject:)
    public static func resetBadge(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.resetBadge() }
    }

    @objc(getToken:)
    public static func getToken(_ resolve: @escaping Resolve) {
        DispatchQueue.main.async {
            guard let token = Hub.shared.token else { return resolve(nil) }
            resolve(["provider": "apns", "token": token, "token_kind": "apns_device"] as NSDictionary)
        }
    }

    @objc(getInstallId:reject:)
    public static func getInstallId(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.installId }
    }

    /// `value` is NaN and `messageId` empty when absent.
    @objc(trackOutcome:value:messageId:resolve:reject:)
    public static func trackOutcome(name: String, value: Double, messageId: String,
                                    resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) {
            try await SNS.trackOutcome(name: name, value: value.isNaN ? nil : value,
                                       messageId: messageId.isEmpty ? nil : messageId)
        }
    }

    @objc(flush:reject:)
    public static func flush(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        run(resolve, reject) { try await SNS.flush() }
    }

    /// Runs an SDK call once SNS is configured, settling the promise with its
    /// result (Void becomes null) or its error's code.
    private static func run<T>(_ resolve: @escaping Resolve, _ reject: @escaping Reject,
                               _ call: @escaping () async throws -> T) {
        DispatchQueue.main.async {
            guard Hub.shared.isConfigured else {
                let error = BridgeError.notConfigured
                return reject(error.code, error.message, nil)
            }
            Task {
                do {
                    let value = try await call()
                    resolve(value is Void ? nil : value)
                } catch {
                    let mapped = BridgeError(error)
                    reject(mapped.code, mapped.message, mapped.reason)
                }
            }
        }
    }
}

/// SNS's configuration, from setUp or JS.
struct Configuration: Equatable {
    var appId: String
    var apiURL: String?
    var appGroup: String?
    var keychainAccessGroup: String?
}

/// The bridge's state: the configuration, the APNs token and the events
/// waiting for JS. Main thread only.
final class Hub {
    static let shared = Hub()

    /// Events held until JS listens: a launch from a notification, a reload.
    static let maxHeld = 32

    private(set) var configuration: Configuration?
    private var tokenData: Data?
    private var listening = false
    private var sink: ((NSDictionary) -> Void)?
    private var held: [NSDictionary] = []

    var isConfigured: Bool { configuration != nil }

    /// The APNs token as hex, once iOS has handed it over in this process.
    var token: String? { tokenData.map(PushToken.hex) }

    /// SNS's delegate on the notification center (the app's own delegate,
    /// if one was set first, still gets every call), and a listener that
    /// passes SNS's events to JS. Once per process.
    func installDelegate() {
        dispatchPrecondition(condition: .onQueue(.main))
        let center = UNUserNotificationCenter.current()
        if center.delegate !== SNS.notificationDelegate {
            if let existing = center.delegate {
                SNS.notificationDelegate.forwardTo = existing
            }
            center.delegate = SNS.notificationDelegate
        }
        guard !listening else { return }
        listening = true
        SNS.addNotificationListener { [weak self] event in
            self?.deliver(EventPayload.dictionary(event))
        }
    }

    /// Configures SNS once. Success says whether this call configured it;
    /// the same configuration again is a no-op, another one an error.
    func configure(_ config: Configuration) -> Result<Bool, BridgeError> {
        dispatchPrecondition(condition: .onQueue(.main))
        if let current = configuration {
            return current == config ? .success(false) : .failure(.misuse(
                "SNS is already configured with different options (configure once, at launch)"))
        }
        guard !config.appId.isEmpty else {
            return .failure(.misuse("configure needs an appId"))
        }
        var baseURL = SNS.productionURL
        if let raw = config.apiURL {
            guard let url = URL(string: raw), let scheme = url.scheme, ["https", "http"].contains(scheme),
                  url.host != nil else {
                return .failure(.misuse("apiUrl is not an http(s) URL"))
            }
            baseURL = url
        }
        SNS.configure(appId: config.appId, baseURL: baseURL, options: SNSOptions(
            appGroup: config.appGroup, keychainAccessGroup: config.keychainAccessGroup))
        configuration = config
        if let tokenData {
            // The token arrived before JS configured SNS, which had dropped it.
            SNS.didRegisterForRemoteNotifications(deviceToken: tokenData)
        }
        return .success(true)
    }

    func pushToken(_ data: Data) {
        DispatchQueue.main.async { [self] in
            tokenData = data
            if isConfigured {
                SNS.didRegisterForRemoteNotifications(deviceToken: data)
            }
        }
    }

    func startEvents(_ sink: @escaping (NSDictionary) -> Void) {
        self.sink = sink
        let pending = held
        held.removeAll()
        pending.forEach(sink)
    }

    func stopEvents() {
        sink = nil
    }

    func deliver(_ event: NSDictionary) {
        if let sink {
            sink(event)
            return
        }
        held.append(event)
        if held.count > Self.maxHeld {
            held.removeFirst(held.count - Self.maxHeld)
        }
    }
}

enum PushToken {
    static func hex(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }
}

/// The JS permission names (snake_case).
enum PermissionName {
    static func of(_ status: PermissionSnapshot.Status) -> String {
        switch status {
        case .notDetermined: return "not_determined"
        case .denied: return "denied"
        case .authorized: return "authorized"
        case .provisional: return "provisional"
        case .ephemeral: return "ephemeral"
        }
    }

    static func of(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "not_determined"
        case .denied: return "denied"
        case .authorized: return "authorized"
        case .provisional: return "provisional"
        case .ephemeral: return "ephemeral"
        @unknown default: return "not_determined"
        }
    }
}

/// An SNS notification event as the module's `NativeNotificationEvent`.
enum EventPayload {
    static func dictionary(_ event: SNSNotificationEvent) -> NSDictionary {
        var out: [String: Any] = [
            "notificationId": event.notificationId,
            "isSNS": event.payload != nil,
            "payloadJSON": json(event.userInfo),
        ]
        switch event.kind {
        case .presentedForeground: out["type"] = "presented_foreground"
        case .opened: out["type"] = "opened"
        case .dismissed: out["type"] = "dismissed"
        case .action(let id):
            out["type"] = "action"
            out["actionId"] = id
        case .textReply(let id, let text):
            out["type"] = "text_reply"
            out["actionId"] = id
            out["text"] = text
        }
        if let url = event.url {
            out["url"] = url.absoluteString
        }
        if let payload = event.payload {
            out["deliveryId"] = payload.deliveryId
            if let messageId = payload.messageId {
                out["messageId"] = messageId
            }
        }
        return out as NSDictionary
    }

    /// The payload as a JSON object, keeping what JSON can carry (string
    /// keys; strings, numbers, booleans, null, arrays, objects).
    static func json(_ userInfo: [AnyHashable: Any]) -> String {
        let object = jsonSafe(userInfo) ?? [String: Any]()
        guard JSONSerialization.isValidJSONObject(object),
              let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else {
            return "{}"
        }
        return text
    }

    static func jsonSafe(_ value: Any) -> Any? {
        switch value {
        case let dict as [AnyHashable: Any]:
            var out: [String: Any] = [:]
            for (key, item) in dict {
                if let key = key as? String, let safe = jsonSafe(item) {
                    out[key] = safe
                }
            }
            return out
        case let array as [Any]:
            return array.compactMap(jsonSafe)
        case let string as String:
            return string
        case let number as NSNumber:
            let double = number.doubleValue
            return double.isFinite ? number : nil
        case is NSNull:
            return NSNull()
        default:
            return nil
        }
    }
}

/// An error as the JS promise sees it: a stable code, a message, and for a
/// refusal SNS's reason code (`RefusalReason`, e.g. IDENTITY_TOKEN_REFUSED),
/// which SNS only ever adds to.
struct BridgeError: Error, Equatable {
    var code: String
    var message: String
    var reason: String?

    static let notConfigured = BridgeError(code: "ERR_SNS_NOT_CONFIGURED",
                                           message: "call configure (or SNSRN.setUp with an app id) first")

    static func misuse(_ message: String) -> BridgeError {
        BridgeError(code: "ERR_SNS_MISUSE", message: message)
    }

    init(code: String, message: String, reason: String? = nil) {
        self.code = code
        self.message = message
        self.reason = reason
    }

    init(_ error: Error) {
        guard let error = error as? SDKError else {
            self.init(code: "ERR_SNS", message: String(describing: type(of: error)))
            return
        }
        switch error {
        case .unauthenticated(let message, let reason):
            self.init(code: "ERR_SNS_UNAUTHENTICATED", message: message, reason: reason?.rawValue)
        case .keychainUnavailable:
            self.init(code: "ERR_SNS_KEYCHAIN_UNAVAILABLE", message: "the Keychain is locked (before first unlock)")
        case .unknownApp: self.init(code: "ERR_SNS_UNKNOWN_APP", message: "SNS doesn't know this app id")
        case .rejected(let message): self.init(code: "ERR_SNS_REJECTED", message: message)
        case .unavailable(let message): self.init(code: "ERR_SNS_UNAVAILABLE", message: message)
        case .misuse(let message): self.init(code: "ERR_SNS_MISUSE", message: message)
        @unknown default: self.init(code: "ERR_SNS", message: String(describing: error))
        }
    }
}
