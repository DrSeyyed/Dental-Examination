<script lang="ts">
  import type { Examination } from '#lib/schemas/examination';
  import { treatmentKeys, treatmentLabels } from '#lib/schemas/examination';
  import PatientFields from './PatientFields.svelte';
  import MedicalHistory from './MedicalHistory.svelte';
  import TreatmentSection from '../dental/TreatmentSection.svelte';
  export let data: Examination;
  export let tab = 'patient';
  export let disabled = false;
  export let changedPaths: string[] = [];
  export let showTabs = true;
  const tabs = [
    ['patient', 'اطلاعات بیمار'],
    ['clinical', 'شرح بالینی'],
    ['medical', 'سابقه پزشکی'],
    ['treatment', 'طرح درمان'],
    ['review', 'بررسی'],
  ];
</script>

<section class="panel clinical-panel">
  {#if showTabs}<div
      class="editor-tabs"
      role="tablist"
      aria-label="بخش‌های معاینه"
    >
      {#each tabs as [key, label] (key)}<button
          type="button"
          role="tab"
          aria-selected={tab === key}
          class:active={tab === key}
          onclick={() => (tab = key)}
        >
          {label}
        </button>{/each}
    </div>{/if}
  <fieldset {disabled} class="editor-content">
    {#if tab === 'patient'}<h2>اطلاعات بیمار و معاینه</h2>
      <p class="muted">نام و نشانی با زبان اصلی حفظ می‌شوند.</p>
      <PatientFields
        bind:data
        {changedPaths}
      />{:else if tab === 'clinical'}<h2>شرح بالینی</h2>
      <p class="muted">
        متن بالینی نهایی را به انگلیسی حرفه‌ای ثبت و بررسی کنید.
      </p>
      <div dir="ltr">
        <label
          class="field"
          class:ai-changed={changedPaths.includes('chiefComplaint')}
        >
          Chief Complaint (CC)<textarea
            rows="3"
            class="textarea textarea-bordered"
            bind:value={data.chiefComplaint}></textarea>
        </label><label
          class="field"
          class:ai-changed={changedPaths.includes('historyOfPresentIllness')}
        >
          History of Present Illness (HPI)<textarea
            rows="4"
            class="textarea textarea-bordered"
            bind:value={data.historyOfPresentIllness}></textarea>
        </label>
        <h3>Mucosal Lesion Record</h3>
        {#if data.workflow.assumedPaths.some( (path) => path.startsWith('mucosalLesions.') )}
          <p class="assumption-note">
            این بخش در ضبط ذکر نشده و با پیش‌فرض «بدون ضایعه / بدون نیاز به
            درمان» تکمیل شده است؛ بررسی و در صورت نیاز اصلاح کنید.
          </p>
        {/if}
        <label
          class="field"
          class:ai-changed={changedPaths.includes('mucosalLesions.diagnosis')}
        >
          Lesion Diagnosis<textarea
            class="textarea textarea-bordered"
            rows="2"
            bind:value={data.mucosalLesions.diagnosis}></textarea>
        </label><label
          class="field"
          class:ai-changed={changedPaths.includes(
            'mucosalLesions.treatmentPlan',
          )}
        >
          Treatment Plan<textarea
            class="textarea textarea-bordered"
            rows="2"
            bind:value={data.mucosalLesions.treatmentPlan}></textarea>
        </label>
      </div>{:else if tab === 'medical'}<h2>سابقه پزشکی</h2>
      <MedicalHistory
        bind:data
        {changedPaths}
      />{:else if tab === 'treatment'}<h2>طرح درمان پیشنهادی</h2>
      <p class="muted">
        دندان‌ها برای هر پروسیجر جداگانه انتخاب می‌شوند. سمت راست بیمار همیشه
        سمت چپ نمودار است.
      </p>
      {#each treatmentKeys as key (key)}
        {#if !showTabs && data.workflow.mode === 'voice'}
          <details
            class="treatment-review"
            open={data.treatmentPlan[key].status === 'indicated'}
          >
            <summary>
              <span>{treatmentLabels[key]}</span><b>
                {data.treatmentPlan[key].status === 'indicated'
                  ? 'نیاز دارد'
                  : data.treatmentPlan[key].status === 'not_indicated'
                    ? 'نیاز ندارد'
                    : 'نامشخص'}
              </b>
              {#if data.workflow.assumedPaths.includes('treatmentPlan.' + key)}<small
                  class="assumption-label"
                >
                  پیش‌فرض · ذکر نشده
                </small>{/if}
            </summary>
            <TreatmentSection bind:data category={key} {changedPaths} />
          </details>
        {:else}<TreatmentSection bind:data category={key} {changedPaths} />{/if}
      {/each}{:else}<h2>بررسی پیش از تأیید</h2>
      <p class="muted">
        ابهام‌ها را با اطلاعات معتبر رفع کنید. حذف هشدار به معنای تأیید بالینی
        شما است.
      </p>
      {#each data.reviewWarnings as warning, i (i)}<div class="review-warning">
          <span>{warning}</span><button
            class="btn btn-sm btn-ghost"
            type="button"
            onclick={() =>
              (data.reviewWarnings = data.reviewWarnings.filter(
                (_, n) => n !== i,
              ))}
          >
            رفع شد
          </button>
        </div>{/each}{#if !data.reviewWarnings.length}<div class="notice">
          هشدار حل‌نشده‌ای ثبت نشده است. همه یافته‌ها و شماره دندان‌ها را
          بازبینی کنید.
        </div>{/if}
      <ul class="review-checklist">
        <li>هویت بیمار و تاریخ معاینه صحیح است.</li>
        <li>یافته‌های مثبت، منفی و نامشخص بررسی شده‌اند.</li>
        <li>دندان‌ها و پروسیجرها با دستور بالینی مطابقت دارند.</li>
        <li>نام داروها، تشخیص‌ها و ابهام‌های متن تأیید شده‌اند.</li>
        <li>
          تأیید نهایی توسط دانشجو انجام می‌شود؛ امضاها روی نسخه چاپی تکمیل
          می‌شوند.
        </li>
      </ul>{/if}
  </fieldset>
</section>
