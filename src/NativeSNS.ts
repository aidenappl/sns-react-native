// The native module's codegen spec (TurboModule, New Architecture). Apps use
// the API in index.ts, never this module directly: its shapes are the wire
// between JS and the platforms, kept flat and codegen-friendly.
import type {CodegenTypes, TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

/** A notification event as the platform sends it. */
export type NativeNotificationEvent = {
  /** opened, action, text_reply, dismissed or presented_foreground. */
  type: string;
  /** The notification request's identifier. */
  notificationId: string;
  /** The button's action identifier (action and text_reply). */
  actionId?: string;
  /** The reply's text (text_reply). Stays on the device. */
  text?: string;
  /** SNS's deep link for the event: the button's url, else the message's. */
  url?: string;
  /** From the payload's sns block; absent for a notification that isn't SNS's. */
  messageId?: string;
  deliveryId?: string;
  /** Whether the payload has an sns block. */
  isSNS: boolean;
  /** The whole payload (userInfo) as JSON, for the app's own keys. */
  payloadJSON: string;
};

/** The device's push token. */
export type NativePushToken = {
  /** apns (later: fcm). */
  provider: string;
  token: string;
  /** SNS's token kind: apns_device (later: fcm_registration). */
  token_kind: string;
};

export interface Spec extends TurboModule {
  readonly onNotification: CodegenTypes.EventEmitter<NativeNotificationEvent>;

  /** False where SNS has no native SDK yet (Android, for now). */
  isSupported(): boolean;
  configure(
    appId: string,
    apiUrl: string | null,
    appGroup: string | null,
    keychainAccessGroup: string | null,
  ): Promise<void>;
  /** Starts sending notification events; those before it are held. */
  startEvents(): void;
  getPermissionStatus(): Promise<string>;
  requestPermission(provisional: boolean): Promise<string>;
  identify(identityToken: string): Promise<void>;
  logout(): Promise<void>;
  setOptIn(optedIn: boolean): Promise<void>;
  /** Null when never set (opted in). */
  isOptedIn(): Promise<boolean | null>;
  resetBadge(): Promise<void>;
  getToken(): Promise<NativePushToken | null>;
  getInstallId(): Promise<string | null>;
  /** value is NaN when absent; messageId is empty when absent. */
  trackOutcome(name: string, value: number, messageId: string): Promise<void>;
  flush(): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SNSReactNative');
