<script lang="ts">
  // Preserve the existing editor for previously created and manually entered records.
  import { api, statusLabels } from '#lib/client';
  import { goto } from '$app/navigation';
  import ClinicalEditor from '#lib/components/examination/ClinicalEditor.svelte';
  import AudioPanel from '#lib/components/audio/AudioPanel.svelte';
  import { birthDateRange } from '#lib/utils/dates';
  import {
    currentValue,
    changePath,
    changeLabel,
    changeSummary,
    proposedValue,
    type Change,
  } from '#lib/schemas/ai-extraction';
  export let data;
  const actionLabels: Record<string, string> = {
    add: 'افزودن',
    replace: 'جایگزینی',
    clear: 'پاک کردن',
    remove: 'حذف',
  };
  let row = data.exam,
    exam = structuredClone(row.data),
    transcript = '',
    consent = 'fictional',
    error = '',
    notice = '',
    busy = false,
    reviewed = false,
    proposal: any = null,
    accepted: number[] = [],
    revisions: any[] = [],
    showRevisions = false,
    tab = 'patient',
    voiceOpen = true,
    changedPaths: string[] = [];
  $: dirty = JSON.stringify(exam) !== JSON.stringify(row.data);
  $: selectedExaminationDate = proposal?.changes.find(
    (change: Change, i: number) =>
      accepted.includes(i) &&
      change.kind === 'date' &&
      change.path === 'examinationDate',
  );
  $: proposalDate = selectedExaminationDate
    ? String(proposedValue(row.data, selectedExaminationDate))
    : row.data.examinationInformation.examinationDate;
  function update(result: any) {
    row = result;
    exam = structuredClone(result.data);
    reviewed = false;
  }
  async function save() {
    busy = true;
    error = '';
    try {
      update(
        await api('examinations/' + row.id, 'PUT', {
          data: exam,
          version: row.version,
        }),
      );
      notice = 'تغییرات ذخیره شد.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function extract() {
    if (dirty) {
      error = 'ابتدا تغییرات فرم را ذخیره کنید.';
      return;
    }
    busy = true;
    error = '';
    try {
      proposal = await api(`examinations/${row.id}/extract`, 'POST', {
        transcript,
        consent,
        version: row.version,
      });
      accepted = [];
      notice = 'تغییرات پیشنهادی آماده بررسی است. موارد دلخواه را انتخاب کنید.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function apply() {
    busy = true;
    error = '';
    try {
      const selected = accepted.map((i) => proposal.changes[i] as Change);
      update(
        await api(`examinations/${row.id}/apply-changes`, 'POST', {
          proposalId: proposal.id,
          accepted,
          version: row.version,
        }),
      );
      changedPaths = selected.map(changePath);
      proposal = null;
      tab = 'review';
      notice = 'تغییرات انتخاب‌شده اعمال شد؛ لطفاً فرم را بازبینی کنید.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function finalise() {
    if (dirty) {
      error = 'ابتدا تغییرات فرم را ذخیره کنید.';
      return;
    }
    busy = true;
    error = '';
    try {
      update(
        await api(`examinations/${row.id}/finalise`, 'POST', {
          reviewed,
          version: row.version,
        }),
      );
      notice = 'معاینه نهایی شد.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function reopen() {
    const reason = prompt('دلیل آغاز بازنگری را وارد کنید (حداقل ۵ نویسه):');
    if (!reason) return;
    try {
      update(
        await api(`examinations/${row.id}/reopen`, 'POST', {
          reason,
          version: row.version,
        }),
      );
      notice = 'بازنگری جدید آغاز شد.';
    } catch (e: any) {
      error = e.message;
    }
  }
  async function remove() {
    if (
      !confirm(
        'این معاینه، نسخه‌های قبلی و فایل‌های صوتی آن برای همیشه حذف شوند؟',
      )
    )
      return;
    try {
      await api('examinations/' + row.id, 'DELETE', {
        confirm: true,
        version: row.version,
      });
      await goto('/dashboard');
    } catch (e: any) {
      error = e.message;
    }
  }
  async function history() {
    try {
      revisions = (await api(`examinations/${row.id}/revisions`)).revisions;
      showRevisions = !showRevisions;
    } catch (e: any) {
      error = e.message;
    }
  }
  function toggle(i: number) {
    accepted = accepted.includes(i)
      ? accepted.filter((n) => n !== i)
      : [...accepted, i];
  }
</script>

<div class="page-heading">
  <div>
    <a class="back-link" href="/dashboard">پرونده‌های معاینه /</a>
    <h1>
      {exam.patientInformation.firstName || 'بیمار'}
      {exam.patientInformation.lastName || 'جدید'}
    </h1>
    <p class="muted">
      پرونده {exam.examinationInformation.fileNumber}
      <span class="status-pill {row.status}">{statusLabels[row.status]}</span>
      {dirty ? '· تغییرات ذخیره نشده' : '· ذخیره شده'}
    </p>
  </div>
  <div class="button-row">
    <button class="btn btn-ghost" onclick={history}>تاریخچه</button><a
      class="btn btn-outline"
      href={'/examinations/' + row.id + '/print'}
      onclick={(e) => {
        if (
          dirty &&
          !confirm(
            'تغییرات ذخیره نشده در چاپ نمایش داده نمی‌شوند. ادامه می‌دهید؟',
          )
        )
          e.preventDefault();
      }}
    >
      پیش‌نمایش / چاپ
    </a>
  </div>
</div>
{#if error}<div class="alert alert-error" role="alert">
    {error}<button class="btn btn-sm btn-ghost" onclick={() => (error = '')}>
      بستن
    </button>
  </div>{/if}{#if notice}<div class="notice" role="status">{notice}</div>{/if}
{#if showRevisions}<section class="panel">
    <h2>تاریخچه بازنگری</h2>
    {#each revisions as r (r.id)}<details class="revision">
        <summary>
          نسخه {r.revision_number} · {r.change_source} · {new Date(
            r.created_at,
          ).toLocaleString('fa-IR')}
        </summary>
        <pre dir="ltr">{JSON.stringify(
            JSON.parse(r.structured_data_json),
            null,
            2,
          )}</pre>
      </details>{/each}
  </section>{/if}
{#if data.readOnly}<div class="notice">
    دسترسی شما به این پرونده با مجوز صاحب حساب، فقط برای مشاهده است.
  </div>{/if}
<button
  class="btn btn-ghost mobile-voice-toggle"
  onclick={() => (voiceOpen = !voiceOpen)}
>
  {voiceOpen ? 'بستن پنل صدا' : 'ضبط و متن صوتی'}
</button>
<div class="examination-layout" class:voice-hidden={!voiceOpen}>
  <div class="voice-column">
    {#if !data.readOnly}<AudioPanel
        examId={row.id}
        bind:transcript
        bind:consent
        disabled={row.status === 'finalised'}
      /><button
        class="btn btn-primary full extract-button"
        disabled={busy || !transcript.trim() || row.status === 'finalised'}
        onclick={extract}
      >
        {busy ? 'در حال پردازش…' : 'استخراج و پیشنهاد تغییرات'}
      </button>{/if}{#if proposal}<section class="panel proposal-panel">
        <h2>تغییرات پیشنهادی</h2>
        <p class="muted">
          هر تغییر را با متن منبع و اطلاعات قبلی مقایسه و جداگانه انتخاب کنید.
        </p>
        <button
          class="btn btn-sm btn-outline"
          disabled={busy || !proposal.changes.length}
          onclick={() =>
            (accepted =
              accepted.length === proposal.changes.length
                ? []
                : proposal.changes.map((_: Change, i: number) => i))}
        >
          {accepted.length === proposal.changes.length
            ? 'لغو انتخاب همه'
            : 'انتخاب همه تغییرات'}
        </button>
        {#each proposal.warnings as warning (warning)}<div
            class="review-warning"
          >
            {warning}
          </div>{/each}{#each proposal.changes as change, i (i)}<div
            class="proposal-change"
          >
            <label>
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={accepted.includes(i)}
                onchange={() => toggle(i)}
              /> <b>{changeLabel(change)}</b>
              <span class="status-pill pending_review">
                {actionLabels[change.action] || change.action}
              </span>
            </label>
            <blockquote>{change.evidence}</blockquote>
            <p>{change.reason}</p>
            {#if ['patient', 'date', 'age', 'examination'].includes(change.kind)}
              <b>مقدار پیشنهادی</b>
              {#if change.kind === 'date' && change.action !== 'clear'}
                <p>
                  تاریخ میلادی: <bdi dir="ltr" class="whitespace-nowrap">
                    {String(proposedValue(row.data, change))}
                  </bdi>
                </p>
              {:else if change.kind === 'age' && change.action !== 'clear' && change.value}
                {@const age = { ...change.value, referenceDate: proposalDate }}
                {@const range = birthDateRange(age)}
                <p>
                  {age.years} سال{age.months === null
                    ? ''
                    : ` و ${age.months} ماه`} در تاریخ معاینه
                  <bdi dir="ltr" class="whitespace-nowrap">
                    {age.referenceDate}
                  </bdi>؛ بازه احتمالی تولد میلادی:
                  <bdi dir="ltr" class="whitespace-nowrap">
                    {range.earliest}
                  </bdi>
                  تا
                  <bdi dir="ltr" class="whitespace-nowrap">{range.latest}</bdi>.
                  تاریخ تولد دقیق از سن تعیین نمی‌شود.
                </p>
              {:else}<p><bdi>{changeSummary(row.data, change)}</bdi></p>{/if}
            {/if}
            <details>
              <summary>اطلاعات فعلی و پیشنهادی</summary><b>فعلی</b>
              <pre dir="ltr">{JSON.stringify(
                  currentValue(exam, change),
                  null,
                  2,
                )}</pre>
              <b>پیشنهاد</b>
              <pre dir="ltr">{JSON.stringify(
                  proposedValue(exam, change),
                  null,
                  2,
                )}</pre>
            </details>
          </div>{/each}
        <div class="button-row">
          <button
            class="btn btn-primary"
            disabled={busy || !accepted.length}
            onclick={apply}
          >
            اعمال {accepted.length} تغییر انتخاب‌شده
          </button><button
            class="btn btn-ghost"
            onclick={() => (proposal = null)}
          >
            رد پیشنهاد
          </button>
        </div>
      </section>{/if}
  </div>
  <div class="form-column">
    {#if changedPaths.length}<div class="ai-field-indicator">
        <b>فیلدهای تغییرکرده با AI</b>
        <div dir="ltr">{changedPaths.join(' · ')}</div>
      </div>{/if}<ClinicalEditor
      bind:data={exam}
      bind:tab
      {changedPaths}
      disabled={row.status === 'finalised' || data.readOnly}
    />
    <section class="panel finalisation-panel">
      {#if row.status === 'finalised'}<h3>این معاینه نهایی شده است.</h3>
        {#if !data.readOnly}<button class="btn btn-outline" onclick={reopen}>
            آغاز بازنگری برای اصلاح
          </button>{/if}{:else if !data.readOnly}<h3>تأیید نهایی معاینه</h3>
        <label class="review-confirm">
          <input class="checkbox" type="checkbox" bind:checked={reviewed} /> همه اطلاعات
          بالینی، شماره دندان‌ها و هشدارها را بررسی و تأیید می‌کنم.
        </label><button
          class="btn btn-primary"
          disabled={!reviewed ||
            busy ||
            dirty ||
            exam.reviewWarnings.length > 0}
          onclick={finalise}
        >
          تأیید و نهایی‌سازی
        </button>{#if exam.reviewWarnings.length}<small class="muted">
            ابتدا هشدارها را در بخش بررسی رفع و تغییرات را ذخیره کنید.
          </small>{/if}{/if}
    </section>
  </div>
</div>
{#if !data.readOnly}<div class="sticky-actions">
    <button class="btn btn-ghost danger" onclick={remove} disabled={busy}>
      حذف معاینه
    </button>
    <div class="button-row">
      <span class="muted">
        نسخه {row.version}
        {dirty ? '· نیاز به ذخیره' : ''}
      </span><button
        class="btn btn-primary"
        onclick={save}
        disabled={busy || row.status === 'finalised'}
      >
        {busy ? 'در حال ذخیره…' : 'ذخیره پیش‌نویس'}
      </button>
    </div>
  </div>{/if}
