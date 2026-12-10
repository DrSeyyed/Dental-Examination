<script lang="ts">
  import {
    treatmentLabels,
    type Examination,
    type TreatmentKey,
  } from '#lib/schemas/examination';
  import DentalChart from './DentalChart.svelte';
  import PalmerDiagram from './PalmerDiagram.svelte';
  export let data: Examination;
  export let category: TreatmentKey;
  export let changedPaths: string[] = [];
</script>

<div
  class="treatment-editor"
  class:ai-changed={changedPaths.includes('treatmentPlan.' + category)}
  dir="ltr"
>
  <div class="section-heading">
    <h3>{treatmentLabels[category]}</h3>
    {#if data.workflow.assumedPaths.includes('treatmentPlan.' + category)}<small
        class="assumption-label"
      >
        Default: no treatment stated
      </small>{/if}
    <select
      class="select select-bordered select-sm"
      aria-label={treatmentLabels[category] + ' status'}
      bind:value={data.treatmentPlan[category].status}
    >
      <option value="unknown">Unknown</option><option value="indicated">
        Indicated
      </option><option value="not_indicated">Not indicated</option>
    </select>
  </div>
  <label class="field">
    General treatment description<textarea
      class="textarea textarea-bordered"
      rows="2"
      bind:value={data.treatmentPlan[category].description}></textarea>
  </label>{#each data.treatmentPlan[category].procedures as procedure, i (procedure)}<div
      class="procedure-card"
    >
      <div class="section-heading">
        <label class="field">
          Procedure<input
            class="input input-bordered"
            placeholder="e.g. Root canal treatment"
            bind:value={procedure.name}
          />
        </label><button
          class="btn btn-sm btn-ghost danger"
          type="button"
          onclick={() =>
            (data.treatmentPlan[category].procedures = data.treatmentPlan[
              category
            ].procedures.filter((_, n) => n !== i))}
        >
          Remove
        </button>
      </div>
      <DentalChart
        bind:teeth={procedure.teeth}
      />{#if procedure.teeth.length}<PalmerDiagram
          teeth={procedure.teeth}
        />{/if}<label class="field">
        Procedure notes<input
          class="input input-bordered"
          bind:value={procedure.notes}
        />
      </label>
    </div>{/each}<button
    class="btn btn-sm btn-outline"
    type="button"
    onclick={() =>
      (data.treatmentPlan[category].procedures = [
        ...data.treatmentPlan[category].procedures,
        { name: '', teeth: [], notes: null },
      ])}
  >
    ＋ Add procedure
  </button>
  <div class="form-grid">
    <label class="field">
      Consultation<input
        class="input input-bordered"
        bind:value={data.treatmentPlan[category].consultation}
      />
    </label><label class="field">
      Additional notes<input
        class="input input-bordered"
        bind:value={data.treatmentPlan[category].notes}
      />
    </label>
  </div>
</div>
