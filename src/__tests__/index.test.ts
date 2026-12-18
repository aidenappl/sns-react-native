// The JS layer against a fake mockNative module. SNS is sns.appleby.cloud (not AWS SNS).
import type {NativeNotificationEvent} from '../NativeSNS';

type Handler = (event: NativeNotificationEvent) => void;

const mockHandlers: Handler[] = [];
const mockNative = {
  isSupported: jest.fn(() => true),
  configure: jest.fn(async () => {}),
  startEvents: jest.fn(),
  getPermissionStatus: jest.fn(async () => 'authorized'),
  requestPermission: jest.fn(async () => 'provisional'),
  identify: jest.fn(async (_token: string) => {}),
  logout: jest.fn(async () => {}),
  setOptIn: jest.fn(async (_optedIn: boolean) => {}),
  isOptedIn: jest.fn(async (): Promise<boolean | null> => null),
  resetBadge: jest.fn(async () => {}),
  getToken: jest.fn(async (): Promise<object | null> => null),
  getInstallId: jest.fn(async () => 'install-1'),
  trackOutcome: jest.fn(async (_n: string, _v: number, _m: string) => {}),
  flush: jest.fn(async () => {}),
  onNotification: jest.fn((handler: Handler) => {
    mockHandlers.push(handler);
    return {remove: jest.fn()};
  }),
};

jest.mock('../NativeSNS', () => ({__esModule: true, default: mockNative}));

// Fresh module state (listeners) per test.
let SNS: typeof import('../index');
beforeEach(() => {
  jest.clearAllMocks();
  mockHandlers.length = 0;
  mockNative.isSupported.mockReturnValue(true);
  jest.isolateModules(() => {
    SNS = require('../index');
  });
});

