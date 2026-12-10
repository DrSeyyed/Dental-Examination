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
          'No eligible text to convert. Patient identifiers require the identifiable-data consent option.';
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
    aria-label="Convert saved text to English"
  >
    <h2>Convert Saved Text to English</h2>
    <p class="muted">
      Names are transliterated into Latin letters. Other form text is translated
      into English. Review the spelling before applying.
    </p>
    {#if disabled}<p class="muted">
        Save your current edits before converting.
      </p>{/if}
    <label class="field">
      Data type and consent
      <select
        class="select select-bordered"
        bind:value={consent}
        disabled={busy}
      >
        <option value="fictional">Fictional data for teaching / testing</option>
        <option value="authorised">
          Identifiable data with institutional and patient authorisation
        </option>
        <option value="deidentified">
          Deidentified data with institutional authorisation
        </option>
      </select>
    </label>
    <button
      class="btn btn-outline"
      disabled={!mounted || disabled || busy}
      onclick={convert}
    >
      {busy ? 'Converting…' : 'Convert to English'}
    </button>
    {#if error}<div class="alert alert-error" role="alert">{error}</div>{/if}
    {#if notice}<p role="status">{notice}</p>{/if}
    {#if translations.length}
      <div class="english-translations">
        {#each translations as field (field.path)}
          <label class="field">
            {englishFieldLabel(field.path)}
            <small>Original: <bdi dir="auto">{field.original}</bdi></small>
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
          Apply English text
        </button>
        <button
          class="btn btn-ghost"
          disabled={busy}
          onclick={() => (translations = [])}
        >
          Cancel conversion
        </button>
      </div>
    {/if}
  </section>
{/if}
