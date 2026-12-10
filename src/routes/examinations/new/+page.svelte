<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { api } from '#lib/client';
  import AudioPanel from '#lib/components/audio/AudioPanel.svelte';
  import ManualNewExam from '#lib/components/examination/ManualNewExam.svelte';
  export let data;
  let manual = false;
  let mounted = false;
  onMount(() => {
    mounted = true;
  });
  let draft: any = null;
  const draftId = crypto.randomUUID();
  async function ensureExam() {
    draft ||= await api('examinations/start', 'POST', { draftId });
    return draft;
  }
</script>

{#if manual}
  <ManualNewExam {data} />
{:else}
  <div class="page-heading">
    <div>
      <span class="eyebrow">New examination · Step 1 of 6</span>
      <h1>Start with a Voice Recording</h1>
      <p class="muted">
        Dictate the patient details and examination findings in Persian or
        English. Review and confirm each section after extraction.
      </p>
    </div>
    <a href="/dashboard" class="btn btn-ghost">Back</a>
  </div>
  <div class="voice-start">
    <AudioPanel
      simple
      {ensureExam}
      onprocessed={(row) => goto(`/examinations/${row.id}`)}
    />
    <button
      class="btn btn-ghost"
      disabled={!mounted}
      onclick={() => (manual = true)}
    >
      Enter details manually
    </button>
  </div>
{/if}
