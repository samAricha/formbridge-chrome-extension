import { sanitizeText } from '../core/sanitizer';

export async function notifyTransferOutcome(
  title: string,
  message: string,
  notificationId?: string,
): Promise<void> {
  if (typeof chrome === 'undefined' || typeof chrome.notifications?.create !== 'function') {
    return;
  }

  const safeTitle = sanitizeText(title, 80) || 'Cross-System Data Transfer';
  const safeMessage = sanitizeText(message, 240);
  const iconUrl =
    typeof chrome.runtime?.getURL === 'function'
      ? chrome.runtime.getURL('icons/icon-128.png')
      : 'icons/icon-128.png';

  try {
    await new Promise<void>((resolve) => {
      chrome.notifications.create(
        notificationId ?? `cst-${Date.now()}`,
        {
          type: 'basic',
          iconUrl,
          title: safeTitle,
          message: safeMessage,
        },
        () => {
          if (chrome.runtime?.lastError) {
            console.warn(
              'Notification dispatch failed:',
              chrome.runtime.lastError.message,
            );
          }
          resolve();
        },
      );
    });
  } catch (error) {
    console.warn('Notification dispatch failed:', error);
  }
}
