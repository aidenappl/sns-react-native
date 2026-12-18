// sns-react-native: the React Native SDK for SNS (sns.appleby.cloud,
// appleby.cloud's push notification service; not AWS SNS).
//
// A platform-neutral API. iOS runs sns-swift; Android has no native SDK yet,
// so there every call resolves without doing anything and `isSupported()`
// is false (permission reads "unsupported", the token null).
import type {EventSubscription} from 'react-native';
import NativeSNS, {type NativeNotificationEvent} from './NativeSNS';

export type PermissionStatus =
  | 'not_determined'
  | 'denied'
  | 'authorized'
  | 'provisional'
  | 'ephemeral'
  /** No native SDK on this platform yet (Android). */
  | 'unsupported';

export type ConfigureOptions = {
  /** The SNS app's public id (from the SNS dashboard). */
  appId: string;
  /** Another SNS (staging, local). Default https://sns-api.appleby.cloud. */
  apiUrl?: string;
  /** iOS: the App Group shared with the notification service extension. */
  appGroup?: string;
  /** iOS: the Keychain access group shared with the extension. */
  keychainAccessGroup?: string;
};

/** The device's push token, as SNS stores it. */
export type PushToken = {
  provider: 'apns' | 'fcm';
  token: string;
  token_kind: 'apns_device' | 'fcm_registration';
};

/**
 * Returns a fresh identity token for the user: a short-lived ES256 JWT your
 * backend signs, whose `sub` is the user's external id. Single use.
 */
export type IdentityTokenProvider = (externalId: string) => Promise<string>;

export type NotificationEventType =
  | 'opened'
  | 'action'
  | 'text_reply'
  | 'dismissed'
  | 'presented_foreground';

export type NotificationEvent = {
  type: NotificationEventType;
  /** The notification request's identifier. */
  notificationId: string;
  /** The button tapped (action, text_reply). */
  actionId?: string;
  /** The reply typed (text_reply). It stays on the device: SNS records only that there was one. */
  text?: string;
  /** SNS's deep link: the button's url, else the message's. Only for SNS's payloads. */
  url?: string;
  /** SNS's message and delivery ids (SNS's payloads only). */
  messageId?: string;
  deliveryId?: string;
  /** Whether the payload has SNS's `sns` block (payload_format=sns). */
  isSNS: boolean;
  /** The whole payload, for the app's own keys and other formats. */
  payload: Record<string, unknown>;
};

export type NotificationListener = (event: NotificationEvent) => void;

/** Stops a listener. */
export type Subscription = {remove(): void};

/** Error codes the promises reject with (`SNSError.code`). */
export type SNSErrorCode =
  | 'ERR_SNS'
  | 'ERR_SNS_NOT_CONFIGURED'
  | 'ERR_SNS_MISUSE'
  | 'ERR_SNS_IDENTITY_MISMATCH'
  | 'ERR_SNS_UNAUTHENTICATED'
  | 'ERR_SNS_KEYCHAIN_UNAVAILABLE'
  | 'ERR_SNS_UNKNOWN_APP'
  | 'ERR_SNS_REJECTED'
  | 'ERR_SNS_UNAVAILABLE';

/**
 * SNS's reason for refusing a device API call (sns-proto's SdkErrorReason),
 * on ERR_SNS_UNAUTHENTICATED errors from SNS versions that send one. SNS only
 * adds reasons, so expect values beyond these.
 */
export type RefusalReason =
  | 'CREDENTIALS_REQUIRED'
  | 'INSTALL_TOKEN_REQUIRED'
  | 'INSTALL_TOKEN_INVALID'
  | 'INSTALL_EXISTS'
  | 'INSTALL_MISMATCH'
  | 'APP_UNKNOWN'
  | 'APP_MISMATCH'
  | 'ORIGIN_REFUSED'
  | 'IDENTITY_TOKEN_REFUSED'
  | 'RATE_LIMITED'
  | (string & {});

export class SNSError extends Error {
  readonly code: SNSErrorCode;
  /** SNS's refusal reason, when it sent one. */
  readonly reason?: RefusalReason;

  constructor(code: SNSErrorCode, message: string, reason?: RefusalReason) {
    super(message);
    this.name = 'SNSError';
    this.code = code;
    if (reason !== undefined) {
      this.reason = reason;
    }
  }
}

const KNOWN_CODES: ReadonlySet<string> = new Set<SNSErrorCode>([
  'ERR_SNS',
  'ERR_SNS_NOT_CONFIGURED',
  'ERR_SNS_MISUSE',
  'ERR_SNS_IDENTITY_MISMATCH',
  'ERR_SNS_UNAUTHENTICATED',
  'ERR_SNS_KEYCHAIN_UNAVAILABLE',
  'ERR_SNS_UNKNOWN_APP',
  'ERR_SNS_REJECTED',
  'ERR_SNS_UNAVAILABLE',
]);

