<script lang="ts">
  import GuidedExam from '#lib/components/examination/GuidedExam.svelte';
  import ManualExamEditor from '#lib/components/examination/ManualExamEditor.svelte';
  export let data;
</script>

{#if data.exam.data.workflow.mode === 'voice' && !data.readOnly}
  <GuidedExam {data} />
{:else}
  <ManualExamEditor {data} />
{/if}
