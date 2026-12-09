import { describe, expect, it } from 'vitest';
import { WORKFLOW_MAPPINGS } from '../../src/config/mappings';
import {
  buildMappedFieldValue,
  buildMappedFields,
  getFieldMapping,
  getRequiredFieldKeys,
  getSourceSelectors,
  getTargetSelectors,
  getWorkflowById,
} from '../../src/core/mapping';

describe('mapping resolution', () => {
  const workflow = WORKFLOW_MAPPINGS[0]!;

  it('retrieves workflow and field mappings by ID/key', () => {
    expect(getWorkflowById(workflow.id)?.id).toBe(workflow.id);
    expect(getWorkflowById('missing')).toBeUndefined();

    expect(getFieldMapping(workflow, 'dateOfBirth')?.target.inputType).toBe('text');
    expect(getRequiredFieldKeys(workflow)).toHaveLength(7);
  });

  it('collects source and target selectors including attachment', () => {
    const sourceSelectors = getSourceSelectors(workflow);
    const targetSelectors = getTargetSelectors(workflow);

    expect(sourceSelectors).toContain('[data-field="patient-name"]');
    expect(sourceSelectors).toContain('a[data-field="report-attachment"]');
    expect(targetSelectors).toContain('input[name="applicant_full_name"]');
    expect(targetSelectors).toContain('input[name="supporting_document"]');
  });

  it('builds transformed mapped field values from raw source inputs', () => {
    const dobMapping = getFieldMapping(workflow, 'dateOfBirth')!;
    const mappedDob = buildMappedFieldValue(dobMapping, ' 1990-02-28 ');

    expect(mappedDob.raw).toBe('1990-02-28');
    expect(mappedDob.canonical).toBe('1990-02-28');
    expect(mappedDob.targetValue).toBe('28/02/1990');

    const mapped = buildMappedFields(workflow, {
      fullName: '  Elena   Vance ',
      dateOfBirth: '1990-02-28',
      sex: 'Female',
      passportNumber: ' gb 8821-40 ',
      nationality: 'United Kingdom',
      examinationDate: '14 May 2026',
      examinationResult: '  Cleared — No Findings  ',
    });

    expect(mapped.fullName.targetValue).toBe('Elena Vance');
    expect(mapped.sex.targetValue).toBe('F');
    expect(mapped.passportNumber.targetValue).toBe('GB882140');
    expect(mapped.nationality.targetValue).toBe('GB');
    expect(mapped.examinationDate.targetValue).toBe('2026-05-14');
    expect(mapped.examinationResult.targetValue).toBe('Cleared — No Findings');
  });
});