/** A native rejection (an Error with `code`) as an SNSError. */
function toSNSError(error: unknown): SNSError {
  if (error instanceof SNSError) {
    return error;
  }
  const native = error as {code?: unknown; userInfo?: {reason?: unknown} | null} | null;
  const code = native?.code;
  const reason = native?.userInfo?.reason;
  const message = error instanceof Error ? error.message : String(error);
  return new SNSError(
    typeof code === 'string' && KNOWN_CODES.has(code) ? (code as SNSErrorCode) : 'ERR_SNS',
    message,
    typeof reason === 'string' && reason !== '' ? reason : undefined,
  );
}

async function call<T>(promise: () => Promise<T>): Promise<T> {
  try {
    return await promise();
  } catch (error) {
    throw toSNSError(error);
  }
}

/** Whether this platform has a native SNS SDK (iOS today). */
export function isSupported(): boolean {
  return NativeSNS.isSupported();
}

/**
 * Starts SNS. Call once, early. On iOS, configuring in the AppDelegate
 * instead (`SNSRN.setUp(appId:)`) also records an open that launched the
 * app; then this call, with the same options, is a no-op.
 */
export function configure(options: ConfigureOptions): Promise<void> {
  if (typeof options?.appId !== 'string' || options.appId.trim() === '') {
    return Promise.reject(new SNSError('ERR_SNS_MISUSE', 'configure needs an appId'));
  }
  if (options.apiUrl !== undefined && !/^https?:\/\/[^/\s]+/i.test(options.apiUrl)) {
    return Promise.reject(new SNSError('ERR_SNS_MISUSE', 'apiUrl is not an http(s) URL'));
  }
  return call(() =>
    NativeSNS.configure(
      options.appId,
      options.apiUrl ?? null,
      options.appGroup ?? null,
      options.keychainAccessGroup ?? null,
    ),
  );
}

function permission(status: string): PermissionStatus {
  switch (status) {
    case 'not_determined':
    case 'denied':
    case 'authorized':
    case 'provisional':
    case 'ephemeral':
    case 'unsupported':
      return status;
    default:
      return 'not_determined';
  }
}

/** The OS notification permission. */
export async function getPermissionStatus(): Promise<PermissionStatus> {
  return permission(await call(() => NativeSNS.getPermissionStatus()));
}

/**
 * Asks for notification permission and registers for push when granted.
 * `provisional` asks quietly (iOS): no prompt, notification center only.
 */
export async function requestPermission(options?: {provisional?: boolean}): Promise<PermissionStatus> {
  return permission(await call(() => NativeSNS.requestPermission(options?.provisional === true)));
}

