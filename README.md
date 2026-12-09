# DentalNote - dental examination and treatment planning

A multi-user SvelteKit application with a Persian RTL workspace and an English LTR examination form. Clinical findings are manually editable. AI proposes structured changes for review; it never renders the form, finalises an examination or generates signatures.

## Run locally

Requires **Node.js 24 LTS**, npm and a supported desktop operating system. FFmpeg and FFprobe are installed with the application for audio validation and normalisation.

```sh
npm ci
cp .env.example .env
npm run dev
```

On Windows use `Copy-Item .env.example .env`. Open the URL printed by Vite, normally http://127.0.0.1:5173. If Node is not on PATH, this checkout includes an ignored portable runtime:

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

Set a strong `SESSION_SECRET` before production startup. A development-only ephemeral secret is generated when none is supplied; restarting then invalidates sessions. Production refuses missing, short or example secrets.

## Administrator setup

```sh
npm run admin
```

The local terminal prompts for email, English names and a hidden password. It creates an administrator and an audit event without altering existing accounts. Passwords must contain at least 12 characters and fit within bcrypt's 72-byte UTF-8 limit. Administrators can activate/deactivate students, manage registration, inspect aggregate AI usage and inspect processing error codes. Deactivation immediately invalidates sessions.

Administrator status alone does not grant access to patient records. A student must explicitly choose an administrator in **Profile and access**, supply a reason and grant a 1-30 day read permission. The grant covers that student's records, can be revoked immediately, and each administrator read is audited. Administrators cannot edit another student's clinical records or grant themselves access.

## Clinical workflow

1. Create an examination and enter patient identity manually. Search an existing file number or national ID and explicitly reuse a patient for repeat examinations.
2. Complete chief complaint, HPI, all 25 medical history items, medical remarks, mucosal lesions and the seven treatment categories.
3. Every medical item has **positive / negative / unknown** states plus details. Unmentioned findings stay unknown.
4. Add multiple procedures per treatment category, each with an independent permanent, primary or mixed tooth selection. General treatments do not require selected teeth.
5. Optionally record, pause/resume, replay or upload clinical audio. Upload privately, transcribe, edit and save the transcript, then request structured extraction. A transcript can be reprocessed without resending audio.
6. Compare each proposed change with its supporting transcript evidence and previous value. Select changes individually. Supplementary additions preserve unrelated information; explicit replace, remove and clear operations are supported.
7. Resolve warnings, save and explicitly approve finalisation. The server also requires resolved warnings and essential patient fields. Finalised examinations require an explicit correction workflow before editing.
8. Open print preview and print on A4 at 100% scale, with browser headers and footers disabled. Choose **Save as PDF** in the native print dialogue. Long content continues onto additional pages.

All identity strings preserve leading zeros. Dates are stored as Gregorian ISO `YYYY-MM-DD`; date fields support Jalali entry, and search supports ISO or Jalali dates with Persian digits. Student details are snapshotted at examination creation. Patient information and clinical content in earlier examination snapshots remain available in their revisions.

## Dental notation and printing

FDI numbers are stored internally. SVG Palmer diagrams use the patient's right on the viewer's left, regardless of RTL interface direction. Primary teeth display A-E on a separate row in mixed diagrams. Procedures retain separate labelled diagrams.

The paper form includes the department heading, student and patient fields, CC/HPI, three medical columns, mucosal lesions, declaration and blank signatures. Periodontal treatment spans the full width. The next rows are **endodontic / surgical**, **fixed prosthodontic / restorative**, **orthodontic / removable prosthodontic**.

The original reference image was not supplied. This implementation follows the written field list and layout specification; exact visual matching to the source image remains unverified.

## OpenAI configuration and privacy

Set only server-side environment variables:

| Variable                             | Purpose                                                                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                     | Server API key; never sent to the browser                                                                |
| `OPENAI_TRANSCRIPTION_MODEL`         | Defaults to `gpt-transcribe`                                                                             |
| `OPENAI_EXTRACTION_MODEL`            | Defaults to `gpt-6.2-astra`; choose a model available to the deployment that supports Structured Outputs |
| `AI_REQUESTS_PER_DAY`                | Per-user daily request limit, default 40                                                                 |
| `TRANSCRIPTION_COST_PER_MINUTE`      | Optional USD price; blank means unknown                                                                  |
| `EXTRACTION_INPUT_COST_PER_MILLION`  | Optional USD input token price                                                                           |
| `EXTRACTION_OUTPUT_COST_PER_MILLION` | Optional USD output token price                                                                          |
| `MAX_AUDIO_UPLOAD_MB`                | Application upload limit in MiB, default 100, hard ceiling 250                                           |
| `MAX_RECORDING_DURATION_SECONDS`     | Default 600; enforced by decoding/probing on the server                                                  |
| `AUDIO_RETENTION_DAYS`               | Audio retention script threshold, default 30                                                             |
| `REAL_PATIENT_AI_ENABLED`            | Defaults to false; requires institutional authorisation before enabling                                  |

