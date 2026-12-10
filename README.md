# DentalNote - dental examination and treatment planning

A multi-user SvelteKit application with a Persian RTL interface and English LTR printouts. Patient details use English text and Latin spelling while interface labels and recording controls remain Persian. Clinical findings are manually editable. AI proposes structured changes for review; it never renders the form, finalises an examination or generates signatures.

## Run locally

Requires **Node.js 24 LTS**, npm and a supported desktop operating system. FFmpeg and FFprobe are installed with the application for audio validation and normalisation.

```sh
npm ci
npm run dev
```

No environment file is required. Open the URL printed by Vite, normally http://127.0.0.1:5173. If Node is not on PATH, this checkout includes an ignored portable runtime:

```powershell
$runtime = Get-ChildItem .tools -Directory -Filter 'node-*-win-x64' | Select-Object -First 1
$env:PATH = $runtime.FullName + ';' + $env:PATH
npm.cmd run dev
```

Register a student account through the interface. There are **no default credentials**. Account registration is open initially; administrators can close it or require activation. Use `/sample` to view the fictional printable sample. A verified one-page sample is in [output/pdf/fictional-examination.pdf](./output/pdf/fictional-examination.pdf).

For a production Node server:

```sh
npm run check
npm run build
npm start
```

On first startup the application creates a private `application.key` file beside the SQLite database. This persistent key protects stored credentials and supplies a stable session secret across restarts. Keep it with the persistent data volume; no manually supplied session secret is required.

## Administrator setup

```sh
npm run admin
```

The local terminal prompts for email, English names and a hidden password. It creates an administrator and an audit event without altering existing accounts. Passwords must contain at least 12 characters and fit within bcrypt's 72-byte UTF-8 limit. Sign in as this administrator and open **Administration → System settings** to enter the OpenAI API key, select models and manage limits, pricing and retention. Administrators can also activate/deactivate students, manage registration, inspect aggregate AI usage and inspect processing error codes. Deactivation immediately invalidates sessions.

Administrator status alone does not grant access to patient records. A student must explicitly choose an administrator in **Profile and access**, supply a reason and grant a 1-30 day read permission. The grant covers that student's records, can be revoked immediately, and each administrator read is audited. Administrators cannot edit another student's clinical records or grant themselves access.

## Clinical workflow

1. Choose **New examination** to open the recorder immediately. No patient details or file number are required first; a draft file number is generated when processing starts. Optional manual entry remains available.
2. Record, pause/resume and stop, or select an audio file. Press **Extract information** once: the application saves the audio, transcribes it, extracts the fields and prepares an unconfirmed draft. Successful audio/transcripts are retained for retries.
3. Review and confirm **patient information → clinical findings → medical history → treatment** on separate pages. Each confirmation saves the section. Existing patients can be explicitly selected on the patient page using dictated identifiers or matching names; draft identity is staged until that confirmation.
4. In the voice workflow, unmentioned medical items default to **negative** and empty treatment categories to **not indicated**. An unmentioned lesion record defaults to no reported lesions/no treatment required. These defaults are visibly marked and need section confirmation; they are not represented as transcript quotations. Explicit positives, uncertainty, previous findings and procedures are preserved. Missing identity, contact and birth details stay blank.
5. Every medical item can still be changed to **positive / negative / unknown**. Add independent procedures and tooth selections as needed. Unneeded treatment categories are collapsed for a shorter review page.
6. Resolve warnings and choose **Final confirmation and print**. The server requires all four section confirmations and essential patient fields. Editing a section invalidates its confirmation; reopening a finalised record clears all confirmations. The printout marks defaults separately from dictated information.
7. Print on A4 at 100% scale without browser headers/footers. Choose **Save as PDF** in the native print dialogue. Long content continues onto additional pages. Older/manual examinations retain their existing editor and per-change proposal selection.

Dictation may be in Persian or English. Patient details are extracted in English: names use Latin spelling (for example, علی رضایی → Ali Rezaei), occupations and address terms are translated, and proper street/place names are transliterated. Clinical text stays professional UK English as before; reasons and warnings remain Persian. Original transcripts and source quotations retain their original language. Spoken Latin name spellings take precedence; review the spelling before confirming. Patient digits use Western digits, preserving leading zeros.

For older Persian patient details, reopen the record if finalised, then select **تبدیل مشخصات به انگلیسی** in the editor. Choose the appropriate data consent, review/edit the proposed patient details and select **اعمال مشخصات انگلیسی**. Conversion uses the configured extraction model and counts towards AI limits. Only patient names, occupation and address are converted; clinical text, warnings, statuses, tooth selections, dates and ages are untouched. Deidentified conversion excludes patient identifiers. Saving uses the normal version check, revision history and section confirmation rules. No conversion request is made just by opening or printing a record.

