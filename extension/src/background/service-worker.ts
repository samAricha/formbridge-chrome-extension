import { WORKFLOW_MAPPINGS } from '../config/mappings';
import { matchWorkflowByUrl } from '../core/context';
import { buildMappedFields, getWorkflowById } from '../core/mapping';
import { isExtensionInternalSender, sanitizeText } from '../core/sanitizer';
import type {
  ActionResult,
  ActiveViewState,
  BackgroundToContentMessage,
  ExtensionSessionState,
  PageContext,
  PopupToBackgroundMessage,
  RawExtractionOutput,
  TargetPopulationOutput,
  TransferRecord,
  TransferStatus,
  ValidationIssue,
} from '../core/types';
import { hasBlockingErrors, resolveTransferStatus, validatePostFill, validatePreFill } from '../core/validators';
import { notifyTransferOutcome } from './notifications';

const SESSION_STATE_KEY = 'cst_session_state';

const DEFAULT_SESSION_STATE: ExtensionSessionState = {
  status: 'idle',
  record: null,
  postFillIssues: [],
  lastActionMessage: null,
  updatedAtIso: null,
};

async function readSessionState(): Promise<ExtensionSessionState> {
  const stored = await chrome.storage.session.get(SESSION_STATE_KEY);
  const candidate = stored[SESSION_STATE_KEY] as ExtensionSessionState | undefined;
  return candidate ?? { ...DEFAULT_SESSION_STATE };
}

async function writeSessionState(state: ExtensionSessionState): Promise<void> {
  await chrome.storage.session.set({ [SESSION_STATE_KEY]: state });
  await updateActionBadge(state.status);
}

async function updateActionBadge(status: TransferStatus): Promise<void> {
  const badgeConfig: Record<TransferStatus, { text: string; color: string }> = {
    idle: { text: '', color: '#52637d' },
    ready: { text: 'RDY', color: '#0f4c81' },
    filled: { text: 'OK', color: '#14532d' },
    has_issues: { text: '!', color: '#b42318' },
  };
  const cfg = badgeConfig[status];
  await chrome.action.setBadgeText({ text: cfg.text });
  if (cfg.text) {
    await chrome.action.setBadgeBackgroundColor({ color: cfg.color });
  }
}

async function ensureContentScriptReady(
  tabId: number,
  role: 'source' | 'target',
): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' } satisfies BackgroundToContentMessage);
    return;
  } catch {
    // Tab may have been open before extension load/reload; inject programmatically.
  }

  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ['content/content.css'],
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    files: [role === 'source' ? 'content/source.js' : 'content/target.js'],
  });
}

async function getActiveTabInfo(): Promise<
  { ok: true; tabId: number; url: string } | { ok: false; error: string }
