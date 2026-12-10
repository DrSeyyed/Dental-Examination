<script lang="ts">
  // Optional manual-entry path; the default new-exam screen starts with recording.
  import { goto } from '$app/navigation';
  import { api } from '#lib/client';
  import ClinicalEditor from '#lib/components/examination/ClinicalEditor.svelte';
  export let data;
  let exam = structuredClone(data.exam),
    error = '',
    busy = false,
    matches: any[] = [],
    patientId: string | undefined;
  async function find() {
    try {
      const r = await api(
        'patients?q=' +
          encodeURIComponent(
            exam.examinationInformation.fileNumber ||
              exam.patientInformation.nationalId ||
              '',
          ),
      );
      matches = r.patients;
    } catch (e: any) {
      error = e.message;
    }
  }
  async function save() {
    busy = true;
    error = '';
    try {
      const r = await api('examinations', 'POST', {
        data: exam,
        ...(patientId ? { patientId } : {}),
      });
      await goto('/examinations/' + r.id);
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="page-heading">
  <div>
    <span class="eyebrow">پرونده جدید</span>
    <h1>ایجاد معاینه</h1>
    <p class="muted">
      ابتدا شماره پرونده را وارد کنید؛ پس از ذخیره، ضبط صوت در دسترس است.
    </p>
  </div>
  <a href="/dashboard" class="btn btn-ghost">بازگشت</a>
</div>
<div class="notice">
  <b>معاینه مجدد برای بیمار قبلی</b>
  <p>
    شماره پرونده یا کد ملی را وارد و جستجو کنید تا اطلاعات بیمار دوباره استفاده
    شود.
  </p>
  <button class="btn btn-sm btn-outline" onclick={find}>
    جستجوی بیمار در حساب من
  </button>{#each matches as p (p.id)}<div class="reuse-result">
      {p.patientInformation.firstName}
      {p.patientInformation.lastName} · {p.fileNumber}<button
        class="btn btn-sm"
        onclick={() => {
          patientId = p.id;
          exam.patientInformation = p.patientInformation;
          exam.examinationInformation.fileNumber = p.fileNumber;
          matches = [];
        }}
      >
        استفاده از اطلاعات بیمار
      </button>
    </div>{/each}{#if patientId}<p>اطلاعات بیمار قبلی انتخاب شده است.</p>{/if}
</div>
<ClinicalEditor bind:data={exam} />{#if error}<div
    class="alert alert-error"
    role="alert"
  >
    {error}
  </div>{/if}
<div class="sticky-actions">
  <span class="muted">دانشجو: {exam.studentInformation.fullName}</span><button
    class="btn btn-primary"
    onclick={save}
    disabled={busy}
  >
    {busy ? 'در حال ایجاد…' : 'ذخیره و ادامه معاینه'}
  </button>
</div>
