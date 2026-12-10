<script lang="ts">
  import { toISODate, toJalali } from '#lib/utils/dates';
  export let value: string | null;
  export let label = 'Date';
  let calendar: 'gregorian' | 'jalali' = 'gregorian',
    error = '';
  function changed(event: Event) {
    const input = event.target as HTMLInputElement;
    try {
      value = input.value ? toISODate(input.value, calendar) : null;
      error = '';
    } catch {
      error = 'Enter a valid date.';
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
      aria-label="Calendar"
      bind:value={calendar}
    >
      <option value="gregorian">Gregorian</option><option value="jalali">
        Jalali
      </option>
    </select>
  </div>
  {#if error}<small class="error-text">{error}</small>{/if}
</label>
