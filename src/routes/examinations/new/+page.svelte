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
      <span class="eyebrow">معاینه جدید · مرحله ۱ از ۶</span>
      <h1>با صدای خود شروع کنید</h1>
      <p class="muted">
        نام و مشخصات بیمار و یافته‌های معاینه را بگویید. پس از استخراج، هر بخش
        را به ترتیب بررسی و تأیید می‌کنید.
      </p>
    </div>
    <a href="/dashboard" class="btn btn-ghost">بازگشت</a>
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
      ورود دستی اطلاعات
    </button>
  </div>
{/if}
