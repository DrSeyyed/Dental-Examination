<script lang="ts">
  import type { Examination } from '#lib/schemas/examination';
  import DateField from '../DateField.svelte';
  export let data: Examination;
</script>

<div class="form-grid">
  <label class="field">
    شماره پرونده<input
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
      class="input input-bordered"
      bind:value={data.patientInformation.firstName}
    />
  </label><label class="field">
    نام خانوادگی<input
      class="input input-bordered"
      bind:value={data.patientInformation.lastName}
    />
  </label><label class="field">
    نام پدر<input
      class="input input-bordered"
      bind:value={data.patientInformation.fatherName}
    />
  </label><DateField
    label="تاریخ تولد"
    bind:value={data.patientInformation.dateOfBirth}
  /><label class="field">
    جنسیت<select
      class="select select-bordered"
      bind:value={data.patientInformation.gender}
    >
      <option value={null}>نامشخص</option><option value="Male">
        مرد
      </option><option value="Female">زن</option>
    </select>
  </label><label class="field">
    وضعیت تأهل<select
      class="select select-bordered"
      bind:value={data.patientInformation.maritalStatus}
    >
      <option value={null}>نامشخص</option><option value="Single">
        مجرد
      </option><option value="Married">متأهل</option>
    </select>
  </label><label class="field">
    شغل<input
      class="input input-bordered"
      bind:value={data.patientInformation.occupation}
    />
  </label><label class="field">
    شماره همراه<input
      class="input input-bordered"
      dir="ltr"
      maxlength="30"
      bind:value={data.patientInformation.mobileNumber}
    />
  </label><label class="field">
    کد ملی<input
      class="input input-bordered"
      dir="ltr"
      maxlength="30"
      bind:value={data.patientInformation.nationalId}
    />
  </label><label class="field wide">
    نشانی<textarea
      class="textarea textarea-bordered"
      rows="2"
      bind:value={data.patientInformation.address}></textarea>
  </label>
</div>
