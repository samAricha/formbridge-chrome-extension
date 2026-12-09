import type { WorkflowMapping } from '../core/types';

/**
 * Declarative registry of supported cross-system transfer workflows.
 * Adding a new workflow requires adding an entry here and adding its origin(s)
 * to manifest.json host_permissions.
 */
export const WORKFLOW_MAPPINGS: readonly WorkflowMapping[] = [
  {
    id: 'mock-emr-to-submission-portal',
    name: 'Mock EMR Patient Summary → Submission Portal',
    source: {
      urlPattern: /^http:\/\/localhost:5173(\/|$)/,
      identitySelectors: ['[data-app="mock-emr"]'],
      readySelectors: [
        '[data-field="patient-name"]',
        '[data-field="dob"]',
        '[data-field="sex"]',
        '[data-field="passport"]',
        '[data-field="nationality"]',
        '[data-field="exam-date"]',
        '[data-field="exam-result"]',
      ],
      readyTimeoutMs: 5000,
    },
    target: {
      urlPattern: /^http:\/\/localhost:5174(\/|$)/,
      identitySelectors: [
        '[data-app="mock-submission-portal"]',
        'form[data-form="submission-form"]',
      ],
      readySelectors: [
        'input[name="applicant_full_name"]',
        'input[name="birth_date_dmy"]',
        'input[name="biological_sex"]',
        'input[name="travel_doc_id"]',
        'select[name="citizenship_country"]',
        'input[name="exam_date"]',
        'input[name="screening_outcome"]',
      ],
      readyTimeoutMs: 5000,
    },
    fields: [
      {
        key: 'fullName',
        label: 'Full Name',
        required: true,
        source: { selector: '[data-field="patient-name"]' },
        canonicalTransforms: ['trimWhitespace'],
        targetFormat: 'identity',
        target: {
          selector: 'input[name="applicant_full_name"]',
          inputType: 'text',
        },
      },
      {
        key: 'dateOfBirth',
        label: 'Date of Birth',
        required: true,
        source: { selector: '[data-field="dob"]' },
        canonicalTransforms: ['trimWhitespace', 'toIsoDate'],
        targetFormat: 'isoToDmyDate',
        target: {
          selector: 'input[name="birth_date_dmy"]',
          inputType: 'text',
        },
      },
      {
        key: 'sex',
        label: 'Sex',
        required: true,
        source: { selector: '[data-field="sex"]' },
        canonicalTransforms: ['trimWhitespace', 'sexToCode'],
        targetFormat: 'identity',
        target: {
          selector: 'input[name="biological_sex"]',
          inputType: 'radio',
        },
      },
      {
        key: 'passportNumber',
        label: 'Passport Number',
        required: true,
        source: { selector: '[data-field="passport"]' },
        canonicalTransforms: ['trimWhitespace', 'passportNormalize'],
        targetFormat: 'identity',
        target: {
          selector: 'input[name="travel_doc_id"]',
          inputType: 'text',
        },
      },
      {
        key: 'nationality',
        label: 'Nationality',
        required: true,
        source: { selector: '[data-field="nationality"]' },
        canonicalTransforms: ['trimWhitespace', 'countryNameToIso2'],
        targetFormat: 'identity',
        target: {
          selector: 'select[name="citizenship_country"]',
          inputType: 'select',
        },
      },
      {
        key: 'examinationDate',
        label: 'Examination Date',
        required: true,
        source: { selector: '[data-field="exam-date"]' },
        canonicalTransforms: ['trimWhitespace', 'toIsoDate'],
        targetFormat: 'identity',
        target: {
          selector: 'input[name="exam_date"]',
          inputType: 'date',
        },
      },
      {
        key: 'examinationResult',
        label: 'Examination Result',
        required: true,
        source: { selector: '[data-field="exam-result"]' },
        canonicalTransforms: ['trimWhitespace'],
        targetFormat: 'identity',
        target: {
          selector: 'input[name="screening_outcome"]',
          inputType: 'text',
        },
      },
    ],
    attachment: {
      key: 'reportFile',
      label: 'Medical Report PDF',
      required: true,
      source: {
        selector: 'a[data-field="report-attachment"]',
        urlAttribute: 'href',
        filenameAttribute: 'download',
      },
      target: {
        selector: 'input[name="supporting_document"]',
      },
      constraints: {
        allowedMimeTypes: ['application/pdf'],
        maxBytes: 2 * 1024 * 1024,
      },
    },
  },
];
