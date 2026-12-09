import { WORKFLOW_MAPPINGS } from '../config/mappings';
import { sanitizeText } from './sanitizer';
import { applyCanonicalTransforms, applyTargetFormat } from './transformers';
import type {
  CanonicalFieldKey,
  FieldMapping,
  MappedFieldValue,
  WorkflowMapping,
} from './types';

export function getWorkflowById(
  workflowId: string,
  workflows: readonly WorkflowMapping[] = WORKFLOW_MAPPINGS,
): WorkflowMapping | undefined {
  return workflows.find((workflow) => workflow.id === workflowId);
}

export function getFieldMapping(
  workflow: WorkflowMapping,
  key: CanonicalFieldKey,
): FieldMapping | undefined {
  return workflow.fields.find((field) => field.key === key);
}

export function getRequiredFieldKeys(workflow: WorkflowMapping): CanonicalFieldKey[] {
  return workflow.fields.filter((field) => field.required).map((field) => field.key);
}

export function getSourceSelectors(workflow: WorkflowMapping): string[] {
  const fieldSelectors = workflow.fields.map((field) => field.source.selector);
  if (workflow.attachment) {
    fieldSelectors.push(workflow.attachment.source.selector);
  }
  return fieldSelectors;
}

export function getTargetSelectors(workflow: WorkflowMapping): string[] {
  const fieldSelectors = workflow.fields.map((field) => field.target.selector);
  if (workflow.attachment) {
    fieldSelectors.push(workflow.attachment.target.selector);
  }
  return fieldSelectors;
}

export function buildMappedFieldValue(
  field: FieldMapping,
  rawInput: string,
): MappedFieldValue {
  const raw = sanitizeText(rawInput);
  const canonical = applyCanonicalTransforms(raw, field.canonicalTransforms);
  const targetValue = applyTargetFormat(canonical, field.targetFormat);

  return {
    key: field.key,
    label: field.label,
    raw,
    canonical,
    targetValue,
    sourceSelector: field.source.selector,
    targetSelector: field.target.selector,
    inputType: field.target.inputType,
  };
}

export function buildMappedFields(
  workflow: WorkflowMapping,
  rawFields: Partial<Record<CanonicalFieldKey, string>>,
): Record<CanonicalFieldKey, MappedFieldValue> {
  const result = {} as Record<CanonicalFieldKey, MappedFieldValue>;
  for (const field of workflow.fields) {
    result[field.key] = buildMappedFieldValue(field, rawFields[field.key] ?? '');
  }
  return result;
}
