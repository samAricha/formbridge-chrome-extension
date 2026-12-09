# Cross-System Patient Data Transfer (Chrome Extension MV3)

A Manifest V3, strict-TypeScript Chrome Extension and two-origin mock web app sandbox that demonstrates transferring structured records and an attached PDF report from a **source** application (mock electronic medical record) to a differently structured **target** portal form without manual re-entry, running pre-fill semantic checks and post-fill DOM consistency validation.

> **Synthetic data only:** All patient names, passport numbers, dates, and PDF files in this repository are completely synthetic. No external servers are contacted; all data stays inside the browser.

---

## Why This Exists (The Manual Re-Entry Problem)

In many clinical, compliance, and operations workflows, staff view a record in one web system (an EMR or internal case view) and re-key the exact same attributes into an external government or partner portal with different field names, date formats (`YYYY-MM-DD` vs `DD/MM/YYYY`), coded dropdowns, radio groups, and document uploads.

Manual re-entry causes:
- **Transcription errors** (swapped day/month dates, mistyped passport IDs, mismatched country selections).
- **Wasted operator time** switching tabs and downloading/re-uploading attachments.
- **Silent validation drift** when systems use different schemas or controlled inputs reject naive DOM updates.

This project models that workflow end-to-end across two separate local origins (`http://localhost:5173` and `http://localhost:5174`) using pure, unit-tested domain logic and explicit declarative workflow mappings.

---

## Architecture

```mermaid
flowchart LR
  SRC["Source App<br/>localhost:5173 (Mock EMR)"]
  CS_SRC["Content Script<br/>source.ts + MutationObserver"]
  SW["Service Worker<br/>service-worker.ts"]
  STORE[("chrome.storage.session<br/>Ephemeral session state")]
  POP["Extension Popup<br/>popup.html / popup.ts"]
  CS_TGT["Content Script<br/>target.ts + Native Setters"]
  TGT["Target App<br/>localhost:5174 (Submission Portal)"]
  VAL["Core Logic & Validators<br/>transformers.ts / validators.ts"]

  POP -- "1. GET_ACTIVE_STATE / RETRIEVE_FROM_SOURCE" --> SW
  SW -- "2. EXTRACT_SOURCE" --> CS_SRC
  SRC -- "3. Delayed DOM + PDF fetch" --> CS_SRC
  CS_SRC -- "4. RawExtractionOutput" --> SW
  SW -- "5. Transform & validatePreFill()" --> VAL
  SW -- "6. Persist TransferRecord" --> STORE
  SW -- "7. HIGHLIGHT_ISSUES (if any)" --> CS_SRC

  POP -- "8. POPULATE_TARGET" --> SW
  STORE -- "9. Read TransferRecord" --> SW
  SW -- "10. POPULATE_TARGET" --> CS_TGT
  CS_TGT -- "11. Native value setter + events + DataTransfer" --> TGT
  CS_TGT -- "12. Readback live DOM values" --> SW
  SW -- "13. validatePostFill()" --> VAL
  SW -- "14. Status, badges & chrome.notifications" --> POP
```

### Project Layout

```text
├── .github/workflows/ci.yml        # GitHub Actions: lint, test, build, zip artifact
├── package.json                    # npm workspaces root scripts
├── eslint.config.js                # ESLint flat config (type-checked TS)
├── tsconfig.base.json              # Shared strict TypeScript config
├── mock-apps/
│   ├── source-app/                 # Vite app on http://localhost:5173 (delayed render + PDF)
│   └── target-app/                 # Vite app on http://localhost:5174 (multi-type + controlled input)
└── extension/
    ├── manifest.json               # Manifest V3 declaration
    ├── vite.config.ts              # Multi-entry Vite MV3 bundler
    ├── vitest.config.ts            # Vitest test configuration
    ├── icons/                      # 16x16, 48x48, 128x128 PNG icons
    ├── scripts/package-zip.mjs     # Packages extension/dist into .zip release artifact
    ├── src/
    │   ├── config/mappings.ts      # Declarative workflow mapping registry (WORKFLOW_MAPPINGS)
    │   ├── core/                   # Pure, framework-free logic (context, mapping, transforms, validators, sanitizer)
    │   ├── content/                # DOM observers, source extraction, target population, inline markers
    │   ├── background/             # MV3 service worker & Chrome notifications helper
    │   └── popup/                  # Keyboard-accessible extension popup UI
    └── tests/
        ├── unit/                   # Vitest unit tests for all /core modules + notifications
        └── component/              # jsdom component tests for source, target, and popup DOM logic
```

