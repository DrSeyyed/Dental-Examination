<script lang="ts">
  import PrintForm from '#lib/components/print/PrintForm.svelte';
  import { sampleExamination } from '#lib/sample';
  const data = sampleExamination();
</script>

<div class="print-toolbar no-print">
  <div>
    <h1>نمونه کاملاً ساختگی</h1>
    <p>نمونه آموزشی فرم چاپی و نمودارهای پالمر؛ اطلاعات بیمار واقعی نیست.</p>
  </div>
  <div class="button-row">
    <a class="btn btn-ghost" href="/dashboard">داشبورد</a><button
      class="btn btn-primary"
      onclick={() => window.print()}
    >
      چاپ / ذخیره PDF
    </button>
  </div>
</div>
<div class="print-preview"><PrintForm {data} status="finalised" /></div>
