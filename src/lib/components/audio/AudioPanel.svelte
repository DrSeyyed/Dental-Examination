<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { api } from '#lib/client';
  export let examId: string | null = null;
  export let transcript = '';
  export let consent = 'fictional';
  export let disabled = false;
  export let simple = false;
  export let ensureExam: (() => Promise<any>) | undefined = undefined;
  export let onprocessed: ((row: any) => void | Promise<void>) | undefined =
    undefined;
  let phase = '';
  let recorder: MediaRecorder | null = null,
    stream: MediaStream | null = null,
    parts: Blob[] = [],
    audio: Blob | null = null,
    objectUrl = '',
    state = 'idle',
    seconds = 0,
    timer: ReturnType<typeof setInterval> | undefined,
    error = '',
    busy = false,
    recordings: any[] = [],
    selected = '',
    realEnabled = false,
    maxDuration = 600;
  let destroyed = false;
  let mounted = false;
  function stopTracks() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    clearInterval(timer);
  }
  function setAudio(blob: Blob) {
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
    destroyed = true;
    if (recorder?.state !== 'inactive') recorder?.stop();
    stopTracks();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
  async function start() {
    if (state === 'recording' || state === 'paused' || state === 'requesting')
      return;
    clear();
    state = 'requesting';
    error = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)
        throw new Error(
          'ضبط در این مرورگر در دسترس نیست. از HTTPS یا بارگذاری فایل استفاده کنید.',
        );
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (destroyed) {
        stopTracks();
        return;
      }
      const mime = [
        'audio/webm;codecs=opus',
        'audio/mp4',
        'audio/webm',
        'audio/ogg;codecs=opus',
      ].find((m) => MediaRecorder.isTypeSupported(m));
      recorder = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : undefined,
      );
      parts = [];
      seconds = 0;
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(parts, {
          type: recorder?.mimeType || 'audio/webm',
        });
        if (blob.size && !destroyed) setAudio(blob);
        state = 'stopped';
        stopTracks();
      };
      recorder.onerror = () => {
        error = 'ضبط صوت متوقف شد. فایل را بررسی کنید.';
        stopTracks();
        state = 'error';
      };
      recorder.start(1000);
      state = 'recording';
      timer = setInterval(() => {
        if (state === 'recording') {
          seconds++;
          if (seconds >= maxDuration) recorder?.stop();
        }
      }, 1000);
    } catch (e: any) {
      stopTracks();
      state = 'idle';
      error =
        e.name === 'NotAllowedError'
          ? 'اجازه دسترسی به میکروفن داده نشد. تنظیمات مرورگر را بررسی کنید.'
          : e.message;
    }
  }
  function pause() {
    if (recorder?.state === 'recording') {
      recorder.pause();
      state = 'paused';
    } else if (recorder?.state === 'paused') {
      recorder.resume();
      state = 'recording';
    }
  }
  function clear() {
    audio = null;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = '';
    seconds = 0;
    state = 'idle';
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
        if (!ensureExam) throw new Error('ایجاد معاینه انجام نشد.');
        phase = 'آماده‌سازی معاینه…';
        const row = await ensureExam();
        examId = row.id;
      }
      if (audio) {
        phase = 'ذخیره صوت…';
        await persistAudio();
      }
      if (!transcript.trim()) {
        if (!selected)
          throw new Error('ابتدا ضبط یا فایل صوتی را انتخاب کنید.');
        phase = 'تبدیل صدا به متن…';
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
      phase = 'استخراج اطلاعات…';
      const proposal = await api(`examinations/${examId}/extract`, 'POST', {
        transcript,
        consent,
        version: row.version,
      });
      phase = 'آماده‌سازی بخش‌های بررسی…';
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
    if (!confirm('فایل صوتی و متن ذخیره‌شده آن حذف شود؟')) return;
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
      <span class="eyebrow">یادداشت بالینی</span>
      <h2>صدا به اطلاعات ساختاریافته</h2>
    </div>
    <span class="recording-status" class:active={state === 'recording'}>
      {state === 'recording'
        ? '● در حال ضبط'
        : state === 'paused'
          ? 'مکث'
          : busy
            ? 'در حال پردازش…'
            : 'آماده ضبط'}
    </span>
  </div>
  {#if simple}
    <p class="muted">
      ضبط کنید، سپس «استخراج اطلاعات» را بزنید. ذخیره صوت، تبدیل به متن و تکمیل
      پیش‌نویس با همین دکمه انجام می‌شود.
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
            {state === 'paused' ? 'ادامه ضبط' : 'مکث'}
          </button>
          <button class="btn btn-error" onclick={() => recorder?.stop()}>
            توقف ضبط
          </button>
        {:else}
          <button
            class="btn btn-primary"
            onclick={start}
            disabled={!mounted || busy || disabled || state === 'requesting'}
          >
            ● {state === 'requesting'
              ? 'در انتظار اجازه میکروفن…'
              : audio
                ? 'ضبط دوباره'
                : 'شروع ضبط'}
          </button>
        {/if}
      </div>
    </div>
    {#if objectUrl}<audio controls src={objectUrl} class="audio-player"
      ></audio>{/if}
    <label class="field">
      نوع داده و مجوز ارسال<select
        class="select select-bordered"
        bind:value={consent}
        disabled={busy}
      >
        <option value="fictional">داده ساختگی برای آموزش / آزمون</option>
        <option value="authorised">
          صوت دارای شناسه، با مجوز مؤسسه و بیمار
        </option>
        <option value="deidentified">صوت بدون شناسه، با مجوز مؤسسه</option>
      </select>
    </label>
    <button
      class="btn btn-primary full extract-button"
      onclick={processAll}
      disabled={busy ||
        disabled ||
        state === 'recording' ||
        state === 'paused' ||
        state === 'requesting' ||
        (!audio && !selected && !transcript.trim())}
    >
      {busy ? phase : 'استخراج اطلاعات'}
    </button>
    <p class="muted" aria-live="polite">
      {busy
        ? phase
        : 'پس از استخراج: اطلاعات بیمار ← شرح بالینی ← سابقه پزشکی ← طرح درمان ← تأیید و چاپ'}
    </p>
    {#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
    <details class="voice-options">
      <summary>فایل صوتی، متن و ضبط‌های قبلی</summary>
      <label class="upload-area">
        انتخاب فایل صوتی<input
          type="file"
          accept="audio/*,.mp4,.webm,.ogg"
          disabled={busy || state === 'recording' || state === 'paused'}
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
              disabled={busy}
              onchange={() => {
                clear();
                selected = r.id;
                transcript = r.transcript || '';
                consent = r.consent_type || consent;
              }}
            />
            ضبط {recordings.indexOf(r) + 1}
          </label><audio controls preload="none" src={'/api/recordings/' + r.id}
          ></audio>
        </div>
      {/each}
      <label class="field">
        متن قابل ویرایش<textarea
          class="textarea textarea-bordered transcript"
          rows="6"
          bind:value={transcript}
          disabled={busy}></textarea>
      </label>
      <small class="muted">
        ضبط ذخیره‌شده و متن موفق برای تلاش مجدد حفظ می‌شوند. صوت واقعی به
        فعال‌سازی پردازش داده واقعی در تنظیمات مدیریت نیاز دارد.{realEnabled
          ? ' فعال است.'
          : ''}
      </small>
    </details>
  {:else}
    <p class="muted">
      مشخصات بیمار، سن یا تاریخ تولد شمسی/میلادی و یافته‌های بالینی را در یک ضبط
      بگویید. اصطلاحات انگلیسی و اصلاحات گفتاری پشتیبانی می‌شوند؛ تغییرات
      پیشنهادی را پیش از ثبت بررسی می‌کنید.
    </p>
    <div class="privacy-box">
      <b>پیش از ارسال صوت</b>
      <p>
        نام، کد ملی، نشانی و تلفن نیز قابل استخراج هستند. برای صوت دارای مشخصات
        واقعی بیمار، گزینه «صوت دارای شناسه» و مجوز مربوط را انتخاب کنید. در
        حالت بدون شناسه، مشخصات شناسایی موجود در پرونده از متن ارسالی حذف
        می‌شوند.
      </p>
      <label class="field">
        نوع داده و مجوز ارسال<select
          class="select select-bordered"
          bind:value={consent}
        >
          <option value="fictional">
            داده کاملاً ساختگی برای آموزش / آزمون
          </option><option value="deidentified">
            صوت بدون شناسه بیمار، با مجوز مؤسسه
          </option><option value="authorised">
            صوت دارای شناسه، با مجوز صریح مؤسسه و بیمار
          </option>
        </select>
      </label><small>
        پردازش داده واقعی به فعال‌سازی تنظیمات سرور مؤسسه نیاز دارد.{realEnabled
          ? ' فعال‌سازی سرور تأیید شد.'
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
            {state === 'paused' ? 'ادامه ضبط' : 'مکث'}
          </button><button
            class="btn btn-error"
            onclick={() => recorder?.stop()}
          >
            توقف
          </button>{:else}<button
            class="btn btn-primary"
            onclick={start}
            disabled={!mounted || busy || disabled || state === 'requesting'}
          >
            ● {audio ? 'ضبط دوباره' : 'شروع ضبط'}
          </button>{/if}
      </div>
    </div>
    <label class="upload-area">
      یا فایل صوتی را انتخاب کنید<input
        type="file"
        accept="audio/*,.mp4,.webm,.ogg"
        disabled={busy ||
          disabled ||
          state === 'recording' ||
          state === 'paused'}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) setAudio(file);
        }}
      />
    </label>{#if objectUrl}<audio controls src={objectUrl} class="audio-player"
      ></audio>
      <div class="button-row">
        <button
          class="btn btn-primary btn-sm"
          onclick={upload}
          disabled={busy || disabled}
        >
          بارگذاری خصوصی
        </button><button
          class="btn btn-ghost btn-sm"
          onclick={clear}
          disabled={busy}
        >
          حذف ضبط محلی
        </button>
      </div>{/if}{#if error}<div class="alert alert-error" role="alert">
        {error}
      </div>{/if}
    <div class="recording-list">
      {#each recordings.filter((r) => !r.deleted_at) as r (r.id)}<div
          class="recording-item"
        >
          <div>
            <b>ضبط {recordings.indexOf(r) + 1}</b><small>
              {Math.round(r.duration)} ثانیه · {r.processing_status ===
              'transcribing'
                ? 'تبدیل صوت'
                : r.processing_status === 'error'
                  ? 'خطای پردازش'
                  : r.transcript
                    ? 'متن آماده'
                    : 'آماده پردازش'}
            </small>
          </div>
          <audio controls preload="none" src={'/api/recordings/' + r.id}
          ></audio>
          <div class="button-row">
            <button
              class="btn btn-sm"
              disabled={busy || disabled}
              onclick={() => transcribe(r.id)}
            >
              {r.transcript ? 'بازیابی متن' : 'تبدیل به متن'}
            </button><button
              class="btn btn-sm btn-ghost danger"
              disabled={busy}
              onclick={() => remove(r.id)}
            >
              حذف
            </button>
          </div>
        </div>{/each}
    </div>
    <label class="field">
      متن قابل ویرایش<textarea
        class="textarea textarea-bordered transcript"
        rows="8"
        placeholder="متن ضبط شامل مشخصات بیمار، سن یا تاریخ تولد و یادداشت بالینی…"
        bind:value={transcript}
        {disabled}></textarea>
    </label><small class="muted">
      برای استخراج مجدد، نیازی به ارسال دوباره صوت نیست.
    </small>{#if selected}<button
        class="btn btn-sm btn-outline"
        onclick={saveTranscript}
        disabled={busy || disabled}
      >
        ذخیره اصلاحات متن
      </button>{/if}
  {/if}
</section>