---

## Data Flow & Implemented Features

1. **Page-context detection (`context.ts` + `content/shared.ts`)**
   - Combines URL pattern matching and DOM identity markers (`identitySelectors`) to classify the active tab as `source`, `target`, or `unsupported`.
   - Uses `MutationObserver` (`waitForElements`) with a configurable `readyTimeoutMs` (5,000 ms) so dynamically hydrated source elements are awaited cleanly and missing elements time out with an explicit selector error.
2. **Retrieve & Transform (`content/source.ts`, `transformers.ts`, `mapping.ts`)**
   - Extracts text fields and resolves same-origin PDF report attachments (`sample-report.pdf`).
   - Normalizes whitespace, dates (ISO `YYYY-MM-DD`, `DD/MM/YYYY`, named months like `14 May 2026`), sex labels (`Female`/`Male`/`Non-binary` → `F`/`M`/`X`), passport numbers (stripped spaces/hyphens, uppercased), and country names (`United Kingdom` → `GB`).
   - Stores captured payloads in `chrome.storage.session` so data clears automatically when the browser session ends and survives service-worker idle restarts.
3. **Cross-System Validation (`validators.ts`)**
   - **Pre-fill checks**: required fields/attachment present, strict leap-year-aware calendar date validity, DOB strictly in the past (plus >120-year typo warning), examination date not before DOB (plus future-date warning), passport format (`^[A-Z0-9]{6,12}$`), known sex code, known ISO-2 country code, name shape warning, attachment MIME type (`application/pdf`), and attachment byte size limit (2 MB).
   - **Post-fill checks**: verifies every target element exists, `<select>`/`radio` options matched, and readback values (including attached `File` name and byte size) match expected transformed values.
   - **Gate**: blocking pre-fill `error` issues prevent target population and trigger inline field markers (`cst-field-error` / `cst-field-warning`) on the page; non-blocking `warning` issues allow population while surfacing warnings in the popup and page markers.
4. **Target Population (`content/target.ts`)**
   - Uses native prototype property setters (`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set`, etc.) and dispatches `input`, `change`, and `blur` events (`bubbles: true`), ensuring framework-style controlled inputs that track value deltas via `input` events register updates.
   - Supports `text`, `date`, `select`, `radio`, and `file` (`DataTransfer` + `File`) inputs.
5. **Feedback & Notifications (`popup/`, `background/notifications.ts`)**
   - Popup displays live status (`Idle`, `Ready`, `Filled`, `Has issues`), active page role, validation list, and collapsible normalized payload preview.
   - Action badge (`RDY`, `OK`, `!`) and `chrome.notifications.create` report retrieval/population outcomes.

---

## Permissions & Security Notes

### Manifest Permissions (`extension/manifest.json`)

| Permission | Why It Is Requested |
|---|---|
| `activeTab` | Grants temporary access to the active tab only upon user gesture (opening the popup) so the extension can determine whether the current page is supported or report an unsupported page cleanly without requesting broad `<all_urls>` access. |
| `scripting` | Allows programmatic fallback injection of content scripts and CSS (`chrome.scripting.executeScript` / `insertCSS`) when a mock tab was already open before the extension was loaded or reloaded. |
| `storage` | Provides `chrome.storage.session` to hold captured transfer data and validation state strictly in memory for the current browser session. |
| `notifications` | Required by Chrome MV3 for `chrome.notifications.create()` to alert the user of transfer success or validation/execution failures. |
| `host_permissions` (`http://localhost:5173/*`, `http://localhost:5174/*`) | Restricts persistent content-script access and tab URL visibility exclusively to the two local mock web applications. Neither `"tabs"` nor `"<all_urls>"` is requested. |

