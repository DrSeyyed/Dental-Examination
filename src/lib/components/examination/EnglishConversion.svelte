<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/client';
  import type { Examination } from '#lib/schemas/examination';
  import {
    applyEnglishTranslations,
    englishFields,
    englishFieldLabel,
    type EnglishTranslation,
  } from '#lib/utils/english-examination';
  export let examId: string;
  export let exam: Examination;
  export let version: number;
  export let disabled = false;
  export let busy = false;
  export let onapplied: (result: any) => void;
  let mounted = false,
    consent = 'fictional',
    error = '',
    notice = '';
  let translations: EnglishTranslation[] = [];
  let proposalVersion = 0;
  $: fields = englishFields(exam);
  onMount(() => {
    mounted = true;
  });
  async function convert() {
    busy = true;
    error = '';
    notice = '';
    try {
      const result = await api(`examinations/${examId}/english`, 'POST', {
        consent,
        version,
      });
      translations = result.translations;
      proposalVersion = result.version;
      if (!translations.length)
        notice =
          'مشخصاتی برای تبدیل یافت نشد. برای تبدیل نام و نشانی، مجوز داده دارای شناسه را انتخاب کنید.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function apply() {
    busy = true;
    error = '';
    try {
      const data = applyEnglishTranslations(exam, translations);
      const result = await api(`examinations/${examId}`, 'PUT', {
        data,
        version: proposalVersion,
      });
      translations = [];
      onapplied(result);
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
</script>

{#if fields.length}
  <section
    class="panel english-conversion"
    aria-label="تبدیل مشخصات بیمار به انگلیسی"
  >
    <h2>تبدیل مشخصات بیمار به انگلیسی</h2>
    <p class="muted">
      نام، نام خانوادگی و نام پدر با حروف لاتین و شغل و نشانی به انگلیسی ثبت
      می‌شوند. املای مشخصات پیشنهادی را پیش از اعمال بررسی کنید.
    </p>
    {#if disabled}<p class="muted">
        ابتدا تغییرات فعلی فرم را ذخیره کنید.
      </p>{/if}
    <label class="field">
      نوع داده و مجوز ارسال
      <select
        class="select select-bordered"
        bind:value={consent}
        disabled={busy}
      >
        <option value="fictional">داده ساختگی برای آموزش / آزمون</option>
        <option value="authorised">
          داده دارای شناسه، با مجوز مؤسسه و بیمار
        </option>
        <option value="deidentified"> داده بدون شناسه، با مجوز مؤسسه </option>
      </select>
    </label>
    <button
      class="btn btn-outline"
      disabled={!mounted || disabled || busy}
      onclick={convert}
    >
      {busy ? 'در حال تبدیل…' : 'تبدیل مشخصات به انگلیسی'}
    </button>
    {#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if translations.length}
      <div class="english-translations">
        {#each translations as field (field.path)}
          <label class="field">
            {englishFieldLabel(field.path)}
            <small>مقدار فعلی: <bdi dir="auto">{field.original}</bdi></small>
            <textarea
              class="textarea textarea-bordered"
              lang="en"
              dir="ltr"
              bind:value={field.english}
              disabled={busy}></textarea>
          </label>
        {/each}
      </div>
      <div class="button-row">
        <button
          class="btn btn-primary"
          disabled={disabled || busy}
          onclick={apply}
        >
          اعمال مشخصات انگلیسی
        </button>
        <button
          class="btn btn-ghost"
          disabled={busy}
          onclick={() => (translations = [])}
        >
          انصراف
        </button>
      </div>
    {/if}
  </section>
{/if}
