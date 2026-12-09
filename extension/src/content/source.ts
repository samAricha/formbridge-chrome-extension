import { WORKFLOW_MAPPINGS } from '../config/mappings';
import { getWorkflowById } from '../core/mapping';
import { sanitizeText, uint8ArrayToBase64 } from '../core/sanitizer';
import type {
  ActionResult,
  AttachmentMapping,
  AttachmentPayload,
  CanonicalFieldKey,
  RawExtractionOutput,
  WorkflowMapping,
} from '../core/types';
import {
  clearIssueHighlights,
  detectDocumentContext,
  registerContentMessageListener,
  waitForElements,
} from './shared';

function inferMimeType(
  headerContentType: string | null,
  filename: string,
  bytes: Uint8Array,
): string {
  const normalizedHeader = (headerContentType?.split(';')[0] ?? '').trim().toLowerCase();
  const hasPdfMagic =
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d;

  if (normalizedHeader && normalizedHeader !== 'application/octet-stream') {
    if (normalizedHeader === 'text/html' && !hasPdfMagic) {
      return 'text/html';
    }
    return normalizedHeader;
  }

  if (hasPdfMagic || filename.toLowerCase().endsWith('.pdf')) {
    return 'application/pdf';
  }
  return 'application/octet-stream';
}

function extractFilenameFromUrl(urlString: string): string {
  try {
    const pathname = new URL(urlString).pathname;
    const lastSegment = pathname.split('/').pop();
    return sanitizeText(lastSegment || 'report.pdf', 120) || 'report.pdf';
  } catch {
    return 'report.pdf';
  }
}

async function fetchSourceAttachment(
  rootDocument: Document,
  mapping: AttachmentMapping,
  fetchImpl: typeof fetch,
): Promise<ActionResult<AttachmentPayload | undefined>> {
  const anchor = rootDocument.querySelector(mapping.source.selector);
  if (!anchor) {
    return { ok: true, data: undefined };
  }

  const rawUrlAttr = anchor.getAttribute(mapping.source.urlAttribute);
  if (!rawUrlAttr) {
    return { ok: true, data: undefined };
  }

  let resolvedUrl: URL;
  try {
    resolvedUrl = new URL(rawUrlAttr, rootDocument.location.href);
  } catch {
    return { ok: false, error: 'Source attachment link URL is malformed.' };
  }

  if (resolvedUrl.origin !== rootDocument.location.origin) {
    return {
      ok: false,
      error: `Blocked cross-origin attachment download from ${resolvedUrl.origin}.`,
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(resolvedUrl.toString());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Network error';
    return { ok: false, error: `Failed to fetch report attachment: ${message}` };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `Failed to fetch report attachment (HTTP ${response.status}).`,
    };
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const filenameAttr = mapping.source.filenameAttribute
    ? anchor.getAttribute(mapping.source.filenameAttribute)
    : null;
  const filename = sanitizeText(filenameAttr, 120) || extractFilenameFromUrl(resolvedUrl.toString());
  const mimeType = inferMimeType(response.headers.get('content-type'), filename, bytes);

  if (bytes.byteLength > mapping.constraints.maxBytes) {
    const maxMb = (mapping.constraints.maxBytes / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Report attachment "${filename}" is too large (${bytes.byteLength} bytes; max ${maxMb} MB).`,
      issues: [
        {
          field: 'reportFile',
          rule: 'attachment-size',
          severity: 'error',
          phase: 'pre-fill',
          message: `File exceeds the ${maxMb} MB maximum size limit.`,
          sourceSelector: mapping.source.selector,
          targetSelector: mapping.target.selector,
        },
      ],
    };
  }

  return {
    ok: true,
    data: {
      filename,
      mimeType,
      sizeBytes: bytes.byteLength,
      base64Data: uint8ArrayToBase64(bytes),
      sourceUrl: resolvedUrl.toString(),
    },
  };
}

export async function extractSourceData(
  rootDocument: Document,
  workflow: WorkflowMapping,
  fetchImpl: typeof fetch = fetch,
): Promise<ActionResult<RawExtractionOutput>> {
  const context = detectDocumentContext(rootDocument, [workflow]);
  if (context.role !== 'source') {
    return {
      ok: false,
      error: context.reason ?? 'Active page is not a supported source application.',
    };
  }

  try {
    await waitForElements(
      rootDocument,
      workflow.source.readySelectors,
      workflow.source.readyTimeoutMs,
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Timed out waiting for source data.';
    return { ok: false, error: message };
  }

  const rawFields = {} as Record<CanonicalFieldKey, string>;
  for (const field of workflow.fields) {
    const element = rootDocument.querySelector(field.source.selector);
    if (!element) {
      rawFields[field.key] = '';
      continue;
    }
    const rawValue = field.source.attribute
      ? element.getAttribute(field.source.attribute) ?? ''
      : element.textContent ?? '';
    rawFields[field.key] = sanitizeText(rawValue);
  }

  let attachment: AttachmentPayload | undefined;
  if (workflow.attachment) {
    const attachmentResult = await fetchSourceAttachment(
      rootDocument,
      workflow.attachment,
      fetchImpl,
    );
    if (!attachmentResult.ok) {
      return attachmentResult;
    }
    attachment = attachmentResult.data;
  }

  return {
    ok: true,
    data: {
      workflowId: workflow.id,
      sourceUrl: rootDocument.location.href,
      rawFields,
      attachment,
    },
  };
}

declare global {
  var __cstSourceInitialized: boolean | undefined;
}

export function initSourceContentScript(): void {
  if (globalThis.__cstSourceInitialized) {
    return;
  }
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) {
    return;
  }
  globalThis.__cstSourceInitialized = true;

  registerContentMessageListener('source', (message, sendResponse) => {
    if (message.type !== 'EXTRACT_SOURCE') {
      return false;
    }

    void (async () => {
      const workflow = getWorkflowById(message.workflowId, WORKFLOW_MAPPINGS);
      if (!workflow) {
        sendResponse({
          ok: false,
          error: `Unknown workflow configuration: ${message.workflowId}`,
        });
        return;
      }
      clearIssueHighlights(document);
      const result = await extractSourceData(document, workflow);
      sendResponse(result);
    })();
    return true;
  });
}

initSourceContentScript();