### Security Practices Applied

- **No untrusted HTML injection**: All DOM writes in the popup and inline page markers use `textContent` via `setElementTextSafely()` (`sanitizer.ts`) with control-character stripping. No `innerHTML` is used for extracted data.
- **Message sender verification**: The service worker enforces `isExtensionInternalSender()` on incoming `PopupToBackgroundMessage` requests so web pages cannot spoof privileged extension actions.
- **Same-origin attachment checks**: `extractSourceData()` rejects attachment links whose resolved origin differs from the source page origin, preventing unexpected external network requests.
- **No remote code or `eval`**: All scripts are bundled locally into `extension/dist/`, adhering strictly to Manifest V3 CSP.
- **Ephemeral session storage**: Extracted mock patient payloads live in `chrome.storage.session` (never `localStorage` or `chrome.storage.local`) and disappear when the browser exits.

---

## Build Tooling Choice: Multi-Entry Vite Config vs `@crxjs/vite-plugin`

This project uses a **multi-entry `vite.config.ts`** with a small `closeBundle` hook instead of `@crxjs/vite-plugin`:
- `popup/popup.html` and `background/service-worker.ts` (declared `"type": "module"` in `manifest.json`) compile via Rollup with shared ES chunks (`chunks/`).
- `content/source.ts` and `content/target.ts` compile in two isolated Vite `lib` passes (`formats: ['iife']`) to `dist/content/source.js` and `dist/content/target.js`, because Chrome MV3 content scripts and `chrome.scripting.executeScript` files cannot rely on top-level ES module `import` chunks without extra loader shims.
- Static assets (`manifest.json`, `icons/*.png`, `content/content.css`) are copied verbatim.

This avoids beta plugin compatibility issues with Vite 6, eliminates dev-server loader wrappers from production output, and makes CI builds deterministic. The trade-off is lacking live extension HMR during development (reloading via `chrome://extensions` after running `npm run build` is required).

---

## How to Run Locally

### Prerequisites
- **Node.js 22+** and **npm 10+**
- **Google Chrome** (or Chromium) for loading the unpacked extension

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Lint, Tests, Build, and Zip Packaging

```bash
npm run lint          # Runs ESLint (type-checked) and tsc --noEmit across extension + mock apps
npm test              # Runs all 9 Vitest unit & jsdom component test suites
npm run build         # Builds extension/dist and both mock-apps/*/dist
npm run package:zip   # Creates extension/artifacts/cross-system-transfer-extension.zip
```

### 3. Start Both Mock Apps (Separate Origins)

```bash
npm run dev:mocks
```

This starts:
- **Source EMR App**: `http://localhost:5173`
- **Target Submission Portal**: `http://localhost:5174`

### 4. Load the Unpacked Extension in Chrome

1. Run `npm run build` (if not already built).
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `extension/dist` directory.

### 5. Run the End-to-End Demo

1. Open `http://localhost:5173` in Chrome. Wait ~600 ms for the simulated delayed EMR patient summary (`Elena Vance`) to hydrate.
2. Click the extension toolbar icon → verify context shows **Source Application Detected (Mock EMR)** → click **Retrieve from Source**.
   - Status updates to **Ready**, action badge shows `RDY`, and a notification confirms capture.
3. Switch to `http://localhost:5174` in another tab.
4. Click the extension toolbar icon → verify context shows **Target Application Detected (Submission Portal)** → click **Populate Target Form**.
   - All fields (including the `input`-only controlled Full Name field, `DD/MM/YYYY` birth date, sex radio group, ISO-2 country dropdown, `<input type="date">`, and PDF attachment) populate and pass post-fill consistency checks.
   - Click **Submit Declaration** on the portal to inspect the locally captured JSON payload.
