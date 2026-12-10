<script lang="ts">
  import PrintForm from '#lib/components/print/PrintForm.svelte';
  import { sampleExamination } from '#lib/sample';
  const data = sampleExamination();
</script>

<div class="print-toolbar no-print">
  <div>
    <h1>Fictional Teaching Sample</h1>
    <p>
      A fictional teaching example of the examination form and Palmer diagrams.
    </p>
  </div>
  <div class="button-row">
    <a class="btn btn-ghost" href="/dashboard">Dashboard</a><button
      class="btn btn-primary"
      onclick={() => window.print()}
    >
      Print / Save PDF
    </button>
  </div>
</div>
<div class="print-preview"><PrintForm {data} status="finalised" /></div>
