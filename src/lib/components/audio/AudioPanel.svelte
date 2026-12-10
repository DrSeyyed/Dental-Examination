<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { api } from '#lib/client';
  import { BrowserRecorder } from '#lib/utils/browser-recorder';
  export let examId: string | null = null;
  export let transcript = '';
  export let consent = 'fictional';
  export let disabled = false;
  export let simple = false;
  export let ensureExam: (() => Promise<any>) | undefined = undefined;
  export let onprocessed: ((row: any) => void | Promise<void>) | undefined =
    undefined;
  let phase = '';
  let capture: BrowserRecorder | null = null;
  let notice = '',
    wakeActive = false,
    level: number | null = null,
    quiet = false;
  let audio: Blob | null = null,
    objectUrl = '',
    state = 'idle',
    seconds = 0,
    error = '',
    busy = false,
    recordings: any[] = [],
    selected = '',
    realEnabled = false,
    maxDuration = 600;
  let mounted = false;
  $: captureBusy = ['requesting', 'recording', 'paused', 'stopping'].includes(
    state,
  );
  function setAudio(blob: Blob, resetNotice = true) {
    if (resetNotice) {
      notice = '';
      selected = '';
      transcript = '';
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    audio = blob;
    objectUrl = URL.createObjectURL(blob);
  }
  async function refresh() {
    if (!examId) return;
    const r = await api(`examinations/${examId}/recordings`);
    recordings = r.recordings;
    if (simple && !selected) {
      const latest = recordings.filter((r) => !r.deleted_at).at(-1);
      if (latest) {
        selected = latest.id;
        transcript = latest.transcript || '';
        consent = latest.consent_type || consent;
      }
    }
  }
  onMount(() => {
    capture = new BrowserRecorder({
      state: (value) => (state = value),
      seconds: (value) => (seconds = value),
      blob: (blob) => setAudio(blob, false),
      warning: (message) => {
        notice =
          !message || !notice
            ? message
            : notice.includes(message)
              ? notice
              : notice + '\n' + message;
      },
      error: (message) => (error = message),
      wake: (active) => (wakeActive = active),
      level: (value, silent) => {
        level = value;
        quiet = silent;
      },
      limit: () => maxDuration,
    });
    mounted = true;
    refresh().catch((e) => (error = e.message));
    api('config')
      .then((r) => {
        realEnabled = r.realPatientAIEnabled;
        maxDuration = r.maxRecordingDuration;
      })
      .catch(() => {});
  });
  onDestroy(() => {
    capture?.dispose();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
  async function start() {
    if (!capture || capture.active) return;
    clear();
    selected = '';
    transcript = '';
    error = '';
    await capture.start();
  }
  function pause() {
    void capture?.togglePause();
  }
  function clear() {
    audio = null;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = '';
    seconds = 0;
    state = 'idle';
    notice = '';
  }
  async function persistAudio() {
    if (!audio) return;
    const f = new FormData();
    f.append(
      'audio',
      audio,
      'clinical-audio.' +
        (audio.type.includes('mp4')
          ? 'mp4'
          : audio.type.includes('ogg')
            ? 'ogg'
            : 'webm'),
    );
    f.append('consent', consent);
    const r = await api(`examinations/${examId}/recordings`, 'POST', f);
    selected = r.id;
    transcript = '';
    await refresh();
    clear();
  }
  async function upload() {
    if (!audio) return;
    busy = true;
    error = '';
    try {
      await persistAudio();
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function processAll() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      if (!examId) {
        if (!ensureExam) throw new Error('Could not create the examination.');
        phase = 'Preparing examination…';
        const row = await ensureExam();
        examId = row.id;
      }
      if (audio) {
        phase = 'Saving audio…';
        await persistAudio();
      }
      if (!transcript.trim()) {
        if (!selected)
          throw new Error('Record audio or select an audio file first.');
        phase = 'Transcribing audio…';
        const result = await api(
          `recordings/${selected}/transcribe`,
          'POST',
          {},
        );
        transcript = result.transcript;
        await refresh();
      }
      if (
        selected &&
        recordings.find((r) => r.id === selected)?.transcript !== transcript
      )
        await api(`recordings/${selected}`, 'PATCH', { transcript });
      const row = await api(`examinations/${examId}`);
      phase = 'Extracting information…';
      const proposal = await api(`examinations/${examId}/extract`, 'POST', {
        transcript,
        consent,
        version: row.version,
      });
      phase = 'Preparing review sections…';
      const result = await api(`examinations/${examId}/apply-changes`, 'POST', {
        proposalId: proposal.id,
        accepted: proposal.changes.map((_: unknown, i: number) => i),
        version: row.version,
        assumeUnmentioned: true,
      });
      await onprocessed?.(result);
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
      phase = '';
    }
  }
  async function transcribe(id: string) {
    busy = true;
    error = '';
    try {
      const r = await api(`recordings/${id}/transcribe`, 'POST', {});
      transcript = r.transcript;
      selected = id;
      await refresh();
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function saveTranscript() {
    if (!selected) return;
    try {
      await api(`recordings/${selected}`, 'PATCH', { transcript });
      await refresh();
    } catch (e: any) {
      error = e.message;
    }
  }
  async function remove(id: string) {
    if (!confirm('Delete this audio recording and its saved transcript?'))
      return;
    try {
      await api(`recordings/${id}`, 'DELETE', {});
      if (selected === id) {
        selected = '';
        transcript = '';
      }
      await refresh();
    } catch (e: any) {
      error = e.message;
    }
  }
</script>

<section class="panel audio-panel">
  <div class="section-heading">
    <div>
      <span class="eyebrow">Clinical Dictation</span>
      <h2>Voice to Examination Details</h2>
    </div>
    <span class="recording-status" class:active={state === 'recording'}>
      {state === 'recording'
        ? '● Recording'
        : state === 'paused'
          ? 'Pause'
          : state === 'stopping'
            ? 'Preparing audio…'
            : state === 'requesting'
              ? 'Waiting for microphone permission…'
              : busy
                ? 'Processing…'
                : 'Ready to record'}
    </span>
  </div>
  {#if notice}<div class="alert alert-warning recording-warning" role="alert">
      {notice}
    </div>{/if}
  {#if state === 'recording'}<div class="microphone-monitor" role="status">
      <span>
        {level === null
          ? 'Microphone connected'
          : quiet
            ? 'No sound detected. Check your microphone.'
            : 'Receiving microphone audio'}
      </span>
      {#if level !== null}<progress
          max="1"
          value={level}
          aria-label="Microphone level"
        ></progress>{/if}
      <small>
        {wakeActive
          ? 'The screen will stay awake while recording.'
          : 'Keep this page visible and the screen awake while recording.'}
      </small>
    </div>{/if}
  {#if simple}
    <p class="muted">
      Record, then select Extract information. This saves the audio, transcribes
      it and fills the draft in English.
    </p>
    <div class="recorder">
      <div class="record-timer" dir="ltr">
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(
          seconds % 60,
        ).padStart(2, '0')}
      </div>
      <div class="record-controls">
        {#if state === 'recording' || state === 'paused'}
          <button class="btn btn-outline" onclick={pause}>
            {state === 'paused' ? 'Resume recording' : 'Pause'}
          </button>
          <button class="btn btn-error" onclick={() => capture?.stop()}>
            Stop recording
          </button>
        {:else}
          <button
            class="btn btn-primary"
            onclick={start}
            disabled={!mounted || busy || disabled || captureBusy}
          >
            ● {state === 'requesting'
              ? 'Waiting for microphone permission…'
              : audio
                ? 'Record again'
                : 'Start recording'}
          </button>
        {/if}
      </div>
    </div>
    {#if objectUrl}<audio
        controls
        preload="metadata"
        dir="ltr"
        src={objectUrl}
        class="audio-player"
      ></audio>{/if}
    <label class="field">
      Data type and consent<select
        class="select select-bordered"
        bind:value={consent}
        disabled={busy}
      >
        <option value="fictional">Fictional data for teaching / testing</option>
        <option value="authorised">
          Identifiable audio with institutional and patient authorisation
        </option>
        <option value="deidentified">
          Deidentified audio with institutional authorisation
        </option>
      </select>
    </label>
    <button
      class="btn btn-primary full extract-button"
      onclick={processAll}
      disabled={!mounted ||
        busy ||
        disabled ||
        captureBusy ||
        (!audio && !selected && !transcript.trim())}
    >
      {busy ? phase : 'Extract information'}
    </button>
    <p class="muted" aria-live="polite">
      {busy
        ? phase
        : 'After extraction: Patient details → Clinical findings → Medical history → Treatment plan → Confirm and print'}
    </p>
    {#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
    <details class="voice-options">
      <summary>Audio files, transcript and previous recordings</summary>
      <label class="upload-area">
        Choose audio file<input
          type="file"
          accept="audio/*,.mp4,.webm,.ogg"
          disabled={busy || captureBusy}
          onchange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) setAudio(file);
          }}
        />
      </label>
      {#each recordings.filter((r) => !r.deleted_at) as r (r.id)}
        <div class="recording-item">
          <label>
            <input
              type="radio"
              name="voice-source"
              checked={selected === r.id}
              disabled={busy || captureBusy}
              onchange={() => {
                clear();
                selected = r.id;
                transcript = r.transcript || '';
                consent = r.consent_type || consent;
              }}
            />
            Recording {recordings.indexOf(r) + 1}
          </label><audio
            controls
            dir="ltr"
            preload="metadata"
            src={'/api/recordings/' + r.id}
          ></audio>
        </div>
      {/each}
      <label class="field">
        Editable transcript<textarea
          class="textarea textarea-bordered transcript"
          rows="6"
          bind:value={transcript}
          disabled={busy}></textarea>
      </label>
      <small class="muted">
        Saved audio and successful transcripts are reused on retry. Real-patient
        audio requires real-patient processing to be enabled in admin settings.{realEnabled
          ? ' Enabled.'
          : ''}
      </small>
    </details>
  {:else}
    <p class="muted">
      Dictate patient details, age and clinical findings in Persian or English.
      Names are transliterated into Latin script and form entries are written in
      English. Review the proposed changes before applying them.
    </p>
    <div class="privacy-box">
      <b>Before sending audio</b>
      <p>
        Names, National ID, address and phone can also be extracted. Select
        identifiable audio only with the required authorisation. In deidentified
        mode, known patient identifiers are removed from the submitted text.
      </p>
      <label class="field">
        Data type and consent<select
          class="select select-bordered"
          bind:value={consent}
        >
          <option value="fictional">
            Entirely fictional data for teaching / testing
          </option><option value="deidentified">
            Deidentified audio with institutional authorisation
          </option><option value="authorised">
            Identifiable audio with explicit institutional and patient
            authorisation
          </option>
        </select>
      </label><small>
        Real-patient processing must be enabled by your institution.{realEnabled
          ? ' Enabled by the server.'
          : ''}
      </small>
    </div>
    <div class="recorder">
      <div class="record-timer" dir="ltr">
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(
          seconds % 60,
        ).padStart(2, '0')}
      </div>
      <div class="record-controls">
        {#if state === 'recording' || state === 'paused'}<button
            class="btn btn-outline"
            onclick={pause}
          >
            {state === 'paused' ? 'Resume recording' : 'Pause'}
          </button><button
            class="btn btn-error"
            onclick={() => capture?.stop()}
          >
            Stop
          </button>{:else}<button
            class="btn btn-primary"
            onclick={start}
            disabled={!mounted || busy || disabled || captureBusy}
          >
            ● {audio ? 'Record again' : 'Start recording'}
          </button>{/if}
      </div>
    </div>
    <label class="upload-area">
      Or choose an audio file<input
        type="file"
        accept="audio/*,.mp4,.webm,.ogg"
        disabled={busy || disabled || captureBusy}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) setAudio(file);
        }}
      />
    </label>{#if objectUrl}<audio
        controls
        dir="ltr"
        preload="metadata"
        src={objectUrl}
        class="audio-player"
      ></audio>
      <div class="button-row">
        <button
          class="btn btn-primary btn-sm"
          onclick={upload}
          disabled={busy || disabled}
        >
          Upload privately
        </button><button
          class="btn btn-ghost btn-sm"
          onclick={clear}
          disabled={busy}
        >
          Discard local recording
        </button>
      </div>{/if}{#if error}<div class="alert alert-error" role="alert">
        {error}
      </div>{/if}
    <div class="recording-list">
      {#each recordings.filter((r) => !r.deleted_at) as r (r.id)}<div
          class="recording-item"
        >
          <div>
            <b>Recording {recordings.indexOf(r) + 1}</b><small>
              {Math.round(r.duration)} seconds · {r.processing_status ===
              'transcribing'
                ? 'Transcribing'
                : r.processing_status === 'error'
                  ? 'Processing error'
                  : r.transcript
                    ? 'Transcript ready'
                    : 'Ready to process'}
            </small>
          </div>
          <audio
            controls
            dir="ltr"
            preload="metadata"
            src={'/api/recordings/' + r.id}
          ></audio>
          <div class="button-row">
            <button
              class="btn btn-sm"
              disabled={busy || disabled}
              onclick={() => transcribe(r.id)}
            >
              {r.transcript ? 'Retrieve transcript' : 'Transcribe'}
            </button><button
              class="btn btn-sm btn-ghost danger"
              disabled={busy}
              onclick={() => remove(r.id)}
            >
              Delete
            </button>
          </div>
        </div>{/each}
    </div>
    <label class="field">
      Editable transcript<textarea
        class="textarea textarea-bordered transcript"
        rows="8"
        placeholder="Dictation with patient details, age and clinical findings…"
        bind:value={transcript}
        {disabled}></textarea>
    </label><small class="muted">
      You can extract again without uploading the audio again.
    </small>{#if selected}<button
        class="btn btn-sm btn-outline"
        onclick={saveTranscript}
        disabled={busy || disabled}
      >
        Save transcript edits
      </button>{/if}
  {/if}
</section>
