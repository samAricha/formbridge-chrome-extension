import { setElementTextSafely } from '../core/sanitizer';
import type {
  ActionResult,
  ActiveViewState,
  PopupToBackgroundMessage,
  TransferStatus,
  ValidationIssue,
} from '../core/types';
import { hasBlockingErrors } from '../core/validators';

interface PopupElements {
  statusBadge: HTMLElement;
  contextRole: HTMLElement;
  contextDetail: HTMLElement;
  retrieveBtn: HTMLButtonElement;
  populateBtn: HTMLButtonElement;
  clearBtn: HTMLButtonElement;
  feedbackBanner: HTMLElement;
  validationSection: HTMLElement;
  validationList: HTMLUListElement;
  previewDetails: HTMLElement;
  previewList: HTMLDListElement;
}

function getElements(doc: Document): PopupElements | null {
  const statusBadge = doc.getElementById('status-badge');
  const contextRole = doc.getElementById('context-role');
  const contextDetail = doc.getElementById('context-detail');
  const retrieveBtn = doc.getElementById('btn-retrieve') as HTMLButtonElement | null;
  const populateBtn = doc.getElementById('btn-populate') as HTMLButtonElement | null;
  const clearBtn = doc.getElementById('btn-clear') as HTMLButtonElement | null;
  const feedbackBanner = doc.getElementById('feedback-banner');
  const validationSection = doc.getElementById('validation-section');
  const validationList = doc.getElementById('validation-list') as HTMLUListElement | null;
  const previewDetails = doc.getElementById('preview-details');
  const previewList = doc.getElementById('preview-list') as HTMLDListElement | null;

  if (
    !statusBadge ||
    !contextRole ||
    !contextDetail ||
    !retrieveBtn ||
    !populateBtn ||
    !clearBtn ||
    !feedbackBanner ||
    !validationSection ||
    !validationList ||
    !previewDetails ||
    !previewList
  ) {
    return null;
  }

  return {
    statusBadge,
    contextRole,
    contextDetail,
    retrieveBtn,
    populateBtn,
    clearBtn,
    feedbackBanner,
    validationSection,
    validationList,
    previewDetails,
    previewList,
  };
}

function renderStatusBadge(badge: HTMLElement, status: TransferStatus): void {
  const config: Record<TransferStatus, { label: string; className: string }> = {
    idle: { label: 'Idle', className: 'status-badge status-idle' },
    ready: { label: 'Ready', className: 'status-badge status-ready' },
    filled: { label: 'Filled', className: 'status-badge status-filled' },
    has_issues: { label: 'Has issues', className: 'status-badge status-issues' },
  };
  const next = config[status];
  badge.className = next.className;
  setElementTextSafely(badge, next.label);
}

function showFeedback(
  banner: HTMLElement,
  message: string | null,
  tone: 'info' | 'error' | 'success',
): void {
  if (!message) {
    banner.hidden = true;
    setElementTextSafely(banner, '');
    return;
  }
  banner.hidden = false;
  banner.className =
    tone === 'error'
      ? 'feedback is-error'
      : tone === 'success'
        ? 'feedback is-success'
        : 'feedback';
  setElementTextSafely(banner, message);
}

function renderIssues(
  doc: Document,
  section: HTMLElement,
  list: HTMLUListElement,
  issues: readonly ValidationIssue[],
): void {
  list.replaceChildren();
  if (issues.length === 0) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  for (const issue of issues) {
    const li = doc.createElement('li');
    li.className =
      issue.severity === 'error'
        ? 'issue-item issue-item--error'
        : 'issue-item issue-item--warning';

    const meta = doc.createElement('span');
    meta.className = 'issue-meta';
    setElementTextSafely(
      meta,
      `${issue.severity.toUpperCase()} • ${issue.field} (${issue.phase}/${issue.rule})`,
    );

    const text = doc.createElement('span');
    setElementTextSafely(text, issue.message);

    li.append(meta, text);
    list.append(li);
  }
}

function renderPayloadPreview(
  doc: Document,
  container: HTMLElement,
  list: HTMLDListElement,
  state: ActiveViewState,
): void {
  list.replaceChildren();
  const record = state.session.record;
  if (!record) {
    container.hidden = true;
    return;
  }

  container.hidden = false;
  for (const field of Object.values(record.fields)) {
    const dt = doc.createElement('dt');
    setElementTextSafely(dt, field.label);
    const dd = doc.createElement('dd');
    setElementTextSafely(dd, field.targetValue || '(empty)');
    list.append(dt, dd);
  }

  if (record.attachment) {
    const dt = doc.createElement('dt');
    setElementTextSafely(dt, 'Attachment');
    const dd = doc.createElement('dd');
    setElementTextSafely(
      dd,
      `${record.attachment.filename} (${record.attachment.sizeBytes} B)`,
    );
    list.append(dt, dd);
  }
}

