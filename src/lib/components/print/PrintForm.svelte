<script lang="ts">
  import { birthDateRange } from '#lib/utils/dates';
  import {
    medicalColumns,
    printOrder,
    treatmentLabels,
    type Examination,
  } from '#lib/schemas/examination';
  import PalmerDiagram from '../dental/PalmerDiagram.svelte';
  export let data: Examination;
  export let status = 'draft';
  const mark: Record<string, string> = {
    positive: '+',
    negative: '−',
    unknown: '?',
    indicated: '✓',
    not_indicated: '−',
  };
  const value = (v: string | null | undefined) => v || '—';
</script>

<article class="examination-paper" dir="ltr" lang="en">
  <header class="paper-heading">
    <h1>Department of Oral and Maxillofacial Medicine</h1>
    <h2>Comprehensive Examination Form</h2>
    {#if status !== 'finalised'}<span class="draft-watermark">
        DRAFT — FOR REVIEW
      </span>{/if}
  </header>
  <div class="paper-info">
    <div>
      <b>Patient file number:</b>
      {value(data.examinationInformation.fileNumber)}
    </div>
    <div>
      <b>Examination date:</b>
      {data.examinationInformation.examinationDate}
    </div>
    <div><b>Student's full name:</b> {data.studentInformation.fullName}</div>
    <div><b>Student ID:</b> {data.studentInformation.studentId}</div>
    <div><b>Semester:</b> {data.studentInformation.semester}</div>
  </div>
  <h3 class="paper-section">Patient Information</h3>
  <div class="patient-paper-grid">
    <div>
      <b>First name:</b> <bdi>{value(data.patientInformation.firstName)}</bdi>
    </div>
    <div>
      <b>Last name:</b> <bdi>{value(data.patientInformation.lastName)}</bdi>
    </div>
    <div>
      <b>Father's name:</b>
      <bdi>{value(data.patientInformation.fatherName)}</bdi>
    </div>
    <div>
      <b>Date of birth:</b>
      {value(data.patientInformation.dateOfBirth)}
    </div>
    {#if data.patientInformation.reportedAge}
      {@const age = data.patientInformation.reportedAge}
      {@const range = birthDateRange(age)}
      <div>
        <b>Reported age:</b>
        {age.years} years{age.months === null ? '' : `, ${age.months} months`}
        (as of {age.referenceDate})
      </div>
      {#if !data.patientInformation.dateOfBirth}<div class="address">
          <b>Possible birth dates (age only):</b>
          {range.earliest} to {range.latest}. Exact date of birth unknown.
        </div>{/if}
    {/if}
    <div><b>Gender:</b> {value(data.patientInformation.gender)}</div>
    <div>
      <b>Marital status:</b>
      {value(data.patientInformation.maritalStatus)}
    </div>
    <div>
      <b>Occupation:</b> <bdi>{value(data.patientInformation.occupation)}</bdi>
    </div>
    <div>
      <b>Mobile number:</b>
      {value(data.patientInformation.mobileNumber)}
    </div>
    <div><b>National ID:</b> {value(data.patientInformation.nationalId)}</div>
    <div class="address">
      <b>Address:</b> <bdi>{value(data.patientInformation.address)}</bdi>
    </div>
  </div>
  <div class="paper-narrative">
    <b>Chief Complaint (CC):</b>
    {value(data.chiefComplaint)}
  </div>
  <div class="paper-narrative">
    <b>History of Present Illness (HPI):</b>
    {value(data.historyOfPresentIllness)}
  </div>
  <h3 class="paper-section">
    Medical History <span>+ Positive &nbsp; − Negative &nbsp; ? Unknown</span>
  </h3>
  <div class="medical-paper-columns">
    {#each medicalColumns as column (column)}<div>
        {#each column as [key, label] (key)}<div class="medical-paper-item">
            <span class="history-mark">
              {mark[data.medicalHistory[key].status]}
              {#if data.workflow.assumedPaths.includes('medicalHistory.' + key)}<sup>
                  *
                </sup>{/if}
            </span><span>
              {label}{#if data.medicalHistory[key].details}: {data
                  .medicalHistory[key].details}{/if}
            </span>
          </div>{/each}
      </div>{/each}
  </div>
  <div class="paper-narrative">
    <b>Medical Remarks:</b>
    {value(data.medicalHistory.remarks)}
  </div>
  <h3 class="paper-section">Mucosal Lesion Record</h3>
  <div class="lesion-grid">
    <div>
      <b>
        Lesion Diagnosis{data.workflow.assumedPaths.includes(
          'mucosalLesions.diagnosis',
        )
          ? '*'
          : ''}:
      </b>
      {value(data.mucosalLesions.diagnosis)}
    </div>
    <div>
      <b>
        Treatment Plan{data.workflow.assumedPaths.includes(
          'mucosalLesions.treatmentPlan',
        )
          ? '*'
          : ''}:
      </b>
      {value(data.mucosalLesions.treatmentPlan)}
    </div>
  </div>
  <h3 class="paper-section">Suggested Treatment Plan</h3>
  <div class="treatment-paper-grid">
    {#each printOrder as key (key)}<section
        class:periodontal={key === 'periodontal'}
        class="treatment-paper-cell"
      >
        <h4>
          <span class="treatment-mark">
            {mark[data.treatmentPlan[key].status]}
          </span>
          {treatmentLabels[key]}
          {#if data.workflow.assumedPaths.includes('treatmentPlan.' + key)}<sup>
              *
            </sup>{/if}
        </h4>
        {#if data.treatmentPlan[key].description}<p>
            {data.treatmentPlan[key].description}
          </p>{/if}
        <div class="paper-procedures">
          {#each data.treatmentPlan[key].procedures as procedure (procedure)}<div
              class="paper-procedure"
            >
              <div>
                {procedure.name}{#if procedure.notes}
                  — {procedure.notes}{/if}
              </div>
              {#if procedure.teeth.length}<PalmerDiagram
                  teeth={procedure.teeth}
                />{/if}
            </div>{/each}
        </div>
        {#if data.treatmentPlan[key].notes}<p>
            {data.treatmentPlan[key].notes}
          </p>{/if}
        <div class="consultation">
          <b>Consultation:</b>
          {value(data.treatmentPlan[key].consultation)}
        </div>
      </section>{/each}
  </div>
  {#if data.workflow.assumedPaths.length}<p class="paper-assumption-note">
      * Default for information not stated in dictation; {status === 'finalised'
        ? 'confirmed during section review.'
        : 'awaiting confirmation.'}
    </p>{/if}
  <div class="patient-declaration">
    I, ........................................................, hereby confirm,
    being of sound mind and in full possession of my mental faculties, that the
    information provided above is accurate.
  </div>
  <div class="signatures">
    <div>Date: ................................</div>
    <div>Patient's Signature: ............................</div>
    <div>
      Supervising Faculty Member's Signature:
      ....................................
    </div>
  </div>
</article>
