import { WORKFLOW_MAPPINGS } from '../config/mappings';
import type {
  CanonicalFieldKey,
  FieldMapping,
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
