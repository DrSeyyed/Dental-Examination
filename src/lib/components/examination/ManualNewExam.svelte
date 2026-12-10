<script lang="ts">
  // Optional manual-entry path; the default new-exam screen starts with recording.
  import { goto } from '$app/navigation';
  import { api } from '#lib/client';
  import ClinicalEditor from '#lib/components/examination/ClinicalEditor.svelte';
  export let data;
  let exam = structuredClone(data.exam),
    error = '',
    busy = false,
    matches: any[] = [],
    patientId: string | undefined;
  async function find() {
    try {
      const r = await api(
        'patients?q=' +
          encodeURIComponent(
            exam.examinationInformation.fileNumber ||
              exam.patientInformation.nationalId ||
              '',
          ),
      );
      matches = r.patients;
    } catch (e: any) {
      error = e.message;
    }
  }
  async function save() {
    busy = true;
    error = '';
    try {
      const r = await api('examinations', 'POST', {
        data: exam,
        ...(patientId ? { patientId } : {}),
      });
      await goto('/examinations/' + r.id);
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="page-heading">
  <div>
    <span class="eyebrow">New Record</span>
    <h1>Create Examination</h1>
    <p class="muted">
      Enter the patient file number. Audio recording is available after saving.
    </p>
  </div>
  <a href="/dashboard" class="btn btn-ghost">Back</a>
</div>
<div class="notice">
  <b>New examination for an existing patient</b>
  <p>Enter a file number or National ID to find and reuse patient details.</p>
  <button class="btn btn-sm btn-outline" onclick={find}>
    Search my patients
  </button>{#each matches as p (p.id)}<div class="reuse-result">
      {p.patientInformation.firstName}
      {p.patientInformation.lastName} · {p.fileNumber}<button
        class="btn btn-sm"
        onclick={() => {
          patientId = p.id;
          exam.patientInformation = p.patientInformation;
          exam.examinationInformation.fileNumber = p.fileNumber;
          matches = [];
        }}
      >
        Use patient details
      </button>
    </div>{/each}{#if patientId}<p>Existing patient details selected.</p>{/if}
</div>
<ClinicalEditor bind:data={exam} />{#if error}<div
    class="alert alert-error"
    role="alert"
  >
    {error}
  </div>{/if}
<div class="sticky-actions">
  <span class="muted">Student: {exam.studentInformation.fullName}</span><button
    class="btn btn-primary"
    onclick={save}
    disabled={busy}
  >
    {busy ? 'Creating…' : 'Save and continue examination'}
  </button>
</div>
