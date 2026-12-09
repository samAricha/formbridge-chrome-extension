import { KNOWN_ISO2_CODES, isValidIsoDate } from './transformers';
import type {
  AttachmentMapping,
  AttachmentPayload,
  CanonicalFieldKey,
  FieldMapping,
  MappedFieldValue,
  TargetPopulationOutput,
  TransferRecord,
  TransferStatus,
  ValidationIssue,
  WorkflowMapping,
} from './types';

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function makeFieldIssue(
  field: FieldMapping,
  rule: string,
  severity: 'error' | 'warning',
  phase: 'pre-fill' | 'post-fill',
  message: string,
): ValidationIssue {
  return {
    field: field.key,
    rule,
    severity,
    phase,
    message,
    sourceSelector: field.source.selector,
    targetSelector: field.target.selector,
  };
}

function normalizeMimeType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase();
}

function isOlderThanMaxAgeYears(dobIso: string, todayIso: string, maxYears: number): boolean {
  const dobYear = Number(dobIso.slice(0, 4));
  const dobMonth = Number(dobIso.slice(5, 7));
  const dobDay = Number(dobIso.slice(8, 10));
  const todayYear = Number(todayIso.slice(0, 4));
  const todayMonth = Number(todayIso.slice(5, 7));
  const todayDay = Number(todayIso.slice(8, 10));

  let age = todayYear - dobYear;
  if (todayMonth < dobMonth || (todayMonth === dobMonth && todayDay < dobDay)) {
    age -= 1;
  }
  return age > maxYears;
}

export function validateAttachment(
  attachment: AttachmentPayload | undefined,
  mapping: AttachmentMapping,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!attachment) {
    if (mapping.required) {
      issues.push({
        field: 'reportFile',
        rule: 'required',
        severity: 'error',
        phase: 'pre-fill',
        message: `${mapping.label} is required but no attachment link was found.`,
        sourceSelector: mapping.source.selector,
        targetSelector: mapping.target.selector,
      });
    }
    return issues;
  }

  const normalizedMime = normalizeMimeType(attachment.mimeType);
  const allowed = mapping.constraints.allowedMimeTypes.map((m) => m.toLowerCase());
  if (!allowed.includes(normalizedMime)) {
    issues.push({
      field: 'reportFile',
      rule: 'attachment-type',
      severity: 'error',
      phase: 'pre-fill',
      message: `${mapping.label} has unsupported type "${attachment.mimeType || 'unknown'}". Expected: ${mapping.constraints.allowedMimeTypes.join(', ')}.`,
      sourceSelector: mapping.source.selector,
      targetSelector: mapping.target.selector,
    });
  }

  if (attachment.sizeBytes <= 0) {
    issues.push({
      field: 'reportFile',
      rule: 'attachment-size',
      severity: 'error',
      phase: 'pre-fill',
      message: `${mapping.label} is empty (0 bytes).`,
      sourceSelector: mapping.source.selector,
      targetSelector: mapping.target.selector,
    });
  } else if (attachment.sizeBytes > mapping.constraints.maxBytes) {
    const maxMb = (mapping.constraints.maxBytes / (1024 * 1024)).toFixed(1);
    issues.push({
      field: 'reportFile',
      rule: 'attachment-size',
      severity: 'error',
      phase: 'pre-fill',
      message: `${mapping.label} exceeds the ${maxMb} MB maximum size limit (${attachment.sizeBytes} bytes).`,
      sourceSelector: mapping.source.selector,
      targetSelector: mapping.target.selector,
    });
  }

  return issues;
}

