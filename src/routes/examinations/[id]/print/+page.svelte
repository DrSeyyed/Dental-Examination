<script lang="ts">
  import { onMount } from 'svelte';
  import PrintForm from '#lib/components/print/PrintForm.svelte';
  export let data;
  onMount(() => {
    if (
      data.exam.status === 'finalised' &&
      new URL(location.href).searchParams.get('print') === '1'
    )
      document.fonts.ready.then(() => window.print());
  });
</script>

<div class="print-toolbar no-print">
  <div>
    <h1>Examination Print Preview</h1>
    <p class="muted">
      Use A4 paper at 100% scale with browser headers and footers disabled.
      Select Save as PDF to export.
    </p>
  </div>
  <div class="button-row">
    <a class="btn btn-ghost" href={'/examinations/' + data.exam.id}>
      Back to editor
    </a><button class="btn btn-primary" onclick={() => window.print()}>
      Print / Save PDF
    </button>
  </div>
</div>
<div class="print-preview">
  <PrintForm data={data.exam.data} status={data.exam.status} />
</div>
