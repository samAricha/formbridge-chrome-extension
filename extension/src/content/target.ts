import { WORKFLOW_MAPPINGS } from '../config/mappings';
import { getWorkflowById } from '../core/mapping';
import { base64ToUint8Array } from '../core/sanitizer';
import type {
  ActionResult,
  AttachmentPayload,
  CanonicalFieldKey,
  TargetAttachmentReadback,
  TargetFieldReadback,
  TargetPopulationOutput,
  TransferRecord,
  WorkflowMapping,
} from '../core/types';
import {
  clearIssueHighlights,
  detectDocumentContext,
  registerContentMessageListener,
  waitForElements,
} from './shared';

function setNativeControlValue(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): void {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;

  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(element, value);
  } else {
    element.value = value;
  }
}

function setNativeRadioChecked(radio: HTMLInputElement, checked: boolean): void {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'checked',
  );
  if (descriptor?.set) {
    descriptor.set.call(radio, checked);
  } else {
    radio.checked = checked;
  }
}

function dispatchControlEvents(target: Element): void {
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
  target.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
}

function attachFileToInput(
  fileInput: HTMLInputElement,
  attachment: AttachmentPayload,
): ActionResult<TargetAttachmentReadback> {
  if (typeof DataTransfer === 'undefined') {
    return {
      ok: false,
      error: 'DataTransfer API is unavailable in this environment for file attachment.',
    };
  }

  const bytes = base64ToUint8Array(attachment.base64Data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const file = new File([copy], attachment.filename, {
    type: attachment.mimeType,
  });

  const transfer = new DataTransfer();
  transfer.items.add(file);

  const filesDescriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'files',
  );
  if (filesDescriptor?.set) {
    filesDescriptor.set.call(fileInput, transfer.files);
  } else {
    fileInput.files = transfer.files;
  }

  dispatchControlEvents(fileInput);

  const attached = fileInput.files?.[0];
  return {
    ok: true,
    data: {
      present: true,
      filename: attached?.name ?? null,
      sizeBytes: attached?.size ?? null,
    },
  };
}

export async function populateTargetForm(
  rootDocument: Document,
  workflow: WorkflowMapping,
  record: TransferRecord,
): Promise<ActionResult<TargetPopulationOutput>> {
  const context = detectDocumentContext(rootDocument, [workflow]);
  if (context.role !== 'target' || context.workflowId !== record.workflowId) {
    return {
      ok: false,
      error: context.reason ?? 'Active page is not the expected target form.',
    };
  }

  try {
    await waitForElements(
      rootDocument,
      workflow.target.readySelectors,
      workflow.target.readyTimeoutMs,
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Timed out waiting for target form fields.';
    return { ok: false, error: message };
  }

  const readbacks = {} as Record<CanonicalFieldKey, TargetFieldReadback>;

  for (const fieldMapping of workflow.fields) {
    const mapped = record.fields[fieldMapping.key];
    const valueToSet = mapped.targetValue;

    if (fieldMapping.target.inputType === 'radio') {
      const radios = Array.from(
        rootDocument.querySelectorAll(fieldMapping.target.selector),
      ).filter((el): el is HTMLInputElement => el instanceof HTMLInputElement);

      if (radios.length === 0) {
        readbacks[fieldMapping.key] = {
          key: fieldMapping.key,
          present: false,
          actualValue: '',
          optionMatched: false,
        };
        continue;
      }

      const targetRadio = radios.find((radio) => radio.value === valueToSet);
      if (!targetRadio) {
        readbacks[fieldMapping.key] = {
          key: fieldMapping.key,
          present: true,
          actualValue: radios.find((r) => r.checked)?.value ?? '',
          optionMatched: false,
        };
        continue;
      }

      setNativeRadioChecked(targetRadio, true);
      dispatchControlEvents(targetRadio);

      const checkedRadio = radios.find((radio) => radio.checked);
      readbacks[fieldMapping.key] = {
        key: fieldMapping.key,
        present: true,
        actualValue: checkedRadio?.value ?? '',
        optionMatched: true,
      };
      continue;
    }

    if (fieldMapping.target.inputType === 'select') {
      const selectEl = rootDocument.querySelector(fieldMapping.target.selector);
      if (!(selectEl instanceof HTMLSelectElement)) {
        readbacks[fieldMapping.key] = {
          key: fieldMapping.key,
          present: false,
          actualValue: '',
          optionMatched: false,
        };
        continue;
      }

      const hasOption = Array.from(selectEl.options).some(
        (option) => option.value === valueToSet,
      );
      if (!hasOption) {
        readbacks[fieldMapping.key] = {
          key: fieldMapping.key,
          present: true,
          actualValue: selectEl.value,
          optionMatched: false,
        };
        continue;
      }

      setNativeControlValue(selectEl, valueToSet);
      dispatchControlEvents(selectEl);

      readbacks[fieldMapping.key] = {
        key: fieldMapping.key,
        present: true,
        actualValue: selectEl.value,
        optionMatched: true,
      };
      continue;
    }

    // 'text' or 'date'
    const control = rootDocument.querySelector(fieldMapping.target.selector);
    if (
      !(control instanceof HTMLInputElement) &&
      !(control instanceof HTMLTextAreaElement)
    ) {
      readbacks[fieldMapping.key] = {
        key: fieldMapping.key,
        present: false,
        actualValue: '',
        optionMatched: false,
      };
      continue;
    }

    setNativeControlValue(control, valueToSet);
    dispatchControlEvents(control);

    readbacks[fieldMapping.key] = {
      key: fieldMapping.key,
      present: true,
      actualValue: control.value,
      optionMatched: true,
    };
  }

  let attachmentReadback: TargetAttachmentReadback | undefined;
  if (workflow.attachment && record.attachment) {
    const fileInput = rootDocument.querySelector(workflow.attachment.target.selector);
    if (!(fileInput instanceof HTMLInputElement)) {
      attachmentReadback = {
        present: false,
        filename: null,
        sizeBytes: null,
      };
    } else {
      const fileResult = attachFileToInput(fileInput, record.attachment);
      if (!fileResult.ok) {
        return fileResult;
      }
      attachmentReadback = fileResult.data;
    }
  }

  return {
    ok: true,
    data: {
      readbacks,
      attachmentReadback,
    },
  };
}

declare global {
  var __cstTargetInitialized: boolean | undefined;
}

export function initTargetContentScript(): void {
  if (globalThis.__cstTargetInitialized) {
    return;
  }
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) {
    return;
  }
  globalThis.__cstTargetInitialized = true;

  registerContentMessageListener('target', (message, sendResponse) => {
    if (message.type !== 'POPULATE_TARGET') {
      return false;
    }

    void (async () => {
      const workflow = getWorkflowById(message.record.workflowId, WORKFLOW_MAPPINGS);
      if (!workflow) {
        sendResponse({
          ok: false,
          error: `Unknown workflow configuration: ${message.record.workflowId}`,
        });
        return;
      }
      clearIssueHighlights(document);
      const result = await populateTargetForm(document, workflow, message.record);
      sendResponse(result);
    })();
    return true;
  });
}

initTargetContentScript();