/** An unsigned JWT-shaped token with the given payload (tests only). */
function jwt(payload: object): string {
  const b64url = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64url({alg: 'ES256'})}.${b64url(payload)}.sig`;
}

function rejection(code: string, message = 'refused'): Error {
  return Object.assign(new Error(message), {code});
}

const nativeEvent = (over: Partial<NativeNotificationEvent> = {}): NativeNotificationEvent => ({
  type: 'opened',
  notificationId: 'n1',
  isSNS: true,
  payloadJSON: '{"sns":{"v":1,"m":"m1","d":"d1"},"custom":{"u":"trailblaze://x"}}',
  ...over,
});

describe('configure', () => {
  it('passes options, null for absent ones', async () => {
    await SNS.configure({appId: 'sns_test_app'});
    expect(mockNative.configure).toHaveBeenCalledWith('sns_test_app', null, null, null);
    await SNS.configure({
      appId: 'sns_test_app',
      apiUrl: 'http://localhost:8080',
      appGroup: 'group.x',
      keychainAccessGroup: 'T.x',
    });
    expect(mockNative.configure).toHaveBeenLastCalledWith('sns_test_app', 'http://localhost:8080', 'group.x', 'T.x');
  });

  it('refuses a missing appId or a non-http apiUrl without calling native', async () => {
    await expect(SNS.configure({appId: ' '})).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
    await expect(SNS.configure({appId: 'a', apiUrl: 'ftp://x'})).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
    expect(mockNative.configure).not.toHaveBeenCalled();
  });

  it('turns native rejections into SNSError with the code', async () => {
    mockNative.configure.mockRejectedValueOnce(rejection('ERR_SNS_MISUSE', 'already configured'));
    const error = await SNS.configure({appId: 'a'}).catch(e => e);
    expect(error).toBeInstanceOf(SNS.SNSError);
    expect(error).toMatchObject({code: 'ERR_SNS_MISUSE', message: 'already configured'});
  });

  it("carries SNS's refusal reason from the native error's userInfo", async () => {
    mockNative.logout.mockRejectedValueOnce(
      Object.assign(rejection('ERR_SNS_UNAUTHENTICATED'), {userInfo: {reason: 'INSTALL_TOKEN_INVALID'}}),
    );
    await expect(SNS.logout()).rejects.toMatchObject({code: 'ERR_SNS_UNAUTHENTICATED', reason: 'INSTALL_TOKEN_INVALID'});
    mockNative.logout.mockRejectedValueOnce(Object.assign(rejection('ERR_SNS_UNAVAILABLE'), {userInfo: null}));
    const error = await SNS.logout().catch(e => e);
    expect(error.code).toBe('ERR_SNS_UNAVAILABLE');
    expect(error).not.toHaveProperty('reason');
  });

  it('maps an unknown native code to ERR_SNS', async () => {
    mockNative.flush.mockRejectedValueOnce(rejection('E_SOMETHING'));
    await expect(SNS.flush()).rejects.toMatchObject({code: 'ERR_SNS'});
  });
});

describe('permission', () => {
  it('reads and requests', async () => {
    await expect(SNS.getPermissionStatus()).resolves.toBe('authorized');
    await expect(SNS.requestPermission()).resolves.toBe('provisional');
    expect(mockNative.requestPermission).toHaveBeenLastCalledWith(false);
    await SNS.requestPermission({provisional: true});
    expect(mockNative.requestPermission).toHaveBeenLastCalledWith(true);
  });

  it('passes unsupported through and reads an unknown status as not_determined', async () => {
    mockNative.getPermissionStatus.mockResolvedValueOnce('unsupported');
    await expect(SNS.getPermissionStatus()).resolves.toBe('unsupported');
    mockNative.getPermissionStatus.mockResolvedValueOnce('something_new');
    await expect(SNS.getPermissionStatus()).resolves.toBe('not_determined');
  });
});

describe('login', () => {
  it('identifies with the provider token for the externalId', async () => {
    const token = jwt({sub: 'user-42'});
    const provider = jest.fn(async () => token);
    await SNS.login('user-42', provider);
    expect(provider).toHaveBeenCalledWith('user-42');
    expect(mockNative.identify).toHaveBeenCalledWith(token);
  });

  it('refuses a token for someone else', async () => {
    await expect(SNS.login('user-42', async () => jwt({sub: 'user-7'}))).rejects.toMatchObject({
      code: 'ERR_SNS_IDENTITY_MISMATCH',
    });
    // A sub that isn't a string never matches, even when it prints the same.
    await expect(SNS.login('42', async () => jwt({sub: 42}))).rejects.toMatchObject({
      code: 'ERR_SNS_IDENTITY_MISMATCH',
    });
    await expect(SNS.login('user-42', async () => 'not-a-jwt')).rejects.toMatchObject({
      code: 'ERR_SNS_IDENTITY_MISMATCH',
    });
    expect(mockNative.identify).not.toHaveBeenCalled();
  });

  it('retries once with a fresh token when refused', async () => {
    mockNative.identify.mockRejectedValueOnce(rejection('ERR_SNS_UNAUTHENTICATED'));
    const provider = jest
      .fn()
      .mockResolvedValueOnce(jwt({sub: 'u', n: 1}))
      .mockResolvedValueOnce(jwt({sub: 'u', n: 2}));
    await SNS.login('u', provider);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(mockNative.identify).toHaveBeenCalledTimes(2);
    expect(mockNative.identify.mock.calls[0][0]).not.toBe(mockNative.identify.mock.calls[1][0]);
  });

  it('does not retry a refusal for a misconfigured app', async () => {
    mockNative.identify.mockRejectedValueOnce(
      Object.assign(rejection('ERR_SNS_UNAUTHENTICATED'), {userInfo: {reason: 'APP_MISMATCH'}}),
    );
    const provider = jest.fn(async () => jwt({sub: 'u'}));
    await expect(SNS.login('u', provider)).rejects.toMatchObject({
      code: 'ERR_SNS_UNAUTHENTICATED',
      reason: 'APP_MISMATCH',
    });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('retries a refused identity token', async () => {
    mockNative.identify.mockRejectedValueOnce(
      Object.assign(rejection('ERR_SNS_UNAUTHENTICATED'), {userInfo: {reason: 'IDENTITY_TOKEN_REFUSED'}}),
    );
    await SNS.login('u', async () => jwt({sub: 'u'}));
    expect(mockNative.identify).toHaveBeenCalledTimes(2);
  });

  it('does not retry other failures, nor a second refusal', async () => {
    mockNative.identify.mockRejectedValueOnce(rejection('ERR_SNS_UNAVAILABLE'));
    await expect(SNS.login('u', async () => jwt({sub: 'u'}))).rejects.toMatchObject({code: 'ERR_SNS_UNAVAILABLE'});
    expect(mockNative.identify).toHaveBeenCalledTimes(1);

    mockNative.identify.mockClear();
    mockNative.identify
      .mockRejectedValueOnce(rejection('ERR_SNS_UNAUTHENTICATED'))
      .mockRejectedValueOnce(rejection('ERR_SNS_UNAUTHENTICATED'));
    await expect(SNS.login('u', async () => jwt({sub: 'u'}))).rejects.toMatchObject({
      code: 'ERR_SNS_UNAUTHENTICATED',
    });
    expect(mockNative.identify).toHaveBeenCalledTimes(2);
  });

  it('reads only a string sub', () => {
    expect(SNS.jwtSubject(jwt({sub: 'u'}))).toBe('u');
    expect(SNS.jwtSubject(jwt({sub: 42}))).toBeNull();
    expect(SNS.jwtSubject(jwt({}))).toBeNull();
    expect(SNS.jwtSubject('a.%%%.c')).toBeNull();
  });

  it('decodes a non-ASCII sub', async () => {
    await SNS.login('zoë', async () => jwt({sub: 'zoë'}));
    expect(mockNative.identify).toHaveBeenCalledTimes(1);
  });

  it('skips the provider where unsupported', async () => {
    mockNative.isSupported.mockReturnValue(false);
    const provider = jest.fn(async () => jwt({sub: 'u'}));
    await SNS.login('u', provider);
    expect(provider).not.toHaveBeenCalled();
    expect(mockNative.identify).not.toHaveBeenCalled();
  });

  it('needs an externalId', async () => {
    await expect(SNS.login('', async () => '')).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
  });
});

describe('the rest of the API', () => {
  it('maps opt-in, badge, token and install id', async () => {
    await SNS.optIn();
    await SNS.optOut();
    expect(mockNative.setOptIn.mock.calls).toEqual([[true], [false]]);
    await expect(SNS.isOptedIn()).resolves.toBeNull();
    await SNS.resetBadge();
    expect(mockNative.resetBadge).toHaveBeenCalled();
    await SNS.logout();
    expect(mockNative.logout).toHaveBeenCalled();
    await expect(SNS.getToken()).resolves.toBeNull();
    mockNative.getToken.mockResolvedValueOnce({provider: 'apns', token: 'ab12', token_kind: 'apns_device'});
    await expect(SNS.getToken()).resolves.toEqual({provider: 'apns', token: 'ab12', token_kind: 'apns_device'});
    await expect(SNS.getInstallId()).resolves.toBe('install-1');
  });

  it('tracks outcomes, NaN and empty for absent value and message', async () => {
    await SNS.trackOutcome('purchase', 9.99, {messageId: 'm1'});
    expect(mockNative.trackOutcome).toHaveBeenLastCalledWith('purchase', 9.99, 'm1');
    await SNS.trackOutcome('signup');
    const [, value, messageId] = mockNative.trackOutcome.mock.calls[1];
    expect(Number.isNaN(value)).toBe(true);
    expect(messageId).toBe('');
  });

  it('refuses a bad outcome name or value', async () => {
    await expect(SNS.trackOutcome('')).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
    await expect(SNS.trackOutcome('x'.repeat(129))).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
    await expect(SNS.trackOutcome('ok', Infinity)).rejects.toMatchObject({code: 'ERR_SNS_MISUSE'});
    await expect(SNS.trackOutcome('x'.repeat(128))).resolves.toBeUndefined();
    expect(mockNative.trackOutcome).toHaveBeenCalledTimes(1);
  });
});

describe('notification events', () => {
  it('subscribes natively once, then starts events', () => {
    SNS.addNotificationListener(() => {});
    SNS.addNotificationListener(() => {});
    expect(mockNative.onNotification).toHaveBeenCalledTimes(1);
    expect(mockNative.startEvents).toHaveBeenCalledTimes(1);
    expect(mockNative.onNotification.mock.invocationCallOrder[0]).toBeLessThan(
      mockNative.startEvents.mock.invocationCallOrder[0],
    );
  });

  it('delivers the public shape with the parsed payload', () => {
    const seen: unknown[] = [];
    SNS.addNotificationListener(e => seen.push(e));
    mockHandlers[0](nativeEvent({type: 'action', actionId: 'reply', url: 'trailblaze://a', messageId: 'm1', deliveryId: 'd1'}));
    expect(seen).toEqual([
      {
        type: 'action',
        notificationId: 'n1',
        actionId: 'reply',
        url: 'trailblaze://a',
        messageId: 'm1',
        deliveryId: 'd1',
        isSNS: true,
        payload: {sns: {v: 1, m: 'm1', d: 'd1'}, custom: {u: 'trailblaze://x'}},
      },
    ]);
  });

  it('opened listeners get taps, buttons and replies only', () => {
    const types: string[] = [];
    SNS.addOpenedListener(e => types.push(e.type));
    for (const type of ['opened', 'action', 'text_reply', 'dismissed', 'presented_foreground']) {
      mockHandlers[0](nativeEvent({type}));
    }
    expect(types).toEqual(['opened', 'action', 'text_reply']);
  });

  it('removes a listener, and a throwing one does not stop the others', () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const a = jest.fn(() => {
      throw new Error('boom');
    });
    const b = jest.fn();
    const sub = SNS.addNotificationListener(a);
    SNS.addNotificationListener(b);
    mockHandlers[0](nativeEvent());
    expect(b).toHaveBeenCalledTimes(1);
    sub.remove();
    mockHandlers[0](nativeEvent());
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    errors.mockRestore();
  });

  it('drops unknown types and survives an unreadable payload', () => {
    expect(SNS.toNotificationEvent(nativeEvent({type: 'future_kind'}))).toBeNull();
    expect(SNS.toNotificationEvent(nativeEvent({payloadJSON: 'nope'}))?.payload).toEqual({});
    expect(SNS.toNotificationEvent(nativeEvent({payloadJSON: '[1]'}))?.payload).toEqual({});
    expect(SNS.toNotificationEvent(nativeEvent({isSNS: false, text: ''}))).toMatchObject({isSNS: false});
    expect(SNS.toNotificationEvent(nativeEvent({text: ''}))).not.toHaveProperty('text');
  });
});
