import { WORKFLOW_MAPPINGS } from '../config/mappings';
import { detectPageContext } from '../core/context';
import { setElementTextSafely } from '../core/sanitizer';
import type {
  BackgroundToContentMessage,
  PageContext,
  ValidationIssue,
  WorkflowMapping,
} from '../core/types';

const MARKER_ATTR = 'data-cst-marker';
const HIGHLIGHT_ATTR = 'data-cst-highlight';

function nextAnimationFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }
  return Promise.resolve();
}

export function matchSelectorsInDocument(
  root: ParentNode,
  selectors: readonly string[],
): boolean {
  return selectors.every((selector) => root.querySelector(selector) !== null);
}

export function detectDocumentContext(
  rootDocument: Document = document,
  workflows: readonly WorkflowMapping[] = WORKFLOW_MAPPINGS,
): PageContext {
  return detectPageContext(
    rootDocument.location.href,
    (selectors) => matchSelectorsInDocument(rootDocument, selectors),
    workflows,
  );
}

/**
 * Waits for all required DOM selectors to render via MutationObserver,
 * rejecting with a descriptive timeout error if any element never appears.
 */
export function waitForElements(
  rootDocument: Document,
  selectors: readonly string[],
  timeoutMs: number,
): Promise<void> {
  const getMissing = () =>
    selectors.filter((selector) => rootDocument.querySelector(selector) === null);

  if (getMissing().length === 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const observeTarget = rootDocument.body ?? rootDocument.documentElement;
    if (!observeTarget) {
      reject(new Error('Document root is unavailable for MutationObserver.'));
      return;
    }

    let settled = false;

    const cleanup = (observer: MutationObserver, timerId: ReturnType<typeof setTimeout>) => {
      observer.disconnect();
      clearTimeout(timerId);
    };

    const observer = new MutationObserver(() => {
      if (settled) {
        return;
      }
      if (getMissing().length === 0) {
        settled = true;
        cleanup(observer, timerId);
        resolve();
      }
    });

    const timerId = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      observer.disconnect();
      const missing = getMissing();
      reject(
        new Error(
          `Timed out after ${timeoutMs}ms waiting for page elements: ${missing.join(', ')}`,
        ),
      );
    }, timeoutMs);

    observer.observe(observeTarget, {
      childList: true,
      subtree: true,
      attributes: true,
    });
  });
}

export function clearIssueHighlights(rootDocument: Document = document): void {
  const markers = rootDocument.querySelectorAll(`[${MARKER_ATTR}="true"]`);
  markers.forEach((marker) => marker.remove());

  const highlighted = rootDocument.querySelectorAll(`[${HIGHLIGHT_ATTR}]`);
  highlighted.forEach((element) => {
    element.removeAttribute(HIGHLIGHT_ATTR);
    element.classList.remove('cst-field-error', 'cst-field-warning');
  });
}

function resolveAnchorElement(
  rootDocument: Document,
  selector: string,
): HTMLElement | null {
  const match = rootDocument.querySelector(selector);
  if (!(match instanceof HTMLElement)) {
    return null;
  }
  if (match instanceof HTMLInputElement && match.type === 'radio') {
    const fieldset = match.closest('fieldset');
    return fieldset instanceof HTMLElement ? fieldset : match.parentElement;
  }
  return match;
}

export async function highlightValidationIssues(
  rootDocument: Document,
  issues: readonly ValidationIssue[],
  role: 'source' | 'target',
): Promise<void> {
  clearIssueHighlights(rootDocument);
  if (issues.length === 0) {
    return;
  }

  const batchSize = 20;
  for (let i = 0; i < issues.length; i += batchSize) {
    const batch = issues.slice(i, i + batchSize);
    await nextAnimationFrame();

    for (const issue of batch) {
      const selector = role === 'source' ? issue.sourceSelector : issue.targetSelector;
      if (!selector) {
        continue;
      }

      const anchor = resolveAnchorElement(rootDocument, selector);
      if (!anchor) {
        continue;
      }

      const existingHighlight = anchor.getAttribute(HIGHLIGHT_ATTR);
      if (existingHighlight !== 'error') {
        anchor.setAttribute(HIGHLIGHT_ATTR, issue.severity);
        anchor.classList.remove('cst-field-error', 'cst-field-warning');
        anchor.classList.add(
          issue.severity === 'error' ? 'cst-field-error' : 'cst-field-warning',
        );
      }

      const marker = rootDocument.createElement('span');
      marker.setAttribute(MARKER_ATTR, 'true');
      marker.setAttribute('role', 'note');
      marker.className = `cst-inline-marker cst-inline-marker--${issue.severity}`;
      setElementTextSafely(
        marker,
        `${issue.severity === 'error' ? 'Error' : 'Warning'}: ${issue.message}`,
      );

      if (anchor.nextSibling && anchor.parentElement) {
        anchor.parentElement.insertBefore(marker, anchor.nextSibling);
      } else if (anchor.parentElement) {
        anchor.parentElement.appendChild(marker);
      }
    }
  }
}

export function registerContentMessageListener(
  role: 'source' | 'target',
  handleRoleSpecificMessage: (
    message: BackgroundToContentMessage,
    sendResponse: (response: unknown) => void,
  ) => boolean,
): void {
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) {
    return;
  }

  chrome.runtime.onMessage.addListener(
    (message: BackgroundToContentMessage, _sender, sendResponse) => {
      if (message.type === 'PING') {
        sendResponse({ ok: true, role });
        return false;
      }

      if (message.type === 'DETECT_PAGE_CONTEXT') {
        sendResponse({ ok: true, data: detectDocumentContext(document, WORKFLOW_MAPPINGS) });
        return false;
      }

      if (message.type === 'CLEAR_HIGHLIGHTS') {
        clearIssueHighlights(document);
        sendResponse({ ok: true });
        return false;
      }

      if (message.type === 'HIGHLIGHT_ISSUES') {
        void (async () => {
          await highlightValidationIssues(document, message.issues, message.role);
          sendResponse({ ok: true });
        })();
        return true;
      }

      return handleRoleSpecificMessage(message, sendResponse);
    },
  );
}
