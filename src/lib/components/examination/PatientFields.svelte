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
    شماره پرونده<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      required
      maxlength="100"
      bind:value={data.examinationInformation.fileNumber}
    />
  </label><DateField
    label="تاریخ معاینه"
    bind:value={data.examinationInformation.examinationDate}
  /><label class="field">
    نام<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      bind:value={data.patientInformation.firstName}
    />
  </label><label class="field">
    نام خانوادگی<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      bind:value={data.patientInformation.lastName}
    />
  </label><label class="field">
    نام پدر<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      bind:value={data.patientInformation.fatherName}
    />
  </label><label class="field">
    سن (سال)<input
      dir="ltr"
      lang="en"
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
    جنسیت<select
      dir="ltr"
      lang="en"
      class="select select-bordered"
      bind:value={data.patientInformation.gender}
    >
      <option value={null}>Unknown</option><option value="Male">
        Male
      </option><option value="Female">Female</option>
    </select>
  </label><label class="field">
    وضعیت تأهل<select
      dir="ltr"
      lang="en"
      class="select select-bordered"
      bind:value={data.patientInformation.maritalStatus}
    >
      <option value={null}>Unknown</option><option value="Single">
        Single
      </option><option value="Married">Married</option>
    </select>
  </label><label class="field">
    شغل<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      bind:value={data.patientInformation.occupation}
    />
  </label><label class="field">
    شماره همراه<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      maxlength="30"
      bind:value={data.patientInformation.mobileNumber}
    />
  </label><label class="field">
    کد ملی<input
      dir="ltr"
      lang="en"
      class="input input-bordered"
      maxlength="30"
      bind:value={data.patientInformation.nationalId}
    />
  </label><label class="field wide">
    نشانی<textarea
      dir="ltr"
      lang="en"
      class="textarea textarea-bordered"
      rows="2"
      bind:value={data.patientInformation.address}></textarea>
  </label>
</div>
