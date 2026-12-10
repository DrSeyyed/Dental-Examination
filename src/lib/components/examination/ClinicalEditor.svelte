<script lang="ts">
  import type { Examination } from '#lib/schemas/examination';
  import { treatmentKeys, treatmentLabels } from '#lib/schemas/examination';
  import PatientFields from './PatientFields.svelte';
  import MedicalHistory from './MedicalHistory.svelte';
  import TreatmentSection from '../dental/TreatmentSection.svelte';
  export let data: Examination;
  export let tab = 'patient';
  export let disabled = false;
  export let changedPaths: string[] = [];
  export let showTabs = true;
  const tabs = [
    ['patient', 'Patient Details'],
    ['clinical', 'Clinical Findings'],
    ['medical', 'Medical History'],
    ['treatment', 'Treatment Plan'],
    ['review', 'Review'],
  ];
</script>

<section class="panel clinical-panel">
  {#if showTabs}<div
      class="editor-tabs"
      role="tablist"
      aria-label="Examination sections"
    >
      {#each tabs as [key, label] (key)}<button
          type="button"
          role="tab"
          aria-selected={tab === key}
          class:active={tab === key}
          onclick={() => (tab = key)}
        >
          {label}
        </button>{/each}
    </div>{/if}
  <fieldset {disabled} class="editor-content">
    {#if tab === 'patient'}<h2>Patient and Examination Details</h2>
      <p class="muted">
        Use English text and Latin spelling for patient names and addresses.
      </p>
      <PatientFields
        bind:data
        {changedPaths}
      />{:else if tab === 'clinical'}<h2>Clinical Findings</h2>
      <p class="muted">
        Review and record clinical findings in professional English.
      </p>
      <div dir="ltr">
        <label
          class="field"
          class:ai-changed={changedPaths.includes('chiefComplaint')}
        >
          Chief Complaint (CC)<textarea
            rows="3"
            class="textarea textarea-bordered"
            bind:value={data.chiefComplaint}></textarea>
        </label><label
          class="field"
          class:ai-changed={changedPaths.includes('historyOfPresentIllness')}
        >
          History of Present Illness (HPI)<textarea
            rows="4"
            class="textarea textarea-bordered"
            bind:value={data.historyOfPresentIllness}></textarea>
        </label>
        <h3>Mucosal Lesion Record</h3>
        <label
          class="field"
          class:ai-changed={changedPaths.includes('mucosalLesions.diagnosis')}
        >
          Lesion Diagnosis<textarea
            class="textarea textarea-bordered"
            rows="2"
            bind:value={data.mucosalLesions.diagnosis}></textarea>
        </label><label
          class="field"
          class:ai-changed={changedPaths.includes(
            'mucosalLesions.treatmentPlan',
          )}
        >
          Treatment Plan<textarea
            class="textarea textarea-bordered"
            rows="2"
            bind:value={data.mucosalLesions.treatmentPlan}></textarea>
        </label>
      </div>{:else if tab === 'medical'}<h2>Medical History</h2>
      <MedicalHistory
        bind:data
        {changedPaths}
      />{:else if tab === 'treatment'}<h2>Suggested Treatment Plan</h2>
      <p class="muted">
        Select teeth separately for each procedure. The patient’s right is
        always on the left of the chart.
      </p>
      {#each treatmentKeys as key (key)}
        {#if !showTabs && data.workflow.mode === 'voice'}
          <details
            class="treatment-review"
            open={data.treatmentPlan[key].status === 'indicated'}
          >
            <summary>
              <span>{treatmentLabels[key]}</span><b>
                {data.treatmentPlan[key].status === 'indicated'
                  ? 'Indicated'
                  : data.treatmentPlan[key].status === 'not_indicated'
                    ? 'Not indicated'
                    : 'Unknown'}
              </b>
              {#if data.workflow.assumedPaths.includes('treatmentPlan.' + key)}<small
                  class="assumption-label"
                >
                  Default · not mentioned
                </small>{/if}
            </summary>
            <TreatmentSection bind:data category={key} {changedPaths} />
          </details>
        {:else}<TreatmentSection bind:data category={key} {changedPaths} />{/if}
      {/each}{:else}<h2>Final Review</h2>
      <p class="muted">
        Resolve uncertainties using verified information. Marking a warning as
        resolved records your clinical confirmation.
      </p>
      {#each data.reviewWarnings as warning, i (i)}<div class="review-warning">
          <span>{warning}</span><button
            class="btn btn-sm btn-ghost"
            type="button"
            onclick={() =>
              (data.reviewWarnings = data.reviewWarnings.filter(
                (_, n) => n !== i,
              ))}
          >
            Resolved
          </button>
        </div>{/each}{#if !data.reviewWarnings.length}<div class="notice">
          No unresolved warnings. Review all findings and tooth numbers.
        </div>{/if}
      <ul class="review-checklist">
        <li>Patient identity and examination date are correct.</li>
        <li>Positive, negative and unknown findings have been reviewed.</li>
        <li>Teeth and procedures match the clinical instructions.</li>
        <li>
          Medication names, diagnoses and uncertainties have been verified.
        </li>
        <li>
          The student gives final approval; signatures are completed on the
          printed form.
        </li>
      </ul>{/if}
  </fieldset>
</section>
