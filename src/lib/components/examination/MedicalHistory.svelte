<script lang="ts">
  import { medicalColumns, type Examination } from '#lib/schemas/examination';
  export let data: Examination;
  export let changedPaths: string[] = [];
</script>

<p class="muted">
  فقط یافته‌های بررسی‌شده را مثبت یا منفی ثبت کنید؛ موارد ذکرنشده نامشخص
  می‌مانند.
</p>
<div class="medical-editor" dir="ltr">
  {#each medicalColumns.flat() as [key, label] (key)}<div
      class="medical-row"
      class:ai-changed={changedPaths.includes('medicalHistory.' + key)}
    >
      <label for={'med-' + key}>{label}</label><select
        id={'med-' + key}
        class="select select-bordered select-sm"
        bind:value={data.medicalHistory[key].status}
      >
        <option value="unknown">؟ نامشخص</option><option value="positive">
          + مثبت
        </option><option value="negative">− منفی</option>
      </select><input
        class="input input-bordered input-sm"
        aria-label={label + ' details'}
        placeholder="Details / medication / dose, if stated"
        bind:value={data.medicalHistory[key].details}
      />
    </div>{/each}
</div>
<label class="field">
  Medical Remarks<textarea
    class="textarea textarea-bordered"
    dir="ltr"
    bind:value={data.medicalHistory.remarks}></textarea>
</label>
