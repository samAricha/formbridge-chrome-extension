import { describe, expect, it } from 'vitest';
import { detectPageContext, matchWorkflowByUrl } from '../../src/core/context';

describe('context detection', () => {
  it('detects source page when both URL pattern and DOM markers match', () => {
    const context = detectPageContext('http://localhost:5173/patient/42', (selectors) =>
      selectors.includes('[data-app="mock-emr"]'),
    );

    expect(context).toEqual({
      role: 'source',
      workflowId: 'mock-emr-to-submission-portal',
      workflowName: 'Mock EMR Patient Summary → Submission Portal',
      url: 'http://localhost:5173/patient/42',
    });
  });

  it('detects target page when both URL pattern and DOM markers match', () => {
    const context = detectPageContext('http://localhost:5174/', (selectors) =>
      selectors.every((s) =>
        ['[data-app="mock-submission-portal"]', 'form[data-form="submission-form"]'].includes(
          s,
        ),
      ),
    );

    expect(context.role).toBe('target');
    expect(context.workflowId).toBe('mock-emr-to-submission-portal');
  });

  it('returns unsupported when URL matches source port but DOM marker is missing', () => {
    const context = detectPageContext('http://localhost:5173/', () => false);

    expect(context.role).toBe('unsupported');
    expect(context.workflowId).toBeNull();
    expect(context.reason).toContain('EMR DOM markers');
  });

  it('returns unsupported when URL matches target port but DOM markers are missing', () => {
    const context = detectPageContext('http://localhost:5174/', () => false);

    expect(context.role).toBe('unsupported');
    expect(context.reason).toContain('portal DOM markers');
  });

  it('returns unsupported for non-HTTP(S) URLs and unrelated origins', () => {
    expect(detectPageContext('chrome://extensions', () => true).role).toBe('unsupported');
    expect(detectPageContext('not-a-url', () => true).role).toBe('unsupported');
    expect(detectPageContext('https://example.com', () => true).role).toBe('unsupported');
  });

  it('pre-matches workflow role by URL only', () => {
    expect(matchWorkflowByUrl('http://localhost:5173/')?.role).toBe('source');
    expect(matchWorkflowByUrl('http://localhost:5174/submit')?.role).toBe('target');
    expect(matchWorkflowByUrl('http://localhost:9999/')).toBeNull();
    expect(matchWorkflowByUrl('chrome://settings')).toBeNull();
  });
});