/** The `sub` claim of a JWT, or null when it isn't one. */
export function jwtSubject(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const json = JSON.parse(base64UrlDecode(parts[1]));
    return typeof json?.sub === 'string' ? json.sub : null;
  } catch {
    return null;
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** base64url to a UTF-8 string, without atob or Buffer (Hermes has neither everywhere). */
function base64UrlDecode(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of b64) {
    if (ch === '=') {
      break;
    }
    const value = B64.indexOf(ch);
    if (value < 0) {
      throw new Error('not base64url');
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return decodeURIComponent(bytes.map(b => '%' + b.toString(16).padStart(2, '0')).join(''));
}

/** Refusals a fresh identity token can't fix: the app's configuration is wrong. */
const NOT_RETRIED: ReadonlySet<string> = new Set(['APP_UNKNOWN', 'APP_MISMATCH', 'ORIGIN_REFUSED']);

/**
 * Links this install to your user, after sign-in. `getIdentityToken` asks
 * your backend for an identity token for `externalId`; its `sub` must be
 * `externalId`. A refusal (an expired or used token, a lost install token) is
 * retried once with a fresh token, unless SNS's reason says the app itself
 * is misconfigured.
 */
export async function login(externalId: string, getIdentityToken: IdentityTokenProvider): Promise<void> {
  if (typeof externalId !== 'string' || externalId === '') {
    throw new SNSError('ERR_SNS_MISUSE', 'login needs an externalId');
  }
  if (!NativeSNS.isSupported()) {
    return;
  }
  const attempt = async () => {
    const token = await getIdentityToken(externalId);
    if (jwtSubject(token) !== externalId) {
      throw new SNSError(
        'ERR_SNS_IDENTITY_MISMATCH',
        "the identity token's sub is not the externalId given to login",
      );
    }
    await call(() => NativeSNS.identify(token));
  };
  try {
    await attempt();
  } catch (error) {
    if (
      error instanceof SNSError &&
      error.code === 'ERR_SNS_UNAUTHENTICATED' &&
      !(error.reason !== undefined && NOT_RETRIED.has(error.reason))
    ) {
      await attempt();
      return;
    }
    throw error;
  }
}

/** Unlinks this install from the user, at sign-out. The device stays registered. */
export function logout(): Promise<void> {
  return call(() => NativeSNS.logout());
}

/** Your in-app notifications switch, on (separate from the OS permission). */
export function optIn(): Promise<void> {
  return call(() => NativeSNS.setOptIn(true));
}

/** Your in-app notifications switch, off: SNS sends nothing to this install. */
export function optOut(): Promise<void> {
  return call(() => NativeSNS.setOptIn(false));
}

/** The opt-in last set; null when never set (opted in). */
export function isOptedIn(): Promise<boolean | null> {
  return call(() => NativeSNS.isOptedIn());
}

/** Clears the app icon's badge and SNS's badge counter. */
export function resetBadge(): Promise<void> {
  return call(() => NativeSNS.resetBadge());
}

/** The push token this process received; null before one arrives (or unsupported). */
export async function getToken(): Promise<PushToken | null> {
  const token = await call(() => NativeSNS.getToken());
  return token ? (token as PushToken) : null;
}

/** SNS's id for this app on this device; null where unsupported. */
export function getInstallId(): Promise<string | null> {
  return call(() => NativeSNS.getInstallId());
}

/**
 * Records an outcome (a conversion: a purchase, a sign-up), attributed to
 * the notifications that led to it. `name` is 1-128 characters.
 */
export function trackOutcome(name: string, value?: number, options?: {messageId?: string}): Promise<void> {
  if (typeof name !== 'string' || name.length < 1 || name.length > 128) {
    return Promise.reject(new SNSError('ERR_SNS_MISUSE', 'an outcome name is 1-128 characters'));
  }
  if (value !== undefined && !Number.isFinite(value)) {
    return Promise.reject(new SNSError('ERR_SNS_MISUSE', 'an outcome value is a finite number'));
  }
  return call(() => NativeSNS.trackOutcome(name, value ?? NaN, options?.messageId ?? ''));
}

/** Sends queued events now (they also go on their own). */
export function flush(): Promise<void> {
  return call(() => NativeSNS.flush());
}

const EVENT_TYPES: ReadonlySet<string> = new Set<NotificationEventType>([
  'opened',
  'action',
  'text_reply',
  'dismissed',
  'presented_foreground',
]);

/** The native event as the public shape; null for a type this version doesn't know. */
export function toNotificationEvent(raw: NativeNotificationEvent): NotificationEvent | null {
  if (!EVENT_TYPES.has(raw.type)) {
    return null;
  }
  let payload: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(raw.payloadJSON);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      payload = parsed;
    }
  } catch {
    // An unreadable payload stays {}.
  }
  const event: NotificationEvent = {
    type: raw.type as NotificationEventType,
    notificationId: raw.notificationId,
    isSNS: raw.isSNS,
    payload,
  };
  for (const key of ['actionId', 'text', 'url', 'messageId', 'deliveryId'] as const) {
    const value = raw[key];
    if (typeof value === 'string' && value !== '') {
      event[key] = value;
    }
  }
  return event;
}

const listeners = new Set<NotificationListener>();
let nativeSubscription: EventSubscription | null = null;

function dispatch(raw: NativeNotificationEvent) {
  const event = toNotificationEvent(raw);
  if (!event) {
    return;
  }
  for (const listener of Array.from(listeners)) {
    try {
      listener(event);
    } catch (error) {
      console.error('[SNS] a notification listener threw', error);
    }
  }
}

/**
 * Calls `listener` for every notification event: opened, a button
 * (action), a text reply, dismissed, shown in the foreground. Events from
 * before the first listener (the notification that launched the app) are
 * held natively and delivered to it, so add listeners at startup.
 */
export function addNotificationListener(listener: NotificationListener): Subscription {
  listeners.add(listener);
  if (!nativeSubscription) {
    nativeSubscription = NativeSNS.onNotification(dispatch);
    NativeSNS.startEvents();
  }
  return {
    remove() {
      listeners.delete(listener);
    },
  };
}

/** Like addNotificationListener, for what the user opened: a tap, a button or a reply. */
export function addOpenedListener(listener: NotificationListener): Subscription {
  return addNotificationListener(event => {
    if (event.type === 'opened' || event.type === 'action' || event.type === 'text_reply') {
      listener(event);
    }
  });
}

const SNS = {
  isSupported,
  configure,
  getPermissionStatus,
  requestPermission,
  login,
  logout,
  optIn,
  optOut,
  isOptedIn,
  resetBadge,
  getToken,
  getInstallId,
  trackOutcome,
  flush,
  addNotificationListener,
  addOpenedListener,
};

export default SNS;
