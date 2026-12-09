import { describe, expect, it } from 'vitest';
import { WORKFLOW_MAPPINGS } from '../../src/config/mappings';
import { buildMappedFields } from '../../src/core/mapping';
import type { AttachmentPayload, TargetPopulationOutput, TransferRecord } from '../../src/core/types';
import {
  getTodayIsoDate,
  hasBlockingErrors,
  resolveTransferStatus,
  validateAttachment,
  validatePostFill,
  validatePreFill,
} from '../../src/core/validators';

describe('validators', () => {
  const workflow = WORKFLOW_MAPPINGS[0]!;
  const todayIso = '2026-12-09';

  const validRaw = {
    fullName: 'Elena Vance',
    dateOfBirth: '1990-02-28',
    sex: 'Female',
    passportNumber: 'GB882140',
    nationality: 'United Kingdom',
    examinationDate: '2026-11-20',
    examinationResult: 'Cleared — No Findings',
  };

  const validAttachment: AttachmentPayload = {
    filename: 'sample-report.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    base64Data: 'JVBERi0xLjQK',
    sourceUrl: 'http://localhost:5173/sample-report.pdf',
  };

  it('passes pre-fill validation for valid synthetic patient data', () => {
    const fields = buildMappedFields(workflow, validRaw);
    const issues = validatePreFill(workflow, fields, validAttachment, todayIso);
    expect(issues).toEqual([]);
    expect(hasBlockingErrors(issues)).toBe(false);
  });

  it('flags missing required fields and attachment', () => {
    const fields = buildMappedFields(workflow, { ...validRaw, fullName: '  ', passportNumber: '' });
    const issues = validatePreFill(workflow, fields, undefined, todayIso);

    expect(issues.some((i) => i.field === 'fullName' && i.rule === 'required')).toBe(true);
    expect(issues.some((i) => i.field === 'passportNumber' && i.rule === 'required')).toBe(true);
    expect(issues.some((i) => i.field === 'reportFile' && i.rule === 'required')).toBe(true);
    expect(hasBlockingErrors(issues)).toBe(true);
  });

  it('validates leap-year DOB, future DOB, and excessive age warning', () => {
    const leapValid = buildMappedFields(workflow, { ...validRaw, dateOfBirth: '2024-02-29' });
    expect(validatePreFill(workflow, leapValid, validAttachment, todayIso)).toEqual([]);

    const nonLeapInvalid = buildMappedFields(workflow, { ...validRaw, dateOfBirth: '2025-02-29' });
    const leapIssues = validatePreFill(workflow, nonLeapInvalid, validAttachment, todayIso);
    expect(leapIssues.some((i) => i.field === 'dateOfBirth' && i.rule === 'valid-date')).toBe(true);

    const futureDob = buildMappedFields(workflow, { ...validRaw, dateOfBirth: '2026-12-09' });
    expect(
      validatePreFill(workflow, futureDob, validAttachment, todayIso).some(
        (i) => i.rule === 'dob-in-past',
      ),
    ).toBe(true);

    const ancientDob = buildMappedFields(workflow, { ...validRaw, dateOfBirth: '1900-01-01' });
    const ageIssues = validatePreFill(workflow, ancientDob, validAttachment, todayIso);
    expect(ageIssues.some((i) => i.rule === 'dob-reasonable-age' && i.severity === 'warning')).toBe(
      true,
    );
    expect(hasBlockingErrors(ageIssues)).toBe(false);
  });

  it('flags examination date before DOB and warns when exam date is in the future', () => {
    const beforeDob = buildMappedFields(workflow, {
      ...validRaw,
      dateOfBirth: '1990-02-28',
      examinationDate: '1989-12-31',
    });
    expect(
      validatePreFill(workflow, beforeDob, validAttachment, todayIso).some(
        (i) => i.field === 'examinationDate' && i.rule === 'exam-date-not-before-dob',
      ),
    ).toBe(true);

    const futureExam = buildMappedFields(workflow, {
      ...validRaw,
      examinationDate: '2027-01-15',
    });
    const futureIssues = validatePreFill(workflow, futureExam, validAttachment, todayIso);
    expect(futureIssues).toEqual([
      expect.objectContaining({
        field: 'examinationDate',
        rule: 'exam-date-future',
        severity: 'warning',
      }),
    ]);
  });

  it('flags invalid passport format, unknown sex, unknown country, and single-word name warning', () => {
    const badFields = buildMappedFields(workflow, {
      ...validRaw,
      fullName: 'Elena',
      passportNumber: 'A1!',
      sex: 'Alien',
      nationality: 'Atlantis',
    });
    const issues = validatePreFill(workflow, badFields, validAttachment, todayIso);

    expect(issues.some((i) => i.field === 'fullName' && i.rule === 'full-name-shape')).toBe(true);
    expect(issues.some((i) => i.field === 'passportNumber' && i.rule === 'passport-format')).toBe(
      true,
    );
    expect(issues.some((i) => i.field === 'sex' && i.rule === 'sex-known')).toBe(true);
    expect(issues.some((i) => i.field === 'nationality' && i.rule === 'nationality-known')).toBe(
      true,
    );
  });

  it('validates attachment MIME type and byte size boundaries', () => {
    const mapping = workflow.attachment!;
    const badMime = validateAttachment(
      { ...validAttachment, mimeType: 'text/plain' },
      mapping,
    );
    expect(badMime.some((i) => i.rule === 'attachment-type')).toBe(true);

    const emptyFile = validateAttachment({ ...validAttachment, sizeBytes: 0 }, mapping);
    expect(emptyFile.some((i) => i.rule === 'attachment-size')).toBe(true);

    const oversized = validateAttachment(
      { ...validAttachment, sizeBytes: mapping.constraints.maxBytes + 1 },
      mapping,
    );
    expect(oversized.some((i) => i.rule === 'attachment-size')).toBe(true);

    const mimeWithCharset = validateAttachment(
      { ...validAttachment, mimeType: 'application/pdf; charset=binary' },
      mapping,
    );
    expect(mimeWithCharset).toEqual([]);
  });

  it('detects post-fill missing elements, unmatched options, and value/attachment mismatches', () => {
    const fields = buildMappedFields(workflow, validRaw);
    const record: TransferRecord = {
      workflowId: workflow.id,
      workflowName: workflow.name,
      sourceUrl: 'http://localhost:5173/',
      capturedAtIso: '2026-12-09T08:00:00.000Z',
      fields,
      attachment: validAttachment,
      preFillIssues: [],
    };

    const goodPopulation: TargetPopulationOutput = {
      readbacks: {
        fullName: {
          key: 'fullName',
          present: true,
          actualValue: 'Elena Vance',
          optionMatched: true,
        },
        dateOfBirth: {
          key: 'dateOfBirth',
          present: true,
          actualValue: '28/02/1990',
          optionMatched: true,
        },
        sex: { key: 'sex', present: true, actualValue: 'F', optionMatched: true },
        passportNumber: {
          key: 'passportNumber',
          present: true,
          actualValue: 'GB882140',
          optionMatched: true,
        },
        nationality: {
          key: 'nationality',
          present: true,
          actualValue: 'GB',
          optionMatched: true,
        },
        examinationDate: {
          key: 'examinationDate',
          present: true,
          actualValue: '2026-11-20',
          optionMatched: true,
        },
        examinationResult: {
          key: 'examinationResult',
          present: true,
          actualValue: 'Cleared — No Findings',
          optionMatched: true,
        },
      },
      attachmentReadback: {
        present: true,
        filename: 'sample-report.pdf',
        sizeBytes: 1024,
      },
    };
    expect(validatePostFill(workflow, record, goodPopulation)).toEqual([]);

    const badPopulation: TargetPopulationOutput = {
      readbacks: {
        ...goodPopulation.readbacks,
        fullName: { key: 'fullName', present: false, actualValue: '', optionMatched: false },
        nationality: {
          key: 'nationality',
          present: true,
          actualValue: '',
          optionMatched: false,
        },
        passportNumber: {
          key: 'passportNumber',
          present: true,
          actualValue: 'WRONG',
          optionMatched: true,
        },
      },
      attachmentReadback: {
        present: true,
        filename: 'other.pdf',
        sizeBytes: 10,
      },
    };
    const postIssues = validatePostFill(workflow, record, badPopulation);
    expect(postIssues.some((i) => i.field === 'fullName' && i.rule === 'target-element-present')).toBe(
      true,
    );
    expect(
      postIssues.some((i) => i.field === 'nationality' && i.rule === 'target-option-matched'),
    ).toBe(true);
    expect(
      postIssues.some((i) => i.field === 'passportNumber' && i.rule === 'target-consistency'),
    ).toBe(true);
    expect(
      postIssues.some((i) => i.field === 'reportFile' && i.rule === 'target-consistency'),
    ).toBe(true);
  });

  it('computes session status and local ISO date string', () => {
    expect(getTodayIsoDate(new Date(2026, 11, 9))).toBe('2026-12-09');
    expect(resolveTransferStatus({ hasRecord: false, isPopulated: false, issues: [] })).toBe(
      'idle',
    );
    expect(resolveTransferStatus({ hasRecord: true, isPopulated: false, issues: [] })).toBe(
      'ready',
    );
    expect(resolveTransferStatus({ hasRecord: true, isPopulated: true, issues: [] })).toBe(
      'filled',
    );
    expect(
      resolveTransferStatus({
        hasRecord: true,
        isPopulated: true,
        issues: [
          {
            field: 'passportNumber',
            rule: 'passport-format',
            severity: 'error',
            phase: 'pre-fill',
            message: 'Invalid',
          },
        ],
      }),
    ).toBe('has_issues');
  });
});