export function renderPopupView(
  doc: Document,
  state: ActiveViewState,
  overrideError?: string,
  overrideIssues?: readonly ValidationIssue[],
): void {
  const el = getElements(doc);
  if (!el) {
    return;
  }

  renderStatusBadge(el.statusBadge, state.session.status);

  const roleLabels: Record<ActiveViewState['context']['role'], string> = {
    source: 'Source Application Detected (Mock EMR)',
    target: 'Target Application Detected (Submission Portal)',
    unsupported: 'Unsupported Page',
  };
  setElementTextSafely(el.contextRole, roleLabels[state.context.role]);
  setElementTextSafely(
    el.contextDetail,
    state.context.reason ?? state.context.workflowName ?? state.context.url,
  );

  const allIssues = overrideIssues ?? [
    ...(state.session.record?.preFillIssues ?? []),
    ...state.session.postFillIssues,
  ];

  const hasRecord = state.session.record !== null;
  const preFillBlocked = state.session.record
    ? hasBlockingErrors(state.session.record.preFillIssues)
    : false;

  el.retrieveBtn.disabled = state.context.role !== 'source';
  el.populateBtn.disabled =
    state.context.role !== 'target' || !hasRecord || preFillBlocked;
  el.clearBtn.disabled = !hasRecord && state.session.status === 'idle';

  if (overrideError) {
    showFeedback(el.feedbackBanner, overrideError, 'error');
  } else if (state.session.lastActionMessage) {
    const tone =
      state.session.status === 'has_issues'
        ? 'error'
        : state.session.status === 'filled'
          ? 'success'
          : 'info';
    showFeedback(el.feedbackBanner, state.session.lastActionMessage, tone);
  } else {
    showFeedback(el.feedbackBanner, null, 'info');
  }

  renderIssues(doc, el.validationSection, el.validationList, allIssues);
  renderPayloadPreview(doc, el.previewDetails, el.previewList, state);
}

async function sendToBackground(
  message: PopupToBackgroundMessage,
): Promise<ActionResult<ActiveViewState>> {
  return chrome.runtime.sendMessage<
    PopupToBackgroundMessage,
    ActionResult<ActiveViewState>
  >(message);
}

export async function initPopup(doc: Document = document): Promise<void> {
  const el = getElements(doc);
  if (!el) {
    return;
  }

  let lastKnownState: ActiveViewState = {
    context: {
      role: 'unsupported',
      workflowId: null,
      workflowName: null,
      url: '',
      reason: 'Loading extension state…',
    },
    session: {
      status: 'idle',
      record: null,
      postFillIssues: [],
      lastActionMessage: null,
      updatedAtIso: null,
    },
  };

  const setBusy = (busy: boolean) => {
    if (busy) {
      el.retrieveBtn.disabled = true;
      el.populateBtn.disabled = true;
      el.clearBtn.disabled = true;
    }
  };

  const refresh = async () => {
    const res = await sendToBackground({ type: 'GET_ACTIVE_STATE' });
    if (res.ok) {
      lastKnownState = res.data;
      renderPopupView(doc, lastKnownState);
    } else {
      renderPopupView(doc, lastKnownState, res.error, res.issues);
    }
  };

  const runAction = async (message: PopupToBackgroundMessage) => {
    setBusy(true);
    try {
      const res = await sendToBackground(message);
      if (res.ok) {
        lastKnownState = res.data;
        renderPopupView(doc, lastKnownState);
      } else {
        renderPopupView(doc, lastKnownState, res.error, res.issues);
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Failed to communicate with extension.';
      renderPopupView(doc, lastKnownState, msg);
    }
  };

  el.retrieveBtn.addEventListener('click', () => {
    void runAction({ type: 'RETRIEVE_FROM_SOURCE' });
  });
  el.populateBtn.addEventListener('click', () => {
    void runAction({ type: 'POPULATE_TARGET' });
  });
  el.clearBtn.addEventListener('click', () => {
    void runAction({ type: 'CLEAR_SESSION' });
  });

  await refresh();
}

if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
  document.addEventListener('DOMContentLoaded', () => {
    void initPopup(document);
  });
}
