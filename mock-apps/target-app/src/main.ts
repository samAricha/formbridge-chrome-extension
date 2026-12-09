interface PortalState {
  applicantFullName: string;
}

export function attachControlledInputBehavior(
  input: HTMLInputElement,
  onControlledUpdate: (nextValue: string) => void,
): { resetTracker: () => void } {
  const nativeDescriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  );
  if (!nativeDescriptor?.get || !nativeDescriptor?.set) {
    throw new Error('Native HTMLInputElement.prototype.value descriptor unavailable.');
  }

  const nativeGet = () => String(nativeDescriptor.get!.call(input));
  const nativeSet = (next: string) => {
    nativeDescriptor.set!.call(input, next);
  };

  let trackedValue = nativeGet();

  // Mimics framework value-tracking (e.g. React _valueTracker): naive `el.value = x`
  // updates `trackedValue`, so a subsequent synthetic `input` event sees no diff.
  // Calling HTMLInputElement.prototype.value's native setter bypasses this wrapper,
  // allowing the `input` listener to observe the real delta.
  Object.defineProperty(input, 'value', {
    configurable: true,
    enumerable: true,
    get: nativeGet,
    set(next: string) {
      trackedValue = String(next);
      nativeSet(trackedValue);
    },
  });

  // Intentionally listen ONLY to `input` events, not `change`.
  input.addEventListener('input', () => {
    const current = nativeGet();
    if (current === trackedValue) {
      return;
    }
    trackedValue = current;
    onControlledUpdate(current);
  });

  return {
    resetTracker() {
      trackedValue = '';
      nativeSet('');
      onControlledUpdate('');
    },
  };
}

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

export function mountTargetPortal(rootDocument: Document = document): void {
  const form = rootDocument.getElementById('submission-form') as HTMLFormElement | null;
  const fullNameInput = rootDocument.getElementById(
    'applicant-full-name',
  ) as HTMLInputElement | null;
  const controlledIndicator = rootDocument.getElementById('controlled-state-indicator');
  const fileInput = rootDocument.getElementById(
    'supporting-document',
  ) as HTMLInputElement | null;
  const fileStatus = rootDocument.getElementById('file-status');
  const resultBox = rootDocument.getElementById('submission-result');

  if (!form || !fullNameInput || !controlledIndicator || !fileInput || !fileStatus || !resultBox) {
    return;
  }

  const portalState: PortalState = {
    applicantFullName: '',
  };

  const updateControlledIndicator = (value: string) => {
    portalState.applicantFullName = value;
    controlledIndicator.textContent = value
      ? `Controlled state: "${value}"`
      : 'Controlled state: (empty)';
  };

  const { resetTracker } = attachControlledInputBehavior(
    fullNameInput,
    updateControlledIndicator,
  );

  const updateFileStatus = () => {
    const file = fileInput.files?.[0];
    fileStatus.textContent = file
      ? `Attached: ${file.name} (${file.size} bytes, ${file.type || 'unknown'})`
      : 'No file attached';
  };

  fileInput.addEventListener('change', updateFileStatus);

  form.addEventListener('reset', () => {
    window.setTimeout(() => {
      resetTracker();
      updateFileStatus();
      resultBox.hidden = true;
      resultBox.replaceChildren();
    }, 0);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const attached = fileInput.files?.[0];

    const missing: string[] = [];
    if (!portalState.applicantFullName.trim()) {
      missing.push('Applicant Full Name (controlled state is empty)');
    }
    if (!readFormString(formData, 'birth_date_dmy').trim()) {
      missing.push('Birth Date (DD/MM/YYYY)');
    }
    if (!readFormString(formData, 'biological_sex').trim()) {
      missing.push('Biological Sex');
    }
    if (!readFormString(formData, 'travel_doc_id').trim()) {
      missing.push('Travel Document / Passport ID');
    }
    if (!readFormString(formData, 'citizenship_country').trim()) {
      missing.push('Citizenship Country');
    }
    if (!readFormString(formData, 'exam_date').trim()) {
      missing.push('Medical Examination Date');
    }
    if (!readFormString(formData, 'screening_outcome').trim()) {
      missing.push('Screening Outcome Summary');
    }

    resultBox.hidden = false;
    resultBox.replaceChildren();

    if (missing.length > 0) {
      resultBox.className = 'result-box error';
      const title = rootDocument.createElement('strong');
      title.textContent = `Submission blocked — missing required values: ${missing.join(', ')}`;
      resultBox.append(title);
      return;
    }

    resultBox.className = 'result-box';
    const title = rootDocument.createElement('strong');
    title.textContent = 'Synthetic declaration captured locally (no external network call):';
    const pre = rootDocument.createElement('pre');
    pre.textContent = JSON.stringify(
      {
        applicant_full_name: portalState.applicantFullName,
        birth_date_dmy: readFormString(formData, 'birth_date_dmy'),
        biological_sex: readFormString(formData, 'biological_sex'),
        travel_doc_id: readFormString(formData, 'travel_doc_id'),
        citizenship_country: readFormString(formData, 'citizenship_country'),
        exam_date: readFormString(formData, 'exam_date'),
        screening_outcome: readFormString(formData, 'screening_outcome'),
        supporting_document: attached
          ? { name: attached.name, size: attached.size, type: attached.type }
          : null,
      },
      null,
      2,
    );
    resultBox.append(title, pre);
  });
}

if (typeof document !== 'undefined') {
  mountTargetPortal(document);
}
