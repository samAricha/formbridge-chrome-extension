import { describe, expect, it, vi } from 'vitest';
import { notifyTransferOutcome } from '../../src/background/notifications';

describe('notifications helper', () => {
  it('dispatches basic notification with real icon URL and sanitized text', async () => {
    const createMock = vi.fn(
      (
        _id: string,
        _opts: chrome.notifications.NotificationOptions,
        cb?: (id: string) => void,
      ) => {
        cb?.('cst-test');
      },
    );
    const getUrlMock = vi.fn().mockReturnValue('chrome-extension://abc/icons/icon-128.png');

    vi.stubGlobal('chrome', {
      notifications: { create: createMock },
      runtime: { getURL: getUrlMock },
    });

    await notifyTransferOutcome(
      'Target Form Populated',
      'Filled\u0007 successfully.',
      'cst-test',
    );

    expect(getUrlMock).toHaveBeenCalledWith('icons/icon-128.png');
    expect(createMock).toHaveBeenCalledWith(
      'cst-test',
      {
        type: 'basic',
        iconUrl: 'chrome-extension://abc/icons/icon-128.png',
        title: 'Target Form Populated',
        message: 'Filled  successfully.',
      },
      expect.any(Function),
    );

    vi.unstubAllGlobals();
  });

  it('logs warning and resolves cleanly when chrome.notifications.create fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('chrome', {
      notifications: {
        create: vi.fn(() => {
          throw new Error('Notifications disabled');
        }),
      },
      runtime: {
        getURL: vi.fn().mockReturnValue('chrome-extension://abc/icons/icon-128.png'),
      },
    });

    await expect(notifyTransferOutcome('Failure', 'Something failed')).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledOnce();

    warnSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
