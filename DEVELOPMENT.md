# Development checklist

- [x] Inspect empty project and read specification
- [x] Verify official OpenAI transcription and Structured Outputs documentation
- [x] Authentication, profiles, ownership and administrator permissions
- [x] Shared clinical schema, explicit patient reuse and multiple examinations
- [x] Manual form, all 25 medical items and seven treatment categories
- [x] FDI mapping, mixed dentition and SVG Palmer diagrams
- [x] English A4 print layout and fictional sample
- [x] Voice recording, private upload and configurable transcription integration
- [x] Strict structured extraction, per-change review and revisions
- [x] Usage tracking, retention, verified online backup and Docker configuration
- [x] TypeScript and Svelte checks: zero errors or warnings
- [x] ESLint
- [x] Production adapter-node build
- [x] 173 automated unit/integration tests, with mocked OpenAI and actual audio decoding
- [x] `gpt-audio` transcription through Chat Completions, text-only output, in-memory WAV conversion and rejected incomplete/refused responses
- [x] Reviewable dictated patient/examination details, deterministic Jalali-to-Gregorian conversion, age in years without a required birthday, quiet negative mucosal defaults and consent-specific identity extraction
- [x] Eight browser tests: admin settings and private key entry/removal, dictated patient details and Gregorian birth conversion, age-only birth information, Persian interface with English patient details and reviewed patient-only conversion, Latin names in printouts, voice-first recording and single-button processing with retry reuse, ordered page confirmation and automatic printing, interruption handling/wake-lock release and local/stored audio seeking, synthetic recording with pause/resume/upload, desktop and mobile workflow, mixed dentition, finalisation, logout and printing
- [x] Screen wake lock where supported, explicit pause on background/microphone loss, active-time recording clock, WebM duration metadata, LTR playback and authenticated byte-range streaming
- [x] Automatic draft file numbers, explicit existing-patient selection after dictation, marked unmentioned defaults, confirmation invalidation after edits and server-enforced final review
- [x] One-page A4 sample, vector diagram positions and multi-page long-content printing
- [x] Actual PDF rasterised with Poppler and visually inspected
- [x] Backup integrity and foreign key verification
- [x] No environment file required; models, encrypted API credentials, limits, prices, retention and session duration managed through the admin panel
- [x] Production startup without an environment file, persistent sessions/settings after restart, and successful credential decryption after restoring a database/key backup pair
- [x] Linux Docker build with native-addon prerequisites, 116 tests inside the build container, and final-image SQLite/bcrypt/FFmpeg/FFprobe checks
- [x] Non-root Docker runtime and health check on default port 5183 without `HOST` or `PORT` overrides; build toolchain excluded from the runtime image

Original form image was not supplied. Layout follows the detailed written specification pending visual comparison.

Remaining deployment verification:

- [ ] Verify the target Compose stack's HTTPS proxy, shared network and persistent volumes.
- [ ] Validate live transcription and extraction with an authorised API key; no paid calls used in automated tests.
- [ ] Test physical iPhone/Android microphone behaviour and the institution's target browsers.
- [ ] Review consent, provider settings, deployment security and local legal requirements before enabling real-patient AI.
- [ ] Compare print layout against the original form image when provided.
