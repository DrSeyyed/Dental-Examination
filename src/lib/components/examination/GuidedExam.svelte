<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { api, statusLabels } from '#lib/client';
  import { reviewSections, type Examination } from '#lib/schemas/examination';
  import AudioPanel from '../audio/AudioPanel.svelte';
  import ClinicalEditor from './ClinicalEditor.svelte';
  import EnglishConversion from './EnglishConversion.svelte';
  export let data;
  const steps = [
    ['voice', 'ضبط صوت'],
    ['patient', 'اطلاعات بیمار'],
    ['clinical', 'شرح بالینی'],
    ['medical', 'سابقه پزشکی'],
    ['treatment', 'طرح درمان'],
    ['review', 'تأیید و چاپ'],
  ];
  let row = data.exam;
  let exam: Examination = structuredClone(row.data);
  let step =
    exam.workflow.hasExtraction || exam.workflow.confirmedSections.length
      ? firstPending(exam)
      : 0;
  let busy = false,
    error = '';
  let mounted = false;
  let matches: any[] = [];
  let selectedPatientId: string | undefined;
  onMount(() => {
    mounted = true;
    if (step === 1) findExisting().catch((e) => (error = e.message));
  });
  async function findExisting() {
    const query = new URLSearchParams({
      q:
        exam.patientInformation.nationalId ||
        exam.examinationInformation.fileNumber,
      firstName: exam.patientInformation.firstName || '',
      lastName: exam.patientInformation.lastName || '',
    });
    const result = await api('patients?' + query);
    matches = result.patients.filter(
      (patient: any) => patient.id !== row.patient_id,
    );
  }
  function choosePatient(patient: any) {
    const merged = structuredClone(patient.patientInformation);
    for (const [key, value] of Object.entries(exam.patientInformation))
      if (value !== null && value !== '') merged[key] = value;
    exam.patientInformation = merged;
    exam.examinationInformation.fileNumber = patient.fileNumber;
    selectedPatientId = patient.id;
  }
  $: dirty = JSON.stringify(exam) !== JSON.stringify(row.data);
  $: allowedStep =
    exam.workflow.hasExtraction || exam.workflow.confirmedSections.length
      ? firstPending(exam)
      : 0;
  function firstPending(value: Examination) {
    const index = reviewSections.findIndex(
      (section) => !value.workflow.confirmedSections.includes(section),
    );
    return index < 0 ? 5 : index + 1;
  }
  function update(result: any) {
    row = result;
    exam = structuredClone(result.data);
    if (row.patient_id === selectedPatientId) selectedPatientId = undefined;
  }
  async function saveDraft() {
    if (dirty)
      update(
        await api(`examinations/${row.id}`, 'PUT', {
          data: exam,
          version: row.version,
        }),
      );
  }
  async function go(next: number) {
    busy = true;
    error = '';
    try {
      await saveDraft();
      if (next > firstPending(exam))
        throw new Error('ابتدا بخش‌های قبلی را تأیید کنید.');
      step = next;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function confirmSection() {
    const section = reviewSections[step - 1];
    if (!section) return;
    busy = true;
    error = '';
    try {
      update(
        await api(`examinations/${row.id}/confirm-section`, 'POST', {
          section,
          data: exam,
          version: row.version,
          ...(section === 'patient' && selectedPatientId
            ? { patientId: selectedPatientId }
            : {}),
        }),
      );
      step++;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function finalise() {
    busy = true;
    error = '';
    try {
      await saveDraft();
      update(
        await api(`examinations/${row.id}/finalise`, 'POST', {
          reviewed: true,
          version: row.version,
        }),
      );
      await goto(`/examinations/${row.id}/print?print=1`);
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function reopen() {
    const reason = prompt('دلیل آغاز بازنگری (حداقل ۵ نویسه):');
    if (!reason) return;
    try {
      update(
        await api(`examinations/${row.id}/reopen`, 'POST', {
          reason,
          version: row.version,
        }),
      );
      step = 1;
    } catch (e: any) {
      error = e.message;
    }
  }
  async function remove() {
    if (!confirm('این معاینه و فایل‌های صوتی آن برای همیشه حذف شوند؟')) return;
    try {
      await api(`examinations/${row.id}`, 'DELETE', {
        confirm: true,
        version: row.version,
      });
      await goto('/dashboard');
    } catch (e: any) {
      error = e.message;
    }
  }
</script>

<div class="page-heading">
  <div>
    <a class="back-link" href="/dashboard">پرونده‌های معاینه /</a>
    <h1>
      {exam.patientInformation.firstName || 'معاینه'}
      {exam.patientInformation.lastName || 'جدید'}
    </h1>
    <p class="muted">
      پرونده <bdi>{exam.examinationInformation.fileNumber}</bdi> ·
      <span class="status-pill {row.status}">{statusLabels[row.status]}</span>
    </p>
  </div>
</div>
{#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
{#if row.status === 'finalised'}
  <section class="panel guided-complete">
    <h2>معاینه تأیید و نهایی شده است</h2>
    <p>همه بخش‌ها بررسی شده‌اند. فرم چاپی آماده است.</p>
    <a class="btn btn-primary" href={`/examinations/${row.id}/print?print=1`}>
      چاپ / ذخیره PDF
    </a>
    <button class="btn btn-outline" onclick={reopen}>
      آغاز بازنگری برای اصلاح
    </button>
  </section>
{:else}
  <nav class="exam-steps" aria-label="مراحل معاینه">
    {#each steps as [key, label], i (key)}
      <button
        class:current={i === step}
        class:confirmed={i > 0 &&
          i < 5 &&
          exam.workflow.confirmedSections.includes(key as any)}
        aria-current={i === step ? 'step' : undefined}
        disabled={!mounted || busy || i > allowedStep}
        onclick={() => go(i)}
      >
        <span>
          {i > 0 &&
          i < 5 &&
          exam.workflow.confirmedSections.includes(key as any)
            ? '✓'
            : i + 1}
        </span>{label}
      </button>
    {/each}
  </nav>
  <div class="guided-exam">
    {#if step === 0}
      <AudioPanel
        simple
        examId={row.id}
        onprocessed={(result) => {
          update(result);
          step = 1;
          findExisting().catch((e) => (error = e.message));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      {#if exam.workflow.hasExtraction}<button
          class="btn btn-outline"
          onclick={() => go(firstPending(exam))}
        >
          ادامه بررسی اطلاعات موجود
        </button>{/if}
    {:else}
      <div class="section-heading">
        <p class="eyebrow">مرحله {step + 1} از ۶</p>
        <span class="muted">بررسی، اصلاح و تأیید</span>
      </div>
      {#if step === 5}
        <section class="panel review-summary">
          <h2>آماده تأیید نهایی</h2>
          <p>
            {exam.patientInformation.firstName}
            {exam.patientInformation.lastName} · تاریخ معاینه
            <bdi dir="ltr">{exam.examinationInformation.examinationDate}</bdi>
          </p>
          <div class="confirmation-list">
            {#each steps.slice(1, 5) as [key, label] (key)}<span>
                ✓ {label}
              </span>{/each}
          </div>
          {#if exam.workflow.assumedPaths.length}<p class="muted">
              {exam.workflow.assumedPaths.length} مورد ذکرنشده با پیش‌فرض منفی / عدم
              نیاز در بخش‌های مربوط بررسی و تأیید شده‌اند.
            </p>{/if}
        </section>
      {/if}
      {#if step === 1}
        <div class="notice patient-reuse">
          {#if selectedPatientId}<p>
              پرونده بیمار قبلی انتخاب شده است؛ اطلاعات ادغام‌شده زیر را پیش از
              تأیید بررسی کنید.
            </p>
          {:else if matches.length}<p>
              بیمار دارای پرونده قبلی است. برای ثبت این معاینه در همان پرونده،
              بیمار درست را انتخاب کنید.
            </p>{/if}
          {#each matches as patient (patient.id)}<div class="reuse-result">
              <span>
                {patient.patientInformation.firstName}
                {patient.patientInformation.lastName} ·
                <bdi>{patient.fileNumber}</bdi>
              </span><button
                class="btn btn-sm btn-outline"
                disabled={busy || selectedPatientId === patient.id}
                onclick={() => choosePatient(patient)}
              >
                {selectedPatientId === patient.id
                  ? 'انتخاب شده'
                  : 'استفاده از پرونده قبلی'}
              </button>
            </div>{/each}
          <button
            class="btn btn-sm btn-ghost"
            disabled={!mounted || busy}
            onclick={() => findExisting().catch((e) => (error = e.message))}
          >
            جستجوی بیمار قبلی
          </button>
        </div>
      {/if}
      <EnglishConversion
        examId={row.id}
        {exam}
        version={row.version}
        disabled={dirty}
        bind:busy
        onapplied={(result) => {
          update(result);
          step = firstPending(exam);
        }}
      />
      <ClinicalEditor
        bind:data={exam}
        tab={steps[step][0]}
        showTabs={false}
        disabled={!mounted || busy}
      />
      <div class="sticky-actions guided-actions">
        <button
          class="btn btn-outline"
          disabled={!mounted || busy}
          onclick={() => go(step - 1)}
        >
          مرحله قبل
        </button>
        {#if step < 5}
          <button
            class="btn btn-primary"
            disabled={!mounted || busy}
            onclick={confirmSection}
          >
            {busy ? 'در حال ذخیره…' : `تأیید ${steps[step][1]} و ادامه`}
          </button>
        {:else}
          <button
            class="btn btn-primary"
            disabled={!mounted || busy || exam.reviewWarnings.length > 0}
            onclick={finalise}
          >
            {busy ? 'در حال نهایی‌سازی…' : 'تأیید نهایی و چاپ'}
          </button>
        {/if}
      </div>
    {/if}
    <details class="voice-options">
      <summary>گزینه‌های پرونده</summary>
      <p class="muted">
        شماره پرونده به‌صورت خودکار ساخته شده و در مرحله اطلاعات بیمار قابل
        تغییر است.
      </p>
      <button class="btn btn-ghost danger" disabled={busy} onclick={remove}>
        حذف معاینه
      </button>
    </details>
  </div>
{/if}