Official documentation was retrieved on **9 December 2026**:

- [Speech to text](https://developers.openai.com/api/docs/guides/speech-to-text): `gpt-transcribe`, audio transcription endpoint, supported formats and 25 MB provider upload limit.
- [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs): Responses API `responses.parse`, `zodTextFormat`, refusal/incomplete handling and server validation.

Audio is signature-checked, decoded, converted to mono Opus and duration-validated. Provider requests stay below 24,000,000 bytes; large normalised recordings are segmented. Successful segment transcripts are persisted for independent retries. Server locks and transcript/proposal reuse prevent ordinary duplicate requests. An interrupted network response can leave provider billing uncertain; requests are not automatically retried by the SDK.

Extraction sends a restricted clinical change schema, not identity or student objects. Known identifiers are removed from text as an additional safeguard. This is **best-effort redaction**, not a guarantee of de-identification. Students must check dictation before submission. Removing identifiers after cloud transcription does not protect identifiers present in the original audio.

Only fictional data processing is enabled by default. Before enabling real or de-identified patient recordings, the institution must establish consent, provider data handling, approved models, legal requirements, retention and operational controls. Use TLS in production. This project makes no regulatory compliance claim. No paid API request or real-patient data was used during development verification.

## Storage, security and operations

SQLite uses migrations, foreign keys, WAL, indexes and transactions. Sessions store HMAC-hashed random tokens and use HTTP-only, SameSite cookies, plus Secure in production. Mutating API requests require a matching Origin. Passwords use bcrypt. All protected operations check authentication and ownership or explicit read grants. Saves use version checks to prevent lost updates. Parameterised SQL, Zod validation, Svelte escaping, CSP and security headers protect the application boundaries.

Private recordings are never served as static files. Playback requires authorised access. Processing logs contain model, usage, duration and error codes rather than transcripts or patient data. Revisions and proposals contain sensitive clinical data and must be protected alongside the database. On Unix, application-created database/audio files use restrictive modes. Restrict host access and encrypt storage and backups using the institution's infrastructure; the application does not supply at-rest encryption or key management.

The application is designed for **one Node instance with persistent local SQLite storage**. Do not deploy multiple replicas against network-mounted SQLite. Processing runs in the server process with persistent locks; after a crash, jobs can be retried after the 15-minute stale-lock window.

Run retention regularly through the host scheduler:

```sh
npm run retention
```

This deletes expired private audio, its stored transcripts and segment transcripts, audits deletions and cleans expired sessions/rate limits. It preserves examination records and revisions. Configure clinical-record retention according to institutional policy. Audio deletion does not remove information already incorporated into a clinical record or retained by a provider.

## Docker Compose

```sh
cp .env.example .env
# Set ORIGIN=https://your-domain, a random SESSION_SECRET, and any AI settings.
docker compose up --build -d
docker compose exec dental node scripts/create-admin.mjs
```

The non-root container persists both SQLite and private audio under the `dental_data` volume. Rebuilds do not delete it. **Do not use `docker compose down -v` unless intentionally deleting all records.** The host port binds to loopback for a same-host reverse proxy. Set `ORIGIN` to the public HTTPS origin. For a proxy such as Nginx Proxy Manager in a separate container, attach both services to an appropriate shared private Docker network and proxy to `dental:3000`; adapt the example networking to that environment. Set proxy body limits and timeouts above the configured upload size and processing duration. `BODY_SIZE_LIMIT=106M` covers the default 100 MiB upload; increase both deliberately for a larger application limit. Trust forwarded client addresses only from the configured proxy.

Docker was not installed on the development host, so the image and Compose runtime were not executed here. Native adapter-node production startup and HTTP behaviour are verified separately.

## Backup and restoration

Use SQLite's online backup API, which includes a consistent committed snapshot when WAL is enabled. Do not copy a live database file alone.

```sh
npm run backup -- backups/database.sqlite
docker compose exec dental node scripts/backup.mjs /app/data/backups/database.sqlite
```

Backups default to restricted filesystem modes. Transfer them to institutional encrypted, access-controlled backup storage. The database backup does not include audio. For a matched database/audio backup, stop new writes and processing during the backup window, create the online database backup and copy the private recording directory under the same restricted controls. Record the snapshot time.

To restore: stop the application; preserve the current database and recording directory; restore a verified backup to `DATABASE_PATH` and its matching audio directory; remove only stale WAL/SHM sidecars for that replaced database; restore ownership/permissions; restart and verify login, record counts, examination content and audio. Never replace a database while it is open. Test restoration into a separate environment before relying on a backup.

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
