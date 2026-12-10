<script lang="ts">
  import type { Examination } from '#lib/schemas/examination';
  import DateField from '../DateField.svelte';
  import { ageInYears } from '#lib/utils/dates';
  export let data: Examination;
  export let changedPaths: string[] = [];
  $: age = data.patientInformation.reportedAge;
  $: years =
    age?.years ??
    ageInYears(
      data.patientInformation.dateOfBirth,
      data.examinationInformation.examinationDate,
    );
  function setAge(value: string) {
    data.patientInformation.reportedAge =
      value === ''
        ? null
        : {
            years: Number(value),
            months: null,
            referenceDate: data.examinationInformation.examinationDate,
          };
  }
</script>

<div
  class="form-grid"
  class:ai-changed={changedPaths.some(
    (p) =>
      p.startsWith('patientInformation.') ||
      p.startsWith('examinationInformation.'),
  )}
>
  <label class="field">
    Patient file number<input
      class="input input-bordered"
      required
      maxlength="100"
      bind:value={data.examinationInformation.fileNumber}
    />
  </label><DateField
    label="Examination date"
    bind:value={data.examinationInformation.examinationDate}
  /><label class="field">
    First name<input
      class="input input-bordered"
      bind:value={data.patientInformation.firstName}
    />
  </label><label class="field">
    Last name<input
      class="input input-bordered"
      bind:value={data.patientInformation.lastName}
    />
  </label><label class="field">
    Father’s name<input
      class="input input-bordered"
      bind:value={data.patientInformation.fatherName}
    />
  </label><label class="field">
    Age (years)<input
      class="input input-bordered"
      type="number"
      min="0"
      max="130"
      step="1"
      value={years ?? ''}
      oninput={(e) => setAge(e.currentTarget.value)}
    />
  </label>
  <label class="field">
    Gender<select
      class="select select-bordered"
      bind:value={data.patientInformation.gender}
    >
      <option value={null}>Unknown</option><option value="Male">
        Male
      </option><option value="Female">Female</option>
    </select>
  </label><label class="field">
    Marital status<select
      class="select select-bordered"
      bind:value={data.patientInformation.maritalStatus}
    >
      <option value={null}>Unknown</option><option value="Single">
        Single
      </option><option value="Married">Married</option>
    </select>
  </label><label class="field">
    Occupation<input
      class="input input-bordered"
      bind:value={data.patientInformation.occupation}
    />
  </label><label class="field">
    Mobile number<input
      class="input input-bordered"
      dir="ltr"
      maxlength="30"
      bind:value={data.patientInformation.mobileNumber}
    />
  </label><label class="field">
    National ID<input
      class="input input-bordered"
      dir="ltr"
      maxlength="30"
      bind:value={data.patientInformation.nationalId}
    />
  </label><label class="field wide">
    Address<textarea
      class="textarea textarea-bordered"
      rows="2"
      bind:value={data.patientInformation.address}></textarea>
  </label>
</div>
