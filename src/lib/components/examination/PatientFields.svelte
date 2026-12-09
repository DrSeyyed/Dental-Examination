<script lang="ts">
  import type { Examination } from '#lib/schemas/examination';
  import DateField from '../DateField.svelte';
  import { birthDateRange } from '#lib/utils/dates';
  export let data: Examination;
  export let changedPaths: string[] = [];
  $: age = data.patientInformation.reportedAge;
  $: birthRange = rangeForAge(age);
  function rangeForAge(
    value: Examination['patientInformation']['reportedAge'],
  ) {
    try {
      return value ? birthDateRange(value) : null;
    } catch {
      return null;
    }
  }
  function setAge(value: string) {
    data.patientInformation.reportedAge =
      value === ''
        ? null
        : {
            years: Number(value),
            months: age?.months ?? null,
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
    سن گزارش‌شده (سال)<input
      class="input input-bordered"
      type="number"
      min="0"
      max="130"
      step="1"
      value={age?.years ?? ''}
      oninput={(e) => setAge(e.currentTarget.value)}
    />
  </label><label class="field">
    ماه اضافه بر سن (اختیاری)<input
      class="input input-bordered"
      type="number"
      min="0"
      max="11"
      step="1"
      disabled={!age}
      value={age?.months ?? ''}
      oninput={(e) => {
        if (data.patientInformation.reportedAge)
          data.patientInformation.reportedAge.months =
            e.currentTarget.value === '' ? null : Number(e.currentTarget.value);
      }}
    />
  </label>
  {#if age && birthRange}<p class="muted wide">
      سن گزارش‌شده در تاریخ میلادی <bdi dir="ltr" class="whitespace-nowrap">
        {age.referenceDate}
      </bdi>
      ثبت شده است. بازه احتمالی تولد میلادی:
      <bdi dir="ltr" class="whitespace-nowrap">{birthRange.earliest}</bdi>
      تا
      <bdi dir="ltr" class="whitespace-nowrap">{birthRange.latest}</bdi>. سن
      به‌تنهایی تاریخ تولد دقیق را مشخص نمی‌کند.
    </p>{/if}
  <label class="field">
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
