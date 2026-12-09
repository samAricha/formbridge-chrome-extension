// @vitest-environment jsdom
// @vitest-environment-options { "url": "http://localhost:5174/" }

import { beforeEach, describe, expect, it } from 'vitest';
import { attachControlledInputBehavior } from '../../../mock-apps/target-app/src/main';
import { WORKFLOW_MAPPINGS } from '../../src/config/mappings';
import { highlightValidationIssues } from '../../src/content/shared';
import { populateTargetForm } from '../../src/content/target';
import { buildMappedFields } from '../../src/core/mapping';
import { uint8ArrayToBase64 } from '../../src/core/sanitizer';
import type { TransferRecord } from '../../src/core/types';
import { validatePostFill } from '../../src/core/validators';

class JsdomDataTransferShim {
  private filesStore: File[] = [];

  items = {
    add: (file: File) => {
      this.filesStore.push(file);
    },
  };

  get files(): FileList {
    const files = this.filesStore;
    return {
      length: files.length,
      item: (index: number) => files[index] ?? null,
      [Symbol.iterator]: function* () {
        yield* files;
      },
      ...files.reduce<Record<number, File>>((acc, file, index) => {
        acc[index] = file;
        return acc;
      }, {}),
    } as unknown as FileList;
  }
}

function installDataTransferShimIfMissing(): boolean {
  if (typeof globalThis.DataTransfer === 'undefined') {
    (globalThis as unknown as { DataTransfer: typeof JsdomDataTransferShim }).DataTransfer =
      JsdomDataTransferShim;
    return true;
  }
  return false;
}

function mountTargetDom(shimFileInput: boolean): void {
  document.body.innerHTML = `
    <section data-app="mock-submission-portal">
      <form data-form="submission-form">
        <input type="text" name="applicant_full_name" />
        <input type="text" name="birth_date_dmy" />
        <fieldset>
          <legend>Sex</legend>
          <input type="radio" name="biological_sex" value="F" />
          <input type="radio" name="biological_sex" value="M" />
          <input type="radio" name="biological_sex" value="X" />
        </fieldset>
        <input type="text" name="travel_doc_id" />
        <select name="citizenship_country">
          <option value="">Select country</option>
          <option value="GB">United Kingdom</option>
          <option value="DE">Germany</option>
        </select>
        <input type="date" name="exam_date" />
        <input type="text" name="screening_outcome" />
        <input type="file" name="supporting_document" />
      </form>
    </section>
  `;

  if (shimFileInput) {
    const fileInput = document.querySelector(
      'input[name="supporting_document"]',
    ) as HTMLInputElement;
    let currentFiles = fileInput.files;
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      get: () => currentFiles,
      set: (next: FileList | null) => {
        currentFiles = next;
      },
    });
  }
}

describe('target content script (jsdom)', () => {
  const workflow = WORKFLOW_MAPPINGS[0]!;

  beforeEach(() => {
    const shimmed = installDataTransferShimIfMissing();
    mountTargetDom(shimmed || globalThis.DataTransfer === (JsdomDataTransferShim as unknown));
  });

  function makeValidRecord(): TransferRecord {
    const pdfBytes = new TextEncoder().encode('%PDF-1.4\n%mock\n%%EOF');
    return {
      workflowId: workflow.id,
      workflowName: workflow.name,
      sourceUrl: 'http://localhost:5173/',
      capturedAtIso: '2026-12-09T08:00:00.000Z',
      fields: buildMappedFields(workflow, {
        fullName: '  Elena   Vance ',
        dateOfBirth: '1990-02-28',
        sex: 'Female',
        passportNumber: ' gb 8821-40 ',
        nationality: 'United Kingdom',
        examinationDate: '14 May 2026',
        examinationResult: 'Cleared — No Findings',
      }),
      attachment: {
        filename: 'sample-report.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfBytes.byteLength,
        base64Data: uint8ArrayToBase64(pdfBytes),
        sourceUrl: 'http://localhost:5173/sample-report.pdf',
      },
      preFillIssues: [],
    };
  }

  it('uses native value setter so framework-style controlled input updates while naive assignment fails', async () => {
    const fullNameInput = document.querySelector(
      'input[name="applicant_full_name"]',
    ) as HTMLInputElement;

    let frameworkState = '';
    attachControlledInputBehavior(fullNameInput, (next) => {
      frameworkState = next;
    });

    // Demonstrate that naive `.value = ...` + input event does NOT trigger controlled update
    fullNameInput.value = 'Ignored Value';
    fullNameInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(frameworkState).toBe('');

    const observedEvents: string[] = [];
    for (const eventName of ['input', 'change', 'blur']) {
      fullNameInput.addEventListener(eventName, () => observedEvents.push(eventName));
    }

    const record = makeValidRecord();
    const result = await populateTargetForm(document, workflow, record);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(frameworkState).toBe('Elena Vance');
    expect(observedEvents).toEqual(['input', 'change', 'blur']);

    expect(
      (document.querySelector('input[name="birth_date_dmy"]') as HTMLInputElement).value,
    ).toBe('28/02/1990');
    expect(
      (document.querySelector('input[name="biological_sex"][value="F"]') as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (document.querySelector('select[name="citizenship_country"]') as HTMLSelectElement).value,
    ).toBe('GB');
    expect(
      (document.querySelector('input[name="exam_date"]') as HTMLInputElement).value,
    ).toBe('2026-05-14');
    expect(
      (document.querySelector('input[name="travel_doc_id"]') as HTMLInputElement).value,
    ).toBe('GB882140');

    const fileInput = document.querySelector(
      'input[name="supporting_document"]',
    ) as HTMLInputElement;
    expect(fileInput.files?.length).toBe(1);
    expect(fileInput.files?.[0]?.name).toBe('sample-report.pdf');

    const postIssues = validatePostFill(workflow, record, result.data);
    expect(postIssues).toEqual([]);
  });

  it('detects missing select options during post-fill validation and highlights fieldset/select cleanly', async () => {
    const record = makeValidRecord();
    record.fields.nationality.targetValue = 'FR'; // FR not in test DOM <select>
    record.fields.sex.targetValue = 'Z'; // Z not in radio group

    const result = await populateTargetForm(document, workflow, record);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const postIssues = validatePostFill(workflow, record, result.data);
    expect(
      postIssues.some((i) => i.field === 'nationality' && i.rule === 'target-option-matched'),
    ).toBe(true);
    expect(
      postIssues.some((i) => i.field === 'sex' && i.rule === 'target-option-matched'),
    ).toBe(true);

    await highlightValidationIssues(document, postIssues, 'target');
    expect(document.querySelectorAll('[data-cst-marker="true"]').length).toBe(2);
    expect(document.querySelector('fieldset')?.classList.contains('cst-field-error')).toBe(
      true,
    );
  });
});

