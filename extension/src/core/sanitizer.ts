import { WORKFLOW_MAPPINGS } from '../config/mappings';
import type { WorkflowMapping } from './types';

const CONTROL_CHAR_REGEX = /\p{Cc}/gu;

/**
 * Sanitizes untrusted strings extracted from web pages before logging,
 * storing, or displaying via textContent. Never produces HTML.
 */
export function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string') {
    return '';
  }
  const stripped = value.replace(CONTROL_CHAR_REGEX, ' ').trim();
  return stripped.length > maxLength ? stripped.slice(0, maxLength) : stripped;
}

/**
 * Safely assigns text to a DOM node without HTML parsing.
 */
export function setElementTextSafely(element: Element, value: unknown): void {
  element.textContent = sanitizeText(value);
}

/**
 * Validates that a content script sender URL belongs to one of the configured
 * source or target application origins.
 */
export function isAllowedSenderOrigin(
  senderUrl: string | undefined,
  workflows: readonly WorkflowMapping[] = WORKFLOW_MAPPINGS,
): boolean {
  if (!senderUrl) {
    return false;
  }
  try {
    const parsed = new URL(senderUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
  } catch {
    return false;
  }

  return workflows.some(
    (workflow) =>
      workflow.source.urlPattern.test(senderUrl) ||
      workflow.target.urlPattern.test(senderUrl),
  );
}

export function isExtensionInternalSender(
  senderExtensionId: string | undefined,
  runtimeId: string,
  senderTab: chrome.tabs.Tab | undefined,
): boolean {
  return Boolean(runtimeId) && senderExtensionId === runtimeId && senderTab === undefined;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