> {
  const [activeTab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  if (!activeTab?.id) {
    return { ok: false, error: 'No active browser tab found.' };
  }
  if (!activeTab.url) {
    return {
      ok: false,
      error: 'Active tab URL is restricted or outside allowed mock origins.',
    };
  }
  return { ok: true, tabId: activeTab.id, url: activeTab.url };
}

async function detectActiveContext(): Promise<
  { context: PageContext; tabId: number | null }
> {
  const tabInfo = await getActiveTabInfo();
  if (!tabInfo.ok) {
    return {
      tabId: null,
      context: {
        role: 'unsupported',
        workflowId: null,
        workflowName: null,
        url: '',
        reason: tabInfo.error,
      },
    };
  }

  const hint = matchWorkflowByUrl(tabInfo.url, WORKFLOW_MAPPINGS);
  if (!hint) {
    return {
      tabId: tabInfo.tabId,
      context: {
        role: 'unsupported',
        workflowId: null,
        workflowName: null,
        url: tabInfo.url,
        reason: 'Active tab is not one of the configured source or target applications.',
      },
    };
  }

  try {
    await ensureContentScriptReady(tabInfo.tabId, hint.role);
    const response = await chrome.tabs.sendMessage<
      BackgroundToContentMessage,
      ActionResult<PageContext> | undefined
    >(tabInfo.tabId, {
      type: 'DETECT_PAGE_CONTEXT',
    });

    if (response?.ok) {
      return { tabId: tabInfo.tabId, context: response.data };
    }
    return {
      tabId: tabInfo.tabId,
      context: {
        role: 'unsupported',
        workflowId: null,
        workflowName: null,
        url: tabInfo.url,
        reason: response?.error ?? 'Unable to inspect active page DOM markers.',
      },
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not communicate with page tab.';
    return {
      tabId: tabInfo.tabId,
      context: {
        role: 'unsupported',
        workflowId: null,
        workflowName: null,
        url: tabInfo.url,
        reason: message,
      },
    };
  }
}

async function sendHighlightRequest(
  tabId: number,
  issues: readonly ValidationIssue[],
  role: 'source' | 'target',
): Promise<void> {
  try {
    if (issues.length === 0) {
      await chrome.tabs.sendMessage(tabId, {
        type: 'CLEAR_HIGHLIGHTS',
      } satisfies BackgroundToContentMessage);
      return;
    }
    await chrome.tabs.sendMessage(tabId, {
      type: 'HIGHLIGHT_ISSUES',
      issues: [...issues],
      role,
    } satisfies BackgroundToContentMessage);
  } catch {
    // Non-fatal if tab navigated away during highlight pass
  }
}

async function handleRetrieveFromSource(): Promise<ActionResult<ActiveViewState>> {
  const { context, tabId } = await detectActiveContext();
  if (context.role !== 'source' || !context.workflowId || tabId === null) {
    const error =
      context.reason ?? 'Switch to the source EMR page before retrieving data.';
    await notifyTransferOutcome('Source Retrieval Unavailable', error);
    return { ok: false, error };
  }

  const workflow = getWorkflowById(context.workflowId, WORKFLOW_MAPPINGS);
  if (!workflow) {
    return { ok: false, error: `Unknown workflow: ${context.workflowId}` };
  }

  let extraction: ActionResult<RawExtractionOutput> | undefined;
  try {
    extraction = await chrome.tabs.sendMessage<
      BackgroundToContentMessage,
      ActionResult<RawExtractionOutput> | undefined
    >(tabId, {
      type: 'EXTRACT_SOURCE',
      workflowId: workflow.id,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to extract source page.';
    await notifyTransferOutcome('Source Retrieval Failed', msg);
    return { ok: false, error: msg };
  }

  if (!extraction?.ok) {
    if (extraction?.issues?.length) {
      await sendHighlightRequest(tabId, extraction.issues, 'source');
    }
    const error = extraction?.error ?? 'No response from source content script.';
    await notifyTransferOutcome('Source Retrieval Failed', error);
    return {
      ok: false,
      error,
      issues: extraction?.issues,
    };
  }

  const fields = buildMappedFields(workflow, extraction.data.rawFields);
  const preFillIssues = validatePreFill(workflow, fields, extraction.data.attachment);
  const status = resolveTransferStatus({
    hasRecord: true,
    isPopulated: false,
    issues: preFillIssues,
  });

  const record: TransferRecord = {
    workflowId: workflow.id,
    workflowName: workflow.name,
    sourceUrl: sanitizeText(extraction.data.sourceUrl, 300),
    capturedAtIso: new Date().toISOString(),
    fields,
    attachment: extraction.data.attachment,
    preFillIssues,
  };

  const blockingCount = preFillIssues.filter((i) => i.severity === 'error').length;
  const warningCount = preFillIssues.filter((i) => i.severity === 'warning').length;
  const lastActionMessage =
    blockingCount > 0
      ? `Retrieved source record with ${blockingCount} blocking error(s) and ${warningCount} warning(s).`
      : warningCount > 0
        ? `Retrieved source record with ${warningCount} warning(s). Ready to populate target.`
        : 'Retrieved and validated source record. Ready to populate target.';

  const nextSession: ExtensionSessionState = {
    status,
    record,
    postFillIssues: [],
    lastActionMessage,
    updatedAtIso: new Date().toISOString(),
  };

  await writeSessionState(nextSession);
  await sendHighlightRequest(tabId, preFillIssues, 'source');
  await notifyTransferOutcome(
    blockingCount > 0 ? 'Source Validation Issues Found' : 'Source Data Retrieved',
    lastActionMessage,
  );

  return {
    ok: true,
    data: { context, session: nextSession },
  };
}

async function handlePopulateTarget(): Promise<ActionResult<ActiveViewState>> {
  const currentSession = await readSessionState();
  if (!currentSession.record) {
    const error =
      'No captured source record in session. Retrieve data from the source page first.';
    await notifyTransferOutcome('Target Population Blocked', error);
    return { ok: false, error };
  }

  const { context, tabId } = await detectActiveContext();
  if (context.role !== 'target' || tabId === null) {
    const error =
      context.reason ?? 'Switch to the target submission portal before populating.';
    await notifyTransferOutcome('Target Population Unavailable', error);
    return { ok: false, error };
  }

  if (context.workflowId !== currentSession.record.workflowId) {
    const error =
      'Active target page belongs to a different workflow than the captured record.';
    await notifyTransferOutcome('Target Population Blocked', error);
    return { ok: false, error };
  }

  if (hasBlockingErrors(currentSession.record.preFillIssues)) {
    const error = 'Cannot populate target form while pre-fill validation errors exist.';
    await notifyTransferOutcome('Target Population Blocked', error);
    return {
      ok: false,
      error,
      issues: currentSession.record.preFillIssues,
    };
  }

  const workflow = getWorkflowById(currentSession.record.workflowId, WORKFLOW_MAPPINGS);
  if (!workflow) {
    return { ok: false, error: `Unknown workflow: ${currentSession.record.workflowId}` };
  }

  let population: ActionResult<TargetPopulationOutput> | undefined;
  try {
    population = await chrome.tabs.sendMessage<
      BackgroundToContentMessage,
      ActionResult<TargetPopulationOutput> | undefined
    >(tabId, {
      type: 'POPULATE_TARGET',
      record: currentSession.record,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to populate target page.';
    await notifyTransferOutcome('Target Population Failed', msg);
    return { ok: false, error: msg };
  }

  if (!population?.ok) {
    const error = population?.error ?? 'No response from target content script.';
    await notifyTransferOutcome('Target Population Failed', error);
    return { ok: false, error };
  }

  const postFillIssues = validatePostFill(workflow, currentSession.record, population.data);
  const allIssues = [...currentSession.record.preFillIssues, ...postFillIssues];
  const hasPostErrors = hasBlockingErrors(postFillIssues);
  const status = resolveTransferStatus({
    hasRecord: true,
    isPopulated: !hasPostErrors,
    issues: allIssues,
  });

  const lastActionMessage = hasPostErrors
    ? `Target populated with ${postFillIssues.length} post-fill consistency error(s).`
    : 'Target form populated and verified successfully.';

  const nextSession: ExtensionSessionState = {
    status,
    record: currentSession.record,
    postFillIssues,
    lastActionMessage,
    updatedAtIso: new Date().toISOString(),
  };

  await writeSessionState(nextSession);
  await sendHighlightRequest(tabId, postFillIssues, 'target');
  await notifyTransferOutcome(
    hasPostErrors ? 'Target Consistency Errors' : 'Target Form Populated',
    lastActionMessage,
  );

  return {
    ok: true,
    data: { context, session: nextSession },
  };
}

async function handleClearSession(): Promise<ActionResult<ActiveViewState>> {
  const { context, tabId } = await detectActiveContext();
  const cleared: ExtensionSessionState = { ...DEFAULT_SESSION_STATE };
  await writeSessionState(cleared);
  if (tabId !== null && (context.role === 'source' || context.role === 'target')) {
    await sendHighlightRequest(tabId, [], context.role);
  }
  return {
    ok: true,
    data: { context, session: cleared },
  };
}

async function handleGetActiveState(): Promise<ActionResult<ActiveViewState>> {
  const [{ context }, session] = await Promise.all([
    detectActiveContext(),
    readSessionState(),
  ]);
  await updateActionBadge(session.status);
  return { ok: true, data: { context, session } };
}

chrome.runtime.onInstalled.addListener(() => {
  void writeSessionState({ ...DEFAULT_SESSION_STATE });
});

chrome.runtime.onMessage.addListener(
  (message: PopupToBackgroundMessage, sender, sendResponse) => {
    if (!isExtensionInternalSender(sender.id, chrome.runtime.id, sender.tab)) {
      sendResponse({
        ok: false,
        error: 'Rejected message from unauthorized sender context.',
      });
      return false;
    }

    void (async () => {
      try {
        switch (message.type) {
          case 'GET_ACTIVE_STATE':
            sendResponse(await handleGetActiveState());
            break;
          case 'RETRIEVE_FROM_SOURCE':
            sendResponse(await handleRetrieveFromSource());
            break;
          case 'POPULATE_TARGET':
            sendResponse(await handlePopulateTarget());
            break;
          case 'CLEAR_SESSION':
            sendResponse(await handleClearSession());
            break;
          default:
            sendResponse({ ok: false, error: 'Unsupported message type.' });
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unexpected extension background error.';
        sendResponse({ ok: false, error: errorMessage });
      }
    })();

    return true;
  },
);
