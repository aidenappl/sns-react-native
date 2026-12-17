package cloud.appleby.sns.reactnative

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule

/**
 * The SNSReactNative TurboModule on Android: a stub until SNS (sns.appleby.cloud,
 * not AWS SNS) has an Android SDK. Every call resolves without doing anything:
 * permission reads "unsupported", the token, install id and opt-in are null, and
 * no notification events are sent. The JS API stays the same when FCM arrives.
 */
@ReactModule(name = NativeSNSSpec.NAME)
class SNSModule(reactContext: ReactApplicationContext) : NativeSNSSpec(reactContext) {
  override fun isSupported(): Boolean = false

  override fun configure(
    appId: String,
    apiUrl: String?,
    appGroup: String?,
    keychainAccessGroup: String?,
    promise: Promise,
  ) = promise.resolve(null)

  override fun startEvents() {}

  override fun getPermissionStatus(promise: Promise) = promise.resolve(UNSUPPORTED)

  override fun requestPermission(provisional: Boolean, promise: Promise) = promise.resolve(UNSUPPORTED)

  override fun identify(identityToken: String, promise: Promise) = promise.resolve(null)

  override fun logout(promise: Promise) = promise.resolve(null)

  override fun setOptIn(optedIn: Boolean, promise: Promise) = promise.resolve(null)

  override fun isOptedIn(promise: Promise) = promise.resolve(null)

  override fun resetBadge(promise: Promise) = promise.resolve(null)

  override fun getToken(promise: Promise) = promise.resolve(null)

  override fun getInstallId(promise: Promise) = promise.resolve(null)

  override fun trackOutcome(name: String, value: Double, messageId: String, promise: Promise) =
    promise.resolve(null)

  override fun flush(promise: Promise) = promise.resolve(null)

  companion object {
    const val UNSUPPORTED = "unsupported"
  }
}
