<script lang="ts">
  import PrintForm from '#lib/components/print/PrintForm.svelte';
  export let data;
</script>

<div class="print-toolbar no-print">
  <div>
    <h1>پیش‌نمایش فرم معاینه</h1>
    <p class="muted">
      کاغذ A4، اندازه ۱۰۰٪ و بدون سربرگ و پابرگ مرورگر. برای PDF، گزینه Save as
      PDF را انتخاب کنید.
    </p>
  </div>
  <div class="button-row">
    <a class="btn btn-ghost" href={'/examinations/' + data.exam.id}>
      بازگشت به ویرایش
    </a><button class="btn btn-primary" onclick={() => window.print()}>
      چاپ / ذخیره PDF
    </button>
  </div>
</div>
<div class="print-preview">
  <PrintForm data={data.exam.data} status={data.exam.status} />
</div>
