interface SyntheticPatientRecord {
  recordId: string;
  fullName: string;
  dateOfBirth: string;
  sex: string;
  passportNumber: string;
  nationality: string;
  examinationDate: string;
  examinationResult: string;
  reportUrl: string;
  reportFilename: string;
}

type PresetId = 'valid' | 'leap-year' | 'invalid-data';

const PRESETS: Readonly<Record<PresetId, SyntheticPatientRecord>> = {
  valid: {
    recordId: 'SYN-EMR-2026-0412',
    fullName: '  Elena   Vance  ',
    dateOfBirth: '1990-02-28',
    sex: 'Female',
    passportNumber: ' gb 8821-40 ',
    nationality: 'United Kingdom',
    examinationDate: '14 May 2026',
    examinationResult: '  Cleared — No Findings  ',
    reportUrl: '/sample-report.pdf',
    reportFilename: 'sample-report.pdf',
  },
  'leap-year': {
    recordId: 'SYN-EMR-2026-0229',
    fullName: 'Mateo Silva',
    dateOfBirth: '2024-02-29',
    sex: 'Male',
    passportNumber: 'DE4490123',
    nationality: 'Germany',
    examinationDate: '2026-10-03',
    examinationResult: 'Routine Screening Complete',
    reportUrl: '/sample-report.pdf',
    reportFilename: 'sample-report.pdf',
  },
  'invalid-data': {
    recordId: 'SYN-EMR-2026-ERR1',
    fullName: 'SingleName',
    dateOfBirth: '1995-07-10',
    sex: 'Female',
    passportNumber: 'BAD!',
    nationality: 'Atlantis',
    examinationDate: '1994-01-05',
    examinationResult: 'Pending Review',
    reportUrl: '/invalid-note.txt',
    reportFilename: 'invalid-note.txt',
  },
};

const RENDER_DELAY_MS = 600;
let activeTimer: number | undefined;

function createSummaryItem(label: string, fieldKey: string, value: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'summary-item';

  const dt = document.createElement('dt');
  dt.textContent = label;

  const dd = document.createElement('dd');
  dd.dataset.field = fieldKey;
  dd.textContent = value;

  wrapper.append(dt, dd);
  return wrapper;
}

function renderPatientSummary(presetId: PresetId): void {
  const loadingEl = document.getElementById('emr-loading');
  const contentEl = document.getElementById('emr-content');
  const badgeEl = document.getElementById('render-badge');
  if (!loadingEl || !contentEl || !badgeEl) {
    return;
  }

  if (activeTimer !== undefined) {
    window.clearTimeout(activeTimer);
  }

  loadingEl.hidden = false;
  contentEl.hidden = true;
  contentEl.replaceChildren();
  badgeEl.textContent = 'Loading EMR record…';

  activeTimer = window.setTimeout(() => {
    const patient = PRESETS[presetId];

    const dl = document.createElement('dl');
    dl.className = 'summary-grid';
    dl.append(
      createSummaryItem('Patient Full Name', 'patient-name', patient.fullName),
      createSummaryItem('Date of Birth (ISO)', 'dob', patient.dateOfBirth),
      createSummaryItem('Sex', 'sex', patient.sex),
      createSummaryItem('Passport Number', 'passport', patient.passportNumber),
      createSummaryItem('Nationality', 'nationality', patient.nationality),
      createSummaryItem('Examination Date', 'exam-date', patient.examinationDate),
      createSummaryItem('Examination Result', 'exam-result', patient.examinationResult),
    );

    const attachmentPanel = document.createElement('div');
    attachmentPanel.className = 'attachment-panel';

    const heading = document.createElement('h3');
    heading.textContent = 'Attached Examination Report';

    const link = document.createElement('a');
    link.className = 'report-link';
    link.dataset.field = 'report-attachment';
    link.href = patient.reportUrl;
    link.download = patient.reportFilename;
    link.textContent = `Download ${patient.reportFilename}`;

    attachmentPanel.append(heading, link);
    contentEl.append(dl, attachmentPanel);

    loadingEl.hidden = true;
    contentEl.hidden = false;
    badgeEl.textContent = `Loaded (${patient.recordId})`;
  }, RENDER_DELAY_MS);
}

const presetSelect = document.getElementById('preset-select') as HTMLSelectElement | null;
const reloadBtn = document.getElementById('reload-btn');

if (presetSelect && reloadBtn) {
  const triggerRender = () => {
    const chosen = (presetSelect.value as PresetId) || 'valid';
    renderPatientSummary(chosen);
  };

  presetSelect.addEventListener('change', triggerRender);
  reloadBtn.addEventListener('click', triggerRender);
  triggerRender();
}

