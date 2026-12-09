import { WORKFLOW_MAPPINGS } from '../config/mappings';
import type { PageContext, WorkflowMapping } from './types';

function isSupportedHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Pure URL-only pre-check so background/popup code knows if an active tab URL
 * matches any configured workflow origin before attempting DOM inspection.
 */
export function matchWorkflowByUrl(
  url: string,
  workflows: readonly WorkflowMapping[] = WORKFLOW_MAPPINGS,
): { workflow: WorkflowMapping; role: 'source' | 'target' } | null {
  if (!isSupportedHttpUrl(url)) {
    return null;
  }

  for (const workflow of workflows) {
    if (workflow.source.urlPattern.test(url)) {
      return { workflow, role: 'source' };
    }
    if (workflow.target.urlPattern.test(url)) {
      return { workflow, role: 'target' };
    }
  }
  return null;
}

/**
 * Detects whether a page is a supported SOURCE, TARGET, or neither by checking
 * BOTH URL pattern matching and required DOM identity markers.
 */
export function detectPageContext(
  url: string,
  matchesAllSelectors: (selectors: readonly string[]) => boolean,
  workflows: readonly WorkflowMapping[] = WORKFLOW_MAPPINGS,
): PageContext {
  if (!isSupportedHttpUrl(url)) {
    return {
      role: 'unsupported',
      workflowId: null,
      workflowName: null,
      url,
      reason: 'Active tab is not an HTTP(S) web page.',
    };
  }

  let partialMismatchReason: string | undefined;

  for (const workflow of workflows) {
    if (workflow.source.urlPattern.test(url)) {
      if (matchesAllSelectors(workflow.source.identitySelectors)) {
        return {
          role: 'source',
          workflowId: workflow.id,
          workflowName: workflow.name,
          url,
        };
      }
      partialMismatchReason =
        'URL matches source workflow, but expected EMR DOM markers were not found.';
    }

    if (workflow.target.urlPattern.test(url)) {
      if (matchesAllSelectors(workflow.target.identitySelectors)) {
        return {
          role: 'target',
          workflowId: workflow.id,
          workflowName: workflow.name,
          url,
        };
      }
      partialMismatchReason =
        'URL matches target workflow, but expected submission portal DOM markers were not found.';
    }
  }

  return {
    role: 'unsupported',
    workflowId: null,
    workflowName: null,
    url,
    reason:
      partialMismatchReason ??
      'Active tab is not one of the configured source or target pages.',
  };
}