export function validatePreFill(
  workflow: WorkflowMapping,
  fields: Record<CanonicalFieldKey, MappedFieldValue>,
  attachment?: AttachmentPayload,
  referenceTodayIso: string = getTodayIsoDate(),
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const fieldMapping of workflow.fields) {
    const mapped = fields[fieldMapping.key];
    const canonical = mapped?.canonical ?? '';

    if (fieldMapping.required && !canonical) {
      issues.push(
        makeFieldIssue(
          fieldMapping,
          'required',
          'error',
          'pre-fill',
          `${fieldMapping.label} is required.`,
        ),
      );
      continue;
    }

    if (!canonical) {
      continue;
    }

    switch (fieldMapping.key) {
      case 'fullName': {
        const hasLetters = /[A-Za-z\u00C0-\u024F]/.test(canonical);
        const hasMultipleTokens = canonical.includes(' ');
        if (canonical.length < 2 || !hasLetters || !hasMultipleTokens) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'full-name-shape',
              'warning',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") looks incomplete; verify given and family names.`,
            ),
          );
        }
        break;
      }

      case 'dateOfBirth': {
        if (!isValidIsoDate(canonical)) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'valid-date',
              'error',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") is not a valid calendar date.`,
            ),
          );
          break;
        }
        if (canonical >= referenceTodayIso) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'dob-in-past',
              'error',
              'pre-fill',
              `${fieldMapping.label} (${canonical}) must be in the past.`,
            ),
          );
        } else if (isOlderThanMaxAgeYears(canonical, referenceTodayIso, 120)) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'dob-reasonable-age',
              'warning',
              'pre-fill',
              `${fieldMapping.label} (${canonical}) indicates an age over 120 years; verify for typos.`,
            ),
          );
        }
        break;
      }

      case 'examinationDate': {
        if (!isValidIsoDate(canonical)) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'valid-date',
              'error',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") is not a valid calendar date.`,
            ),
          );
          break;
        }
        const dobCanonical = fields.dateOfBirth?.canonical ?? '';
        if (isValidIsoDate(dobCanonical) && canonical < dobCanonical) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'exam-date-not-before-dob',
              'error',
              'pre-fill',
              `${fieldMapping.label} (${canonical}) cannot be earlier than Date of Birth (${dobCanonical}).`,
            ),
          );
        }
        if (canonical > referenceTodayIso) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'exam-date-future',
              'warning',
              'pre-fill',
              `${fieldMapping.label} (${canonical}) is in the future.`,
            ),
          );
        }
        break;
      }

      case 'passportNumber': {
        if (!/^[A-Z0-9]{6,12}$/.test(canonical)) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'passport-format',
              'error',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") must be 6–12 uppercase alphanumeric characters.`,
            ),
          );
        }
        break;
      }

      case 'sex': {
        if (canonical !== 'F' && canonical !== 'M' && canonical !== 'X') {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'sex-known',
              'error',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") could not be mapped to a supported sex code (F, M, X).`,
            ),
          );
        }
        break;
      }

      case 'nationality': {
        if (!KNOWN_ISO2_CODES.has(canonical)) {
          issues.push(
            makeFieldIssue(
              fieldMapping,
              'nationality-known',
              'error',
              'pre-fill',
              `${fieldMapping.label} ("${canonical}") is not in the supported country mapping table.`,
            ),
          );
        }
        break;
      }

      case 'examinationResult':
        break;
    }
  }

  if (workflow.attachment) {
    issues.push(...validateAttachment(attachment, workflow.attachment));
  }

  return issues;
}

export function validatePostFill(
  workflow: WorkflowMapping,
  record: TransferRecord,
  population: TargetPopulationOutput,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const fieldMapping of workflow.fields) {
    const expected = record.fields[fieldMapping.key];
    const readback = population.readbacks[fieldMapping.key];

    if (!readback?.present) {
      issues.push(
        makeFieldIssue(
          fieldMapping,
          'target-element-present',
          'error',
          'post-fill',
          `Target element for ${fieldMapping.label} (${fieldMapping.target.selector}) was not found.`,
        ),
      );
      continue;
    }

    if (
      (fieldMapping.target.inputType === 'select' ||
        fieldMapping.target.inputType === 'radio') &&
      !readback.optionMatched
    ) {
      issues.push(
        makeFieldIssue(
          fieldMapping,
          'target-option-matched',
          'error',
          'post-fill',
          `Target ${fieldMapping.target.inputType} for ${fieldMapping.label} has no option matching "${expected.targetValue}".`,
        ),
      );
      continue;
    }

    if (readback.actualValue !== expected.targetValue) {
      issues.push(
        makeFieldIssue(
          fieldMapping,
          'target-consistency',
          'error',
          'post-fill',
          `Consistency check failed for ${fieldMapping.label}: expected "${expected.targetValue}", got "${readback.actualValue}".`,
        ),
      );
    }
  }

  if (workflow.attachment && record.attachment) {
    const attReadback = population.attachmentReadback;
    if (!attReadback?.present) {
      issues.push({
        field: 'reportFile',
        rule: 'target-element-present',
        severity: 'error',
        phase: 'post-fill',
        message: `Target file input (${workflow.attachment.target.selector}) was not found.`,
        targetSelector: workflow.attachment.target.selector,
      });
    } else if (
      attReadback.filename !== record.attachment.filename ||
      attReadback.sizeBytes !== record.attachment.sizeBytes
    ) {
      issues.push({
        field: 'reportFile',
        rule: 'target-consistency',
        severity: 'error',
        phase: 'post-fill',
        message: `Attached file mismatch: expected "${record.attachment.filename}" (${record.attachment.sizeBytes} bytes), got "${attReadback.filename ?? 'none'}".`,
        targetSelector: workflow.attachment.target.selector,
      });
    }
  }

  return issues;
}

export function hasBlockingErrors(issues: readonly ValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

export function resolveTransferStatus(params: {
  hasRecord: boolean;
  isPopulated: boolean;
  issues: readonly ValidationIssue[];
}): TransferStatus {
  if (!params.hasRecord) {
    return 'idle';
  }
  if (hasBlockingErrors(params.issues)) {
    return 'has_issues';
  }
  return params.isPopulated ? 'filled' : 'ready';
}