Dates are stored as Gregorian ISO `YYYY-MM-DD`; date fields support Jalali entry, and search supports ISO or Jalali dates with Persian digits. Age in years is sufficient without a birth day/month. Student details are snapshotted at examination creation. Patient information and clinical content in earlier examination snapshots remain available in their revisions. Deidentification recognises historical identifier spellings after transliteration.

### Recording and playback on phones

While recording, the app requests a screen wake lock where supported and shows microphone activity. Locking the phone, switching apps, a muted/ended microphone track or an interrupted audio engine pauses/stops capture with a visible warning and preserves the captured portion. Return to the page and explicitly choose **Resume recording** when the microphone is available. Paused time is excluded from the recording clock. Mobile browsers can suspend capture in the background; continuous locked-screen recording is not guaranteed. See [MDN's recording limitations](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event) and [screen wake lock lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API).

Fresh WebM recordings have their missing duration metadata repaired before preview. Playback controls use left-to-right direction within the Persian interface, and authenticated stored audio supports byte-range requests and HEAD metadata for seeking. Browser tests simulate backgrounding and microphone interruptions, verify resume/wake-lock cleanup, seek both local and stored audio, and check the actual normalised duration after pauses. Physical phone behaviour still needs verification on the target device.

## Dental notation and printing

FDI numbers are stored internally. SVG Palmer diagrams use the patient's right on the viewer's left, regardless of RTL interface direction. Primary teeth display A-E on a separate row in mixed diagrams. Procedures retain separate labelled diagrams.

The paper form includes the department heading, student and patient fields, CC/HPI, three medical columns, mucosal lesions, declaration and blank signatures. Periodontal treatment spans the full width. The next rows are **endodontic / surgical**, **fixed prosthodontic / restorative**, **orthodontic / removable prosthodontic**.

The original reference image was not supplied. This implementation follows the written field list and layout specification; exact visual matching to the source image remains unverified.

## OpenAI configuration and privacy

Open **Administration ? System settings** while signed in as an administrator. Configure:

- OpenAI API key: enter a new key, leave the field blank to retain the current key, or explicitly select removal. The key is write-only and is never returned by the settings API.
- Transcription model (default `gpt-audio`) and structured extraction model (default `gpt-6.2-astra`).
- Per-user daily AI request limit (default 40), audio upload size (default 100 MiB, maximum 250 MiB), recording duration (default 600 seconds), audio retention (default 30 days) and new-session duration (default 7 days).
- Registration availability and required account activation.
- Estimated USD prices for audio input, text input/output, extraction input/output, and optional per-minute file-transcription estimates. Blank means unknown; zero is an explicit zero rate.
- Institutional approval to enable real-patient AI. It is disabled by default.

Settings are stored in SQLite and take effect for new requests without a restart. Existing sessions retain their current expiry; changed retention is applied by the next scheduled retention run. Models, API credentials and application limits are no longer read from environment variables.

For an existing installation, import its previous settings **before removing its old environment file**:

```sh
node scripts/import-settings.mjs /path/to/old-environment-file
```

Run this with the correct deployment database path and stop the application before migrating session secrets. The command encrypts API credentials, preserves a valid previous session secret, and never prints their values. For Docker, temporarily make the old file available to this command in the running container during the upgrade. Verify the settings in the admin panel, then remove the old file. New installations skip this step.

Official documentation was retrieved on **9 December 2026**:

- [Speech to text](https://developers.openai.com/api/docs/guides/speech-to-text): `gpt-transcribe`, audio transcription endpoint, supported formats and 25 MB provider upload limit.
- [GPT-Audio](https://developers.openai.com/api/docs/models/gpt-audio) and [audio in Chat Completions](https://developers.openai.com/api/docs/guides/audio-chat-completions): the requested `gpt-audio` model accepts audio through Chat Completions. This application requests a faithful transcript as text, then runs the separate structured clinical extraction stage.
- [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs): Responses API `responses.parse`, `zodTextFormat`, refusal/incomplete handling and server validation.

Audio is signature-checked, decoded, converted to mono Opus and duration-validated. For `gpt-audio`, recordings longer than five minutes are segmented and each segment is decoded to mono WAV in server memory for Chat Completions. Only text output is requested, and response storage is disabled. A truncated, refused or empty response is rejected. Available input/output token usage is logged; the cost remains unknown until all three audio/text token prices are configured. The per-minute estimate is not applied to `gpt-audio`.

File-transcription models such as `gpt-transcribe` remain selectable through the same admin-panel model field and use the transcription endpoint. Their provider uploads stay below 24,000,000 bytes. Successful segment transcripts are persisted with an audio content hash for independent retries, preventing an obsolete segment from being reused when segmentation changes. Completed transcripts are reused after a model change. Server locks and transcript/proposal reuse prevent ordinary duplicate requests. An interrupted network response can leave provider billing uncertain; requests are not automatically retried by the SDK.

Extraction proposes patient names, father's name, contact details, identifiers, demographics, patient file number, examination date and all supported clinical fields. Names and addresses retain their original language; identifiers retain leading zeros. Student details remain bound to the signed-in profile. Every model proposal needs an exact transcript quotation. The voice workflow places extracted values in an unconfirmed draft for section-by-section approval; the manual editor also supports individual proposal selection. Workflow defaults are applied by the server with separate provenance.

Dictate a Gregorian or Jalali birth/examination date, including its calendar when ambiguous. The model supplies the spoken calendar and date components; the server validates and converts them to Gregorian ISO dates. For example, «اول فروردین ۱۳۷۰» becomes `1991-03-21`. Ambiguous or incomplete dates should be flagged rather than filled with invented components. An age alone is stored separately, with the examination date as its reference. For example, age 30 on `2026-12-09` gives possible Gregorian birth dates `1995-12-10` through `1996-12-09`; it does not determine an exact birthday. Optional months narrow that range. The form and printout identify age-only birth information as approximate, preserve a known exact birthday, and flag conflicting age/birthday information. Reported ages retain their original reference date when reusing patient information.

Fictional and explicitly authorised identified dictation can include patient identity fields. In deidentified mode, known identifiers are removed from the text and identifying proposals are rejected. This is **best-effort redaction**, not a guarantee of de-identification. Students must check dictation before submission. Removing identifiers after cloud transcription does not protect identifiers present in the original audio.

Only fictional data processing is enabled by default. Before enabling real or de-identified patient recordings, the institution must establish consent, provider data handling, approved models, legal requirements, retention and operational controls. Use TLS in production. This project makes no regulatory compliance claim. No paid API request or real-patient data was used during development verification.

## Storage, security and operations

SQLite uses migrations, foreign keys, WAL, indexes and transactions. Sessions store HMAC-hashed random tokens and use HTTP-only, SameSite cookies, plus Secure in production. Mutating API requests require a matching Origin. Passwords use bcrypt. All protected operations check authentication and ownership or explicit read grants. Saves use version checks to prevent lost updates. Parameterised SQL, Zod validation, Svelte escaping, CSP and security headers protect the application boundaries.

Private recordings are never served as static files. Playback requires authorised access. Processing logs contain model, usage, duration and error codes rather than transcripts or patient data. Revisions and proposals contain sensitive clinical data and must be protected alongside the database. On Unix, application-created database/audio files use restrictive modes. OpenAI credentials are encrypted with AES-256-GCM using the private `application.key` file; this protects a database-only disclosure, not an attacker who can read the entire data volume. Use institutional encryption and access controls for the full database, audio and backups.

The application is designed for **one Node instance with persistent local SQLite storage**. Do not deploy multiple replicas against network-mounted SQLite. Processing runs in the server process with persistent locks; after a crash, jobs can be retried after the 15-minute stale-lock window.

Run retention regularly through the host scheduler:

```sh
npm run retention
```

This deletes expired private audio, its stored transcripts and segment transcripts, audits deletions and cleans expired sessions/rate limits. It preserves examination records and revisions. Configure clinical-record retention according to institutional policy. Audio deletion does not remove information already incorporated into a clinical record or retained by a provider.

## Docker Compose

Compose builds directly from the `main` branch of [DrSeyyed/Dental-Examination](https://github.com/DrSeyyed/Dental-Examination). Push application changes to GitHub before rebuilding. No environment file or API key is required to start the container.

```sh
docker compose up --build -d
docker compose exec dental node scripts/create-admin.mjs
```

The non-root container persists SQLite, private audio, settings and `application.key` under the `dental_data` volume. Rebuilds do not delete them. **Do not use `docker compose down -v` unless intentionally deleting all records and credentials.** After first login, enter the OpenAI key through the admin panel.

The image listens on `0.0.0.0:5183` by default, so Compose does not need `HOST` or `PORT` entries. The mapping `127.0.0.1:5183:5183` forwards host port 5183 to container port 5183; changing a mapping does not change the application's listening port. To use a different container port, override `PORT` and update the mapping and reverse-proxy destination together.

The host port binds to loopback for a same-host HTTPS reverse proxy. The proxy must set `X-Forwarded-Proto` and `X-Forwarded-Host` to the public scheme and host; Compose configures the adapter to use those trusted headers to determine the application origin. For Nginx Proxy Manager in a separate container, attach both services to an appropriate shared private Docker network and proxy to `dental:5183`. Restrict direct access to the application port so clients cannot supply trusted proxy headers themselves. For a standalone deployment without those headers, an explicit `ORIGIN` can still be set directly in Compose. Ports, storage paths, trusted proxy headers and request-body ceiling are deployment settings defined in the image or Compose, rather than application settings changed after startup.

The container's `BODY_SIZE_LIMIT=256M` covers the admin panel's maximum 250 MiB upload limit. Set reverse-proxy body limits and processing timeouts accordingly. Use HTTPS in production because session cookies are Secure.

The dependency build stage installs Python 3, Make and a C++ compiler for native addons such as `better-sqlite3`. Installation also checks SQLite and bcrypt bindings before building the application. These build tools are excluded from the final runtime stage.

The Linux Docker image build and isolated production startup were verified through WSL, including SQLite, bcrypt, FFmpeg and FFprobe in the final non-root image. The image passes its health check on default port 5183 without Compose `HOST` or `PORT` overrides. The current suite contains 157 unit/integration tests and seven browser tests, including the voice-first workflow, interruption/resume and seeking, retries without repeated uploads, ordered confirmations, dictated demographics, Gregorian conversion, age-only birth information and patient reuse. Verify your target Compose stack's proxy, network and persistent-volume configuration separately.

## Backup and restoration

Use SQLite's online backup API, which includes a consistent committed snapshot when WAL is enabled. Do not copy a live database file alone.

```sh
npm run backup -- backups/database.sqlite
docker compose exec dental node scripts/backup.mjs /app/data/backups/database.sqlite
```

Backups default to restricted filesystem modes. The backup script also writes a companion `<backup>.key` file containing the application key when it exists. Protect and encrypt both files in institutional backup storage. Losing the application key makes the saved API credential unreadable and invalidates existing sessions. The database backup does not include audio. For a matched database/audio backup, stop new writes and processing during the backup window, create the online database backup and copy the private recording directory under the same restricted controls. Record the snapshot time.

To restore: stop the application; preserve the current database, application key and recording directory; restore a verified backup to `DATABASE_PATH`, place its companion key at `application.key` beside that database, and restore matching audio; remove only stale WAL/SHM sidecars for that replaced database; restore ownership/permissions; restart and verify login, record counts, examination content and audio. Never replace a database while it is open. Test restoration into a separate environment before relying on a backup.

## Verification

```sh
npm run check
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
```

On this Windows checkout, set `PLAYWRIGHT_BROWSERS_PATH` to `.tools/browsers` to use the already downloaded browser. Browser tests use port 4173 and isolated fictional data. Unit/integration tests mock OpenAI and require no paid calls. Tests cover all 52 valid permanent/primary FDI teeth, the specified example diagrams, invalid/duplicate teeth, dates, registration/login/logout, account isolation, administrator grants, revisions, strict extraction failures, supplement merging, private audio validation and transcript reuse.

Browser tests exercise registration, manual entry, mixed dentition, finalisation, native PDF generation, long-content pagination and mobile layout. Fictional screenshots and PDF output are stored under `artifacts/`.

## Code map

- [src/lib/schemas/](./src/lib/schemas/): shared Zod clinical and restricted AI schemas.
- [src/lib/server/](./src/lib/server/): authentication, SQLite, access control, audio and AI processing.
- [src/lib/components/](./src/lib/components/): manual fields, interactive charts, voice controls and deterministic print form.
- [src/routes/api/](./src/routes/api/): authenticated API router with consistent error responses.
- [migrations/](./migrations/): versioned SQLite schema.
- [scripts/](./scripts/): administrator bootstrap, online backup and retention.
- [DEVELOPMENT.md](./DEVELOPMENT.md): completion and verification checklist.

Development limitations: no end-to-end paid model accuracy evaluation, no physical iPhone/Android microphone testing, no institution-specific privacy assessment, and no comparison with the missing reference image. Browser format negotiation supports WebM/Opus and MP4/AAC where the browser provides them; verify the target devices before clinical rollout.
