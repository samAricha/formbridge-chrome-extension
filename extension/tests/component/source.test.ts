// @vitest-environment jsdom
// @vitest-environment-options { "url": "http://localhost:5173/" }

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKFLOW_MAPPINGS } from '../../src/config/mappings';
import {
  clearIssueHighlights,
  highlightValidationIssues,
} from '../../src/content/shared';
import { extractSourceData } from '../../src/content/source';
import type { WorkflowMapping } from '../../src/core/types';

const baseWorkflow = WORKFLOW_MAPPINGS[0]!;

function mountSourceFields(): void {
  const container = document.querySelector('[data-app="mock-emr"]')!;
  container.innerHTML = `
    <dl>
      <dd data-field="patient-name">  Elena   Vance  </dd>
      <dd data-field="dob">1990-02-28</dd>
      <dd data-field="sex">Female</dd>
      <dd data-field="passport"> gb 8821-40 </dd>
      <dd data-field="nationality">United Kingdom</dd>
      <dd data-field="exam-date">14 May 2026</dd>
      <dd data-field="exam-result">  Cleared — No Findings </dd>
    </dl>
    <a data-field="report-attachment" href="/sample-report.pdf" download="sample-report.pdf">Report</a>
  `;
}

describe('source content script (jsdom)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<section data-app="mock-emr"></section>';
  });

  it('waits for delayed dynamic DOM via MutationObserver and extracts fields + PDF attachment', async () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.4\n%synthetic\n%%EOF');
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(pdfBytes, {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      }),
    );

    setTimeout(() => {
      mountSourceFields();
    }, 30);

    const result = await extractSourceData(document, baseWorkflow, mockFetch);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.data.rawFields.fullName).toBe('Elena   Vance');
    expect(result.data.rawFields.dateOfBirth).toBe('1990-02-28');
    expect(result.data.rawFields.passportNumber).toBe('gb 8821-40');
    expect(result.data.attachment?.filename).toBe('sample-report.pdf');
    expect(result.data.attachment?.mimeType).toBe('application/pdf');
    expect(result.data.attachment?.sizeBytes).toBe(pdfBytes.byteLength);
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:5173/sample-report.pdf');
  });

  it('returns a clear timeout error when expected fields never appear', async () => {
    const fastTimeoutWorkflow: WorkflowMapping = {
      ...baseWorkflow,
      source: {
        ...baseWorkflow.source,
        readyTimeoutMs: 40,
      },
    };

    const result = await extractSourceData(document, fastTimeoutWorkflow);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Timed out after 40ms');
      expect(result.error).toContain('[data-field="patient-name"]');
    }
  });

  it('returns an error when source DOM marker is missing', async () => {
    document.body.innerHTML = '<main>Not an EMR app</main>';
    const result = await extractSourceData(document, baseWorkflow);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('EMR DOM markers');
    }
  });

  it('blocks cross-origin attachment URLs and rejects oversized files', async () => {
    mountSourceFields();
    const link = document.querySelector('a[data-field="report-attachment"]')!;
    link.setAttribute('href', 'https://evil.example/payload.pdf');

    const crossOriginResult = await extractSourceData(document, baseWorkflow);
    expect(crossOriginResult.ok).toBe(false);
    if (!crossOriginResult.ok) {
      expect(crossOriginResult.error).toContain('Blocked cross-origin attachment');
    }

    link.setAttribute('href', '/huge.pdf');
    const oversizedBytes = new Uint8Array(baseWorkflow.attachment!.constraints.maxBytes + 10);
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(oversizedBytes, {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      }),
    );

    const sizeResult = await extractSourceData(document, baseWorkflow, mockFetch);
    expect(sizeResult.ok).toBe(false);
    if (!sizeResult.ok) {
      expect(sizeResult.error).toContain('too large');
      expect(sizeResult.issues?.[0]?.rule).toBe('attachment-size');
    }
  });

  it('highlights and clears inline issue markers safely without interpreting HTML', async () => {
    mountSourceFields();
    await highlightValidationIssues(
      document,
      [
        {
          field: 'passportNumber',
          rule: 'passport-format',
          severity: 'error',
          phase: 'pre-fill',
          message: '<script>alert(1)</script> Invalid passport',
          sourceSelector: '[data-field="passport"]',
        },
      ],
      'source',
    );

    const marker = document.querySelector('[data-cst-marker="true"]');
    expect(marker).not.toBeNull();
    expect(marker?.textContent).toBe('Error: <script>alert(1)</script> Invalid passport');
    expect(document.querySelector('script')).toBeNull();
    expect(
      document.querySelector('[data-field="passport"]')?.classList.contains('cst-field-error'),
    ).toBe(true);

    clearIssueHighlights(document);
    expect(document.querySelector('[data-cst-marker="true"]')).toBeNull();
    expect(
      document.querySelector('[data-field="passport"]')?.classList.contains('cst-field-error'),
    ).toBe(false);
  });
});