5. **Test Validation & Inline Error Markers**: On `http://localhost:5173`, switch the **Scenario preset** dropdown to `Invalid Data (Validation Demo)` and click **Retrieve from Source** to observe pre-fill blocking errors (`passport-format`, `nationality-known`, `exam-date-not-before-dob`, `attachment-type`), inline DOM markers, and the blocked **Populate Target Form** gate.

---

## How to Add a New Workflow

1. Add a new `WorkflowMapping` object to `WORKFLOW_MAPPINGS` in [`extension/src/config/mappings.ts`](extension/src/config/mappings.ts), specifying:
   - `source` and `target` `PageSignature` entries (`urlPattern`, `identitySelectors`, `readySelectors`, `readyTimeoutMs`)
   - `fields` mapping source selectors, `canonicalTransforms`, `targetFormat`, and target control selectors/`inputType`
   - Optional `attachment` mapping and size/MIME constraints
2. If the new workflow requires any custom field types beyond `CanonicalFieldKey` (`core/types.ts`) or new formatters (`core/transformers.ts`), extend those typed registries and add corresponding unit tests in `extension/tests/unit/`.
3. Add the new workflow's local or domain origin pattern(s) to `host_permissions` and `content_scripts.matches` in [`extension/manifest.json`](extension/manifest.json).

---

## Design Decision Note: Screen-to-Screen Retrieval vs Direct API Integration

In production healthcare or enterprise workflows, **direct system-to-system API integration** (e.g., HL7 FHIR APIs, webhooks, or an authenticated BFF middleware) is almost always preferable when both systems expose documented APIs and teams have integration access:

| Dimension | Screen-to-Screen Extension (This Demo) | Direct API / Backend Integration |
|---|---|---|
| **Upfront Effort** | Low — works against existing browser UIs with zero backend changes on either system. | Higher — requires API credentials, schema negotiation, auth flows, and deployment infrastructure. |
| **Maintainability** | Fragile to DOM refactors (`data-field` or `name` selector changes break mappings). | High — versioned API contracts change deliberately with deprecation cycles. |
| **Data Accuracy** | Relies on rendered UI strings (truncation, locale formatting, delayed hydration). | High — typed JSON/FHIR payloads carry authoritative raw records and identifiers. |
| **Security & Auditing** | Runs client-side under user session; minimal server footprint, but harder to enforce central audit logs. | Centralized auth (OAuth/mTLS), server-side validation, rate limiting, and immutable audit trails. |

Screen-to-screen browser automation is chosen here to model the **pragmatic interim bridge** when external partner portals lack an API or internal engineering bandwidth cannot modify legacy third-party portals—paired with strict client-side validation to catch UI drift before submission.

---

## Known Limitations & Next Steps

### Known Limitations
- **Fixed local ports**: `manifest.json` and `mappings.ts` bind strictly to `http://localhost:5173` and `http://localhost:5174`. Changing Vite ports requires updating both files and rebuilding.
- **Selector coupling**: Extraction and population depend on CSS selectors configured in `mappings.ts`; structural DOM changes in either app will trigger missing-element or post-fill consistency errors rather than silently mis-filling.
- **Single active transfer slot**: `chrome.storage.session` stores one captured `TransferRecord` at a time (no multi-patient queue).
- **Country dictionary subset**: `COUNTRY_NAME_TO_ISO2` in `transformers.ts` covers a curated subset of 28 countries matching the mock portal dropdown rather than all 249 ISO 3166-1 entries.
- **No automated real-Chrome E2E suite**: Automated tests cover all pure domain functions and jsdom DOM extraction/population/popup behavior, while real Chromium MV3 service-worker/tab/notification behavior is verified manually.
- **No live HMR reload**: Multi-entry Vite bundling requires rebuilding (`npm run build`) and clicking Reload in `chrome://extensions`.

### Potential Next Steps
- Add Playwright Chromium end-to-end tests loading the built `extension/dist` against the running Vite mock servers.
- Support multiple queued records or per-tab workflow isolation in `chrome.storage.session`.
- Expand ISO 3166-1 country/code mappings using a compact build-time dataset and add an in-popup mapping diagnostic preview.
