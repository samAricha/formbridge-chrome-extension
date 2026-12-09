import { describe, expect, it } from 'vitest';
import {
  base64ToUint8Array,
  isAllowedSenderOrigin,
  isExtensionInternalSender,
  sanitizeText,
  setElementTextSafely,
  uint8ArrayToBase64,
} from '../../src/core/sanitizer';

describe('sanitizer and security helpers', () => {
  it('strips control characters and truncates overly long text', () => {
    expect(sanitizeText('  Hello\u0000\u0007World  ')).toBe('Hello  World');
    expect(sanitizeText(12345)).toBe('');
    expect(sanitizeText('abcdef', 4)).toBe('abcd');
  });

  it('sets textContent without interpreting HTML tags', () => {
    const fakeElement = { textContent: '' } as unknown as Element;
    setElementTextSafely(fakeElement, '<img src=x onerror=alert(1)>');
    expect(fakeElement.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('allows only configured source/target sender origins', () => {
    expect(isAllowedSenderOrigin('http://localhost:5173/')).toBe(true);
    expect(isAllowedSenderOrigin('http://localhost:5174/submit')).toBe(true);
    expect(isAllowedSenderOrigin('http://localhost:8080/')).toBe(false);
    expect(isAllowedSenderOrigin('https://evil.example/')).toBe(false);
    expect(isAllowedSenderOrigin('chrome://extensions')).toBe(false);
    expect(isAllowedSenderOrigin(undefined)).toBe(false);
  });

  it('verifies internal extension popup/page senders', () => {
    expect(isExtensionInternalSender('ext-id', 'ext-id', undefined)).toBe(true);
    expect(isExtensionInternalSender('other-id', 'ext-id', undefined)).toBe(false);
    expect(isExtensionInternalSender('ext-id', 'ext-id', {} as chrome.tabs.Tab)).toBe(false);
  });

  it('round-trips binary payloads through base64 safely', () => {
    const original = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 0, 255, 128]);
    const encoded = uint8ArrayToBase64(original);
    const decoded = base64ToUint8Array(encoded);
    expect(Array.from(decoded)).toEqual(Array.from(original));
  });
});

