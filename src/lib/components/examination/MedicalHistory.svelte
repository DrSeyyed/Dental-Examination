<script lang="ts">
  import { medicalColumns, type Examination } from '#lib/schemas/examination';
  export let data: Examination;
  export let changedPaths: string[] = [];
</script>

<p class="muted">
  {#if data.workflow.mode === 'voice'}
    Unmentioned items default to negative. Review all items before confirming
    this section.
  {:else}
    Record verified findings as positive or negative. Unmentioned items remain
    unknown.
  {/if}
</p>
<div class="medical-editor" dir="ltr">
  {#each medicalColumns.flat() as [key, label] (key)}<div
      class="medical-row"
      class:ai-changed={changedPaths.includes('medicalHistory.' + key)}
    >
      <label for={'med-' + key}>
        {label}{#if data.workflow.assumedPaths.includes('medicalHistory.' + key)}<small
            class="assumption-label"
          >
            Default · not mentioned
          </small>{/if}
      </label><select
        id={'med-' + key}
        class="select select-bordered select-sm"
        bind:value={data.medicalHistory[key].status}
      >
        <option value="unknown">? Unknown</option><option value="positive">
          + Positive
        </option><option value="negative">− Negative</option>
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
