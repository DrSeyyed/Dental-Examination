<script lang="ts">
  import { toISODate, toJalali } from '#lib/utils/dates';
  export let value: string | null;
  export let label = 'تاریخ';
  let calendar: 'gregorian' | 'jalali' = 'gregorian',
    error = '';
  function changed(event: Event) {
    const input = event.target as HTMLInputElement;
    try {
      value = input.value ? toISODate(input.value, calendar) : null;
      error = '';
    } catch {
      error = 'تاریخ معتبر وارد کنید.';
    }
  }
</script>

<label class="field">
  {label}
  <div class="date-input">
    <input
      class="input input-bordered"
      type={calendar === 'gregorian' ? 'date' : 'text'}
      value={value ? (calendar === 'jalali' ? toJalali(value) : value) : ''}
      onchange={changed}
      placeholder="1405/09/18"
      dir="ltr"
    /><select
      class="select select-bordered"
      aria-label="تقویم"
      bind:value={calendar}
    >
      <option value="gregorian">میلادی</option><option value="jalali">
        شمسی
      </option>
    </select>
  </div>
  {#if error}<small class="error-text">{error}</small>{/if}
</label>
