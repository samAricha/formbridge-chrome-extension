export type CanonicalFieldKey =
  | 'fullName'
  | 'dateOfBirth'
  | 'sex'
  | 'passportNumber'
  | 'nationality'
  | 'examinationDate'
  | 'examinationResult';

export type CanonicalTransformId =
  | 'trimWhitespace'
  | 'toIsoDate'
  | 'sexToCode'
  | 'passportNormalize'
  | 'countryNameToIso2';

export type TargetFormatId = 'identity' | 'isoToDmyDate';

export type FieldInputType = 'text' | 'select' | 'radio' | 'date';

export interface PageSignature {
  urlPattern: RegExp;
  /** Immediate container markers that identify the application before dynamic content renders. */
  identitySelectors: readonly string[];
  /** Elements that MutationObserver waits for before extraction or population. */
  readySelectors: readonly string[];
  readyTimeoutMs: number;
}

export interface FieldMapping {
  key: CanonicalFieldKey;
  label: string;
  required: boolean;
  source: {
    selector: string;
    attribute?: string;
  };
  canonicalTransforms: readonly CanonicalTransformId[];
  targetFormat: TargetFormatId;
  target: {
    selector: string;
    inputType: FieldInputType;
  };
}

export interface AttachmentMapping {
  key: 'reportFile';
  label: string;
  required: boolean;
  source: {
    selector: string;
    urlAttribute: 'href' | 'data-report-url';
    filenameAttribute?: string;
  };
  target: {
    selector: string;
  };
  constraints: {
    allowedMimeTypes: readonly string[];
    maxBytes: number;
  };
}

export interface WorkflowMapping {
  id: string;
  name: string;
  source: PageSignature;
  target: PageSignature;
  fields: readonly FieldMapping[];
  attachment?: AttachmentMapping;
}

export type PageRole = 'source' | 'target' | 'unsupported';

export interface PageContext {
  role: PageRole;
  workflowId: string | null;
  workflowName: string | null;
  url: string;
  reason?: string;
}

export interface MappedFieldValue {
  key: CanonicalFieldKey;
  label: string;
  raw: string;
  canonical: string;
  targetValue: string;
  sourceSelector: string;
  targetSelector: string;
  inputType: FieldInputType;
}

export interface AttachmentPayload {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
  sourceUrl: string;
}

export type ValidationSeverity = 'error' | 'warning';
export type ValidationPhase = 'pre-fill' | 'post-fill';

export interface ValidationIssue {
  field: CanonicalFieldKey | 'reportFile' | 'form';
  rule: string;
  severity: ValidationSeverity;
  phase: ValidationPhase;
  message: string;
  sourceSelector?: string;
  targetSelector?: string;
}

export interface TransferRecord {
  workflowId: string;
  workflowName: string;
  sourceUrl: string;
  capturedAtIso: string;
  fields: Record<CanonicalFieldKey, MappedFieldValue>;
  attachment?: AttachmentPayload;
  preFillIssues: ValidationIssue[];
}

export type TransferStatus = 'idle' | 'ready' | 'filled' | 'has_issues';

export interface ExtensionSessionState {
  status: TransferStatus;
  record: TransferRecord | null;
  postFillIssues: ValidationIssue[];
  lastActionMessage: string | null;
  updatedAtIso: string | null;
}

export interface TargetFieldReadback {
  key: CanonicalFieldKey;
  present: boolean;
  actualValue: string;
  optionMatched: boolean;
}

export interface TargetAttachmentReadback {
  present: boolean;
  filename: string | null;
  sizeBytes: number | null;
}

export interface RawExtractionOutput {
  workflowId: string;
  sourceUrl: string;
  rawFields: Record<CanonicalFieldKey, string>;
  attachment?: AttachmentPayload;
}

export interface TargetPopulationOutput {
  readbacks: Record<CanonicalFieldKey, TargetFieldReadback>;
  attachmentReadback?: TargetAttachmentReadback;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; issues?: ValidationIssue[] };

export type PopupToBackgroundMessage =
  | { type: 'GET_ACTIVE_STATE' }
  | { type: 'RETRIEVE_FROM_SOURCE' }
  | { type: 'POPULATE_TARGET' }
  | { type: 'CLEAR_SESSION' };

export type BackgroundToContentMessage =
  | { type: 'PING' }
  | { type: 'DETECT_PAGE_CONTEXT' }
  | { type: 'EXTRACT_SOURCE'; workflowId: string }
  | { type: 'POPULATE_TARGET'; record: TransferRecord }
  | { type: 'HIGHLIGHT_ISSUES'; issues: ValidationIssue[]; role: 'source' | 'target' }
  | { type: 'CLEAR_HIGHLIGHTS' };

export interface ActiveViewState {
  context: PageContext;
  session: ExtensionSessionState;
}
