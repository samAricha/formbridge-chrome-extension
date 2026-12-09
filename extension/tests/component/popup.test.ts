// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActiveViewState } from '../../src/core/types';
import { renderPopupView } from '../../src/popup/popup';

const popupHtml = readFileSync(
  resolve(__dirname, '../../src/popup/popup.html'),
  'utf8',
);

describe('popup UI rendering (jsdom)', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = popupHtml;
  });

  it('disables retrieve/populate on unsupported pages and renders reason safely', () => {
    const state: ActiveViewState = {
      context: {
        role: 'unsupported',
        workflowId: null,
        workflowName: null,
        url: 'https://example.com',
        reason: 'Active tab is not one of the configured source or target pages.',
      },
      session: {
        status: 'idle',
        record: null,
        postFillIssues: [],
        lastActionMessage: null,
        updatedAtIso: null,
      },
    };

    renderPopupView(document, state);

    expect(document.getElementById('status-badge')?.textContent).toBe('Idle');
    expect(document.getElementById('context-role')?.textContent).toBe('Unsupported Page');
    expect((document.getElementById('btn-retrieve') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btn-populate') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btn-clear') as HTMLButtonElement).disabled).toBe(true);
  });

  it('enables retrieve on source and displays validation issues safely without HTML injection', () => {
    const state: ActiveViewState = {
      context: {
        role: 'source',
        workflowId: 'mock-emr-to-submission-portal',
        workflowName: 'Mock EMR Patient Summary → Submission Portal',
        url: 'http://localhost:5173/',
      },
      session: {
        status: 'has_issues',
        record: {
          workflowId: 'mock-emr-to-submission-portal',
          workflowName: 'Mock EMR Patient Summary → Submission Portal',
          sourceUrl: 'http://localhost:5173/',
          capturedAtIso: '2026-12-09T08:00:00.000Z',
          fields: {
            fullName: {
              key: 'fullName',
              label: 'Full Name',
              raw: 'Elena',
              canonical: 'Elena',
              targetValue: 'Elena',
              sourceSelector: '[data-field="patient-name"]',
              targetSelector: 'input[name="applicant_full_name"]',
              inputType: 'text',
            },
            dateOfBirth: {
              key: 'dateOfBirth',
              label: 'Date of Birth',
              raw: '1990-02-28',
              canonical: '1990-02-28',
              targetValue: '28/02/1990',
              sourceSelector: '[data-field="dob"]',
              targetSelector: 'input[name="birth_date_dmy"]',
              inputType: 'text',
            },
            sex: {
              key: 'sex',
              label: 'Sex',
              raw: 'Female',
              canonical: 'F',
              targetValue: 'F',
              sourceSelector: '[data-field="sex"]',
              targetSelector: 'input[name="biological_sex"]',
              inputType: 'radio',
            },
            passportNumber: {
              key: 'passportNumber',
              label: 'Passport Number',
              raw: 'BAD!',
              canonical: 'BAD!',
              targetValue: 'BAD!',
              sourceSelector: '[data-field="passport"]',
              targetSelector: 'input[name="travel_doc_id"]',
              inputType: 'text',
            },
            nationality: {
              key: 'nationality',
              label: 'Nationality',
              raw: 'Atlantis',
              canonical: 'Atlantis',
              targetValue: 'Atlantis',
              sourceSelector: '[data-field="nationality"]',
              targetSelector: 'select[name="citizenship_country"]',
              inputType: 'select',
            },
            examinationDate: {
              key: 'examinationDate',
              label: 'Examination Date',
              raw: '2026-05-14',
              canonical: '2026-05-14',
              targetValue: '2026-05-14',
              sourceSelector: '[data-field="exam-date"]',
              targetSelector: 'input[name="exam_date"]',
              inputType: 'date',
            },
            examinationResult: {
              key: 'examinationResult',
              label: 'Examination Result',
              raw: 'Cleared',
              canonical: 'Cleared',
              targetValue: 'Cleared',
              sourceSelector: '[data-field="exam-result"]',
              targetSelector: 'input[name="screening_outcome"]',
              inputType: 'text',
            },
          },
          preFillIssues: [
            {
              field: 'passportNumber',
              rule: 'passport-format',
              severity: 'error',
              phase: 'pre-fill',
              message: '<img src=x onerror=alert(1)> Bad passport',
            },
          ],
        },
        postFillIssues: [],
        lastActionMessage: 'Retrieved source record with 1 blocking error(s).',
        updatedAtIso: '2026-12-09T08:00:00.000Z',
      },
    };

    renderPopupView(document, state);

    expect(document.getElementById('status-badge')?.textContent).toBe('Has issues');
    expect((document.getElementById('btn-retrieve') as HTMLButtonElement).disabled).toBe(false);
    expect((document.getElementById('btn-clear') as HTMLButtonElement).disabled).toBe(false);
    expect(document.getElementById('validation-section')?.hidden).toBe(false);
    expect(document.querySelectorAll('#validation-list li')).toHaveLength(1);
    expect(document.querySelector('img')).toBeNull();
  });

  it('enables populate on target when valid session data is ready and shows filled status', () => {
    const state: ActiveViewState = {
      context: {
        role: 'target',
        workflowId: 'mock-emr-to-submission-portal',
        workflowName: 'Mock EMR Patient Summary → Submission Portal',
        url: 'http://localhost:5174/',
      },
      session: {
        status: 'ready',
        record: {
          workflowId: 'mock-emr-to-submission-portal',
          workflowName: 'Mock EMR Patient Summary → Submission Portal',
          sourceUrl: 'http://localhost:5173/',
          capturedAtIso: '2026-12-09T08:00:00.000Z',
          fields: {
            fullName: {
              key: 'fullName',
              label: 'Full Name',
              raw: 'Elena Vance',
              canonical: 'Elena Vance',
              targetValue: 'Elena Vance',
              sourceSelector: '[data-field="patient-name"]',
              targetSelector: 'input[name="applicant_full_name"]',
              inputType: 'text',
            },
            dateOfBirth: {
              key: 'dateOfBirth',
              label: 'Date of Birth',
              raw: '1990-02-28',
              canonical: '1990-02-28',
              targetValue: '28/02/1990',
              sourceSelector: '[data-field="dob"]',
              targetSelector: 'input[name="birth_date_dmy"]',
              inputType: 'text',
            },
            sex: {
              key: 'sex',
              label: 'Sex',
              raw: 'Female',
              canonical: 'F',
              targetValue: 'F',
              sourceSelector: '[data-field="sex"]',
              targetSelector: 'input[name="biological_sex"]',
              inputType: 'radio',
            },
            passportNumber: {
              key: 'passportNumber',
              label: 'Passport Number',
              raw: 'GB882140',
              canonical: 'GB882140',
              targetValue: 'GB882140',
              sourceSelector: '[data-field="passport"]',
              targetSelector: 'input[name="travel_doc_id"]',
              inputType: 'text',
            },
            nationality: {
              key: 'nationality',
              label: 'Nationality',
              raw: 'United Kingdom',
              canonical: 'GB',
              targetValue: 'GB',
              sourceSelector: '[data-field="nationality"]',
              targetSelector: 'select[name="citizenship_country"]',
              inputType: 'select',
            },
            examinationDate: {
              key: 'examinationDate',
              label: 'Examination Date',
              raw: '2026-05-14',
              canonical: '2026-05-14',
              targetValue: '2026-05-14',
              sourceSelector: '[data-field="exam-date"]',
              targetSelector: 'input[name="exam_date"]',
              inputType: 'date',
            },
            examinationResult: {
              key: 'examinationResult',
              label: 'Examination Result',
              raw: 'Cleared',
              canonical: 'Cleared',
              targetValue: 'Cleared',
              sourceSelector: '[data-field="exam-result"]',
              targetSelector: 'input[name="screening_outcome"]',
              inputType: 'text',
            },
          },
          preFillIssues: [],
        },
        postFillIssues: [],
        lastActionMessage: 'Ready to populate target.',
        updatedAtIso: '2026-12-09T08:00:00.000Z',
      },
    };

    renderPopupView(document, state);
    expect(document.getElementById('status-badge')?.textContent).toBe('Ready');
    expect((document.getElementById('btn-retrieve') as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById('btn-populate') as HTMLButtonElement).disabled).toBe(false);
    expect(document.getElementById('preview-details')?.hidden).toBe(false);
  });
});

